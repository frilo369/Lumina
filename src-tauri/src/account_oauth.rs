use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use reqwest::Url;
use sha2::{Digest, Sha256};
use std::{
    io::{Read, Write},
    net::{TcpListener, TcpStream},
    sync::atomic::{AtomicU64, Ordering},
    thread,
    time::{Duration, Instant},
};

const CALLBACK: &str = "/callback";
const WAIT: Duration = Duration::from_secs(180);
const SOCKET_WAIT: Duration = Duration::from_millis(200);

pub fn redirect(port: u16) -> String {
    format!("http://127.0.0.1:{port}{CALLBACK}")
}

pub fn random_key() -> Result<String, String> {
    let mut entropy = [0u8; 32];
    getrandom::fill(&mut entropy).map_err(|_| "Windows could not start a secure sign-in.")?;
    Ok(URL_SAFE_NO_PAD.encode(entropy))
}

pub fn authorize(client: &str, redirect: &str, scopes: &str, state: &str, verifier: &str) -> Url {
    let mut url = Url::parse("https://www.pathofexile.com/oauth/authorize").expect("constant URL");
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
    url.query_pairs_mut().extend_pairs([
        ("client_id", client),
        ("redirect_uri", redirect),
        ("response_type", "code"),
        ("scope", scopes),
        ("state", state),
        ("code_challenge", challenge.as_str()),
        ("code_challenge_method", "S256"),
    ]);
    url
}

#[derive(Debug, PartialEq, Eq)]
enum Callback {
    Invalid,
    Denied,
    Code(String),
}

fn callback(line: &str, state: &str) -> Callback {
    let mut parts = line.split_ascii_whitespace();
    if parts.next() != Some("GET") {
        return Callback::Invalid;
    }
    let Some(query) = parts
        .next()
        .and_then(|target| target.strip_prefix("/callback?"))
    else {
        return Callback::Invalid;
    };
    let mut received = None;
    let mut code = None;
    let mut denied = false;
    let Ok(url) = Url::parse(&format!("http://127.0.0.1/callback?{query}")) else {
        return Callback::Invalid;
    };
    for (key, value) in url.query_pairs() {
        match key.as_ref() {
            "state" if received.is_none() => received = Some(value),
            "code" if code.is_none() && !value.is_empty() && value.len() <= 2048 => {
                code = Some(value)
            }
            "error" if !denied => denied = true,
            "state" | "code" | "error" => return Callback::Invalid,
            _ => {}
        }
    }
    if received.as_deref() != Some(state) {
        return Callback::Invalid;
    }
    match (code, denied) {
        (Some(value), false) => Callback::Code(value.into_owned()),
        (None, true) => Callback::Denied,
        _ => Callback::Invalid,
    }
}

fn receive(stream: &mut TcpStream, state: &str) -> Callback {
    if stream.set_read_timeout(Some(SOCKET_WAIT)).is_err()
        || stream.set_write_timeout(Some(SOCKET_WAIT)).is_err()
    {
        return Callback::Invalid;
    }
    let deadline = Instant::now() + SOCKET_WAIT;
    let mut line = Vec::new();
    let mut buf = [0u8; 512];
    while line.len() < 8192 && Instant::now() < deadline {
        match stream.read(&mut buf) {
            Ok(0) | Err(_) => break,
            Ok(count) => {
                if let Some(end) = buf[..count].iter().position(|&byte| byte == b'\n') {
                    line.extend_from_slice(&buf[..end]);
                    return std::str::from_utf8(&line)
                        .map_or(Callback::Invalid, |line| callback(line, state));
                }
                line.extend_from_slice(&buf[..count]);
            }
        }
    }
    Callback::Invalid
}

