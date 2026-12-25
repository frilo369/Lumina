use crate::{account_oauth as oauth, exchange};
use reqwest::{Client, Response, StatusCode, Url};
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::VecDeque,
    net::{Ipv4Addr, TcpListener},
    sync::{
        atomic::{AtomicU64, Ordering},
        Arc,
    },
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use tauri::{
    async_runtime::{spawn_blocking, Mutex},
    Manager, Webview,
};
use tauri_plugin_opener::OpenerExt;

const PROFILE: &str = "account:profile";
const CHARACTERS: &str = "account:characters";
const LEAGUES: &str = "account:leagues";
const FILTERS: &str = "account:item_filter";
const API: &str = "https://api.pathofexile.com/";
const TOKEN: &str = "https://www.pathofexile.com/oauth/token";
const SNAPSHOT_TTL: Duration = Duration::from_secs(30);

#[derive(Default)]
pub struct AccountState {
    generation: Arc<AtomicU64>,
    connection: Mutex<Connection>,
}

#[derive(Default)]
struct Connection {
    pending: bool,
    session: Option<Session>,
    blocked: Option<Instant>,
}

struct Session {
    client: Client,
    token: String,
    scopes: Vec<String>,
    expires: Instant,
    snapshots: VecDeque<(Url, Instant, Snapshot)>,
}

#[derive(Deserialize)]
struct Token {
    access_token: String,
    token_type: String,
    expires_in: u64,
    scope: String,
}

#[derive(Serialize)]
pub struct Status {
    configured: bool,
    pending: bool,
    scopes: Vec<String>,
    client_id: Option<String>,
    callback_port: u16,
    redirect_uri: String,
    from_env: bool,
}

#[derive(Serialize, Deserialize)]
struct SavedOAuthConfig {
    client_id: String,
    port: u16,
}

#[derive(Clone, Serialize)]
pub struct Snapshot {
    checked_at: u64,
    pub data: Value,
}

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Section {
    Profile,
    Characters,
    Character,
    Leagues,
    Filters,
    Filter,
}

impl Section {
    fn endpoint(&self, name: Option<&str>) -> Result<(&'static str, Url), String> {
        let (scope, path) = match self {
            Self::Profile => (PROFILE, "profile"),
            Self::Characters | Self::Character => (CHARACTERS, "character/poe2"),
            Self::Leagues => (LEAGUES, "account/leagues/poe2"),
            Self::Filters | Self::Filter => (FILTERS, "item-filter"),
        };
        let mut url = Url::parse(API)
            .expect("constant URL")
            .join(path)
            .expect("constant path");
        if matches!(self, Self::Character | Self::Filter) {
            let name = name
                .filter(|name| {
                    !name.is_empty()
                        && name.len() <= 128
                        && !name.chars().any(char::is_control)
                        && !name.contains(['/', '\\'])
                        && !matches!(*name, "." | "..")
                })
                .ok_or("Choose a valid account entry.")?;
            url.path_segments_mut().expect("fixed HTTPS URL").push(name);
        }
        Ok((scope, url))
    }
}

fn guard(webview: &Webview) -> Result<(), String> {
    if webview.label() == "main" && webview.window().label() == "main" {
        Ok(())
    } else {
        Err("Open Account in the dashboard.".into())
    }
}

fn valid_client_id(client: &str) -> bool {
    !client.is_empty()
        && client.len() <= 100
        && client
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.'))
}

fn saved_config_path(app: &tauri::AppHandle) -> Option<std::path::PathBuf> {
    crate::data_dir_for_app(app)
        .ok()
        .map(|dir| dir.join("account-oauth.json"))
}

fn read_saved_config(app: &tauri::AppHandle) -> Option<(String, u16)> {
    use std::io::Read;
    let path = saved_config_path(app)?;
    let file = std::fs::File::open(path).ok()?;
    let mut raw = String::new();
    file.take(64 * 1024 + 1).read_to_string(&mut raw).ok()?;
    if raw.len() > 64 * 1024 {
        return None;
    }
    let parsed: SavedOAuthConfig = serde_json::from_str(&raw).ok()?;
    if !valid_client_id(&parsed.client_id) || parsed.port < 1024 {
        return None;
    }
    Some((parsed.client_id, parsed.port))
}

