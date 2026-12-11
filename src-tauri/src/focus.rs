use std::{ptr::null_mut, sync::Mutex};
use tauri::AppHandle;
use windows_sys::Win32::{
    Foundation::HWND,
    UI::{
        Accessibility::{SetWinEventHook, UnhookWinEvent, HWINEVENTHOOK},
        WindowsAndMessaging::{EVENT_SYSTEM_FOREGROUND, WINEVENT_OUTOFCONTEXT},
    },
};

static FOREGROUND: Mutex<Option<(isize, AppHandle)>> = Mutex::new(None);

pub fn start(app: &AppHandle) -> Result<(), &'static str> {
    let mut active = FOREGROUND
        .lock()
        .map_err(|_| "Windows foreground notifications are unavailable.")?;
    if active.is_some() {
        return Ok(());
    }
    // Windows posts out-of-context events to this thread. No code runs in the game.
    let hook = unsafe {
        SetWinEventHook(
            EVENT_SYSTEM_FOREGROUND,
            EVENT_SYSTEM_FOREGROUND,
            null_mut(),
            Some(changed),
            0,
            0,
            WINEVENT_OUTOFCONTEXT,
        )
    };
    if hook.is_null() {
        return Err("Windows foreground notifications are unavailable.");
    }
    *active = Some((hook as isize, app.clone()));
    Ok(())
}

pub fn stop() {
    if let Some((hook, _)) = FOREGROUND.lock().ok().and_then(|mut state| state.take()) {
        unsafe {
            UnhookWinEvent(hook as HWINEVENTHOOK);
        }
    }
}

unsafe extern "system" fn changed(
    hook: HWINEVENTHOOK,
    _event: u32,
    window: HWND,
    _object: i32,
    _child: i32,
    _thread: u32,
    _time: u32,
) {
    let app = FOREGROUND.lock().ok().and_then(|state| {
        state
            .as_ref()
            .filter(|(active, _)| *active == hook as isize)
            .map(|(_, app)| app.clone())
    });
    if let Some(app) = app {
        crate::overlay::foreground_changed(&app, window as isize);
    }
}
