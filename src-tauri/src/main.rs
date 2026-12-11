#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod account;
mod account_oauth;
mod catalog;
mod economy;
mod exchange;
mod focus;
mod logs;
mod overlay;
mod planner;
mod pob;
mod pob_editor;
mod pob_session;
mod trade;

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

#[derive(Clone, Copy, PartialEq, Eq)]
enum ShortcutAction {
    Capture,
    Economy,
}

#[derive(Default)]
struct ShortcutBindings {
    capture: Option<Shortcut>,
    economy: Option<Shortcut>,
}

#[derive(Default)]
struct Binding(Mutex<ShortcutBindings>);

fn normalize_shortcut_token(raw: &str) -> String {
    let trimmed = raw.trim();
    match trimmed.to_ascii_lowercase().as_str() {
        "ctrl" | "control" => "Ctrl".into(),
        "alt" | "option" => "Alt".into(),
        "shift" => "Shift".into(),
        "win" | "windows" | "meta" | "cmd" | "command" | "super" => "Super".into(),
        "space" | "spacebar" => "Space".into(),
        "esc" | "escape" => "Escape".into(),
        "tab" => "Tab".into(),
        "enter" | "return" => "Enter".into(),
        "backspace" => "Backspace".into(),
        "delete" | "del" => "Delete".into(),
        "insert" | "ins" => "Insert".into(),
        "home" => "Home".into(),
        "end" => "End".into(),
        "pageup" | "pgup" => "PageUp".into(),
        "pagedown" | "pgdn" => "PageDown".into(),
        "up" | "arrowup" => "ArrowUp".into(),
        "down" | "arrowdown" => "ArrowDown".into(),
        "left" | "arrowleft" => "ArrowLeft".into(),
        "right" | "arrowright" => "ArrowRight".into(),
        lower
            if lower.len() >= 2
                && lower.starts_with('f')
                && lower[1..].chars().all(|ch| ch.is_ascii_digit()) =>
        {
            lower.to_ascii_uppercase()
        }
        lower if lower.len() == 1 && lower.chars().all(|ch| ch.is_ascii_alphanumeric()) => {
            lower.to_ascii_uppercase()
        }
        _ => trimmed.to_owned(),
    }
}

fn parse_shortcut(value: &str) -> Result<Option<Shortcut>, String> {
    let value = value.trim();
    if value.is_empty() {
        return Ok(None);
    }
    let tokens: Vec<String> = value
        .split('+')
        .map(normalize_shortcut_token)
        .filter(|part| !part.is_empty())
        .collect();
    if tokens.len() < 2
        || !tokens
            .iter()
            .any(|part| matches!(part.as_str(), "Ctrl" | "Alt" | "Shift" | "Super"))
    {
        return Err(
            "Choose a modifier and a key, such as Ctrl+Shift+D, Win+F1, or Alt+Space.".into(),
        );
    }
    let normalized = tokens.join("+");
    normalized
        .parse()
        .map(Some)
        .map_err(|_| "Use a shortcut such as Ctrl+Shift+D, Win+F1, or Win+Space.".into())
}

impl ShortcutBindings {
    fn validate_update(
        &self,
        action: ShortcutAction,
        next: Option<Shortcut>,
    ) -> Result<(Option<Shortcut>, bool), String> {
        let (current, other) = match action {
            ShortcutAction::Capture => (self.capture, self.economy),
            ShortcutAction::Economy => (self.economy, self.capture),
        };
        if current == next {
            return Ok((current, false));
        }
        if next.is_some() && next == other {
            return Err(
                "This shortcut is already used by another Lumina overlay action. Choose a different combination."
                    .into(),
            );
        }
        Ok((current, true))
    }

    fn set(&mut self, action: ShortcutAction, next: Option<Shortcut>) {
        match action {
            ShortcutAction::Capture => self.capture = next,
            ShortcutAction::Economy => self.economy = next,
        }
    }

    fn action_for(&self, shortcut: &Shortcut) -> Option<ShortcutAction> {
        if self.capture.as_ref() == Some(shortcut) {
            Some(ShortcutAction::Capture)
        } else if self.economy.as_ref() == Some(shortcut) {
            Some(ShortcutAction::Economy)
        } else {
            None
        }
    }
}

