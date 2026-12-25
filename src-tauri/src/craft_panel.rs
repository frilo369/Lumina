//! The real Craft of Exile site, with its own browser storage and no Lumina bridge.
use crate::economy_panel::{park_view, secure_url, EconomyBounds};
use reqwest::Url;
use tauri::{
    webview::WebviewBuilder, AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, Webview,
    WebviewUrl,
};

pub(super) const START: &str = "https://www.craftofexile.com/?game=poe2";
const LABEL: &str = "craft-public";

fn is_auth_page(url: &Url) -> bool {
    match url.host_str() {
        Some("www.craftofexile.com" | "craftofexile.com") => {
            let path = url.path();
            path == "/patreon-auth" || path.starts_with("/patreon-auth/")
        }
        Some("www.patreon.com") => true,
        _ => false,
    }
}

fn has_oauth_params(url: &Url) -> bool {
    url.query_pairs()
        .any(|(key, _)| matches!(key.as_ref(), "code" | "state" | "access_token" | "id_token"))
        || url.fragment().is_some_and(|f| f.contains("token="))
}

fn external_link(source: &Url, target: &Url) -> bool {
    // Only ordinary outbound links clicked on Craft of Exile (never auth/Patreon pages
    // or OAuth callback URLs) can leave the profile. Never forward OAuth/token replies
    // or non-HTTPS URLs to the OS browser.
    in_panel(source)
        && !is_auth_page(source)
        && !has_oauth_params(source)
        && secure_url(target)
        && !in_panel(target)
        && !has_oauth_params(target)
}

fn in_panel(url: &Url) -> bool {
    if !secure_url(url) {
        return false;
    }
    let path = url.path();
    let route = |prefix: &str| {
        path == prefix
            || path
                .strip_prefix(prefix)
                .is_some_and(|rest| rest.starts_with('/'))
    };
    // Craft of Exile's verified /patreon-auth?login=1 flow delegates to Patreon OAuth.
    // Keep only the site itself and Patreon's expected OAuth/login routes inside the profile.
    match url.host_str() {
        Some("www.craftofexile.com" | "craftofexile.com") => true,
        Some("www.patreon.com") => route("/oauth2/authorize") || route("/oauth") || route("/login"),
        _ => false,
    }
}

pub(super) fn park(app: &AppHandle) -> tauri::Result<()> {
    park_view(app, LABEL, "craft-parking")
}

