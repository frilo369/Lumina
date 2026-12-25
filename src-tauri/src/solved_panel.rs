//! The real Solved Exile site, with its own browser storage and no Lumina bridge.
use crate::economy_panel::{park_view, poe_login, secure_url, EconomyBounds};
use reqwest::Url;
use tauri::{
    webview::WebviewBuilder, AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, Webview,
    WebviewUrl,
};

pub(super) const START: &str = "https://app.solvedexile.com/poe2";
const LABEL: &str = "solved-public";
// These are the site's own GET entry points. SolvedExile creates the OAuth
// request and handles the callback entirely within the same browser profile.
const SIGN_IN: &str = "https://app.solvedexile.com/api/auth/poe/start?mode=signin&returnTo=%2Fpoe2";
const LINK_CHARACTERS: &str = "https://app.solvedexile.com/api/auth/poe/start?returnTo=%2Fpoe2";

fn external_link(source: &Url, target: &Url) -> bool {
    // Only ordinary outbound links from the planner can leave the profile.
    // Never forward an identity page's links or an OAuth reply to the OS.
    secure_url(source)
        && source.host_str() == Some("app.solvedexile.com")
        && !source.path().starts_with("/api/")
        && secure_url(target)
        && !in_panel(target)
        && !target
            .query_pairs()
            .any(|(key, _)| matches!(key.as_ref(), "code" | "state" | "access_token" | "id_token"))
        && target.fragment().is_none_or(|f| !f.contains("token="))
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
    // SolvedExile delegates its account sign-in separately from character import.
    // Only these top-level identity routes belong in the site profile.
    match url.host_str() {
        Some("app.solvedexile.com") => true,
        Some("auth.solvedexile.com") => matches!(path, "/auth/v1/authorize" | "/auth/v1/callback"),
        Some("accounts.google.com") => {
            route("/o/oauth2")
                || route("/v3/signin")
                || route("/signin")
                || route("/AccountChooser")
                || route("/ServiceLogin")
        }
        Some("id.twitch.tv") => route("/oauth2/authorize"),
        Some("www.twitch.tv") => route("/login"),
        Some("discord.com") => {
            route("/api/oauth2/authorize") || route("/oauth2/authorize") || route("/login")
        }
        _ => poe_login(url),
    }
}

pub(super) fn park(app: &AppHandle) -> tauri::Result<()> {
    park_view(app, LABEL, "solved-parking")
}

#[cfg(windows)]
fn configure(view: &Webview) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    use webview2_com::{
        take_pwstr, NavigationStartingEventHandler, NewWindowRequestedEventHandler,
    };
    use windows_core::{BOOL, PWSTR};

    fn from_planner(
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
                                    && from_planner(sender, &url)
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
                        } else if from_planner(sender, &url) {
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
        return Err("Could not isolate SolvedExile.".into());
    }
    Ok(())
}

#[cfg(not(windows))]
fn configure(_: &Webview) -> Result<(), String> {
    Err("SolvedExile requires Windows WebView2.".into())
}

#[tauri::command]
pub(crate) async fn solved_panel(
    webview: Webview,
    mode: String,
    bounds: Option<EconomyBounds>,
    section: Option<String>,
) -> Result<(), String> {
    let window = webview.window();
    if webview.label() != "main" || window.label() != "main" {
        return Err("SolvedExile is only available in the Lumina dashboard.".into());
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
            let view = child.ok_or("Open SolvedExile first.")?;
            return match section.as_deref() {
                Some("back") => view.eval("history.back()"),
                Some("forward") => view.eval("history.forward()"),
                Some("reload") => view.reload(),
                Some("home") => view.navigate(start()),
                Some("signin") => view.navigate(SIGN_IN.parse().expect("constant URL")),
                Some("characters") => view.navigate(LINK_CHARACTERS.parse().expect("constant URL")),
                Some("manual") => view.navigate(
                    "https://app.solvedexile.com/manual"
                        .parse()
                        .expect("constant URL"),
                ),
                _ => return Err("Unknown SolvedExile action.".into()),
            }
            .map_err(explain);
        }
        "show" => {}
        _ => return Err("Unknown SolvedExile mode.".into()),
    }
    let rect = bounds
        .filter(EconomyBounds::valid)
        .ok_or("Invalid SolvedExile bounds.")?;
    let view = match child {
        Some(view) => view,
        None => {
            let profile = crate::data_dir_for_app(app)?.join("solved-exile-webview");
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
                        // The dashboard gets only the host, never a callback or a build URL.
                        if in_panel(event.url()) {
                            let _ = view.app_handle().emit_to(
                                "main",
                                "solved-host",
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
    fn only_planner_links_can_leave_the_webview() {
        let planner = START.parse().unwrap();
        let trade = "https://www.pathofexile.com/trade2".parse().unwrap();
        assert!(external_link(&planner, &trade));
        for source in [
            SIGN_IN,
            LINK_CHARACTERS,
            "https://www.pathofexile.com/login/email",
            "https://app.solvedexile.com/api/auth/poe/callback",
        ] {
            let url = source.parse().unwrap();
            assert!(in_panel(&url));
            assert!(!external_link(&url, &trade));
            assert!(!external_link(&planner, &url));
        }
        for raw in [
            "https://example.org/?code=test",
            "https://example.org/#access_token=test",
            "http://example.org",
        ] {
            assert!(!external_link(&planner, &raw.parse().unwrap()));
        }
    }

    #[test]
    fn solved_exile_keeps_the_site_and_official_sign_in_in_its_own_view() {
        for raw in [
            START,
            "https://app.solvedexile.com/poe1",
            "https://app.solvedexile.com/manual",
            "https://app.solvedexile.com/api/auth/poe/callback",
            "https://www.pathofexile.com/oauth/authorize",
            "https://www.pathofexile.com/login/email",
            "https://auth.solvedexile.com/auth/v1/authorize",
            "https://auth.solvedexile.com/auth/v1/callback",
            "https://accounts.google.com/v3/signin/identifier",
            "https://id.twitch.tv/oauth2/authorize",
            "https://www.twitch.tv/login",
            "https://discord.com/api/oauth2/authorize",
            "https://discord.com/oauth2/authorize",
            "https://www.pathofexile.com/login/verify/device",
        ] {
            assert!(in_panel(&raw.parse().unwrap()), "{raw}");
        }
        for raw in [
            "http://app.solvedexile.com",
            "https://app.solvedexile.com.example.org/",
            "https://user@app.solvedexile.com/",
            "https://app.solvedexile.com:444/",
            "https://poe.ninja/",
            "https://auth.solvedexile.com/auth/v1/token",
            "https://accounts.google.com.example.org/signin",
            "https://accounts.google.com/signin-elsewhere",
            "https://discord.com/channels",
            "https://www.twitch.tv/videos",
            "https://www.pathofexile.com/trade2",
            "https://www.pathofexile.com/oauth/token",
            "file:///C:/",
            "http://tauri.localhost",
            "javascript:void(0)",
        ] {
            assert!(!in_panel(&raw.parse().unwrap()), "{raw}");
        }
    }
}