fn env_config() -> Option<(String, u16)> {
    let client = std::env::var("LUMINA_GGG_CLIENT_ID")
        .ok()
        .or_else(|| option_env!("LUMINA_GGG_CLIENT_ID").map(str::to_owned))?;
    if !valid_client_id(&client) {
        return None;
    }
    let port = std::env::var("LUMINA_GGG_CALLBACK_PORT")
        .ok()
        .or_else(|| option_env!("LUMINA_GGG_CALLBACK_PORT").map(str::to_owned));
    let port = match port {
        Some(port) => port.parse::<u16>().ok().filter(|&port| port >= 1024)?,
        None => 17691,
    };
    Some((client, port))
}

fn config(app: &tauri::AppHandle) -> (Option<(String, u16)>, bool) {
    if let Some(saved) = read_saved_config(app) {
        return (Some(saved), false);
    }
    if let Some(env) = env_config() {
        return (Some(env), true);
    }
    (None, false)
}

fn connection_status(app: &tauri::AppHandle, state: &mut Connection) -> Status {
    if state
        .session
        .as_ref()
        .is_some_and(|session| session.expires <= Instant::now())
    {
        state.session = None;
    }
    let (cfg, from_env) = config(app);
    let callback_port = cfg.as_ref().map_or(17691, |(_, port)| *port);
    let client_id = cfg.as_ref().map(|(id, _)| id.clone());
    Status {
        configured: cfg.is_some(),
        pending: state.pending,
        scopes: state
            .session
            .as_ref()
            .map(|session| session.scopes.clone())
            .unwrap_or_default(),
        client_id,
        callback_port,
        redirect_uri: oauth::redirect(callback_port),
        from_env,
    }
}

fn apply_limits(state: &mut Connection, response: &Response) {
    let headers = response.headers();
    let wait = [
        exchange::retry_after(headers, SystemTime::now()),
        exchange::rate_delay(headers),
    ]
    .into_iter()
    .flatten()
    .max()
    .or_else(|| {
        (response.status() == StatusCode::TOO_MANY_REQUESTS).then_some(Duration::from_secs(60))
    });
    if let Some(wait) = wait {
        if let Some(until) = Instant::now().checked_add(wait.max(Duration::from_secs(1))) {
            state.blocked = Some(state.blocked.map_or(until, |old| old.max(until)));
        }
    }
}

fn check_limits(state: &Connection) -> Result<(), String> {
    if let Some(wait) = state
        .blocked
        .and_then(|until| until.checked_duration_since(Instant::now()))
    {
        return Err(format!(
            "GGG requested a pause. Try again in {} seconds.",
            wait.as_secs().saturating_add(1)
        ));
    }
    Ok(())
}

async fn read_json<T: DeserializeOwned>(mut response: Response, limit: usize) -> Result<T, String> {
    if response
        .content_length()
        .is_some_and(|size| size > limit as u64)
    {
        return Err("GGG’s account response is too large.".into());
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|_| "GGG’s response was interrupted.")?
    {
        if bytes.len() + chunk.len() > limit {
            return Err("GGG’s account response is too large.".into());
        }
        bytes.extend_from_slice(&chunk);
    }
    serde_json::from_slice(&bytes)
        .map_err(|_| "GGG returned an unreadable account response.".into())
}

#[tauri::command]
pub async fn account_status(webview: Webview) -> Result<Status, String> {
    guard(&webview)?;
    let app = webview.app_handle();
    let state = app.state::<AccountState>();
    let mut connection = state.connection.lock().await;
    Ok(connection_status(app, &mut connection))
}

