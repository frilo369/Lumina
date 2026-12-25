//! Public poe.ninja economy workspace. The remote view has no Lumina host bridge.
use reqwest::Url;
use tauri::{
    webview::{NewWindowResponse, WebviewBuilder},
    LogicalPosition, LogicalSize, Manager, Webview, WebviewUrl,
};

const LABEL: &str = "economy-public";
const OVERLAY_LABEL: &str = "economy-overlay";
const PARKED: &str = "economy-parking";
const START: &str = "https://poe.ninja/poe2/economy";

pub(super) fn secure_url(url: &Url) -> bool {
    url.scheme() == "https"
        && url.port().is_none()
        && url.username().is_empty()
        && url.password().is_none()
}

fn portal_url(url: &Url) -> bool {
    secure_url(url) && (url.host_str() == Some("poe.ninja") || poe_login(url))
}

pub(super) fn poe_login(url: &Url) -> bool {
    match url.host_str() {
        // Only the game's first-party sign-in flow, never a general-purpose browser.
        Some("www.pathofexile.com" | "pathofexile.com") => {
            let path = url.path();
            path == "/login"
                || path.starts_with("/login/")
                || path == "/oauth/authorize"
                || path.starts_with("/oauth/authorize/")
        }
        _ => false,
    }
}

fn section_script(section: &str) -> Option<&'static str> {
    Some(match section {
        "menu" => "window.dispatchEvent(new Event('lumina-poe-ninja-site-menu'))",
        "back" => "window.history.back()",
        "reload" => "window.location.reload()",
        "focus-search" => "window.dispatchEvent(new Event('lumina-poe-ninja-focus-search'))",
        _ => return None,
    })
}

fn portal_target(section: &str) -> Option<&'static str> {
    Some(match section {
        "economy" => START,
        "builds" => "https://poe.ninja/poe2/builds",
        "tree" => "https://poe.ninja/poe2/passive-skill-tree",
        "account" => "https://poe.ninja/account",
        _ => return None,
    })
}
pub(crate) fn economy_currency_target(raw: &str) -> Option<Url> {
    let url = Url::parse(raw).ok()?;
    if raw.len() > 512
        || !portal_url(&url)
        || url.host_str() != Some("poe.ninja")
        || url.query().is_some()
        || url.fragment().is_some()
    {
        return None;
    }
    let pieces: Vec<_> = url.path_segments()?.collect();
    let slug = |s: &str| {
        !s.is_empty()
            && s.split('-').all(|x| {
                !x.is_empty()
                    && x.bytes()
                        .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit())
            })
    };
    (pieces.len() == 5 && pieces[..2] == ["poe2", "economy"] && pieces[2..].iter().all(|s| slug(s)))
        .then_some(url)
}

#[test]
fn direct_currency_navigation_stays_on_exact_poe2_item_pages() {
    assert!(
        economy_currency_target("https://poe.ninja/poe2/economy/standard/currency/divine-orb")
            .is_some()
    );
    for bad in [
        "https://poe.ninja/poe2/economy/standard/currency",
        "https://poe.ninja/poe2/builds/standard/currency/divine-orb",
        "https://poe.ninja/poe2/economy/standard/currency/divine-orb?next=a",
        "https://poe.ninja/poe2/economy/standard/currency/divine%2Forb",
        "https://example.org/poe2/economy/standard/currency/divine-orb",
        "https://user@poe.ninja/poe2/economy/standard/currency/divine-orb",
    ] {
        assert!(economy_currency_target(bad).is_none(), "{bad}");
    }
}

#[derive(serde::Deserialize)]
pub(crate) struct EconomyBounds {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
}

impl EconomyBounds {
    pub(super) fn place(&self, child: &Webview) -> tauri::Result<()> {
        child.set_position(LogicalPosition::new(self.x, self.y))?;
        child.set_size(LogicalSize::new(self.width, self.height))
    }