#[cfg(windows)]
fn configure(view: &Webview) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    use webview2_com::{
        take_pwstr, NavigationStartingEventHandler, NewWindowRequestedEventHandler,
    };
    use windows_core::{BOOL, PWSTR};

    fn from_craft(
        sender: Option<webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2>,
        target: &Url,
    ) -> bool {
        let Some(core) = sender else { return false };
        let mut source = PWSTR::null();
        unsafe {
            if core.Source(&mut source).is_err() {
                return false;
            }
            Url::parse(&take_pwstr(source)).is_ok_and(|url| external_link(&url, target))
        }
    }

    let (send, receive) = std::sync::mpsc::channel();
    let app = view.app_handle().clone();
    view.with_webview(move |platform| {
        // Wry denies new windows by default. Handle explicit link clicks here so
        // automatic popups and redirects never launch the player's browser.
        let result = unsafe {
            platform.controller().CoreWebView2().and_then(|core| {
                let settings = core.Settings()?;
                settings.SetAreHostObjectsAllowed(false)?;
                settings.SetIsWebMessageEnabled(false)?;
                settings.SetIsStatusBarEnabled(false)?;
                let mut token = 0;
                let external = app.clone();
                core.add_NavigationStarting(
                    &NavigationStartingEventHandler::create(Box::new(move |sender, args| {
                        if let Some(args) = args {
                            let mut uri = PWSTR::null();
                            args.Uri(&mut uri)?;
                            let Ok(url) = Url::parse(&take_pwstr(uri)) else {
                                return args.SetCancel(true);
                            };
                            if !in_panel(&url) {
                                args.SetCancel(true)?;
                                let mut clicked = BOOL::default();
                                let mut redirected = BOOL::default();
                                args.IsUserInitiated(&mut clicked)?;
                                args.IsRedirected(&mut redirected)?;
                                if clicked.as_bool()
                                    && !redirected.as_bool()
                                    && from_craft(sender, &url)
                                {
                                    let _ = external.opener().open_url(url.as_str(), None::<&str>);
                                }
                            }
                        }
                        Ok(())
                    })),
                    &mut token,
                )?;
                core.add_NewWindowRequested(
                    &NewWindowRequestedEventHandler::create(Box::new(move |sender, args| {
                        let Some(args) = args else { return Ok(()) };
                        args.SetHandled(true)?;
                        let mut clicked = BOOL::default();
                        args.IsUserInitiated(&mut clicked)?;
                        if !clicked.as_bool() {
                            return Ok(());
                        }
                        let mut uri = PWSTR::null();
                        args.Uri(&mut uri)?;
                        let Ok(url) = Url::parse(&take_pwstr(uri)) else {
                            return Ok(());
                        };
                        if in_panel(&url) {
                            let handle = app.clone();
                            let _ = app.run_on_main_thread(move || {
                                if let Some(view) = handle.get_webview(LABEL) {
                                    let _ = view.navigate(url);
                                }
                            });
                        } else if from_craft(sender, &url) {
                            let _ = app.opener().open_url(url.as_str(), None::<&str>);
                        }
                        Ok(())
                    })),
                    &mut token,
                )
            })
        };
        let _ = send.send(result.is_ok());
    })
    .map_err(|e| e.to_string())?;
    if receive.recv_timeout(std::time::Duration::from_secs(5)) != Ok(true) {
        return Err("Could not isolate Craft of Exile.".into());
    }
    Ok(())
}

#[cfg(not(windows))]
fn configure(_: &Webview) -> Result<(), String> {
    Err("Craft of Exile requires Windows WebView2.".into())
}

