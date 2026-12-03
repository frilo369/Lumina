use reqwest::{header, Client, StatusCode, Url};
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use std::{
    collections::{HashMap, HashSet},
    fs,
    io::Read,
    path::{Path, PathBuf},
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tauri::{
    async_runtime::{spawn_blocking, Mutex},
    Manager, State, WebviewWindow,
};

const MAX_BODY: usize = 8 * 1024 * 1024;
const CATEGORIES: &[&str] = &[
    "Currency",
    "Fragments",
    "Abyss",
    "UncutGems",
    "LineageSupportGems",
    "Essences",
    "SoulCores",
    "Idols",
    "Runes",
    "Ritual",
    "Expedition",
    "Delirium",
    "Breach",
    "Verisium",
    "UniqueWeapons",
    "UniqueArmours",
    "UniqueAccessories",
    "UniqueFlasks",
    "UniqueCharms",
    "UniqueJewels",
    "UniqueSanctumRelics",
    "UniqueTablets",
    "PrecursorTablets",
];

#[derive(Default)]
pub struct MarketProvider(Mutex<Session>);

#[derive(Default)]
struct Session {
    client: Option<Client>,
    resume: HashMap<String, u64>,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct League {
    id: String,
    name: String,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct Snapshot {
    league: String,
    category: String,
    primary: String,
    primary_name: String,
    observed_at: u64,
    valid_until: u64,
    quotes: Vec<Quote>,
    #[serde(skip_serializing_if = "Option::is_none")]
    warning: Option<String>,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct Quote {
    id: String,
    name: String,
    base: Option<String>,
    corrupted: Option<bool>,
    variant: Option<String>,
    price: f64,
    volume: Option<f64>,
    listings: Option<u32>,
    trend: Vec<Option<f64>>,
    trend_pair: Option<String>,
}

#[derive(Deserialize)]
struct RawOverview {
    core: RawCore,
    lines: Vec<serde_json::Value>,
    #[serde(default)]
    items: Vec<ItemName>,
}

#[derive(Deserialize)]
struct RawCore {
    primary: String,
    #[serde(default)]
    items: Vec<ItemName>,
    #[serde(default)]
    rates: HashMap<String, f64>,
}

#[derive(Deserialize)]
struct ItemName {
    id: String,
    name: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawQuote {
    id: serde_json::Value,
    item_id: Option<String>,
    details_id: Option<String>,
    name: Option<String>,
    base_type: Option<String>,
    corrupted: Option<bool>,
    variant: Option<String>,
    primary_value: f64,
    volume_primary_value: Option<f64>,
    max_volume_currency: Option<String>,
    listing_count: Option<u32>,
    #[serde(alias = "sparkLine")]
    sparkline: Option<Trend>,
}

#[derive(Deserialize)]
struct Trend {
    #[serde(default)]
    data: Vec<Option<f64>>,
}

#[derive(Serialize, Deserialize)]
struct Saved {
    origin: String,
    etag: Option<String>,
    snapshot: Snapshot,
}

#[derive(Serialize, Deserialize)]
struct LeagueCache {
    origin: String,
    expires: u64,
    rows: Vec<League>,
}

fn milliseconds() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

fn origin(value: &str) -> Result<Url, String> {
    if value.trim().len() > 253 {
        return Err("The proxy address is too long.".into());
    }
    let url = Url::parse(value.trim()).map_err(|_| "Enter a valid economy proxy URL.")?;
    let loopback = matches!(url.host_str(), Some("127.0.0.1" | "[::1]" | "localhost"));
    if url.host().is_none()
        || !(url.scheme() == "https" || url.scheme() == "http" && loopback)
        || !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
        || url.path() != "/"
        || matches!(url.host_str(), Some("poe.ninja" | "www.poe.ninja"))
    {
        return Err("Use your own HTTPS proxy origin or a local loopback test proxy.".into());
    }
    Ok(url)
}

fn normalize(
    data: RawOverview,
    league: String,
    category: String,
    observed_at: u64,
    valid_until: u64,
) -> Result<Snapshot, String> {
    if data.core.primary.is_empty() || data.core.primary.len() > 80 || data.lines.len() > 18000 {
        return Err("The economy response has an unsupported format.".into());
    }
    let stash = category.starts_with("Unique") || category == "PrecursorTablets";
    let names = data
        .core
        .items
        .iter()
        .chain(&data.items)
        .map(|item| (item.id.as_str(), item.name.as_str()))
        .collect::<HashMap<_, _>>();
    let primary = data.core.primary;
    let primary_name = names
        .get(primary.as_str())
        .copied()
        .unwrap_or(&primary)
        .to_owned();
    let mut quotes = Vec::new();
    let mut ids = HashSet::new();
    for raw in data
        .lines
        .into_iter()
        .filter_map(|row| serde_json::from_value::<RawQuote>(row).ok())
    {
        let id = if let Some(number) = raw.id.as_u64().filter(|_| stash) {
            number.to_string()
        } else {
            raw.id.as_str().unwrap_or_default().to_owned()
        };
        let name = raw
            .name
            .or_else(|| names.get(id.as_str()).map(|name| (*name).to_owned()));
        let Some(name) = name.filter(|name| !name.trim().is_empty() && name.len() <= 200) else {
            continue;
        };
        if id.is_empty()
            || id.len() > 160
            || !raw.primary_value.is_finite()
            || raw.primary_value <= 0.0
            || !ids.insert(id.clone())
        {
            continue;
        }
        let id = if stash {
            format!(
                "{}:{}",
                raw.details_id.or(raw.item_id).unwrap_or_default(),
                id
            )
        } else {
            id
        };
        quotes.push(Quote {
            id,
            name,
            base: raw.base_type,
            variant: raw.variant,
            corrupted: raw.corrupted,
            price: raw.primary_value,
            volume: raw
                .volume_primary_value
                .filter(|v| v.is_finite() && *v > 0.0),
            listings: raw.listing_count,
            trend: raw
                .sparkline
                .map(|trend| trend.data.into_iter().take(60).collect())
                .unwrap_or_default(),
            trend_pair: raw.max_volume_currency.map(|id| {
                names
                    .get(id.as_str())
                    .map(|name| (*name).to_owned())
                    .unwrap_or(id)
            }),
        });
    }
    if quotes.is_empty() {
        return Err("The provider has no supported prices for this category.".into());
    }
    if !stash {
        for (id, units) in data.core.rates.into_iter().chain([(primary.clone(), 1.0)]) {
            if let Some(name) = names.get(id.as_str()) {
                if units.is_finite() && units > 0.0 && !quotes.iter().any(|q| q.id == id) {
                    quotes.push(Quote {
                        id,
                        name: (*name).to_owned(),
                        base: None,
                        corrupted: None,
                        variant: None,
                        price: 1.0 / units,
                        volume: None,
                        listings: None,
                        trend: Vec::new(),
                        trend_pair: None,
                    });
                }
            }
        }
    }
    quotes.sort_by(|a, b| a.name.cmp(&b.name).then_with(|| a.id.cmp(&b.id)));
    Ok(Snapshot {
        league,
        category,
        primary,
        primary_name,
        observed_at,
        valid_until,
        quotes,
        warning: None,
    })
}

fn folder(window: &WebviewWindow) -> Result<PathBuf, String> {
    window
        .path()
        .app_local_data_dir()
        .map(|dir| dir.join("economy-v1"))
        .map_err(|_| "Lumina’s economy cache is unavailable.".into())
}

fn file(folder: &Path, league: &str, category: &str) -> Result<PathBuf, String> {
    if league.is_empty() || league.len() > 80 || !CATEGORIES.contains(&category) {
        return Err("Choose a supported PoE2 league and category.".into());
    }
    let key = league
        .as_bytes()
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect::<String>();
    Ok(folder.join(format!("{key}-{category}.json")))
}

async fn load<T: DeserializeOwned + Send + 'static>(path: PathBuf) -> Option<T> {
    spawn_blocking(move || {
        let file = fs::File::open(path).ok()?;
        serde_json::from_reader(file.take(MAX_BODY as u64 + 1)).ok()
    })
    .await
    .ok()
    .flatten()
}

async fn save<T: Serialize + Send + 'static>(path: PathBuf, value: T) -> Result<(), String> {
    spawn_blocking(move || {
        use std::io::Write;
        fs::create_dir_all(path.parent().unwrap_or(Path::new(".")))
            .map_err(|_| "Could not create the economy cache.")?;
        let bytes =
            serde_json::to_vec(&value).map_err(|_| "Could not encode the economy cache.")?;
        if bytes.len() > MAX_BODY {
            return Err("The economy cache exceeds its size limit.");
        }
        let temp = path.with_extension("tmp");
        let result = (|| {
            let mut file = fs::File::create(&temp)?;
            file.write_all(&bytes)?;
            file.sync_all()?;
            drop(file);
            fs::rename(&temp, &path)
        })();
        if result.is_err() {
            let _ = fs::remove_file(temp);
        }
        result.map_err(|_| "Could not save the economy cache.")
    })
    .await
    .map_err(|_| "Economy cache write was interrupted.".to_owned())?
    .map_err(str::to_owned)
}

impl Session {
    async fn request(&mut self, url: Url, etag: Option<&str>) -> Result<reqwest::Response, String> {
        let key = url.origin().ascii_serialization();
        let now = milliseconds();
        self.resume.retain(|_, until| *until > now);
        if self.resume.contains_key(&key) {
            return Err("Economy proxy is cooling down. Try again later.".into());
        }
        if self.client.is_none() {
            self.client = Some(
                Client::builder()
                    .user_agent(concat!(
                        "Lumina/",
                        env!("CARGO_PKG_VERSION"),
                        " (https://github.com/frilo369)"
                    ))
                    .redirect(reqwest::redirect::Policy::none())
                    .timeout(Duration::from_secs(16))
                    .build()
                    .map_err(|_| "Could not start the economy connection.")?,
            );
        }
        let mut request = self
            .client
            .as_ref()
            .unwrap()
            .get(url)
            .header(header::ACCEPT, "application/json");
        if let Some(etag) = etag {
            request = request.header(header::IF_NONE_MATCH, etag);
        }
        let response = request
            .send()
            .await
            .map_err(|_| "Could not reach the economy proxy.")?;
        if response.status() == StatusCode::TOO_MANY_REQUESTS
            || response.status() == StatusCode::SERVICE_UNAVAILABLE
        {
            let delay = response
                .headers()
                .get(header::RETRY_AFTER)
                .and_then(|value| value.to_str().ok())
                .and_then(|value| {
                    value.parse::<u64>().ok().or_else(|| {
                        httpdate::parse_http_date(value)
                            .ok()
                            .and_then(|time| time.duration_since(SystemTime::now()).ok())
                            .map(|duration| duration.as_secs())
                    })
                })
                .unwrap_or(300)
                .clamp(30, 86400);
            self.resume.insert(key, now + delay * 1000);
            return Err("Economy proxy is cooling down. Try again later.".into());
        }
        if !response.status().is_success() && response.status() != StatusCode::NOT_MODIFIED {
            return Err(format!(
                "The economy proxy returned HTTP {}.",
                response.status().as_u16()
            ));
        }
        Ok(response)
    }
}

async fn parse<T: DeserializeOwned + Send + 'static>(
    mut response: reqwest::Response,
) -> Result<T, String> {
    let mut data = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|_| "The economy response was interrupted.")?
    {
        if data.len() + chunk.len() > MAX_BODY {
            return Err("The economy response exceeds its size limit.".into());
        }
        data.extend_from_slice(&chunk);
    }
    spawn_blocking(move || serde_json::from_slice(&data).map_err(|_| "Invalid economy response."))
        .await
        .map_err(|_| "Economy decode was interrupted.".to_owned())?
        .map_err(str::to_owned)
}

fn cache_deadline(response: &reqwest::Response, now: u64) -> u64 {
    let seconds = response
        .headers()
        .get(header::CACHE_CONTROL)
        .and_then(|header| header.to_str().ok())
        .and_then(|value| {
            value
                .split(',')
                .find_map(|part| part.trim().strip_prefix("max-age=")?.parse::<u64>().ok())
        })
        .unwrap_or(0)
        .min(3600);
    now + seconds * 1000
}

fn proxy_reports_stale(headers: &header::HeaderMap) -> bool {
    headers
        .get("x-lumina-stale")
        .is_some_and(|value| value == "1")
}

#[tauri::command]
pub async fn market_leagues(
    window: WebviewWindow,
    provider: State<'_, MarketProvider>,
    proxy: String,
) -> Result<Vec<League>, String> {
    if window.label() != "main" {
        return Err("Open Exchange to refresh economy data.".into());
    }
    let url = origin(&proxy)?;
    let path = folder(&window)?.join("leagues.json");
    let mut session = provider.0.lock().await;
    let previous = load::<LeagueCache>(path.clone())
        .await
        .filter(|cached| cached.origin == url.as_str());
    if let Some(old) = previous.as_ref().filter(|old| old.expires > milliseconds()) {
        return Ok(old.rows.clone());
    }
    let response = match session
        .request(url.join("v1/leagues").expect("validated proxy"), None)
        .await
    {
        Ok(response) => response,
        Err(error) => return previous.map(|old| old.rows).ok_or(error),
    };
    let expires = cache_deadline(&response, milliseconds());
    let rows = parse::<Vec<League>>(response).await?;
    let mut ids = HashSet::new();
    let rows: Vec<_> = rows
        .into_iter()
        .filter(|row| {
            !row.id.is_empty()
                && row.id.len() <= 80
                && !row.name.is_empty()
                && row.name.len() <= 100
                && ids.insert(row.id.clone())
        })
        .take(50)
        .collect();
    if rows.is_empty() {
        return Err("No PoE2 economy leagues are available.".into());
    }
    if expires > milliseconds() {
        let _ = save(
            path,
            LeagueCache {
                origin: url.to_string(),
                expires,
                rows: rows.clone(),
            },
        )
        .await;
    }
    Ok(rows)
}

#[tauri::command]
pub async fn market_snapshot(
    window: WebviewWindow,
    provider: State<'_, MarketProvider>,
    proxy: String,
    league: String,
    category: String,
    online: bool,
) -> Result<Option<Snapshot>, String> {
    let url = origin(&proxy)?;
    let path = file(&folder(&window)?, &league, &category)?;
    if !online {
        return Ok(load::<Saved>(path)
            .await
            .filter(|row| row.origin == url.as_str())
            .map(|row| row.snapshot));
    }
    if window.label() != "main" {
        return Err("Open Exchange to refresh economy data.".into());
    }
    let mut session = provider.0.lock().await;
    let old = load::<Saved>(path.clone())
        .await
        .filter(|row| row.origin == url.as_str());
    let now = milliseconds();
    if let Some(value) = old
        .as_ref()
        .filter(|cached| cached.snapshot.valid_until > now && cached.snapshot.warning.is_none())
    {
        return Ok(Some(value.snapshot.clone()));
    }
    let mut endpoint = url.join("v1/prices").expect("validated proxy");
    endpoint
        .query_pairs_mut()
        .append_pair("league", &league)
        .append_pair("category", &category);
    let response = match session
        .request(endpoint, old.as_ref().and_then(|row| row.etag.as_deref()))
        .await
    {
        Ok(response) => response,
        Err(warning) => {
            return old
                .map(|mut row| {
                    row.snapshot.warning = Some(warning.clone());
                    Some(row.snapshot)
                })
                .ok_or(warning)
        }
    };
    let expires = cache_deadline(&response, now);
    let upstream_stale = proxy_reports_stale(response.headers());
    let observed = response
        .headers()
        .get("x-lumina-observed")
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.parse::<u64>().ok())
        .filter(|time| *time > 0 && *time <= now + 300000)
        .unwrap_or(now);
    let etag = response
        .headers()
        .get(header::ETAG)
        .and_then(|value| value.to_str().ok())
        .filter(|value| value.len() <= 300)
        .map(str::to_owned);
    let mut snapshot = if response.status() == StatusCode::NOT_MODIFIED {
        let mut result = old
            .ok_or("The proxy returned no usable snapshot.")?
            .snapshot;
        result.valid_until = expires;
        result
    } else {
        match parse(response)
            .await
            .and_then(|data| normalize(data, league, category, observed, expires))
        {
            Ok(snapshot) => snapshot,
            Err(warning) => {
                return old
                    .map(|mut row| {
                        row.snapshot.warning = Some(warning.clone());
                        Some(row.snapshot)
                    })
                    .ok_or(warning)
            }
        }
    };
    snapshot.warning =
        upstream_stale.then(|| "The proxy is serving its last saved snapshot.".into());
    if expires > now && !upstream_stale {
        if let Err(warning) = save(
            path,
            Saved {
                origin: url.to_string(),
                etag,
                snapshot: snapshot.clone(),
            },
        )
        .await
        {
            snapshot.warning = Some(warning);
        }
    }
    Ok(Some(snapshot))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn explicit_fresh_header_allows_the_desktop_cache() {
        let mut headers = header::HeaderMap::new();
        assert!(!proxy_reports_stale(&headers));
        headers.insert("x-lumina-stale", header::HeaderValue::from_static("0"));
        assert!(!proxy_reports_stale(&headers));
        headers.insert("x-lumina-stale", header::HeaderValue::from_static("1"));
        assert!(proxy_reports_stale(&headers));
    }

    #[test]
    fn exchange_primary_and_pair_change_are_preserved() {
        let response = serde_json::from_str(r#"{"core":{"primary":"divine","items":[{"id":"divine","name":"Divine Orb"}],"rates":{"chaos":12.5}},"lines":[{"id":"chaos","primaryValue":0.08,"name":"Chaos Orb","maxVolumeCurrency":"divine","sparkline":{"data":[0,null,6]}}]}"#).unwrap();
        let snap = normalize(response, "League".into(), "Currency".into(), 100, 200).unwrap();
        assert_eq!(snap.primary_name, "Divine Orb");
        assert_eq!(snap.quotes[1].price, 1.0);
        assert_eq!(snap.quotes[0].trend_pair.as_deref(), Some("Divine Orb"));
        assert_eq!(snap.quotes[0].trend, [Some(0.0), None, Some(6.0)]);
        assert!(origin("https://poe.ninja").is_err());
        assert!(origin("http://192.168.1.2:4388").is_err());
        assert!(origin("http://127.0.0.1:4388").is_ok());
    }
}