    pub(super) fn valid(&self) -> bool {
        [self.x, self.y, self.width, self.height]
            .into_iter()
            .all(|n| n.is_finite() && (0.0..=16384.0).contains(&n))
            && self.width >= 48.0
            && self.height >= 48.0
    }
}

fn scaled_overlay_bounds(
    rect: &EconomyBounds,
    zoom: f64,
) -> (LogicalPosition<f64>, LogicalSize<f64>) {
    (
        LogicalPosition::new(rect.x * zoom, rect.y * zoom),
        LogicalSize::new(rect.width * zoom, rect.height * zoom),
    )
}

pub(crate) fn hide_overlay_panel(app: &tauri::AppHandle) -> tauri::Result<()> {
    app.get_webview(OVERLAY_LABEL)
        .map_or(Ok(()), |view| view.hide())
}

pub(crate) fn close_overlay_panel(app: &tauri::AppHandle) -> tauri::Result<()> {
    app.get_webview(OVERLAY_LABEL)
        .map_or(Ok(()), |view| view.close())
}

pub(crate) fn park_panel(app: &tauri::AppHandle) -> tauri::Result<()> {
    park_view(app, LABEL, PARKED)
}

pub(super) fn park_view(
    app: &tauri::AppHandle,
    label: &str,
    parking_label: &str,
) -> tauri::Result<()> {
    let Some(view) = app.get_webview(label) else {
        return Ok(());
    };
    if view.window().label() == parking_label {
        return Ok(());
    }
    let parking = match app.get_window(parking_label) {
        Some(window) => window,
        None => tauri::window::WindowBuilder::new(app, parking_label)
            .visible(false)
            .skip_taskbar(true)
            .build()?,
    };
    view.hide()?;
    view.reparent(&parking)
}
#[tauri::command]
pub(crate) async fn economy_panel(
    webview: Webview,
    mode: String,
    bounds: Option<EconomyBounds>,
    section: Option<String>,
    currency_url: Option<String>,
    copy_sequence: Option<u32>,
) -> Result<(), String> {
    if webview.label() != "main" || webview.window().label() != "main" {
        return Err("The Economy preview is only available in the Lumina workspace.".into());
    }
    let window = webview.window();
    let child = window.app_handle().get_webview(LABEL);
    let explain = |e: tauri::Error| e.to_string();
    let direct = currency_url
        .as_deref()
        .map(|raw| economy_currency_target(raw).ok_or("Invalid PoE Ninja item page."))
        .transpose()?;
    match mode.as_str() {
        "activate-currency" => {
            if direct.is_none() {
                return Err("No exact PoE Ninja item page.".into());
            }
            if !copy_sequence.is_some_and(crate::overlay::consume_currency_copy_ticket) {
                return Err("Currency copy is no longer current.".into());
            }
            window.unminimize().map_err(explain)?;
            window.show().map_err(explain)?;
            return window.set_focus().map_err(explain);
        }
        "close" => return child.map_or(Ok(()), |view| view.close().map_err(explain)),
        "hide" => return child.map_or(Ok(()), |view| view.hide().map_err(explain)),
        "park" => return park_panel(window.app_handle()).map_err(explain),
        "section" => {
            let view = child.ok_or("Open PoE Ninja first.")?;
            if let Some(script) = section.as_deref().and_then(section_script) {
                if section.as_deref() == Some("focus-search") {
                    let _ = view.set_focus();
                }
                return view.eval(script).map_err(explain);
            }
            let url = section
                .as_deref()
                .and_then(portal_target)
                .ok_or("Unknown PoE Ninja page.")?;
            return view
                .navigate(url.parse().expect("static portal URL"))
                .map_err(explain);
        }
        "show" => {}
        _ => return Err("Invalid Economy preview action.".into()),
    }
    let rect = bounds
        .filter(EconomyBounds::valid)
        .ok_or("Invalid Economy preview bounds.")?;
    let mut direct = direct;
    let child = match child {
        Some(view) => view,
        None => {
            let blank: Url = "about:blank".parse().expect("constant URL");
            let app = window.app_handle().clone();
            if app.get_window("main").is_none() {
                return Err("PoE Ninja requires the main Lumina window.".into());
            }
            let profile = crate::data_dir_for_app(&app)?.join("poe-ninja-webview");
            let view = window
                .add_child(
                    WebviewBuilder::new(LABEL, WebviewUrl::External(blank))
                        .data_directory(profile)
                        .initialization_script(include_str!("poe-ninja-navigation.js"))
                        .initialization_script(include_str!("economy-ad-cosmetics.js"))
                        .devtools(false)
                        .disable_drag_drop_handler()
                        .on_new_window(move |url, _| {
                            if portal_url(&url) {
                                let handle = app.clone();
                                let _ = app.run_on_main_thread(move || {
                                    if let Some(panel) = handle.get_webview(LABEL) {
                                        let _ = panel.navigate(url);
                                    }
                                });
                            }
                            NewWindowResponse::Deny
                        })
                        .on_download(|_, _| false)
                        .on_navigation(portal_url),
                    LogicalPosition::new(0, 0),
                    LogicalSize::new(1, 1),
                )
                .map_err(explain)?;
            if let Err(error) = harden_view(&view) {
                let _ = view.close();
                return Err(error);
            }
            if let Err(error) = view.navigate(
                direct
                    .take()
                    .unwrap_or_else(|| START.parse().expect("constant URL")),
            ) {
                let _ = view.close();
                return Err(explain(error));
            }
            view
        }
    };
    if child.window().label() != window.label() {
        child.reparent(&window).map_err(explain)?;
    }
    rect.place(&child).map_err(explain)?;
    if let Some(url) = direct {
        child.navigate(url).map_err(explain)?;
    }
    child.show().map_err(explain)
}

