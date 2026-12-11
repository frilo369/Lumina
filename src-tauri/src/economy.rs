use reqwest::{header, Client, StatusCode, Url};
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::{BTreeMap, BTreeSet, HashMap, HashSet, VecDeque},
    fs,
    io::Read,
    path::{Path, PathBuf},
    sync::{Arc, Mutex as SyncMutex},
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tauri::{
    async_runtime::{spawn_blocking, Mutex},
    State, WebviewWindow,
};

const MAX_BODY: usize = 8 * 1024 * 1024;
const MAX_MEMO_FILE: u64 = 512 * 1024;
pub const DEFAULT_ECONOMY_ORIGIN: &str = "https://poe.ninja/";
const OVERLAY_CORE_CATEGORIES: &[&str] = &[
    "Currency",
    "Fragments",
    "Essences",
    "Ritual",
    "SoulCores",
    "Runes",
    "Breach",
];
const EXCHANGE_HOUR: u64 = 3600;
const EXCHANGE_HISTORY_HOURS: u32 = 6;
const EXCHANGE_MAX_CACHE_HOURS: usize = 12;
const EXCHANGE_MAX_CACHE_BYTES: u64 = 32 * 1024 * 1024;
const EXCHANGE_MAX_MARKETS_PER_HOUR: usize = 24_000;
const EXCHANGE_MAX_SAFE_VOLUME: u64 = (1 << 53) - 1;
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
pub struct MarketProvider {
    session: Mutex<Session>,
    named: Arc<SyncMutex<VecDeque<MemoizedSnapshot>>>,
}

struct MemoizedSnapshot {
    path: PathBuf,
    file: (u64, SystemTime),
    row: Arc<Saved>,
}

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
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    needs_refresh: bool,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct Quote {
    id: String,
    name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    details_id: Option<String>,
    base: Option<String>,
    corrupted: Option<bool>,
    variant: Option<String>,
    price: f64,
    volume: Option<f64>,
    listings: Option<u32>,
    trend: Vec<Option<f64>>,
    trend_pair: Option<String>,
}

#[derive(Default, Deserialize)]
struct ExchangeCacheFile {
    hours: BTreeMap<u64, Vec<ExchangeRow>>,
    fetched_at: u64,
    #[serde(default)]
    complete_hours: BTreeSet<u64>,
}

#[derive(Clone, Deserialize, Serialize)]
pub struct ExchangeRow {
    hour: u64,
    league: String,
    from: String,
    to: String,
    from_volume: u64,
    to_volume: u64,
}

#[derive(Clone, Serialize)]
pub struct CachedExchangeHistory {
    markets: Vec<ExchangeRow>,
    names: HashMap<String, String>,
    missing_hours: u32,
    observed_at: u64,
    saved: bool,
    warning: Option<String>,
}

#[derive(Clone, Serialize)]
pub struct OverlayMarketBundle {
    market: Option<CachedExchangeHistory>,
    snapshots: Vec<Snapshot>,
    league: String,
    /// Set when a refresh could not update every overlay category, so the UI never reports a partial refresh as complete.
    #[serde(skip_serializing_if = "Option::is_none")]
    warning: Option<String>,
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
    #[serde(rename = "detailsId")]
    details_id: Option<String>,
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
    #[serde(default)]
    must_revalidate: bool,
    snapshot: Snapshot,
}

#[derive(Serialize, Deserialize)]
struct LeagueCache {
    origin: String,
    expires: u64,
    #[serde(default)]
    etag: Option<String>,
    #[serde(default)]
    must_revalidate: bool,
    rows: Vec<League>,
}

fn milliseconds() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

fn is_direct_poe_ninja(url: &Url) -> bool {
    url.scheme() == "https" && matches!(url.host_str(), Some("poe.ninja" | "www.poe.ninja"))
}

fn origin(value: &str) -> Result<Url, String> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return Ok(Url::parse(DEFAULT_ECONOMY_ORIGIN).expect("default poe.ninja origin"));
    }
    if trimmed.len() > 253 {
        return Err("The economy source URL is too long.".into());
    }
    let url = Url::parse(trimmed).map_err(|_| "Enter a valid economy source URL.")?;
    let loopback = matches!(url.host_str(), Some("127.0.0.1" | "[::1]" | "localhost"));
    if url.host().is_none()
        || !(url.scheme() == "https" || url.scheme() == "http" && loopback)
        || !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
        || url.path() != "/"
    {
        return Err(
            "Use poe.ninja (default), your own HTTPS proxy origin, or a local loopback test proxy."
                .into(),
        );
    }
    if is_direct_poe_ninja(&url) {
        return Ok(Url::parse(DEFAULT_ECONOMY_ORIGIN).expect("default poe.ninja origin"));
    }
    Ok(url)
}

fn leagues_endpoint(url: &Url) -> Url {
    if is_direct_poe_ninja(url) {
        Url::parse("https://poe.ninja/poe2/api/economy/leagues").expect("poe.ninja leagues URL")
    } else {
        url.join("v1/leagues").expect("validated proxy")
    }
}