#[tauri::command]
pub async fn account_save_config(
    webview: Webview,
    client_id: String,
    port: Option<u16>,
) -> Result<Status, String> {
    guard(&webview)?;
    let app = webview.app_handle();
    let clean_id = client_id.trim().to_owned();
    let port = port.unwrap_or(17691);
    if port < 1024 {
        return Err("Choose a callback port between 1024 and 65535 (default 17691).".into());
    }
    let state = app.state::<AccountState>();
    let mut connection = state.connection.lock().await;
    if connection.pending || !connection_status(app, &mut connection).scopes.is_empty() {
        return Err("Disconnect or finish signing in before changing OAuth settings.".into());
    }
    let path = saved_config_path(app).ok_or("Lumina’s local data folder is unavailable.")?;
    if clean_id.is_empty() {
        if let Err(error) = std::fs::remove_file(&path) {
            if error.kind() != std::io::ErrorKind::NotFound {
                return Err("Windows could not clear Lumina’s OAuth settings.".into());
            }
        }
    } else {
        if !valid_client_id(&clean_id) {
            return Err(
                "Enter a valid GGG public OAuth client_id (letters, digits, '.', '-', '_').".into(),
            );
        }
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|_| "Could not create Lumina’s settings folder.")?;
        }
        let encoded = serde_json::to_vec(&SavedOAuthConfig {
            client_id: clean_id,
            port,
        })
        .map_err(|_| "Could not encode OAuth settings.")?;
        let tmp = path.with_extension("tmp");
        let write_result = (|| -> std::io::Result<()> {
            use std::io::Write;
            let mut file = std::fs::File::create(&tmp)?;
            file.write_all(&encoded)?;
            file.sync_all()?;
            drop(file);
            std::fs::rename(&tmp, &path)
        })();
        if write_result.is_err() {
            let _ = std::fs::remove_file(&tmp);
            return Err("Windows could not save Lumina’s OAuth settings.".into());
        }
    }
    Ok(connection_status(app, &mut connection))
}

#[tauri::command]
pub async fn account_disconnect(webview: Webview) -> Result<(), String> {
    guard(&webview)?;
    let state = webview.app_handle().state::<AccountState>();
    state.generation.fetch_add(1, Ordering::AcqRel);
    let mut connection = state.connection.lock().await;
    connection.pending = false;
    connection.session = None;
    Ok(())
}