pub fn wait(
    listener: TcpListener,
    state: &str,
    generation: &AtomicU64,
    ticket: u64,
) -> Result<String, String> {
    listener
        .set_nonblocking(true)
        .map_err(|_| "The sign-in listener could not start.")?;
    let deadline = Instant::now() + WAIT;
    while generation.load(Ordering::Acquire) == ticket && Instant::now() < deadline {
        match listener.accept() {
            Ok((mut stream, _)) => {
                if stream.set_nonblocking(false).is_err() {
                    continue;
                }
                let reply = receive(&mut stream, state);
                let (status, body) = match reply {
                    Callback::Invalid => ("400 Bad Request", "This request does not match the current Lumina sign-in."),
                    Callback::Denied => ("200 OK", "Sign-in was declined. You can close this tab and return to Lumina."),
                    Callback::Code(_) => ("200 OK", "Return to Lumina to finish connecting your account. You can close this tab."),
                };
                let _ = write!(stream, "HTTP/1.1 {status}\r\nContent-Type: text/plain; charset=utf-8\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{body}", body.len());
                match reply {
                    Callback::Code(code) => return Ok(code),
                    Callback::Denied => {
                        return Err("You declined the GGG authorization request.".into())
                    }
                    Callback::Invalid => continue,
                }
            }
            Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                thread::sleep(Duration::from_millis(20))
            }
            Err(_) => return Err("Windows could not receive the sign-in response.".into()),
        }
    }
    Err(if generation.load(Ordering::Acquire) != ticket {
        "Sign-in cancelled."
    } else {
        "Sign-in timed out. Try connecting again."
    }
    .into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn uses_the_rfc_pkce_challenge_and_exact_loopback_redirect() {
        let url = authorize(
            "lumina",
            &redirect(17691),
            "account:profile",
            "state",
            "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk",
        );
        let query = url
            .query_pairs()
            .collect::<std::collections::HashMap<_, _>>();
        assert_eq!(
            query["code_challenge"],
            "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
        );
        assert_eq!(query["redirect_uri"], "http://127.0.0.1:17691/callback");
        assert!(!query.contains_key("client_secret"));
    }

    #[test]
    fn rejects_wrong_state_ambiguous_parameters_and_unrelated_requests() {
        assert_eq!(
            callback("GET /callback?code=A%2BB&state=right HTTP/1.1", "right"),
            Callback::Code("A+B".into())
        );
        assert_eq!(
            callback(
                "GET /callback?error=access_denied&state=right HTTP/1.1",
                "right"
            ),
            Callback::Denied
        );
        for query in [
            "/favicon.ico",
            "/callback?code=A&state=wrong",
            "/callback?state=right&state=right&code=A",
            "/callback?code=A&error=no&state=right",
        ] {
            assert_eq!(
                callback(&format!("GET {query} HTTP/1.1"), "right"),
                Callback::Invalid
            );
        }
    }

    #[test]
    fn loopback_waits_for_the_matching_request_and_does_not_echo_the_code() {
        let listener = TcpListener::bind((std::net::Ipv4Addr::LOCALHOST, 0)).unwrap();
        let addr = listener.local_addr().unwrap();
        let worker = thread::spawn(move || wait(listener, "expected", &AtomicU64::new(1), 1));
        let send = |target: &str| {
            let mut stream = TcpStream::connect(addr).unwrap();
            stream
                .set_read_timeout(Some(Duration::from_secs(2)))
                .unwrap();
            write!(stream, "GET {target} HTTP/1.1\r\nHost: localhost\r\n\r\n").unwrap();
            let mut response = String::new();
            stream.read_to_string(&mut response).unwrap();
            response
        };
        assert!(send("/callback?state=wrong&code=fixture-code").contains("400 Bad Request"));
        let response = send("/callback?state=expected&code=fixture-code");
        assert!(response.contains("200 OK"));
        assert!(!response.contains("fixture-code"));
        assert_eq!(worker.join().unwrap().unwrap(), "fixture-code");
    }

    #[test]
    fn cancelling_wait_releases_loopback_listener_quickly() {
        let listener = TcpListener::bind((std::net::Ipv4Addr::LOCALHOST, 0)).unwrap();
        let addr = listener.local_addr().unwrap();
        let generation = std::sync::Arc::new(AtomicU64::new(1));
        let worker_gen = generation.clone();
        let worker = thread::spawn(move || wait(listener, "expected", &worker_gen, 1));
        let started = Instant::now();
        generation.store(2, Ordering::Release);
        assert_eq!(worker.join().unwrap().unwrap_err(), "Sign-in cancelled.");
        assert!(started.elapsed() < Duration::from_millis(250));
        assert!(TcpListener::bind(addr).is_ok());
    }
}
