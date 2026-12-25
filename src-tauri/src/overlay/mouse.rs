//! Keep foreground button polling from seeing a HUD press. Windows can still
//! send WM_INPUT to the foreground game independently of this hook. Never
//! inject input or forward a message to the game.
use std::{cell::Cell, ptr::null_mut, sync::mpsc, thread};
use windows_sys::Win32::{
    Foundation::HWND,
    Graphics::Gdi::ScreenToClient,
    System::Threading::GetCurrentThreadId,
    UI::{Input::KeyboardAndMouse::*, WindowsAndMessaging::*},
};

#[derive(Clone, Copy, Default)]
struct Route {
    host: isize,
    owner: isize,
    buttons: Buttons,
    closing: bool,
}

// Win32 MK_* flags in the low word of a mouse message.
const LEFT: usize = 1;
const RIGHT: usize = 2;
const SHIFT: usize = 4;
const CONTROL: usize = 8;
const MIDDLE: usize = 16;
const X1: usize = 32;
const X2: usize = 64;

#[derive(Clone, Copy, Default)]
struct Buttons {
    targets: [isize; 7],
    held: usize,
}

impl Buttons {
    fn press(&mut self, button: usize, target: isize) {
        self.targets[button.trailing_zeros() as usize] = target;
        self.held |= button;
    }

    fn release(&mut self, button: usize) -> Option<isize> {
        if self.held & button == 0 {
            return None;
        }
        self.held &= !button;
        Some(self.targets[button.trailing_zeros() as usize])
    }
}

thread_local! {
    // Only the host thread owns the worker. All input state is local to its message loop.
    static WORKER: Cell<Option<(isize, isize, u32)>> = const { Cell::new(None) };
    static ROUTE: Cell<Route> = Cell::new(Route::default());
}

pub(super) fn stop() {
    if let Some((_, _, id)) = WORKER.take() {
        unsafe { PostThreadMessageW(id, WM_CLOSE, 0, 0) };
    }
}

pub(super) fn start(hwnd: HWND, owner: isize) -> Result<(), String> {
    let host = hwnd as isize;
    if WORKER
        .get()
        .is_some_and(|(h, g, _)| (h, g) == (host, owner))
    {
        return Ok(());
    }
    stop();
    let (tx, rx) = mpsc::channel();
    thread::Builder::new()
        .name("lumina-hud-mouse".into())
        .spawn(move || unsafe {
            ROUTE.set(Route {
                host,
                owner,
                ..Default::default()
            });
            let mut msg = MSG::default();
            PeekMessageW(&mut msg, null_mut(), 0, 0, PM_NOREMOVE);
            let hook = SetWindowsHookExW(WH_MOUSE_LL, Some(filter), null_mut(), 0);
            if hook.is_null() {
                let _ = tx.send(Err(std::io::Error::last_os_error().to_string()));
                return;
            }
            if tx.send(Ok(GetCurrentThreadId())).is_ok() {
                while GetMessageW(&mut msg, null_mut(), 0, 0) > 0 {
                    if msg.message == WM_CLOSE {
                        // A hotkey can hide the HUD mid-press. Consume just the
                        // matching releases, with a deadline if the device goes away.
                        let mut route = ROUTE.get();
                        if route.buttons.held == 0 || SetTimer(null_mut(), 0, 2000, None) == 0 {
                            break;
                        }
                        route.closing = true;
                        ROUTE.set(route);
                    } else if msg.message == WM_TIMER {
                        break;
                    }
                    DispatchMessageW(&msg);
                }
            }
            UnhookWindowsHookEx(hook);
        })
        .map_err(|e| e.to_string())?;
    let id = rx.recv().map_err(|e| e.to_string())??;
    WORKER.set(Some((host, owner, id)));
    Ok(())
}

unsafe extern "system" fn filter(code: i32, w: usize, l: isize) -> isize {
    if code == HC_ACTION as i32 && w as u32 != WM_MOUSEMOVE && l != 0 {
        let mut route = ROUTE.get();
        if route.handle(w as u32, &*(l as *const MSLLHOOKSTRUCT)) {
            ROUTE.set(route);
            return 1;
        }
    }
    CallNextHookEx(null_mut(), code, w, l)
}

impl Route {
    unsafe fn handle(&mut self, msg: u32, event: &MSLLHOOKSTRUCT) -> bool {
        let button = match msg {
            WM_LBUTTONDOWN | WM_LBUTTONUP => LEFT,
            WM_RBUTTONDOWN | WM_RBUTTONUP => RIGHT,
            WM_MBUTTONDOWN | WM_MBUTTONUP => MIDDLE,
            WM_XBUTTONDOWN | WM_XBUTTONUP => {
                if event.mouseData >> 16 == 1 {
                    X1
                } else {
                    X2
                }
            }
            WM_MOUSEWHEEL | WM_MOUSEHWHEEL => 0,
            _ => return false,
        };
        let up = matches!(
            msg,
            WM_LBUTTONUP | WM_RBUTTONUP | WM_MBUTTONUP | WM_XBUTTONUP
        );
        let host = self.host as HWND;
        let mut point = event.pt;
        let target = if up {
            // A press begun outside Lumina belongs to the game, even over the HUD.
            let Some(target) = self.buttons.release(button) else {
                return false;
            };
            if self.closing {
                if self.buttons.held == 0 {
                    PostQuitMessage(0);
                }
                return true;
            }
            target as HWND
        } else {
            if self.closing {
                return false;
            }
            let fg = GetForegroundWindow() as isize;
            if fg != self.owner && fg != self.host {
                return false;
            }
            let child = WindowFromPoint(point);
            if child.is_null() || GetAncestor(child, GA_ROOT) != host {
                return false;
            }
            if button != 0 {
                self.buttons.press(button, child as isize);
                if fg == self.owner {
                    // Preserve the normal inactive-window notification before
                    // the button press. Never block the hook on the child.
                    PostMessageW(
                        child,
                        WM_MOUSEACTIVATE,
                        host as usize,
                        ((msg as isize) << 16) | HTCLIENT as isize,
                    );
                }
            }
            child
        };
        if GetAncestor(target, GA_ROOT) != host || IsWindowVisible(host) == 0 {
            return true;
        }
        if button != 0 && ScreenToClient(target, &mut point) == 0 {
            return true;
        }
        let mut keys = self.buttons.held | (event.mouseData as usize & 0xffff0000);
        if GetAsyncKeyState(VK_CONTROL.into()) < 0 {
            keys |= CONTROL;
        }
        if GetAsyncKeyState(VK_SHIFT.into()) < 0 {
            keys |= SHIFT;
        }
        let pos = (point.x as u16 as isize) | ((point.y as u16 as isize) << 16);
        PostMessageW(target, msg, keys, pos);
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn presses_stay_with_their_own_webview_and_unrelated_releases_pass_through() {
        let mut buttons = Buttons::default();
        assert_eq!(buttons.release(LEFT), None);
        for (idx, key) in [LEFT, RIGHT, MIDDLE, X1, X2].into_iter().enumerate() {
            buttons.press(key, 100 + idx as isize);
        }
        assert_eq!(buttons.release(RIGHT), Some(101));
        assert_eq!(buttons.release(RIGHT), None);
        assert_eq!(buttons.held, LEFT | MIDDLE | X1 | X2);
        assert_eq!(buttons.release(LEFT), Some(100));
        assert_eq!(buttons.release(X2), Some(104));
        assert_eq!(buttons.release(MIDDLE), Some(102));
        assert_eq!(buttons.release(X1), Some(103));
        assert_eq!(buttons.held, 0);
    }
}
