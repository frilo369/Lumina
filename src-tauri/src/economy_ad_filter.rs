//! Ad-only request filtering for Lumina's isolated public Economy pane.
use reqwest::Url;

const AD_DOMAINS: &[&str] = &[
    "ezoic.net",
    "ezojs.com",
    "ezodn.com",
    "ezodn.net",
    "ezoiccdn.com",
    "ezoicads.com",
    "ezoicsample.com",
    "ezoicservices.com",
    "doubleclick.net",
    "imasdk.googleapis.com",
    "googlesyndication.com",
    "googleadservices.com",
    "googleadsserving.cn",
    "adtrafficquality.google",
    "fundingchoicesmessages.google.com",
    "ccgateway.net",
    "bidsystem.ai",
    "adsrvr.org",
    "3lift.com",
    "criteo.com",
    "criteo.net",
    "adnxs.com",
    "rubiconproject.com",
    "pubmatic.com",
    "openx.net",
    "sharethrough.com",
    "smartadserver.com",
    "adform.net",
    "indexww.com",
    "casalemedia.com",
    "adthrive.com",
    "vidazoo.com",
    "confiant-integrations.net",
];

fn ad_request(url: &Url) -> bool {
    if !matches!(url.scheme(), "http" | "https") {
        return false;
    }
    let Some(host) = url.host_str() else {
        return false;
    };
    let host = host.trim_end_matches('.');
    AD_DOMAINS.iter().any(|domain| {
        host == *domain
            || host
                .strip_suffix(domain)
                .is_some_and(|prefix| prefix.ends_with('.'))
    })
}

fn filter_on_page(url: &Url) -> bool {
    // Do not interfere with either provider's authentication or verification pages.
    if url.scheme() != "https" || url.host_str() != Some("poe.ninja") {
        return false;
    }
    !url.path_segments().into_iter().flatten().any(|segment| {
        matches!(
            segment,
            "account" | "login" | "auth" | "oauth" | "oauth2" | "signin"
        )
    })
}
#[cfg(target_os = "windows")]
pub(super) fn install_filter(
    core: &webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2,
) -> windows_core::Result<()> {
    use webview2_com::{
        take_pwstr, Microsoft::Web::WebView2::Win32::*, WebResourceRequestedEventHandler,
    };
    use windows_core::{w, Interface, PWSTR};

    // Set before navigation. The handler never sends a request or rewrites market content.
    unsafe {
        let environment = core.cast::<ICoreWebView2_2>()?.Environment()?;
        let blank = environment.CreateWebResourceResponse(
            None,
            204,
            w!("No Content"),
            w!("Cache-Control: no-store\r\n"),
        )?;
        let handler = WebResourceRequestedEventHandler::create(Box::new(move |sender, args| {
            if let Some(args) = args {
                let mut uri = PWSTR::null();
                args.Request()?.Uri(&mut uri)?;
                let uri = take_pwstr(uri);
                if Url::parse(&uri).is_ok_and(|url| ad_request(&url)) {
                    if let Some(sender) = sender {
                        let mut origin = PWSTR::null();
                        if sender.Source(&mut origin).is_ok()
                            && Url::parse(&take_pwstr(origin)).is_ok_and(|url| filter_on_page(&url))
                        {
                            args.SetResponse(&blank)?;
                        }
                    }
                }
            }
            Ok(())
        }));
        let mut token = 0;
        core.add_WebResourceRequested(&handler, &mut token)?;
        if let Ok(browser) = core.cast::<ICoreWebView2_22>() {
            browser.AddWebResourceRequestedFilterWithRequestSourceKinds(
                w!("*"),
                COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL,
                COREWEBVIEW2_WEB_RESOURCE_REQUEST_SOURCE_KINDS_ALL,
            )?;
        } else {
            core.AddWebResourceRequestedFilter(w!("*"), COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL)?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn ad_domains_are_exact_and_market_resources_are_untouched() {
        for uri in [
            "https://ezoic.net/example",
            "https://g.ezoic.net/path",
            "https://g.ezoic.net./path",
            "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js",
            "https://fundingchoicesmessages.google.com/f/example",
            "https://tlx.3lift.com/header/auction",
        ] {
            assert!(ad_request(&uri.parse().unwrap()), "{uri}");
        }
        for uri in [
            "https://poe.ninja/poe2/api/economy/leagues",
            "https://poe.ninja/poe2/economy",
            "https://web.poecdn.com/image/item.png",
            "https://www.google.com/recaptcha/api2/",
            "https://fonts.gstatic.com/a.woff2",
            "https://notezoic.net/file",
            "https://ezoic.net.example.org/path",
            "https://poe.ninja/?target=adsrvr.org",
            "file:///test",
        ] {
            assert!(!ad_request(&uri.parse().unwrap()), "{uri}");
        }
    }
    #[test]
    fn sign_in_pages_never_get_the_ad_request_filter() {
        for uri in [
            "https://poe.ninja/account",
            "https://poe.ninja/es/account/settings",
            "https://poe.ninja/api/oauth/redirect",
            "https://www.pathofexile.com/login",
            "https://www.pathofexile.com/oauth/authorize",
        ] {
            assert!(!filter_on_page(&uri.parse().unwrap()), "{uri}");
        }
        assert!(filter_on_page(
            &"https://poe.ninja/poe2/economy/test/currency"
                .parse()
                .unwrap()
        ));
        assert!(filter_on_page(
            &"https://poe.ninja/poe2/builds".parse().unwrap()
        ));
    }
}
