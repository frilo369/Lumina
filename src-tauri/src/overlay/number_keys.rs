//! Short-lived shortcuts on the non-activating HUD host. No keyboard hook or
//! game input injection. All registration and teardown runs on the HWND thread.
use super::{foreground, LABEL, SUBCLASSED_OVERLAY_HWND};
use std::{
    cell::RefCell,
    sync::atomic::Ordering,
    time::{Duration, Instant},
};
use tauri::{Emitter, Window};
use windows_sys::Win32::{
    Foundation::{HWND, POINT, RECT},
    UI::{Input::KeyboardAndMouse::*, WindowsAndMessaging::*},
};

const TIMER: usize = 0x4c554d;
const ID_BASE: usize = 0x4000;
const STRIDE: usize = 64;
const TIMEOUT: Duration = Duration::from_secs(20);
const DIGITS: [&str; 10] = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];

fn bindings() -> impl Iterator<Item = (u16, u32, &'static str)> {
    DIGITS
        .into_iter()
        .enumerate()
        .flat_map(|(i, digit)| {
            [
                (VK_0 + i as u16, 0, digit),
                (VK_NUMPAD0 + i as u16, 0, digit),
            ]
        })
        .chain([
            (VK_OEM_PERIOD, 0, "."),
            (VK_OEM_COMMA, 0, "."),
            (VK_DECIMAL, 0, "."),
            (VK_OEM_MINUS, 0, "-"),
            (VK_SUBTRACT, 0, "-"),
            (VK_BACK, 0, "Backspace"),
            (VK_DELETE, 0, "Delete"),
            (VK_A, MOD_CONTROL, "SelectAll"),
            (VK_ESCAPE, 0, "Escape"),
            (VK_RETURN, 0, "Enter"),
        ])
}

struct Edit {
    host: Window,
    hwnd: HWND,
    game: isize,
    token: u32,
    last: Instant,
    ids: Vec<(usize, &'static str)>,
}

thread_local! {
    static EDIT: RefCell<Option<Edit>> = const { RefCell::new(None) };
}

impl Drop for Edit {
    fn drop(&mut self) {
        unsafe {
            KillTimer(self.hwnd, TIMER);
            for &(id, _) in &self.ids {
                UnregisterHotKey(self.hwnd, id as i32);
            }
        }
    }
}

pub(super) fn start(host: &Window, game: isize, token: u32) -> bool {
    let Ok(handle) = host.hwnd() else {
        return false;
    };
    let hwnd = handle.0;
    if SUBCLASSED_OVERLAY_HWND.load(Ordering::Acquire) != hwnd as isize
        || unsafe { IsWindowVisible(hwnd) } == 0
    {
        return false;
    }
    let mut edit = Edit {
        host: host.clone(),
        hwnd,
        game,
        token,
        last: Instant::now(),
        ids: vec![],
    };
    // Separate IDs keep queued messages for an old field out of the next one.
    for (i, (vk, mods, key)) in bindings().enumerate() {
        let id = ID_BASE + (token as usize % 256) * STRIDE + i;
        let flags = if vk == VK_BACK {
            mods
        } else {
            mods | MOD_NOREPEAT
        };
        if unsafe { RegisterHotKey(hwnd, id as i32, flags, vk.into()) } != 0 {
            edit.ids.push((id, key));
        } else if matches!(vk, VK_0..=VK_9 | VK_RETURN | VK_ESCAPE | VK_BACK) {
            return false;
        }
    }
    // Prime low-bit edge detectors before polling so prior clicks don't immediately cancel the edit.
    unsafe {
        for vk in [VK_LBUTTON, VK_RBUTTON, VK_MBUTTON, VK_XBUTTON1, VK_XBUTTON2] {
            let _ = GetAsyncKeyState(vk.into());
        }
    }
    if foreground() != game || unsafe { SetTimer(hwnd, TIMER, 15, None) } == 0 {
        return false;
    }
    EDIT.with(|slot| *slot.borrow_mut() = Some(edit));
    true
}

pub(super) fn stop(token: Option<u32>) {
    EDIT.with(|slot| {
        let mut slot = slot.borrow_mut();
        if token.is_none() || slot.as_ref().map(|edit| edit.token) == token {
            slot.take();
        }
    });
}

fn outside_click(hwnd: HWND) -> bool {
    let mut point = POINT::default();
    let mut rect = RECT::default();
    unsafe {
        let clicked = [VK_LBUTTON, VK_RBUTTON, VK_MBUTTON, VK_XBUTTON1, VK_XBUTTON2]
            .into_iter()
            .any(|vk| GetAsyncKeyState(vk.into()) != 0);
        clicked
            && GetCursorPos(&mut point) != 0
            && GetWindowRect(hwnd, &mut rect) != 0
            && (point.x < rect.left
                || point.x >= rect.right
                || point.y < rect.top
                || point.y >= rect.bottom)
    }
}

pub(super) fn check_owner() {
    dispatch(None);
}

fn dispatch(id: Option<usize>) {
    let event = EDIT.with(|slot| {
        let mut slot = slot.borrow_mut();
        let edit = slot.as_mut()?;
        let fg = foreground();
        let key = if (fg != 0 && fg != edit.game)
            || edit.last.elapsed() >= TIMEOUT
            || unsafe { IsWindowVisible(edit.hwnd) } == 0
            || outside_click(edit.hwnd)
        {
            "end"
        } else {
            if fg == 0 {
                return None;
            }
            let id = id?;
            let key = edit.ids.iter().find(|(bound, _)| *bound == id)?.1;
            edit.last = Instant::now();
            key
        };
        let event = (edit.host.clone(), edit.token, key);
        if matches!(key, "Enter" | "Escape" | "end") {
            slot.take();
        }
        Some(event)
    });
    if let Some((host, token, key)) = event {
        if host
            .emit_to(LABEL, "overlay-number-key", (token, key))
            .is_err()
        {
            stop(Some(token));
        }
    }
}

pub(super) fn message(hwnd: HWND, msg: u32, wparam: usize, lparam: isize) -> bool {
    match msg {
        WM_HOTKEY if (ID_BASE..ID_BASE + 256 * STRIDE).contains(&wparam) => {
            dispatch(Some(wparam));
            return true;
        }
        WM_TIMER if wparam == TIMER => {
            check_owner();
            return true;
        }
        WM_NCDESTROY => stop(None),
        WM_WINDOWPOSCHANGED if lparam != 0 && unsafe { IsWindowVisible(hwnd) } == 0 => stop(None),
        _ => {}
    }
    false
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn numeric_shortcuts_are_unique_and_only_allow_explicit_edit_keys() {
        assert!(!(ID_BASE..ID_BASE + 256 * STRIDE).contains(&super::super::FOCUS_ESCAPE_HOTKEY_ID));
        let mut seen = std::collections::HashSet::new();
        for (vk, mods, key) in bindings() {
            assert!(seen.insert((vk, mods)));
            assert!(
                DIGITS.contains(&key)
                    || matches!(
                        key,
                        "." | "-" | "Enter" | "Escape" | "Backspace" | "Delete" | "SelectAll"
                    )
            );
            if key == "SelectAll" {
                assert_eq!(mods, MOD_CONTROL);
            }
        }
        assert!(seen.len() < STRIDE);
        for n in 0..10 {
            assert!(seen.contains(&(VK_0 + n, 0)) && seen.contains(&(VK_NUMPAD0 + n, 0)));
        }
    }
}
