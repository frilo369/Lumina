#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod exchange;
mod focus;
mod logs;

use serde::Serialize;
use std::{
    path::Path,
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
};
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, PhysicalPosition, WebviewWindow, WindowEvent,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};
use windows_sys::Win32::{
    Foundation::{CloseHandle, HWND},
    System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, PROCESS_QUERY_LIMITED_INFORMATION,
    },
    UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId},
};

const DEFAULT_SHORTCUT: &str = "Ctrl+Shift+D";
const MAX_BUILD_SIZE: u64 = 2 * 1024 * 1024;
static CLIPBOARD_PENDING: AtomicBool = AtomicBool::new(false);

#[derive(Default)]
struct Binding(Mutex<Option<Shortcut>>);

#[derive(Clone, Serialize)]
struct Inspection {
    text: Option<String>,
}

fn is_game_window(window: HWND) -> bool {
    let mut pid = 0;
    let mut buffer = [0u16; 1024];
    let mut length = buffer.len() as u32;
    unsafe {
        if window.is_null() {
            return false;
        }
        GetWindowThreadProcessId(window, &mut pid);
        let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if process.is_null() {
            return false;
        }
        let read = QueryFullProcessImageNameW(process, 0, buffer.as_mut_ptr(), &mut length);
        CloseHandle(process);
        if read == 0 {
            return false;
        }
    }

    let executable = String::from_utf16_lossy(&buffer[..length as usize]).to_ascii_lowercase();
    matches!(
        executable.rsplit(['\\', '/']).next(),
        Some(
            "pathofexile.exe"
                | "pathofexilesteam.exe"
                | "pathofexile_x64.exe"
                | "pathofexile_x64steam.exe"
                | "pathofexileeg.com.exe"
                | "pathofexileepic.exe"
                | "pathofexile2.exe"
                | "pathofexile2steam.exe"
        )
    ) && foreground_title_is_poe2(window)
}

fn foreground_title_is_poe2(window: HWND) -> bool {
    use windows_sys::Win32::UI::WindowsAndMessaging::GetWindowTextW;
    let mut title = [0u16; 256];
    let size = unsafe { GetWindowTextW(window, title.as_mut_ptr(), title.len() as i32) };
    size > 0 && String::from_utf16_lossy(&title[..size as usize]).contains("Path of Exile 2")
}

fn place_overlay(window: &WebviewWindow) -> tauri::Result<()> {
    let cursor = window.cursor_position()?;
    if let Some(monitor) = window.monitor_from_point(cursor.x, cursor.y)? {
        let area = monitor.work_area();
        let target_scale = monitor.scale_factor();
        let scale_ratio = target_scale / window.scale_factor()?;
        let size = window.outer_size()?;
        let width = (f64::from(size.width) * scale_ratio).ceil() as i32;
        let height = (f64::from(size.height) * scale_ratio).ceil() as i32;
        let right = (area.position.x + area.size.width as i32 - width - 12).max(area.position.x);
        let bottom = (area.position.y + area.size.height as i32 - height - 12).max(area.position.y);
        let x = (cursor.x as i32 + 20).clamp(area.position.x, right);
        let y = (cursor.y as i32 - 32).clamp(area.position.y, bottom);
        window.set_position(PhysicalPosition::new(x, y))?;
    }
    Ok(())
}

fn inspect_from_hotkey(app: &AppHandle) {
    let Some(window) = app.get_webview_window("overlay") else {
        return;
    };
    if window.is_visible().unwrap_or(false) {
        dismiss_overlay(app.clone());
        return;
    }
    let owner = unsafe { GetForegroundWindow() } as isize;
    if !is_game_window(owner as HWND) || CLIPBOARD_PENDING.swap(true, Ordering::AcqRel) {
        return;
    }

    std::thread::spawn({
        let app = app.clone();
        move || {
            let text = arboard::Clipboard::new()
                .and_then(|mut clipboard| clipboard.get_text())
                .ok()
                .filter(|text| text.len() <= 64 * 1024);
            let ui_app = app.clone();
            if app
                .run_on_main_thread(move || {
                    CLIPBOARD_PENDING.store(false, Ordering::Release);
                    if unsafe { GetForegroundWindow() } as isize == owner {
                        focus::own_overlay(owner);
                        if reveal_overlay(&ui_app, text).is_err() {
                            focus::own_overlay(0);
                        }
                    }
                })
                .is_err()
            {
                CLIPBOARD_PENDING.store(false, Ordering::Release);
            }
        }
    });
}

fn reveal_overlay(app: &AppHandle, text: Option<String>) -> Result<(), String> {
    let window = app
        .get_webview_window("overlay")
        .ok_or("Inspection window is unavailable.")?;
    let _ = place_overlay(&window);
    window
        .emit("inspection", Inspection { text })
        .map_err(|error| error.to_string())?;
    window.show().map_err(|error| error.to_string())
}