fn update_shortcut(
    window: WebviewWindow,
    binding: tauri::State<Binding>,
    action: ShortcutAction,
    raw: String,
) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Configure shortcuts in the dashboard.".into());
    }
    let app = window.app_handle();
    let shortcut = parse_shortcut(&raw)?;
    let mut active = binding
        .0
        .lock()
        .map_err(|_| "The shortcut is unavailable.")?;
    let (previous, changed) = active.validate_update(action, shortcut)?;
    if !changed {
        return Ok(());
    }

    let global = app.global_shortcut();
    if let Some(next) = shortcut {
        global.register(next).map_err(|_| {
            "Windows could not register this shortcut (it may be reserved by Windows or another app). Try another key like Win+F1, Ctrl+Shift+E, or Alt+Space."
        })?;
    }
    if let Some(previous) = previous {
        if global.unregister(previous).is_err() {
            if let Some(next) = shortcut {
                let _ = global.unregister(next);
            }
            return Err("Windows could not release the previous shortcut.".into());
        }
    }
    active.set(action, shortcut);
    Ok(())
}

#[derive(Clone, serde::Serialize)]
struct WorkbenchSelection {
    text: String,
    slot: Option<u8>,
    league: Option<String>,
    dest: Option<String>,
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
    if !matches!(
        panel.as_str(),
        "guides" | "builds" | "exchange" | "settings"
    ) {
        return Err("Unknown panel.".into());
    }
    overlay::dismiss(app);
    app.emit_to("main", "overlay-panel", panel)
        .map_err(|error| error.to_string())?;
    show_main(app);
    Ok(())
}

#[tauri::command]
fn send_to_workbench(
    window: WebviewWindow,
    text: String,
    slot: Option<u8>,
    league: Option<String>,
    dest: Option<String>,
) -> Result<(), String> {
    if window.label() != "overlay" {
        return Err("This request belongs to the inspector.".into());
    }
    let app = window.app_handle();
    if text.len() > overlay::MAX_ITEM_BYTES {
        return Err("Item text is too large.".into());
    }
    overlay::dismiss(app);
    app.emit_to(
        "main",
        "workbench-item",
        WorkbenchSelection {
            text,
            slot,
            league: league.filter(|s| s.len() <= 80),
            dest: dest.filter(|s| matches!(s.as_str(), "price-check" | "gear" | "baselines")),
        },
    )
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
    update_shortcut(window, binding, ShortcutAction::Capture, value)
}