#[tauri::command]
pub(crate) async fn overlay_economy_panel(
    webview: Webview,
    mode: String,
    bounds: Option<EconomyBounds>,
    section: Option<String>,
    currency_url: Option<String>,
) -> Result<(), String> {
    if webview.label() != "overlay" || webview.window().label() != "overlay" {
        return Err("The overlay Economy preview is only available in the Lumina overlay.".into());
    }
    let window = webview.window();
    let child = window.app_handle().get_webview(OVERLAY_LABEL);
    let explain = |e: tauri::Error| e.to_string();
    let direct = currency_url
        .as_deref()
        .map(|raw| economy_currency_target(raw).ok_or("Invalid PoE Ninja item page."))
        .transpose()?;
    match mode.as_str() {
        "close" => return child.map_or(Ok(()), |view| view.close().map_err(explain)),
        "hide" => return child.map_or(Ok(()), |view| view.hide().map_err(explain)),
        "section" => {
            let view = child.ok_or("Open PoE Ninja first.")?;
            if let Some(script) = section.as_deref().and_then(section_script) {
                if section.as_deref() == Some("focus-search") {
                    let _ = view.set_focus();
                }
                return view.eval(script).map_err(explain);
            }
            let url = section
                .as_deref()
                .and_then(portal_target)
                .ok_or("Unknown PoE Ninja page.")?;
            return view
                .navigate(url.parse().expect("static portal URL"))
                .map_err(explain);
        }
        "show" => {}
        _ => return Err("Invalid Economy preview action.".into()),
    }
    let rect = bounds
        .filter(EconomyBounds::valid)
        .ok_or("Invalid Economy preview bounds.")?;
    let zoom = crate::overlay::OVERLAY_ZOOM;
    let (position, size) = scaled_overlay_bounds(&rect, zoom);
    let mut direct = direct;
    let child = match child {
        Some(view) => view,
        None => {
            let blank: Url = "about:blank".parse().expect("constant URL");
            let app = window.app_handle().clone();
            if app.get_window("main").is_none() {
                return Err("PoE Ninja requires the main Lumina window.".into());
            }
            let profile = crate::data_dir_for_app(&app)?.join("poe-ninja-webview");
            let view = window
                .add_child(
                    WebviewBuilder::new(OVERLAY_LABEL, WebviewUrl::External(blank))
                        .focused(false)
                        .data_directory(profile)
                        .initialization_script(include_str!("poe-ninja-navigation.js"))
                        .initialization_script(include_str!("economy-ad-cosmetics.js"))
                        .devtools(false)
                        .disable_drag_drop_handler()
                        .on_new_window(move |url, _| {
                            if portal_url(&url) {
                                let handle = app.clone();
                                let _ = app.run_on_main_thread(move || {
                                    if let Some(panel) = handle.get_webview(OVERLAY_LABEL) {
                                        let _ = panel.navigate(url);
                                    }
                                });
                            }
                            NewWindowResponse::Deny
                        })
                        .on_download(|_, _| false)
                        .on_navigation(portal_url),
                    LogicalPosition::new(0, 0),
                    LogicalSize::new(1, 1),
                )
                .map_err(explain)?;
            if let Err(error) = harden_view(&view) {
                let _ = view.close();
                return Err(error);
            }
            let _ = view.set_zoom(zoom);
            if let Err(error) = view.navigate(
                direct
                    .take()
                    .unwrap_or_else(|| START.parse().expect("constant URL")),
            ) {
                let _ = view.close();
                return Err(explain(error));
            }
            view
        }
    };
    if child.window().label() != window.label() {
        child.reparent(&window).map_err(explain)?;
    }
    let _ = child.set_zoom(zoom);
    child.set_position(position).map_err(explain)?;
    child.set_size(size).map_err(explain)?;
    if let Some(url) = direct {
        child.navigate(url).map_err(explain)?;
    }
    if !crate::overlay::has_request(window.app_handle()) {
        let _ = child.hide();
        return Ok(());
    }
    child.show().map_err(explain)
}