#[tauri::command]
pub async fn account_connect(webview: Webview, filters: bool) -> Result<Status, String> {
    guard(&webview)?;
    let app = webview.app_handle();
    let state = app.state::<AccountState>();
    let mut connection = state.connection.lock().await;
    let (id, port) = config(app)
        .0
        .ok_or("Enter your registered GGG public OAuth Client ID first.")?;
    check_limits(&connection)?;
    if connection.pending || !connection_status(app, &mut connection).scopes.is_empty() {
        return Err("Disconnect the current account or finish signing in first.".into());
    }
    let listener = spawn_blocking(move || {
        let deadline = std::time::Instant::now() + Duration::from_millis(250);
        loop {
            match TcpListener::bind((Ipv4Addr::LOCALHOST, port)) {
                Ok(listener) => break Ok(listener),
                Err(error)
                    if error.kind() == std::io::ErrorKind::AddrInUse
                        && std::time::Instant::now() < deadline =>
                {
                    std::thread::sleep(Duration::from_millis(20));
                }
                Err(_) => {
                    break Err(
                        "The registered sign-in port is in use. Close the other application or try again."
                            .to_string(),
                    );
                }
            }
        }
    })
    .await
    .map_err(|_| "Could not start the sign-in listener.")??;
    let verifier = oauth::random_key()?;
    let challenge_state = oauth::random_key()?;
    let uri = oauth::redirect(port);
    let mut scopes = vec![PROFILE, CHARACTERS, LEAGUES];
    if filters {
        scopes.push(FILTERS);
    }
    let requested = scopes.join(" ");
    let url = oauth::authorize(&id, &uri, &requested, &challenge_state, &verifier);
    let client = Client::builder()
        .user_agent(format!(
            "OAuth {id}/{} (contact: https://github.com/frilo369)",
            env!("CARGO_PKG_VERSION")
        ))
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(12))
        .build()
        .map_err(|_| "Could not start the GGG connection.")?;
    app.opener()
        .open_url(url.as_str(), None::<&str>)
        .map_err(|_| "Windows could not open the GGG sign-in page.")?;
    let ticket = state.generation.fetch_add(1, Ordering::AcqRel) + 1;
    connection.pending = true;
    drop(connection);
    let generation = state.generation.clone();
    let result: Result<Session, String> = async {
        let code =
            spawn_blocking(move || oauth::wait(listener, &challenge_state, &generation, ticket))
                .await
                .map_err(|_| "The sign-in listener stopped early.")??;
        if state.generation.load(Ordering::Acquire) != ticket {
            return Err("Sign-in cancelled.".into());
        }
        let response = client
            .post(TOKEN)
            .form(&[
                ("client_id", id.as_str()),
                ("grant_type", "authorization_code"),
                ("code", code.as_str()),
                ("redirect_uri", uri.as_str()),
                ("scope", requested.as_str()),
                ("code_verifier", verifier.as_str()),
            ])
            .send()
            .await
            .map_err(|_| "Could not complete authorization with GGG.")?;
        apply_limits(&mut *state.connection.lock().await, &response);
        if !response.status().is_success() {
            return Err(
                "GGG could not authorize Lumina. Check the registered public client and try again."
                    .into(),
            );
        }
        let token = read_json::<Token>(response, 32 * 1024).await?;
        let granted: Vec<String> = scopes
            .into_iter()
            .filter(|scope| token.scope.split_whitespace().any(|value| value == *scope))
            .map(str::to_owned)
            .collect();
        if token.access_token.is_empty()
            || token.expires_in == 0
            || !token.token_type.eq_ignore_ascii_case("bearer")
            || granted.is_empty()
        {
            return Err("GGG did not grant usable account access.".into());
        }
        Ok(Session {
            client,
            token: token.access_token,
            scopes: granted,
            expires: Instant::now() + Duration::from_secs(token.expires_in.min(36_000)),
            snapshots: VecDeque::new(),
        })
    }
    .await;
    let mut connection = state.connection.lock().await;
    if state.generation.load(Ordering::Acquire) != ticket {
        return Err("Sign-in cancelled.".into());
    }
    connection.pending = false;
    connection.session = Some(result?);
    Ok(connection_status(app, &mut connection))
}

pub fn stop(app: &tauri::AppHandle) {
    app.state::<AccountState>()
        .generation
        .fetch_add(1, Ordering::AcqRel);
}

fn account_payload(section: &Section, mut payload: Value) -> Result<Value, String> {
    let key = match section {
        Section::Profile => {
            let profile = payload
                .as_object_mut()
                .filter(|profile| profile.get("name").is_some_and(Value::is_string))
                .ok_or("GGG’s profile response is missing the account name.")?;
            profile.retain(|key, _| matches!(key.as_str(), "name" | "locale"));
            return Ok(payload);
        }
        Section::Characters => "characters",
        Section::Character => "character",
        Section::Leagues => "leagues",
        Section::Filters => "filters",
        Section::Filter => "filter",
    };
    let mut data = payload
        .get_mut(key)
        .map(Value::take)
        .ok_or("GGG’s account response is missing the requested data.")?;
    match section {
        Section::Characters | Section::Leagues | Section::Filters => {
            let rows = data
                .as_array_mut()
                .ok_or("GGG’s account list has an unexpected format.")?;
            if matches!(section, Section::Filters) {
                rows.retain(|row| row["realm"] == "poe2");
            }
            rows.truncate(500);
        }
        Section::Character if data.is_null() => {
            return Err("GGG could not find that character.".into())
        }
        Section::Filter if data["realm"] != "poe2" => {
            return Err("This filter belongs to a different Path of Exile realm.".into())
        }
        _ => {}
    }
    Ok(json!({ key: data }))
}