#[tauri::command]
fn set_economy_shortcut(
    window: WebviewWindow,
    binding: tauri::State<Binding>,
    shortcut: String,
) -> Result<(), String> {
    update_shortcut(window, binding, ShortcutAction::Economy, shortcut)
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
            matches!(parsed.path(), "/poe2/economy" | "/poe2/builds")
                || parsed.path().starts_with("/poe2/economy/")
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

pub fn data_dir(window: &WebviewWindow) -> Result<std::path::PathBuf, String> {
    if let Some(custom) = std::env::var_os("LUMINA_DATA_DIR").filter(|value| !value.is_empty()) {
        let path = std::path::PathBuf::from(custom);
        if local_path(&path) {
            return Ok(path);
        }
        return Err("Lumina’s data folder must be on a local drive.".into());
    }
    window
        .path()
        .app_local_data_dir()
        .map_err(|_| "The application data folder is unavailable.".into())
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
    if std::env::args_os()
        .nth(1)
        .is_some_and(|arg| arg == "--pob-session")
    {
        pob_session::worker();
        return;
    }
    // Scope the smoke test's second launch to its own instance and keep isolated
    // profiles away from the player's single-instance registration.
    let isolated = std::env::var_os("LUMINA_DATA_DIR").is_some_and(|value| !value.is_empty());
    let mut context = tauri::generate_context!();
    let smoke_owner = std::env::var("LUMINA_TEST_OWNER_PID")
        .ok()
        .and_then(|value| value.parse::<std::num::NonZeroU32>().ok());
    if let (true, Some(owner)) = (isolated, smoke_owner) {
        context
            .config_mut()
            .identifier
            .push_str(&format!(".smoke-{owner}"));
    }
    let builder = tauri::Builder::default();
    let builder = if isolated && smoke_owner.is_none() {
        builder
    } else {
        builder.plugin(tauri_plugin_single_instance::init(|app, _, _| {
            show_main(app)
        }))
    };
    builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    if event.state != ShortcutState::Pressed {
                        return;
                    }
                    let action = app
                        .state::<Binding>()
                        .0
                        .try_lock()
                        .ok()
                        .and_then(|registered| registered.action_for(shortcut));
                    match action {
                        Some(ShortcutAction::Capture) => overlay::hotkey(app),
                        Some(ShortcutAction::Economy) => overlay::economy_hotkey(app),
                        None => {}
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
        .manage(trade::TradeState::default())
        .manage(pob_editor::Editor::default())
        .invoke_handler(tauri::generate_handler![
            overlay::preview_overlay,
            overlay::open_overlay_tab,
            overlay::set_overlay_pinned,
            overlay::move_overlay_by,
            overlay::reset_overlay_position,
            overlay::read_inspection,
            overlay::show_inspection,
            overlay::focus_overlay_input,
            overlay::release_overlay_input,
            overlay::dismiss_overlay,
            open_panel,
            send_to_workbench,
            set_capture_shortcut,
            set_economy_shortcut,
            read_build,
            open_reference,
            quit_lumina,
            account::account_status,
            account::account_save_config,
            account::account_connect,
            account::account_disconnect,
            account::account_read,
            logs::watch_log,
            logs::detect_client_log,
            exchange::cached_exchange,
            exchange::exchange_history,
            catalog::catalog_info,
            catalog::catalog_live_patch,
            catalog::catalog_search,
            catalog::catalog_browse,
            catalog::catalog_pool,
            catalog::catalog_inspect,
            economy::market_leagues,
            economy::market_snapshot,
            economy::overlay_market_bundle,
            economy::refresh_overlay_economy,
            trade::trade_leagues,
            trade::trade_price_check,
            trade::trade_fetch_more,
            pob::import_pob,
            pob::calculate_pob,
            pob::compare_pob,
            pob::new_pob,
            pob::save_pob_variant,
            pob::export_pob,
            pob::delete_pob,
            planner::planner_list,
            planner::planner_open,
            planner::planner_new,
            planner::planner_import,
            planner::planner_import_sync,
            planner::planner_sync_account,
            planner::planner_scan_pob_builds,
            planner::planner_import_pob_file,
            planner::planner_sync_source,
            planner::planner_apply,
            planner::planner_history,
            planner::planner_query,
            planner::planner_save,
            planner::planner_discard,
            planner::planner_version,
            planner::planner_manage,
            planner::planner_export,
            planner::planner_diagnose,
            planner::planner_export_saved,
            planner::planner_recover_meta,
            planner::planner_quarantine_draft,
            planner::planner_gear_preview,
            planner::planner_compare_snapshot,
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
        .build(context)
        .expect("failed to initialize Lumina")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                account::stop(app);
                focus::stop();
                logs::stop(app);
                pob_session::shutdown();
                let _ = app.global_shortcut().unregister_all();
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_shortcuts_and_detects_capture_vs_economy_conflicts() {
        assert_eq!(parse_shortcut("   ").unwrap(), None);
        assert!(parse_shortcut("D").is_err());

        let capture = parse_shortcut("Ctrl+Shift+D").unwrap().unwrap();
        let economy = parse_shortcut("Ctrl+Shift+E").unwrap().unwrap();
        let mut bindings = ShortcutBindings::default();

        assert_eq!(
            bindings
                .validate_update(ShortcutAction::Capture, Some(capture))
                .unwrap(),
            (None, true)
        );
        bindings.set(ShortcutAction::Capture, Some(capture));

        // Reusing capture shortcut for economy must be rejected.
        assert!(bindings
            .validate_update(ShortcutAction::Economy, Some(capture))
            .is_err());

        // Distinct economy shortcut succeeds and routes cleanly.
        assert_eq!(
            bindings
                .validate_update(ShortcutAction::Economy, Some(economy))
                .unwrap(),
            (None, true)
        );
        bindings.set(ShortcutAction::Economy, Some(economy));
        assert!(matches!(
            bindings.action_for(&capture),
            Some(ShortcutAction::Capture)
        ));
        assert!(matches!(
            bindings.action_for(&economy),
            Some(ShortcutAction::Economy)
        ));

        // Blank disables the economy shortcut while keeping capture intact.
        assert_eq!(
            bindings
                .validate_update(ShortcutAction::Economy, None)
                .unwrap(),
            (Some(economy), true)
        );
        bindings.set(ShortcutAction::Economy, None);
        assert!(bindings.action_for(&economy).is_none());
        assert!(matches!(
            bindings.action_for(&capture),
            Some(ShortcutAction::Capture)
        ));

        // Windows / Win / Meta aliases and Space / F-keys normalize cleanly.
        let win_f1 = parse_shortcut("Windows+f1").unwrap().unwrap();
        let super_f1 = parse_shortcut("Super+F1").unwrap().unwrap();
        assert_eq!(win_f1, super_f1);
        let win_space = parse_shortcut("windows+space").unwrap().unwrap();
        let meta_space = parse_shortcut("Win+Space").unwrap().unwrap();
        assert_eq!(win_space, meta_space);
        assert!(parse_shortcut("Alt+Space").unwrap().is_some());
    }
}
