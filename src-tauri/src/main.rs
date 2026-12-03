#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod account;
mod account_oauth;
mod catalog;
mod economy;
mod exchange;
mod filters;
mod focus;
mod logs;
mod overlay;
mod pob;
mod pob_editor;

use std::{
    path::{Component, Path, Prefix},
    sync::Mutex,
};
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, RunEvent, WebviewWindow, WindowEvent,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};
const MAX_BUILD_SIZE: u64 = 2 * 1024 * 1024;

#[derive(Default)]
struct Binding(Mutex<Option<Shortcut>>);

#[derive(Clone, serde::Serialize)]
struct WorkbenchSelection {
    text: String,
    slot: Option<u8>,
}

fn show_main(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

#[tauri::command]
fn open_panel(window: WebviewWindow, panel: String) -> Result<(), String> {
    if window.label() != "overlay" {
        return Err("This request belongs to the inspector.".into());
    }
    let app = window.app_handle();
    if !matches!(panel.as_str(), "guides" | "builds" | "exchange") {
        return Err("Unknown panel.".into());
    }
    overlay::dismiss(app);
    app.emit_to("main", "overlay-panel", panel)
        .map_err(|error| error.to_string())?;
    show_main(app);
    Ok(())
}

#[tauri::command]
fn send_to_workbench(window: WebviewWindow, text: String, slot: Option<u8>) -> Result<(), String> {
    if window.label() != "overlay" {
        return Err("This request belongs to the inspector.".into());
    }
    let app = window.app_handle();
    if text.len() > overlay::MAX_ITEM_BYTES {
        return Err("Item text is too large.".into());
    }
    overlay::dismiss(app);
    app.emit_to("main", "workbench-item", WorkbenchSelection { text, slot })
        .map_err(|error| error.to_string())?;
    show_main(app);
    Ok(())
}

#[tauri::command]
fn set_capture_shortcut(
    window: WebviewWindow,
    binding: tauri::State<Binding>,
    value: String,
) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Configure shortcuts in the dashboard.".into());
    }
    let app = window.app_handle();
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
async fn read_build(window: WebviewWindow, path: String) -> Result<String, String> {
    if window.label() != "main" {
        return Err("Import builds from the dashboard.".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let path = Path::new(&path);
        if !local_path(path) {
            return Err("Choose a file on a local drive.".into());
        }
        if !path
            .extension()
            .and_then(|name| name.to_str())
            .is_some_and(|ext| {
                ["build", "json", "xml", "txt"]
                    .iter()
                    .any(|supported| ext.eq_ignore_ascii_case(supported))
            })
        {
            return Err("Choose a .build, .json, .xml or .txt file.".into());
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
    let supported = match parsed.host_str() {
        Some("www.pathofexile.com" | "pathofexile2.com" | "www.poe2wiki.net" | "poe2db.tw") => true,
        Some("poe.ninja") => {
            parsed.path() == "/poe2/economy" || parsed.path().starts_with("/poe2/economy/")
        }
        _ => false,
    };
    if parsed.scheme() != "https"
        || !supported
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

pub fn local_path(path: &Path) -> bool {
    path.is_absolute()
        && matches!(path.components().next(), Some(Component::Prefix(prefix)) if matches!(prefix.kind(), Prefix::Disk(_) | Prefix::VerbatimDisk(_)))
}

#[tauri::command]
fn quit_lumina(window: WebviewWindow) {
    if window.label() == "main" {
        window.app_handle().exit(0);
    }
}

fn main() {
    if std::env::args_os()
        .nth(1)
        .is_some_and(|arg| arg == "--pob-worker")
    {
        pob::worker();
        return;
    }
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            show_main(app)
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    if event.state == ShortcutState::Pressed
                        && app
                            .state::<Binding>()
                            .0
                            .try_lock()
                            .is_ok_and(|registered| registered.as_ref() == Some(shortcut))
                    {
                        overlay::hotkey(app);
                    }
                })
                .build(),
        )
        .manage(Binding::default())
        .manage(account::AccountState::default())
        .manage(overlay::Overlay::default())
        .manage(logs::LogState::default())
        .manage(exchange::MarketState::default())
        .manage(economy::MarketProvider::default())
        .manage(pob_editor::Editor::default())
        .invoke_handler(tauri::generate_handler![
            overlay::preview_overlay,
            overlay::read_inspection,
            overlay::show_inspection,
            overlay::dismiss_overlay,
            open_panel,
            send_to_workbench,
            set_capture_shortcut,
            read_build,
            open_reference,
            quit_lumina,
            account::account_status,
            account::account_connect,
            account::account_disconnect,
            account::account_read,
            logs::watch_log,
            exchange::cached_exchange,
            exchange::exchange_history,
            filters::save_loot_filter,
            catalog::catalog_info,
            catalog::catalog_live_patch,
            catalog::catalog_search,
            catalog::catalog_browse,
            catalog::catalog_pool,
            catalog::catalog_inspect,
            economy::market_leagues,
            economy::market_snapshot,
            pob::import_pob,
            pob::calculate_pob,
            pob::new_pob,
            pob::save_pob_variant,
            pob::export_pob,
            pob_editor::pob_editor_ready,
            pob_editor::open_pob_editor
        ])
        .setup(|app| {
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
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                if matches!(window.label(), "main" | "overlay") {
                    api.prevent_close();
                    overlay::dismiss(window.app_handle());
                    if window.label() == "main" {
                        let _ = window.hide();
                    }
                }
            }
        })
        .build(tauri::generate_context!())
        .expect("failed to initialize Lumina")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                account::stop(app);
                focus::stop();
                logs::stop(app);
                let _ = app.global_shortcut().unregister_all();
            }
        });
}