fn prices_endpoint(url: &Url, league: &str, category: &str) -> Url {
    if is_direct_poe_ninja(url) {
        let stash = category.starts_with("Unique") || category == "PrecursorTablets";
        let path = if stash {
            "https://poe.ninja/poe2/api/economy/stash/current/item/overview"
        } else {
            "https://poe.ninja/poe2/api/economy/exchange/current/overview"
        };
        let mut parsed = Url::parse(path).expect("poe.ninja overview URL");
        parsed
            .query_pairs_mut()
            .append_pair("league", league)
            .append_pair("type", category);
        parsed
    } else {
        let mut parsed = url.join("v1/prices").expect("validated proxy");
        parsed
            .query_pairs_mut()
            .append_pair("league", league)
            .append_pair("category", category);
        parsed
    }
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
    let items = data
        .core
        .items
        .iter()
        .chain(&data.items)
        .map(|item| (item.id.as_str(), item))
        .collect::<HashMap<_, _>>();
    let primary = data.core.primary;
    let primary_name = items
        .get(primary.as_str())
        .map(|item| item.name.as_str())
        .unwrap_or_else(|| match primary.as_str() {
            "divine" => "Divine Orb",
            "exalted" => "Exalted Orb",
            "chaos" => "Chaos Orb",
            _ => &primary,
        })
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
            .or_else(|| items.get(id.as_str()).map(|item| item.name.clone()));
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
        let details_id = raw
            .details_id
            .as_ref()
            .or_else(|| {
                items
                    .get(id.as_str())
                    .and_then(|item| item.details_id.as_ref())
            })
            .filter(|id| id.len() <= 160)
            .cloned();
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
            details_id,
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
                items
                    .get(id.as_str())
                    .map(|item| item.name.clone())
                    .unwrap_or(id)
            }),
        });
    }
    if quotes.is_empty() {
        return Err("The provider has no supported prices for this category.".into());
    }
    if category == "Currency" {
        for (id, units) in data.core.rates.into_iter().chain([(primary.clone(), 1.0)]) {
            if let Some(item) = items.get(id.as_str()) {
                let price = 1.0 / units;
                if price.is_finite() && price > 0.0 && !quotes.iter().any(|q| q.id == id) {
                    quotes.push(Quote {
                        id,
                        name: item.name.clone(),
                        details_id: item.details_id.clone(),
                        base: None,
                        corrupted: None,
                        variant: None,
                        price,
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
        needs_refresh: false,
    })
}

fn folder(window: &WebviewWindow) -> Result<PathBuf, String> {
    crate::data_dir(window)
        .map(|dir| dir.join("economy-v1"))
        .map_err(|_| "Lumina’s economy cache is unavailable.".into())
}

fn origin_folder(folder: &Path, origin: &Url) -> PathBuf {
    folder.join(format!("{:x}", Sha256::digest(origin.as_str().as_bytes())))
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

fn load_json_sync<T: DeserializeOwned>(path: &Path) -> Option<T> {
    let file = fs::File::open(path).ok()?;
    if file.metadata().ok()?.len() > MAX_BODY as u64 {
        return None;
    }
    serde_json::from_reader(file.take(MAX_BODY as u64 + 1)).ok()
}

fn load_exchange_cache_file(path: &Path) -> ExchangeCacheFile {
    let Ok(file) = fs::File::open(path) else {
        return ExchangeCacheFile::default();
    };
    let Ok(cache) =
        serde_json::from_reader::<_, ExchangeCacheFile>(file.take(EXCHANGE_MAX_CACHE_BYTES + 1))
    else {
        return ExchangeCacheFile::default();
    };
    if cache.hours.len() > EXCHANGE_MAX_CACHE_HOURS
        || cache.complete_hours.len() > EXCHANGE_MAX_CACHE_HOURS
        || cache.hours.iter().any(|(hour, rows)| {
            hour % EXCHANGE_HOUR != 0
                || rows.len() > EXCHANGE_MAX_MARKETS_PER_HOUR
                || rows.iter().any(|row| {
                    row.hour != *hour
                        || row.from == row.to
                        || row.from.len() > 400
                        || row.to.len() > 400
                        || !(1..=EXCHANGE_MAX_SAFE_VOLUME).contains(&row.from_volume)
                        || !(1..=EXCHANGE_MAX_SAFE_VOLUME).contains(&row.to_volume)
                })
        })
    {
        return ExchangeCacheFile::default();
    }
    cache
}

fn read_cached_exchange_sync(
    data_dir: &Path,
    now_secs: u64,
    names: &HashMap<String, String>,
) -> Option<CachedExchangeHistory> {
    let upgraded = load_exchange_cache_file(&data_dir.join("exchange-v2.json"));
    let cache = if upgraded.hours.is_empty() {
        load_exchange_cache_file(&data_dir.join("exchange-v1.json"))
    } else {
        upgraded
    };
    let boundary = now_secs / EXCHANGE_HOUR * EXCHANGE_HOUR;
    let start = boundary.saturating_sub(EXCHANGE_HOUR * u64::from(EXCHANGE_HISTORY_HOURS));
    let current = cache.hours.range(start..boundary);
    let count = current.clone().count();
    let mut markets: Vec<_> = current.flat_map(|(_, rows)| rows.iter().cloned()).collect();
    if markets.is_empty() {
        markets.extend(
            cache
                .hours
                .range(..boundary)
                .rev()
                .take(EXCHANGE_HISTORY_HOURS as usize)
                .flat_map(|(_, rows)| rows.iter().cloned()),
        );
    }
    markets.retain(|row| names.contains_key(&row.from) && names.contains_key(&row.to));
    let filtered_names = markets
        .iter()
        .flat_map(|row| [&row.from, &row.to])
        .map(|key| (key.clone(), names[key].clone()))
        .collect();
    (!markets.is_empty()).then_some(CachedExchangeHistory {
        markets,
        names: filtered_names,
        missing_hours: EXCHANGE_HISTORY_HOURS - count as u32,
        observed_at: cache.fetched_at,
        saved: true,
        warning: None,
    })
}

fn first_exchange_league(history: &CachedExchangeHistory) -> Option<String> {
    let mut leagues = BTreeSet::new();
    for row in &history.markets {
        let league = row.league.trim();
        if !league.is_empty() && league.len() <= 80 {
            leagues.insert(league.to_owned());
        }
    }
    leagues
        .iter()
        .find(|league| !league.eq_ignore_ascii_case("Standard"))
        .or_else(|| leagues.iter().next())
        .cloned()
}

fn first_cached_league_sync(base_folder: &Path, url: &Url) -> Option<String> {
    let scoped = origin_folder(base_folder, url);
    if let Some(cache) = load_json_sync::<LeagueCache>(&scoped.join("leagues.json"))
        .or_else(|| load_json_sync::<LeagueCache>(&base_folder.join("leagues.json")))
        .filter(|cached| cached.origin == url.as_str())
    {
        if let Some(first) = cache
            .rows
            .into_iter()
            .find(|row| !row.id.trim().is_empty() && row.id.len() <= 80)
        {
            return Some(first.id);
        }
    }
    let mut entries = fs::read_dir(&scoped)
        .ok()?
        .filter_map(Result::ok)
        .map(|entry| entry.path())
        .filter(|path| {
            path.extension().is_some_and(|ext| ext == "json")
                && path.file_name().is_none_or(|name| name != "leagues.json")
        })
        .collect::<Vec<_>>();
    entries.sort();
    for path in entries.into_iter().take(64) {
        if let Some(row) = load_json_sync::<Saved>(&path) {
            if row.origin == url.as_str()
                && !row.snapshot.league.trim().is_empty()
                && row.snapshot.league.len() <= 80
            {
                return Some(row.snapshot.league);
            }
        }
    }
    None
}

pub(crate) fn read_cached_snapshots_sync(
    base_folder: &Path,
    url: &Url,
    league: &str,
    now_ms: u64,
) -> Vec<Snapshot> {
    if league.is_empty() || league.len() > 80 {
        return Vec::new();
    }
    let scoped = origin_folder(base_folder, url);
    let mut snapshots = Vec::new();
    for category in CATEGORIES {
        let Ok(scoped_path) = file(&scoped, league, category) else {
            continue;
        };
        let Ok(legacy_path) = file(base_folder, league, category) else {
            continue;
        };
        let Some(mut row) = load_json_sync::<Saved>(&scoped_path)
            .or_else(|| load_json_sync::<Saved>(&legacy_path))
            .filter(|saved| {
                saved.origin == url.as_str()
                    && saved.snapshot.league == league
                    && saved.snapshot.category == *category
            })
        else {
            continue;
        };
        row.snapshot.needs_refresh = row.snapshot.valid_until <= now_ms;
        snapshots.push(row.snapshot);
    }
    snapshots
}

async fn load<T: DeserializeOwned + Send + 'static>(path: PathBuf) -> Option<T> {
    spawn_blocking(move || load_json_sync(&path))
        .await
        .ok()
        .flatten()
}

fn load_named(cache: &SyncMutex<VecDeque<MemoizedSnapshot>>, path: &Path) -> Option<Arc<Saved>> {
    let file = fs::File::open(path).ok()?;
    let metadata = file.metadata().ok()?;
    let len = metadata.len();
    if len > MAX_BODY as u64 {
        return None;
    }
    let stamp = metadata.modified().ok().map(|modified| (len, modified));
    if let (Some(stamp), Ok(mut entries)) = (stamp, cache.lock()) {
        if let Some(index) = entries
            .iter()
            .position(|row| row.path == path && row.file == stamp)
        {
            let entry = entries.remove(index)?;
            let row = entry.row.clone();
            entries.push_back(entry);
            return Some(row);
        }
    }
    let row = Arc::new(serde_json::from_reader(file.take(MAX_BODY as u64 + 1)).ok()?);
    if let (Some(stamp), Ok(mut entries)) = (stamp.filter(|_| len <= MAX_MEMO_FILE), cache.lock()) {
        entries.retain(|entry| entry.path != path);
        if entries.len() >= 3 {
            entries.pop_front();
        }
        entries.push_back(MemoizedSnapshot {
            path: path.to_owned(),
            file: stamp,
            row: Arc::clone(&row),
        });
    }
    Some(row)
}

async fn saved_snapshot(
    path: &Path,
    legacy: PathBuf,
    url: &Url,
    league: &str,
    category: &str,
) -> Option<Saved> {
    let row = match load::<Saved>(path.to_owned()).await {
        Some(row) => row,
        None => load::<Saved>(legacy).await?,
    };
    (row.origin == url.as_str()
        && row.snapshot.league == league
        && row.snapshot.category == category)
        .then_some(row)
}

fn snapshot_fallback(
    old: Option<Saved>,
    warning: String,
    name: Option<&str>,
) -> Result<Option<Snapshot>, String> {
    old.map(|mut row| {
        row.snapshot.warning = Some(warning.clone());
        Some(row.snapshot.select(name))
    })
    .ok_or(warning)
}

impl Snapshot {
    fn select(mut self, name: Option<&str>) -> Self {
        if let Some(name) = name {
            let name = name.trim().to_lowercase();
            self.quotes
                .retain(|quote| quote.name.trim().to_lowercase() == name);
        }
        self
    }

    fn named(&self, name: &str) -> Self {
        let name = name.trim().to_lowercase();
        Self {
            league: self.league.clone(),
            category: self.category.clone(),
            primary: self.primary.clone(),
            primary_name: self.primary_name.clone(),
            observed_at: self.observed_at,
            valid_until: self.valid_until,
            quotes: self
                .quotes
                .iter()
                .filter(|quote| quote.name.trim().to_lowercase() == name)
                .cloned()
                .collect(),
            warning: self.warning.clone(),
            needs_refresh: self.valid_until <= milliseconds(),
        }
    }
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

struct CachePolicy {
    expires: u64,
    retain: bool,
    must_revalidate: bool,
}

fn cache_policy_with_fallback(
    headers: &header::HeaderMap,
    now: u64,
    fallback_secs: u64,
) -> CachePolicy {
    let directives = headers
        .get_all(header::CACHE_CONTROL)
        .iter()
        .filter_map(|value| value.to_str().ok())
        .flat_map(|value| value.split(','))
        .map(|part| part.trim().to_ascii_lowercase())
        .collect::<Vec<_>>();
    let no_cache = directives
        .iter()
        .any(|part| part == "no-cache" || part.starts_with("no-cache="));
    let seconds = directives
        .iter()
        .find_map(|part| {
            part.strip_prefix("max-age=")?
                .trim_matches('"')
                .parse::<u64>()
                .ok()
        })
        .unwrap_or(fallback_secs)
        .min(3600);
    let age = headers
        .get(header::AGE)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.parse::<u64>().ok())
        .unwrap_or(0);
    CachePolicy {
        expires: if no_cache {
            now
        } else {
            now + seconds.saturating_sub(age) * 1000
        },
        retain: !directives.iter().any(|part| part == "no-store"),
        must_revalidate: no_cache || directives.iter().any(|part| part == "must-revalidate"),
    }
}

#[cfg(test)]
fn cache_policy(headers: &header::HeaderMap, now: u64) -> CachePolicy {
    cache_policy_with_fallback(headers, now, 0)
}

fn response_etag(headers: &header::HeaderMap) -> Option<String> {
    headers
        .get(header::ETAG)
        .and_then(|value| value.to_str().ok())
        .filter(|value| value.len() <= 300)
        .map(str::to_owned)
}

async fn discard_cache(path: PathBuf, legacy: PathBuf) {
    let _ = spawn_blocking(move || {
        let _ = fs::remove_file(path);
        // Old-format entries share a path across origins, so only delete at the call site after verifying origin.
        if !legacy.as_os_str().is_empty() {
            let _ = fs::remove_file(legacy);
        }
    })
    .await;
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
    online: Option<bool>,
) -> Result<Vec<League>, String> {
    if window.label() != "main" {
        return Err("Open Exchange to refresh economy data.".into());
    }
    let url = origin(&proxy)?;
    let folder = folder(&window)?;
    let path = origin_folder(&folder, &url).join("leagues.json");
    let legacy = folder.join("leagues.json");
    let mut session = if online == Some(false) {
        None
    } else {
        Some(provider.session.lock().await)
    };
    let legacy_cache = load::<LeagueCache>(legacy.clone())
        .await
        .filter(|cached| cached.origin == url.as_str());
    let matching_legacy = legacy_cache.is_some();
    let previous = load::<LeagueCache>(path.clone())
        .await
        .or(legacy_cache)
        .filter(|cached| cached.origin == url.as_str());
    let Some(session) = session.as_mut() else {
        return Ok(previous.map(|old| old.rows).unwrap_or_default());
    };
    if let Some(old) = previous.as_ref().filter(|old| old.expires > milliseconds()) {
        return Ok(old.rows.clone());
    }
    let response = match session
        .request(
            leagues_endpoint(&url),
            previous.as_ref().and_then(|old| old.etag.as_deref()),
        )
        .await
    {
        Ok(response) => response,
        Err(error) => {
            return previous
                .filter(|old| !old.must_revalidate)
                .map(|old| old.rows)
                .ok_or(error)
        }
    };
    let policy = cache_policy_with_fallback(
        response.headers(),
        milliseconds(),
        if is_direct_poe_ninja(&url) { 300 } else { 0 },
    );
    let etag = response_etag(response.headers())
        .or_else(|| previous.as_ref().and_then(|old| old.etag.clone()));
    let stale = proxy_reports_stale(response.headers());
    let rows = if response.status() == StatusCode::NOT_MODIFIED {
        previous
            .ok_or("The proxy returned no usable league list.")?
            .rows
    } else {
        match parse::<Vec<League>>(response).await {
            Ok(rows) => rows,
            Err(error) => {
                return previous
                    .filter(|old| !old.must_revalidate)
                    .map(|old| old.rows)
                    .ok_or(error)
            }
        }
    };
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
    if !policy.retain {
        discard_cache(
            path,
            if matching_legacy {
                legacy
            } else {
                PathBuf::new()
            },
        )
        .await;
    } else if !stale {
        let _ = save(
            path,
            LeagueCache {
                origin: url.to_string(),
                expires: policy.expires,
                etag,
                must_revalidate: policy.must_revalidate,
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
    name: Option<String>,
) -> Result<Option<Snapshot>, String> {
    let url = origin(&proxy)?;
    let folder = folder(&window)?;
    let legacy = file(&folder, &league, &category)?;
    let path = file(&origin_folder(&folder, &url), &league, &category)?;
    let name = name.as_deref();
    if name.is_some_and(|name| name.trim().is_empty() || name.len() > 800) {
        return Err("Item quote lookups require a valid name.".into());
    }
    if !online {
        if let Some(name) = name {
            let name = name.to_owned();
            let cache = provider.named.clone();
            return spawn_blocking(move || {
                let row = load_named(&cache, &path).or_else(|| load_named(&cache, &legacy))?;
                (row.origin == url.as_str()
                    && row.snapshot.league == league
                    && row.snapshot.category == category)
                    .then(|| row.snapshot.named(&name))
            })
            .await
            .map_err(|_| "The saved quote could not be read.".to_owned());
        }
        return Ok(saved_snapshot(&path, legacy, &url, &league, &category)
            .await
            .map(|mut row| {
                row.snapshot.needs_refresh = row.snapshot.valid_until <= milliseconds();
                row.snapshot
            }));
    }
    if window.label() != "main" {
        return Err("Open Exchange to refresh economy data.".into());
    }
    let mut session = provider.session.lock().await;
    let old = saved_snapshot(&path, legacy.clone(), &url, &league, &category).await;
    let now = milliseconds();
    if let Some(value) = old
        .as_ref()
        .filter(|cached| cached.snapshot.valid_until > now && cached.snapshot.warning.is_none())
    {
        return Ok(Some(value.snapshot.clone().select(name)));
    }
    let endpoint = prices_endpoint(&url, &league, &category);
    let response = match session
        .request(endpoint, old.as_ref().and_then(|row| row.etag.as_deref()))
        .await
    {
        Ok(response) => response,
        Err(warning) => return snapshot_fallback(old, warning, name),
    };
    let policy = cache_policy_with_fallback(
        response.headers(),
        now,
        if is_direct_poe_ninja(&url) { 300 } else { 0 },
    );
    if !policy.retain {
        let matches = load::<Saved>(legacy.clone())
            .await
            .is_some_and(|row| row.origin == url.as_str());
        discard_cache(path.clone(), if matches { legacy } else { PathBuf::new() }).await;
    }
    let upstream_stale = proxy_reports_stale(response.headers());
    let observed = response
        .headers()
        .get("x-lumina-observed")
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.parse::<u64>().ok())
        .filter(|time| *time > 0 && *time <= now + 300000);
    let response_tag = response_etag(response.headers());
    let unchanged = response.status() == StatusCode::NOT_MODIFIED;
    let etag = if unchanged {
        response_tag.or_else(|| old.as_ref()?.etag.clone())
    } else {
        response_tag
    };
    let mut snapshot = if unchanged {
        let mut result = old
            .ok_or("The proxy returned no usable snapshot.")?
            .snapshot;
        result.valid_until = policy.expires;
        if let Some(observed) = observed {
            result.observed_at = observed;
        }
        result
    } else {
        match parse(response).await.and_then(|data| {
            normalize(
                data,
                league,
                category,
                observed.unwrap_or(now),
                policy.expires,
            )
        }) {
            Ok(snapshot) => snapshot,
            Err(warning) => return snapshot_fallback(old, warning, name),
        }
    };
    snapshot.warning =
        upstream_stale.then(|| "The proxy is serving its last saved snapshot.".into());
    if policy.retain && !upstream_stale {
        if let Err(warning) = save(
            path,
            Saved {
                origin: url.to_string(),
                etag,
                must_revalidate: policy.must_revalidate,
                snapshot: snapshot.clone(),
            },
        )
        .await
        {
            snapshot.warning = Some(warning);
        }
    }
    Ok(Some(snapshot.select(name)))
}

#[tauri::command]
pub async fn overlay_market_bundle(
    window: WebviewWindow,
    proxy: Option<String>,
    league: Option<String>,
) -> Result<OverlayMarketBundle, String> {
    if !matches!(window.label(), "overlay" | "main") {
        return Err("Economy cache is only available inside Lumina.".into());
    }
    let data_dir = crate::data_dir(&window)?;
    let economy_folder = data_dir.join("economy-v1");
    let proxy_url = origin(proxy.as_deref().unwrap_or("")).ok();
    let requested_league = league
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty() && value.len() <= 80)
        .map(str::to_owned);
    let now_secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();
    let now_ms = milliseconds();
    let names = crate::catalog::exchange_names(window.clone())
        .await
        .unwrap_or_default();

    spawn_blocking(move || {
        let market = if names.is_empty() {
            None
        } else {
            read_cached_exchange_sync(&data_dir, now_secs, &names)
        };
        let league = requested_league
            .or_else(|| {
                proxy_url
                    .as_ref()
                    .and_then(|url| first_cached_league_sync(&economy_folder, url))
            })
            .or_else(|| market.as_ref().and_then(first_exchange_league))
            .unwrap_or_default();
        let snapshots = match proxy_url.as_ref() {
            Some(url) if !league.is_empty() => {
                read_cached_snapshots_sync(&economy_folder, url, &league, now_ms)
            }
            _ => Vec::new(),
        };
        OverlayMarketBundle {
            market,
            snapshots,
            league,
            warning: None,
        }
    })
    .await
    .map_err(|_| "Lumina’s saved economy cache could not be read.".to_owned())
}

async fn fetch_leagues_internal(
    provider: &MarketProvider,
    folder: &Path,
    url: &Url,
) -> Result<Vec<League>, String> {
    let path = origin_folder(folder, url).join("leagues.json");
    let legacy = folder.join("leagues.json");
    let mut session = provider.session.lock().await;
    let legacy_cache = load::<LeagueCache>(legacy.clone())
        .await
        .filter(|cached| cached.origin == url.as_str());
    let previous = load::<LeagueCache>(path.clone())
        .await
        .or(legacy_cache)
        .filter(|cached| cached.origin == url.as_str());
    if let Some(old) = previous.as_ref().filter(|old| old.expires > milliseconds()) {
        return Ok(old.rows.clone());
    }
    let response = match session
        .request(
            leagues_endpoint(url),
            previous.as_ref().and_then(|old| old.etag.as_deref()),
        )
        .await
    {
        Ok(response) => response,
        Err(error) => {
            return previous
                .filter(|old| !old.must_revalidate)
                .map(|old| old.rows)
                .ok_or(error)
        }
    };
    let policy = cache_policy_with_fallback(
        response.headers(),
        milliseconds(),
        if is_direct_poe_ninja(url) { 300 } else { 0 },
    );
    let etag = response_etag(response.headers())
        .or_else(|| previous.as_ref().and_then(|old| old.etag.clone()));
    let stale = proxy_reports_stale(response.headers());
    let rows = if response.status() == StatusCode::NOT_MODIFIED {
        previous
            .ok_or("The economy source returned no usable league list.")?
            .rows
    } else {
        match parse::<Vec<League>>(response).await {
            Ok(rows) => rows,
            Err(error) => {
                return previous
                    .filter(|old| !old.must_revalidate)
                    .map(|old| old.rows)
                    .ok_or(error)
            }
        }
    };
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
    if !policy.retain {
        discard_cache(path, PathBuf::new()).await;
    } else if !stale {
        let _ = save(
            path,
            LeagueCache {
                origin: url.to_string(),
                expires: policy.expires,
                etag,
                must_revalidate: policy.must_revalidate,
                rows: rows.clone(),
            },
        )
        .await;
    }
    Ok(rows)
}

async fn fetch_category_internal(
    provider: &MarketProvider,
    folder: &Path,
    url: &Url,
    league: &str,
    category: &str,
    force: bool,
) -> Result<(), String> {
    let legacy = file(folder, league, category)?;
    let path = file(&origin_folder(folder, url), league, category)?;
    let mut session = provider.session.lock().await;
    let old = saved_snapshot(&path, legacy.clone(), url, league, category).await;
    let now = milliseconds();
    if !force
        && old.as_ref().is_some_and(|cached| {
            cached.snapshot.valid_until > now && cached.snapshot.warning.is_none()
        })
    {
        return Ok(());
    }
    let endpoint = prices_endpoint(url, league, category);
    let response = session
        .request(endpoint, old.as_ref().and_then(|row| row.etag.as_deref()))
        .await?;
    let policy = cache_policy_with_fallback(
        response.headers(),
        now,
        if is_direct_poe_ninja(url) { 300 } else { 0 },
    );
    if !policy.retain {
        let matches = load::<Saved>(legacy.clone())
            .await
            .is_some_and(|row| row.origin == url.as_str());
        discard_cache(path.clone(), if matches { legacy } else { PathBuf::new() }).await;
    }
    let upstream_stale = proxy_reports_stale(response.headers());
    let observed = response
        .headers()
        .get("x-lumina-observed")
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.parse::<u64>().ok())
        .filter(|time| *time > 0 && *time <= now + 300000);
    let response_tag = response_etag(response.headers());
    let unchanged = response.status() == StatusCode::NOT_MODIFIED;
    let etag = if unchanged {
        response_tag.or_else(|| old.as_ref()?.etag.clone())
    } else {
        response_tag
    };
    let mut snapshot = if unchanged {
        let mut result = old
            .ok_or("The economy source returned no usable snapshot.")?
            .snapshot;
        result.valid_until = policy.expires;
        if let Some(observed) = observed {
            result.observed_at = observed;
        }
        result
    } else {
        let data = parse(response).await?;
        normalize(
            data,
            league.to_owned(),
            category.to_owned(),
            observed.unwrap_or(now),
            policy.expires,
        )?
    };
    snapshot.warning =
        upstream_stale.then(|| "The economy source is serving its last saved snapshot.".into());
    if policy.retain && !upstream_stale {
        let _ = save(
            path,
            Saved {
                origin: url.to_string(),
                etag,
                must_revalidate: policy.must_revalidate,
                snapshot,
            },
        )
        .await;
    }
    Ok(())
}

#[tauri::command]
pub async fn refresh_overlay_economy(
    window: WebviewWindow,
    provider: State<'_, MarketProvider>,
    proxy: Option<String>,
    league: Option<String>,
    force: Option<bool>,
) -> Result<OverlayMarketBundle, String> {
    if !matches!(window.label(), "overlay" | "main") {
        return Err("Economy refresh is only available inside Lumina.".into());
    }
    let url = origin(proxy.as_deref().unwrap_or(""))?;
    let economy_folder = folder(&window)?;
    let requested = league
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty() && value.len() <= 80)
        .map(str::to_owned);
    let active_league = match requested {
        Some(value) => value,
        None => {
            let leagues = fetch_leagues_internal(&provider, &economy_folder, &url).await?;
            leagues
                .iter()
                .find(|row| !row.id.eq_ignore_ascii_case("Standard"))
                .or_else(|| leagues.first())
                .map(|row| row.id.clone())
                .ok_or("No PoE2 economy leagues are available.")?
        }
    };
    let force_refresh = force.unwrap_or(false);
    let mut any_ok = false;
    let mut first_error = None;
    let mut failed = Vec::new();
    let mut iter = OVERLAY_CORE_CATEGORIES.iter().copied();
    while let Some(category) = iter.next() {
        match fetch_category_internal(
            &provider,
            &economy_folder,
            &url,
            &active_league,
            category,
            force_refresh,
        )
        .await
        {
            Ok(()) => any_ok = true,
            Err(error) => {
                failed.push(category);
                let abort = error.contains("Could not reach")
                    || error.contains("Could not start")
                    || error.contains("cooling down");
                if first_error.is_none() {
                    first_error = Some(error);
                }
                if abort {
                    failed.extend(iter);
                    break;
                }
            }
        }
    }
    let mut bundle =
        overlay_market_bundle(window, Some(url.to_string()), Some(active_league)).await?;
    if !any_ok && bundle.snapshots.is_empty() {
        if let Some(error) = first_error {
            return Err(error);
        }
    }
    bundle.warning = partial_refresh_warning(&failed);
    Ok(bundle)
}

fn partial_refresh_warning(failed: &[&str]) -> Option<String> {
    match failed {
        [] => None,
        [one] => Some(format!(
            "{one} prices could not be refreshed; saved prices remain."
        )),
        many => Some(format!(
            "{} could not be refreshed; saved prices remain.",
            many.join(", ")
        )),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn partial_overlay_refresh_names_failed_categories() {
        assert_eq!(partial_refresh_warning(&[]), None);
        assert_eq!(
            partial_refresh_warning(&["Essences"]).as_deref(),
            Some("Essences prices could not be refreshed; saved prices remain.")
        );
        assert_eq!(
            partial_refresh_warning(&["Essences", "Runes"]).as_deref(),
            Some("Essences, Runes could not be refreshed; saved prices remain.")
        );
    }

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
    fn cache_policy_accounts_for_upstream_age_and_mandatory_revalidation() {
        let mut headers = header::HeaderMap::new();
        headers.insert(
            header::CACHE_CONTROL,
            header::HeaderValue::from_static("private, max-age=\"600\""),
        );
        headers.insert(header::AGE, header::HeaderValue::from_static("100"));
        let cached = cache_policy(&headers, 1_000);
        assert_eq!(cached.expires, 501_000);
        assert!(cached.retain);
        headers.append(
            header::CACHE_CONTROL,
            header::HeaderValue::from_static("no-cache, must-revalidate"),
        );
        let revalidate = cache_policy(&headers, 1_000);
        assert_eq!(revalidate.expires, 1_000);
        assert!(revalidate.must_revalidate && revalidate.retain);
        headers.append(
            header::CACHE_CONTROL,
            header::HeaderValue::from_static("no-store"),
        );
        assert!(!cache_policy(&headers, 1_000).retain);
        let a = origin("http://localhost:4388").unwrap();
        let b = origin("http://localhost:4389").unwrap();
        assert_ne!(
            origin_folder(Path::new("cache"), &a),
            origin_folder(Path::new("cache"), &b)
        );
    }

    #[test]
    fn exchange_primary_and_pair_change_are_preserved() {
        let response = serde_json::from_str(r#"{"core":{"primary":"divine","items":[{"id":"divine","name":"Divine Orb"}],"rates":{"chaos":12.5}},"lines":[{"id":"chaos","primaryValue":0.08,"name":"Chaos Orb","maxVolumeCurrency":"divine","sparkline":{"data":[0,null,6]}}]}"#).unwrap();
        let snap = normalize(response, "League".into(), "Currency".into(), 100, 200).unwrap();
        assert_eq!(snap.primary_name, "Divine Orb");
        assert_eq!(snap.quotes[1].price, 1.0);
        assert_eq!(snap.quotes[0].trend_pair.as_deref(), Some("Divine Orb"));
        assert_eq!(snap.quotes[0].trend, [Some(0.0), None, Some(6.0)]);
        assert_eq!(origin("").unwrap().as_str(), DEFAULT_ECONOMY_ORIGIN);
        assert_eq!(
            origin("https://poe.ninja").unwrap().as_str(),
            DEFAULT_ECONOMY_ORIGIN
        );
        assert_eq!(
            origin("https://www.poe.ninja/").unwrap().as_str(),
            DEFAULT_ECONOMY_ORIGIN
        );
        assert!(origin("http://192.168.1.2:4388").is_err());
        assert!(origin("http://127.0.0.1:4388").is_ok());
    }

    #[test]
    fn market_categories_keep_only_their_traded_items() {
        let response = serde_json::from_value(serde_json::json!({
            "core": {
                "primary": "divine",
                "items": [{"id":"divine","name":"Divine Orb"}, {"id":"chaos","name":"Chaos Orb"}],
                "rates": {"chaos": 12.5}
            },
            "lines": [{"id":"splinter","name":"Simulacrum Splinter","primaryValue":0.02}]
        }))
        .unwrap();
        let snapshot = normalize(response, "League".into(), "Fragments".into(), 100, 200).unwrap();
        assert_eq!(snapshot.primary_name, "Divine Orb");
        assert_eq!(snapshot.quotes.len(), 1);
        assert_eq!(snapshot.quotes[0].id, "splinter");
    }

    #[test]
    fn keeps_provider_detail_slugs_without_changing_existing_quote_ids() {
        let data = serde_json::from_str(r#"{"core":{"primary":"divine"},"items":[{"id":"divine","name":"Divine Orb","detailsId":"divine-orb"},{"id":"chaos","name":"Chaos Orb","detailsId":"chaos-orb"}],"lines":[{"id":"chaos","primaryValue":0.08}]}"#).unwrap();
        let exchange = normalize(data, "League".into(), "Currency".into(), 100, 200).unwrap();
        let divine = exchange
            .quotes
            .iter()
            .find(|quote| quote.id == "divine")
            .unwrap();
        assert_eq!(divine.details_id.as_deref(), Some("divine-orb"));
        assert_eq!(
            exchange.named("CHAOS ORB").quotes[0].details_id.as_deref(),
            Some("chaos-orb")
        );
        assert_eq!(exchange.quotes.len(), 2);

        let data = serde_json::from_str(r#"{"core":{"primary":"divine"},"lines":[{"id":311,"name":"Headhunter","baseType":"Heavy Belt","detailsId":"headhunter-heavy-belt","corrupted":false,"primaryValue":22.91}]}"#).unwrap();
        let stash = normalize(data, "League".into(), "UniqueAccessories".into(), 100, 200).unwrap();
        assert_eq!(stash.primary_name, "Divine Orb");
        assert_eq!(stash.quotes[0].id, "headhunter-heavy-belt:311");
        assert_eq!(
            stash.quotes[0].details_id.as_deref(),
            Some("headhunter-heavy-belt")
        );
    }

    #[test]
    fn memoized_quotes_are_reused_and_reloaded_when_disk_data_changes() {
        let path =
            std::env::temp_dir().join(format!("lumina-economy-memo-{}.json", std::process::id()));
        let cache = SyncMutex::new(VecDeque::new());
        let mut row: Saved = serde_json::from_str(r#"{"origin":"http://localhost:4388/","etag":null,"snapshot":{"league":"Standard","category":"Currency","primary":"divine","primary_name":"Divine Orb","observed_at":10,"valid_until":20,"quotes":[{"id":"divine","name":"Divine Orb","price":1.0,"trend":[]}]}}"#).unwrap();
        fs::write(&path, serde_json::to_vec(&row).unwrap()).unwrap();
        let first = load_named(&cache, &path).unwrap();
        assert!(Arc::ptr_eq(&first, &load_named(&cache, &path).unwrap()));
        assert_eq!(first.snapshot.quotes[0].details_id, None);
        row.snapshot.quotes[0].details_id = Some("divine-orb".into());
        fs::write(&path, serde_json::to_vec(&row).unwrap()).unwrap();
        let next = load_named(&cache, &path).unwrap();
        assert!(!Arc::ptr_eq(&first, &next));
        assert_eq!(
            next.snapshot.quotes[0].details_id.as_deref(),
            Some("divine-orb")
        );
        fs::remove_file(&path).unwrap();
        assert!(load_named(&cache, &path).is_none());
    }

    #[test]
    fn reads_cached_snapshots_and_defaults_league_without_network() {
        let dir = tempfile::tempdir().unwrap();
        let economy_dir = dir.path().join("economy-v1");
        let url = origin("http://127.0.0.1:4388").unwrap();
        let other_url = origin("http://127.0.0.1:4389").unwrap();
        let scoped = origin_folder(&economy_dir, &url);
        fs::create_dir_all(&scoped).unwrap();

        let league_cache = LeagueCache {
            origin: url.to_string(),
            expires: 500,
            etag: None,
            must_revalidate: false,
            rows: vec![
                League {
                    id: "Dawn of the Hunt".into(),
                    name: "Dawn of the Hunt".into(),
                },
                League {
                    id: "Standard".into(),
                    name: "Standard".into(),
                },
            ],
        };
        fs::write(
            scoped.join("leagues.json"),
            serde_json::to_vec(&league_cache).unwrap(),
        )
        .unwrap();

        let currency_saved = Saved {
            origin: url.to_string(),
            etag: None,
            must_revalidate: false,
            snapshot: Snapshot {
                league: "Dawn of the Hunt".into(),
                category: "Currency".into(),
                primary: "exalted".into(),
                primary_name: "Exalted Orb".into(),
                observed_at: 100,
                valid_until: 200,
                quotes: vec![Quote {
                    id: "divine".into(),
                    name: "Divine Orb".into(),
                    details_id: Some("divine-orb".into()),
                    base: None,
                    corrupted: None,
                    variant: None,
                    price: 250.0,
                    volume: Some(1000.0),
                    listings: Some(40),
                    trend: vec![Some(0.0), Some(2.5)],
                    trend_pair: Some("Exalted Orb".into()),
                }],
                warning: None,
                needs_refresh: false,
            },
        };
        fs::write(
            file(&scoped, "Dawn of the Hunt", "Currency").unwrap(),
            serde_json::to_vec(&currency_saved).unwrap(),
        )
        .unwrap();

        // Legacy fallback entry for a second category with matching origin.
        let fragments_saved = Saved {
            origin: url.to_string(),
            etag: None,
            must_revalidate: false,
            snapshot: Snapshot {
                league: "Dawn of the Hunt".into(),
                category: "Fragments".into(),
                primary: "divine".into(),
                primary_name: "Divine Orb".into(),
                observed_at: 100,
                valid_until: 500,
                quotes: vec![Quote {
                    id: "splinter".into(),
                    name: "Simulacrum Splinter".into(),
                    details_id: None,
                    base: None,
                    corrupted: None,
                    variant: None,
                    price: 0.05,
                    volume: None,
                    listings: None,
                    trend: Vec::new(),
                    trend_pair: None,
                }],
                warning: None,
                needs_refresh: false,
            },
        };
        fs::write(
            file(&economy_dir, "Dawn of the Hunt", "Fragments").unwrap(),
            serde_json::to_vec(&fragments_saved).unwrap(),
        )
        .unwrap();

        // Mismatched origin in legacy path must be ignored.
        let mismatched = Saved {
            origin: other_url.to_string(),
            etag: None,
            must_revalidate: false,
            snapshot: Snapshot {
                league: "Dawn of the Hunt".into(),
                category: "Runes".into(),
                primary: "exalted".into(),
                primary_name: "Exalted Orb".into(),
                observed_at: 100,
                valid_until: 500,
                quotes: Vec::new(),
                warning: None,
                needs_refresh: false,
            },
        };
        fs::write(
            file(&economy_dir, "Dawn of the Hunt", "Runes").unwrap(),
            serde_json::to_vec(&mismatched).unwrap(),
        )
        .unwrap();

        assert_eq!(
            first_cached_league_sync(&economy_dir, &url).as_deref(),
            Some("Dawn of the Hunt")
        );

        let snapshots = read_cached_snapshots_sync(&economy_dir, &url, "Dawn of the Hunt", 300);
        assert_eq!(snapshots.len(), 2);
        assert_eq!(snapshots[0].category, "Currency");
        assert!(snapshots[0].needs_refresh);
        assert_eq!(snapshots[1].category, "Fragments");
        assert!(!snapshots[1].needs_refresh);

        // Without leagues.json, falls back to scanning cached snapshots in the origin folder.
        fs::remove_file(scoped.join("leagues.json")).unwrap();
        assert_eq!(
            first_cached_league_sync(&economy_dir, &url).as_deref(),
            Some("Dawn of the Hunt")
        );
        // `other_url` sees only its own matching legacy entry, never `url`'s cached snapshots.
        let other_snapshots =
            read_cached_snapshots_sync(&economy_dir, &other_url, "Dawn of the Hunt", 300);
        assert_eq!(other_snapshots.len(), 1);
        assert_eq!(other_snapshots[0].category, "Runes");
        let unused_url = origin("http://127.0.0.1:4390").unwrap();
        assert!(
            read_cached_snapshots_sync(&economy_dir, &unused_url, "Dawn of the Hunt", 300)
                .is_empty()
        );
    }

    #[test]
    fn reads_cached_exchange_file_and_picks_trade_league_over_standard() {
        let dir = tempfile::tempdir().unwrap();
        let hour = 10 * EXCHANGE_HOUR;
        let payload = serde_json::json!({
            "hours": {
                hour.to_string(): [
                    { "hour": hour, "league": "Standard", "from": "CurrencyModValues", "to": "CurrencyAddModToRare", "from_volume": 2, "to_volume": 600 },
                    { "hour": hour, "league": "Forbidden Rites", "from": "CurrencyModValues", "to": "CurrencyAddModToRare", "from_volume": 10, "to_volume": 2500 }
                ]
            },
            "fetched_at": hour + 60,
            "complete_hours": [hour]
        });
        fs::write(
            dir.path().join("exchange-v2.json"),
            serde_json::to_vec(&payload).unwrap(),
        )
        .unwrap();
        let names = HashMap::from([
            ("CurrencyModValues".into(), "Divine Orb".into()),
            ("CurrencyAddModToRare".into(), "Exalted Orb".into()),
        ]);
        let history = read_cached_exchange_sync(dir.path(), 11 * EXCHANGE_HOUR + 120, &names)
            .expect("cached exchange should load from disk");
        assert!(history.saved);
        assert_eq!(history.markets.len(), 2);
        assert_eq!(
            first_exchange_league(&history).as_deref(),
            Some("Forbidden Rites")
        );
    }
}
