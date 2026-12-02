use std::{
    ptr::null_mut,
    sync::{
        atomic::{AtomicIsize, Ordering},
        OnceLock,
    },
};
use tauri::{AppHandle, Manager};
use windows_sys::Win32::{
    Foundation::HWND,
    UI::{
        Accessibility::{SetWinEventHook, HWINEVENTHOOK},
        WindowsAndMessaging::{
            GetForegroundWindow, EVENT_SYSTEM_FOREGROUND, WINEVENT_OUTOFCONTEXT,
        },
    },
};

static APP: OnceLock<AppHandle> = OnceLock::new();
static OWNER: AtomicIsize = AtomicIsize::new(0);

pub fn own_overlay(window: isize) {
    OWNER.store(window, Ordering::Relaxed);
}

pub fn watch_foreground(app: &AppHandle) {
    let _ = APP.set(app.clone());
    // Out-of-context notifications arrive on the app's own event thread.
    unsafe {
        SetWinEventHook(
            EVENT_SYSTEM_FOREGROUND,
            EVENT_SYSTEM_FOREGROUND,
            null_mut(),
            Some(on_foreground),
            0,
            0,
            WINEVENT_OUTOFCONTEXT,
        );
    }
}

unsafe extern "system" fn on_foreground(
    _hook: HWINEVENTHOOK,
    _event: u32,
    _window: HWND,
    _object: i32,
    _child: i32,
    _thread: u32,
    _time: u32,
) {
    let owner = OWNER.load(Ordering::Relaxed);
    if owner == 0 || GetForegroundWindow() as isize == owner {
        return;
    }
    own_overlay(0);
    if let Some(overlay) = APP.get().and_then(|app| app.get_webview_window("overlay")) {
        let _ = overlay.hide();
    }
}