#[tauri::command]
pub async fn account_read(
    webview: Webview,
    section: Section,
    name: Option<String>,
    refresh: bool,
) -> Result<Snapshot, String> {
    guard(&webview)?;
    let app = webview.app_handle();
    let (scope, url) = section.endpoint(name.as_deref())?;
    let state = app.state::<AccountState>();
    let ticket = state.generation.load(Ordering::Acquire);
    let (client, token) = {
        let mut connection = state.connection.lock().await;
        connection_status(app, &mut connection);
        let session = connection
            .session
            .as_ref()
            .ok_or("Connect your GGG account to load this information.")?;
        if !session.scopes.iter().any(|granted| granted == scope) {
            return Err("GGG did not grant access to this account section.".into());
        }
        if let Some((_, stored, value)) = session.snapshots.iter().find(|(path, _, _)| path == &url)
        {
            if !refresh || stored.elapsed() < SNAPSHOT_TTL {
                return Ok(value.clone());
            }
        }
        check_limits(&connection)?;
        (session.client.clone(), session.token.clone())
    };
    let response = client
        .get(url.clone())
        .bearer_auth(&token)
        .send()
        .await
        .map_err(|_| "Could not reach the GGG account API.")?;
    {
        let mut connection = state.connection.lock().await;
        apply_limits(&mut connection, &response);
        if response.status() == StatusCode::UNAUTHORIZED {
            if state.generation.load(Ordering::Acquire) == ticket {
                connection.session = None;
            }
            return Err("GGG account access expired or was revoked. Connect again.".into());
        }
        if response.status() == StatusCode::TOO_MANY_REQUESTS {
            check_limits(&connection)?;
        }
    }
    if !response.status().is_success() {
        return Err(format!(
            "GGG could not load this account section (HTTP {}).",
            response.status().as_u16()
        ));
    }
    let value = read_json::<Value>(response, 2 * 1024 * 1024).await?;
    let snapshot = Snapshot {
        checked_at: SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as u64,
        data: account_payload(&section, value)?,
    };
    let mut connection = state.connection.lock().await;
    if state.generation.load(Ordering::Acquire) != ticket {
        return Err("The account was disconnected.".into());
    }
    let session = connection
        .session
        .as_mut()
        .ok_or("The account was disconnected.")?;
    session.snapshots.retain(|(path, _, _)| path != &url);
    if session.snapshots.len() >= 8 {
        session.snapshots.pop_front();
    }
    session
        .snapshots
        .push_back((url, Instant::now(), snapshot.clone()));
    Ok(snapshot)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn targets_only_documented_poe2_account_routes() {
        assert_eq!(
            Section::Characters.endpoint(None).unwrap().1.as_str(),
            "https://api.pathofexile.com/character/poe2"
        );
        assert_eq!(
            Section::Character
                .endpoint(Some("Exile 2"))
                .unwrap()
                .1
                .as_str(),
            "https://api.pathofexile.com/character/poe2/Exile%202"
        );
        assert_eq!(
            Section::Leagues.endpoint(None).unwrap().1.as_str(),
            "https://api.pathofexile.com/account/leagues/poe2"
        );
        assert!(Section::Character.endpoint(Some("../stash")).is_err());
    }

    #[test]
    fn limits_filter_views_to_the_poe2_realm() {
        let value = json!({"filters":[{"realm":"pc"},{"realm":"poe2","filter_name":"My filter"}]});
        assert_eq!(
            account_payload(&Section::Filters, value).unwrap(),
            json!({"filters":[{"realm":"poe2","filter_name":"My filter"}]})
        );
        assert!(account_payload(&Section::Filter, json!({"filter":{"realm":"pc"}})).is_err());
        assert!(account_payload(&Section::Character, json!({"character":null})).is_err());
    }
}
