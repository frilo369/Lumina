use std::borrow::Cow;
use wry::http::{Request, Response};

pub const URL: &str = "lumina-setup://localhost/";

pub fn is_app_url(url: &str) -> bool {
    url == URL || url == "http://lumina-setup.localhost/"
}

pub fn respond(request: Request<Vec<u8>>) -> Response<Cow<'static, [u8]>> {
    let (mime, bytes): (&str, &[u8]) = match request.uri().path() {
        "/" | "/index.html" => (
            "text/html; charset=utf-8",
            include_bytes!("../ui/index.html"),
        ),
        "/style.css" => ("text/css; charset=utf-8", include_bytes!("../ui/style.css")),
        "/app.js" => (
            "text/javascript; charset=utf-8",
            include_bytes!("../ui/app.js"),
        ),
        "/emblem.svg" => (
            "image/svg+xml",
            include_bytes!("../../src/assets/emblem.svg"),
        ),
        "/shrine.webp" => ("image/webp", include_bytes!("../../src/assets/shrine.webp")),
        "/finial.svg" => (
            "image/svg+xml",
            include_bytes!("../../src/assets/finial.svg"),
        ),
        "/corners.svg" => (
            "image/svg+xml",
            include_bytes!("../../src/assets/corners.svg"),
        ),
        "/fonts/cinzel-500.woff2" => ("font/woff2", include_bytes!("../ui/fonts/cinzel-500.woff2")),
        "/fonts/cinzel-600.woff2" => ("font/woff2", include_bytes!("../ui/fonts/cinzel-600.woff2")),
        "/fonts/figtree.woff2" => ("font/woff2", include_bytes!("../ui/fonts/figtree.woff2")),
        _ => {
            return Response::builder()
                .status(404)
                .body(Cow::Borrowed(&[][..]))
                .unwrap()
        }
    };
    Response::builder()
        .header("Content-Type", mime)
        .header("X-Content-Type-Options", "nosniff")
        .header("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'")
        .body(Cow::Borrowed(bytes))
        .unwrap()
}