#[cfg(target_os = "windows")]
fn harden_view(view: &Webview) -> Result<(), String> {
    let (send, receive) = std::sync::mpsc::channel();
    view.with_webview(move |platform| {
        // Install isolation and the ad-only request filter before loading the public page.
        let result = unsafe {
            platform
                .controller()
                .CoreWebView2()
                .and_then(|core| {
                    crate::economy_ad_filter::install_filter(&core)?;
                    core.Settings()
                })
                .and_then(|settings| {
                    settings.SetAreHostObjectsAllowed(false)?;
                    settings.SetIsWebMessageEnabled(false)?;
                    settings.SetAreDefaultScriptDialogsEnabled(false)?;
                    settings.SetAreDefaultContextMenusEnabled(false)?;
                    settings.SetIsStatusBarEnabled(false)
                })
        };
        let _ = send.send(result.is_ok());
    })
    .map_err(|e| e.to_string())?;
    if receive.recv_timeout(std::time::Duration::from_secs(5)) == Ok(true) {
        Ok(())
    } else {
        Err("Could not isolate the Economy preview. Open poe.ninja in your browser instead.".into())
    }
}

#[cfg(not(target_os = "windows"))]
fn harden_view(_: &Webview) -> Result<(), String> {
    Err("The embedded Economy preview requires Windows WebView2.".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn portal_allows_site_pages_and_only_first_party_login_routes() {
        for url in [
            START,
            "https://poe.ninja/poe2/builds",
            "https://poe.ninja/poe2/passive-skill-tree",
            "https://poe.ninja/account",
            "https://www.pathofexile.com/oauth/authorize?client_id=poeninja",
            "https://www.pathofexile.com/login",
            "https://www.pathofexile.com/login/live",
            "https://www.pathofexile.com/login/psn",
            "https://www.pathofexile.com/login/verify/device",
            "https://www.pathofexile.com/oauth/authorize/confirm",
            "https://poe.ninja/poe2/economy/a/currency?search=omen",
        ] {
            assert!(portal_url(&url.parse().unwrap()), "{url}");
        }
        for url in [
            "http://poe.ninja/poe2/economy",
            "https://poe.ninja.evil.test/poe2/economy",
            "https://www.pathofexile.com/trade2",
            "https://www.pathofexile.com/logins",
            "https://www.pathofexile.com/oauth/token",
            "https://accounts.google.com/login",
            "https://www.pathofexile.com.evil.test/oauth/authorize",
            "https://user@poe.ninja/poe2/economy",
            "https://poe.ninja:8080/poe2/economy",
            "http://tauri.localhost/",
            "file:///C:/",
        ] {
            assert!(!portal_url(&url.parse().unwrap()), "{url}");
        }
    }
    #[test]
    fn preview_rejects_nonfinite_and_tiny_bounds() {
        let bounds = |x, width| EconomyBounds {
            x,
            y: 10.0,
            width,
            height: 480.0,
        };
        assert!(bounds(20.0, 480.0).valid());
        assert!(!bounds(-1.0, 480.0).valid());
        assert!(!bounds(f64::NAN, 480.0).valid());
        assert!(!bounds(20.0, 47.0).valid());
    }

    #[test]
    fn section_scripts_cover_safe_webview_actions() {
        assert!(section_script("menu").is_some());
        assert!(section_script("back").is_some());
        assert!(section_script("reload").is_some());
        assert!(section_script("focus-search").is_some());
        assert!(section_script("economy").is_none());
        assert!(section_script("unknown").is_none());
    }

    #[test]
    fn scales_overlay_economy_bounds_by_zoom() {
        let bounds = EconomyBounds {
            x: 10.0,
            y: 100.0,
            width: 1000.0,
            height: 600.0,
        };
        let (pos, size) = scaled_overlay_bounds(&bounds, 1.3);
        assert_eq!(pos.x, 13.0);
        assert_eq!(pos.y, 130.0);
        assert_eq!(size.width, 1300.0);
        assert_eq!(size.height, 780.0);
    }

    #[test]
    fn overlay_and_shared_modules_stay_multi_webview_safe() {
        // Attaching child webview "economy-overlay" turns "overlay" from a WebviewWindow
        // into a multi-webview Window. Guard against reintroducing WebviewWindow extractors
        // or get_webview_window lookups in any overlay or shared command module.
        for (name, source) in [
            ("main.rs", include_str!("main.rs")),
            ("account.rs", include_str!("account.rs")),
            ("logs.rs", include_str!("logs.rs")),
            ("planner.rs", include_str!("planner.rs")),
            ("pob.rs", include_str!("pob.rs")),
            ("pob_editor.rs", include_str!("pob_editor.rs")),
            ("overlay.rs", include_str!("overlay.rs")),
            (
                "overlay/number_keys.rs",
                include_str!("overlay/number_keys.rs"),
            ),
            ("economy_panel.rs", include_str!("economy_panel.rs")),
            ("solved_panel.rs", include_str!("solved_panel.rs")),
            ("craft_panel.rs", include_str!("craft_panel.rs")),
            ("trade.rs", include_str!("trade.rs")),
            ("economy.rs", include_str!("economy.rs")),
            ("exchange.rs", include_str!("exchange.rs")),
            ("catalog.rs", include_str!("catalog.rs")),
        ] {
            let needle_lookup = concat!("get_webview", "_window(");
            let needle_param = concat!(": Webview", "Window");
            let needle_ref = concat!("&Webview", "Window");
            assert!(
                !source.contains(needle_lookup),
                "{name} must use get_window(...) instead of {needle_lookup})"
            );
            assert!(
                !source.contains(needle_param) && !source.contains(needle_ref),
                "{name} must use Webview/Window instead of {needle_param}"
            );
        }
    }
}