fn show_main(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

#[tauri::command]
fn preview_overlay(app: AppHandle, text: Option<String>) -> Result<(), String> {
    focus::own_overlay(0);
    reveal_overlay(&app, text.filter(|value| value.len() <= 64 * 1024))
}

#[tauri::command]
fn dismiss_overlay(app: AppHandle) {
    focus::own_overlay(0);
    if let Some(window) = app.get_webview_window("overlay") {
        let _ = window.hide();
    }
}

#[tauri::command]
fn open_panel(app: AppHandle, panel: String) -> Result<(), String> {
    if !matches!(panel.as_str(), "guides" | "builds") {
        return Err("Unknown panel.".into());
    }
    dismiss_overlay(app.clone());
    app.emit_to("main", "overlay-panel", panel)
        .map_err(|error| error.to_string())?;
    show_main(&app);
    Ok(())
}

#[tauri::command]
fn send_to_workbench(app: AppHandle, text: String) -> Result<(), String> {
    if text.len() > 64 * 1024 {
        return Err("Item text is too large.".into());
    }
    dismiss_overlay(app.clone());
    if let Some(window) = app.get_webview_window("main") {
        window
            .emit("workbench-item", text)
            .map_err(|error| error.to_string())?;
    }
    show_main(&app);
    Ok(())
}

#[tauri::command]
fn set_capture_shortcut(
    app: AppHandle,
    binding: tauri::State<Binding>,
    value: String,
) -> Result<(), String> {
    let value = value.trim();
    let shortcut: Option<Shortcut> = if value.is_empty() {
        None
    } else {
        if !value.split('+').any(|part| {
            matches!(
                part.trim().to_ascii_lowercase().as_str(),
                "ctrl" | "control" | "alt" | "shift" | "super"
            )
        }) {
            return Err("Choose a modifier and a key, such as Ctrl+Shift+D.".into());
        }
        Some(
            value
                .parse()
                .map_err(|_| "Use a shortcut such as Ctrl+Shift+D.")?,
        )
    };

    let mut active = binding
        .0
        .lock()
        .map_err(|_| "The shortcut is unavailable.")?;
    if *active == shortcut {
        return Ok(());
    }

    let global = app.global_shortcut();
    if let Some(next) = shortcut {
        global.register(next).map_err(|_| {
            "Windows could not register this shortcut. Try a different combination."
        })?;
    }
    if let Some(previous) = *active {
        if global.unregister(previous).is_err() {
            if let Some(next) = shortcut {
                let _ = global.unregister(next);
            }
            return Err("Windows could not release the previous shortcut.".into());
        }
    }
    *active = shortcut;
    Ok(())
}

#[tauri::command]
async fn read_build(path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let path = Path::new(&path);
        if !path
            .extension()
            .and_then(|name| name.to_str())
            .is_some_and(|ext| {
                ext.eq_ignore_ascii_case("build") || ext.eq_ignore_ascii_case("json")
            })
        {
            return Err("Choose a .build or .json file.".into());
        }
        let metadata = path
            .metadata()
            .map_err(|_| "Lumina could not open this build.")?;
        if !metadata.is_file() || metadata.len() > MAX_BUILD_SIZE {
            return Err("Choose a regular build file smaller than 2 MB.".into());
        }
        use std::io::Read;
        let mut text = String::new();
        std::fs::File::open(path)
            .map_err(|_| "Lumina could not open this build.")?
            .take(MAX_BUILD_SIZE + 1)
            .read_to_string(&mut text)
            .map_err(|_| "This build is not readable UTF-8.")?;
        if text.len() as u64 > MAX_BUILD_SIZE {
            return Err("This build is larger than 2 MB.".into());
        }
        Ok(text)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
fn open_reference(app: AppHandle, url: String) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    let parsed = reqwest::Url::parse(&url).map_err(|_| "Invalid reference link.")?;
    if parsed.scheme() != "https"
        || !matches!(
            parsed.host_str(),
            Some("www.pathofexile.com" | "pathofexile2.com" | "www.poe2wiki.net" | "poe2db.tw")
        )
        || !parsed.username().is_empty()
        || parsed.password().is_some()
        || parsed.port().is_some()
    {
        return Err("This reference host is outside Lumina’s supported sources.".into());
    }
    app.opener()
        .open_url(parsed.as_str(), None::<&str>)
        .map_err(|error| error.to_string())
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            show_main(app)
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _, event| {
                    if event.state == ShortcutState::Pressed {
                        inspect_from_hotkey(app);
                    }
                })
                .build(),
        )
        .manage(Binding::default())
        .manage(logs::LogState::default())
        .manage(exchange::MarketState::default())
        .invoke_handler(tauri::generate_handler![
            preview_overlay,
            dismiss_overlay,
            open_panel,
            send_to_workbench,
            set_capture_shortcut,
            read_build,
            open_reference,
            logs::watch_log,
            exchange::exchange_history
        ])
        .setup(|app| {
            focus::watch_foreground(app.handle());
            let show = MenuItem::with_id(app, "show", "Open Lumina", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit Lumina", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &quit])?;
            let mut tray = TrayIconBuilder::new().menu(&menu).tooltip("Lumina");
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.on_menu_event(|app, event| match event.id().as_ref() {
                "show" => show_main(app),
                "quit" => app.exit(0),
                _ => {}
            })
            .on_tray_icon_event(|tray, event| {
                if matches!(
                    event,
                    TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    }
                ) {
                    show_main(tray.app_handle());
                }
            })
            .build(app)?;
            if let Ok(shortcut) = DEFAULT_SHORTCUT.parse::<Shortcut>() {
                if app.global_shortcut().register(shortcut).is_ok() {
                    *app.state::<Binding>().0.lock().unwrap() = Some(shortcut);
                }
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("failed to launch Lumina");
}