#[tauri::command]
pub(crate) async fn craft_panel(
    webview: Webview,
    mode: String,
    bounds: Option<EconomyBounds>,
    section: Option<String>,
) -> Result<(), String> {
    let window = webview.window();
    if webview.label() != "main" || window.label() != "main" {
        return Err("Craft of Exile is only available in the Lumina dashboard.".into());
    }
    let app = window.app_handle();
    let child = app.get_webview(LABEL);
    let explain = |e: tauri::Error| e.to_string();
    let start = || START.parse().expect("constant URL");
    match mode.as_str() {
        "park" => return park(app).map_err(explain),
        "hide" => return child.map_or(Ok(()), |v| v.hide().map_err(explain)),
        "close" => return child.map_or(Ok(()), |v| v.close().map_err(explain)),
        "section" => {
            let view = child.ok_or("Open Craft of Exile first.")?;
            return match section.as_deref() {
                Some("back") => view.eval("history.back()"),
                Some("forward") => view.eval("history.forward()"),
                Some("reload") => view.reload(),
                Some("home") => view.navigate(start()),
                _ => return Err("Unknown Craft of Exile action.".into()),
            }
            .map_err(explain);
        }
        "show" => {}
        _ => return Err("Unknown Craft of Exile mode.".into()),
    }
    let rect = bounds
        .filter(EconomyBounds::valid)
        .ok_or("Invalid Craft of Exile bounds.")?;
    let view = match child {
        Some(view) => view,
        None => {
            let profile = crate::data_dir_for_app(app)?.join("craft-of-exile-webview");
            let view = window
                .add_child(
                    WebviewBuilder::new(
                        LABEL,
                        WebviewUrl::External("about:blank".parse().expect("constant URL")),
                    )
                    .data_directory(profile)
                    .devtools(false)
                    .disable_drag_drop_handler()
                    .on_navigation(in_panel)
                    .on_page_load(|view, event| {
                        if in_panel(event.url()) {
                            let _ = view.app_handle().emit_to(
                                "main",
                                "craft-host",
                                event.url().host_str().unwrap_or_default(),
                            );
                        }
                    }),
                    LogicalPosition::new(0, 0),
                    LogicalSize::new(1, 1),
                )
                .map_err(explain)?;
            if let Err(error) =
                configure(&view).and_then(|_| view.navigate(start()).map_err(explain))
            {
                let _ = view.close();
                return Err(error);
            }
            view
        }
    };
    if view.window().label() != window.label() {
        view.reparent(&window).map_err(explain)?;
    }
    rect.place(&view).map_err(explain)?;
    view.show().map_err(explain)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_safe_craft_of_exile_links_can_leave_the_webview() {
        let home = START.parse().unwrap();
        let poe2db = "https://poe2db.tw/us/".parse().unwrap();
        let same_site = "https://www.craftofexile.com/?game=poe2&eimport=abc"
            .parse()
            .unwrap();
        assert!(external_link(&home, &poe2db));
        assert!(!external_link(&home, &same_site));
        assert!(!external_link(&poe2db, &home));
        for auth_source in [
            "https://www.craftofexile.com/patreon-auth?login=1",
            "https://www.craftofexile.com/patreon-auth/callback?code=test&state=1",
            "https://www.craftofexile.com/?code=test&state=1",
            "https://www.craftofexile.com/#access_token=test",
            "https://www.patreon.com/oauth2/authorize?client_id=1",
            "https://www.patreon.com/oauth?response_type=code",
            "https://www.patreon.com/login",
        ] {
            let url = auth_source.parse().unwrap();
            assert!(in_panel(&url), "{auth_source}");
            assert!(!external_link(&url, &poe2db), "{auth_source}");
            assert!(!external_link(&home, &url), "{auth_source}");
        }
        for raw in [
            "https://example.org/?code=test",
            "https://example.org/?state=test",
            "https://example.org/?access_token=test",
            "https://example.org/?id_token=test",
            "https://example.org/#access_token=test",
            "http://example.org",
            "https://user@example.org",
            "https://example.org:8443",
        ] {
            assert!(!external_link(&home, &raw.parse().unwrap()), "{raw}");
        }
    }

    #[test]
    fn craft_of_exile_restricts_navigation_to_site_and_patreon_auth_routes() {
        for raw in [
            START,
            "https://www.craftofexile.com/",
            "https://www.craftofexile.com/?game=poe1",
            "https://www.craftofexile.com/patreon-auth?login=1",
            "https://craftofexile.com/?game=poe2",
            "https://www.patreon.com/oauth2/authorize?client_id=1",
            "https://www.patreon.com/oauth?client_id=1",
            "https://www.patreon.com/oauth/authorize",
            "https://www.patreon.com/login",
            "https://www.patreon.com/login/email",
        ] {
            assert!(in_panel(&raw.parse().unwrap()), "{raw}");
        }
        for raw in [
            "http://www.craftofexile.com/?game=poe2",
            "http://www.patreon.com/oauth2/authorize",
            "https://www.craftofexile.com.example.org/",
            "https://user@www.craftofexile.com/",
            "https://www.craftofexile.com:444/",
            "https://www.patreon.com/user?u=73102408",
            "https://www.patreon.com/oauth2/token",
            "https://www.patreon.com/login-elsewhere",
            "https://www.patreon.com.example.org/login",
            "https://beta.craftofexile.com/?game=poe2",
            "https://accounts.google.com/v3/signin/identifier",
            "https://discord.com/api/oauth2/authorize",
            "https://poe.ninja/",
            "https://app.solvedexile.com/poe2",
            "https://www.pathofexile.com/trade2",
            "file:///C:/",
            "http://tauri.localhost",
            "javascript:void(0)",
        ] {
            assert!(!in_panel(&raw.parse().unwrap()), "{raw}");
        }
    }
}
