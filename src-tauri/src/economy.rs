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
    AppHandle, Manager, State, Webview,
};

#[path = "economy_observed.rs"]
mod observed_history;
const MAX_BODY: usize = 8 * 1024 * 1024;
const MAX_MEMO_FILE: u64 = 512 * 1024;
// Retained only as a key for historical data, never as a desktop network target.
const LEGACY_ECONOMY_ORIGIN: &str = "https://poe.ninja/";
const ECONOMY_PROXY_REQUIRED: &str = "Configure an economy proxy in Settings to refresh poe.ninja. Saved estimates and completed GGG exchange data remain separate.";
const OVERLAY_CORE_CATEGORIES: &[&str] = &[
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
    "Forgemarks",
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
    "Forgemarks",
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
    #[serde(default, skip_serializing_if = "Option::is_none")]
    secondary: Option<String>,
    #[serde(default, skip_serializing_if = "HashMap::is_empty")]
    rates: HashMap<String, f64>,
    #[serde(default, skip_serializing_if = "HashMap::is_empty")]
    rate_names: HashMap<String, String>,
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
    #[serde(default, skip_serializing_if = "Option::is_none")]
    item_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    provider_category: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    level_required: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    high_volume_pair_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    high_volume_rate: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    price_basis: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    equipment: Option<EquipmentDetails>,
}

/// Literal display details from the documented PoE 2 stash overview.
#[derive(Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct EquipmentDetails {
    #[serde(skip_serializing_if = "Vec::is_empty")]
    properties: Vec<String>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    requirements: Vec<String>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    implicits: Vec<String>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    explicits: Vec<String>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    grants: Vec<String>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    utility: Vec<String>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    flavour: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    limited_to: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    radius: Option<String>,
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
    secondary: Option<String>,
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
    #[serde(default, deserialize_with = "optional_provider_id")]
    item_id: Option<String>,
    details_id: Option<String>,
    name: Option<String>,
    base_type: Option<String>,
    corrupted: Option<bool>,
    variant: Option<String>,
    primary_value: f64,
    volume_primary_value: Option<f64>,
    max_volume_currency: Option<String>,
    max_volume_rate: Option<f64>,
    listing_count: Option<u32>,
    category: Option<String>,
    level_required: Option<u32>,
    property_modifiers: Option<serde_json::Value>,
    requirement_modifiers: Option<serde_json::Value>,
    implicit_modifiers: Option<serde_json::Value>,
    explicit_modifiers: Option<serde_json::Value>,
    granted_skill_modifiers: Option<serde_json::Value>,
    utility_modifiers: Option<serde_json::Value>,
    flavour_text: Option<serde_json::Value>,
    limited_to: Option<serde_json::Value>,
    radius: Option<serde_json::Value>,
    #[serde(alias = "sparkLine")]
    sparkline: Option<Trend>,
}

const EQUIPMENT_TEXT_MAX: usize = 400;
const EQUIPMENT_LINE_MAX: usize = 16;

fn equipment_text(value: &str) -> Option<&str> {
    let value = value.trim();
    (!value.is_empty()
        && value.chars().take(EQUIPMENT_TEXT_MAX + 1).count() <= EQUIPMENT_TEXT_MAX
        && !value.chars().any(|ch| {
            ch.is_control() || matches!(ch, '\u{202A}'..='\u{202E}' | '\u{2066}'..='\u{2069}')
        }))
    .then_some(value)
}

fn equipment_lines(value: Option<&serde_json::Value>) -> Vec<String> {
    fn add(item: &serde_json::Value, lines: &mut Vec<String>) {
        // Only literal strings and modifier entries with their own text.
        if let Some(text) = item
            .as_str()
            .or_else(|| item.get("text").and_then(serde_json::Value::as_str))
        {
            let remaining = EQUIPMENT_LINE_MAX.saturating_sub(lines.len());
            lines.extend(
                text.lines()
                    .filter_map(equipment_text)
                    .take(remaining)
                    .map(str::to_owned),
            );
        }
    }
    let mut lines = Vec::new();
    if let Some(value) = value {
        if let Some(group) = value.as_array() {
            for item in group.iter().take(EQUIPMENT_LINE_MAX * 4) {
                add(item, &mut lines);
                if lines.len() == EQUIPMENT_LINE_MAX {
                    break;
                }
            }
        } else {
            add(value, &mut lines);
        }
    }
    lines
}

fn equipment_scalar(value: Option<&serde_json::Value>) -> Option<String> {
    let value = value?;
    value
        .as_str()
        .and_then(equipment_text)
        .map(str::to_owned)
        .or_else(|| {
            value
                .as_u64()
                .filter(|number| *number <= u32::MAX.into())
                .map(|number| number.to_string())
        })
}

impl RawQuote {
    fn equipment_details(&self) -> Option<EquipmentDetails> {
        let details = EquipmentDetails {
            properties: equipment_lines(self.property_modifiers.as_ref()),
            requirements: equipment_lines(self.requirement_modifiers.as_ref()),
            implicits: equipment_lines(self.implicit_modifiers.as_ref()),
            explicits: equipment_lines(self.explicit_modifiers.as_ref()),
            grants: equipment_lines(self.granted_skill_modifiers.as_ref()),
            utility: equipment_lines(self.utility_modifiers.as_ref()),
            flavour: equipment_lines(self.flavour_text.as_ref()),
            limited_to: equipment_scalar(self.limited_to.as_ref()),
            radius: equipment_scalar(self.radius.as_ref()),
        };
        (details != EquipmentDetails::default()).then_some(details)
    }
}

fn optional_provider_id<'de, D: serde::Deserializer<'de>>(
    deserializer: D,
) -> Result<Option<String>, D::Error> {
    let value = Option::<serde_json::Value>::deserialize(deserializer)?;
    Ok(value.and_then(|id| match id {
        serde_json::Value::String(text) => Some(text),
        serde_json::Value::Number(number) if number.is_u64() => Some(number.to_string()),
        _ => None,
    }))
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
        return Ok(Url::parse(LEGACY_ECONOMY_ORIGIN).expect("default poe.ninja origin"));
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
            "Use your shared HTTPS economy proxy origin, or a local loopback development proxy."
                .into(),
        );
    }
    if is_direct_poe_ninja(&url) {
        return Ok(Url::parse(LEGACY_ECONOMY_ORIGIN).expect("default poe.ninja origin"));
    }
    Ok(url)
}

fn leagues_endpoint(url: &Url) -> Url {
    url.join("v1/leagues").expect("validated proxy")
}

fn prices_endpoint(url: &Url, league: &str, category: &str) -> Url {
    let mut parsed = url.join("v1/prices").expect("validated proxy");
    parsed
        .query_pairs_mut()
        .append_pair("league", league)
        .append_pair("category", category);
    parsed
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
    let secondary = data
        .core
        .secondary
        .filter(|id| !id.is_empty() && id.len() <= 80);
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
    let rates = data
        .core
        .rates
        .into_iter()
        .filter(|(id, rate)| !id.is_empty() && id.len() <= 80 && rate.is_finite() && *rate > 0.0)
        .collect::<HashMap<_, _>>();
    let rate_names = rates
        .keys()
        .filter_map(|id| {
            items
                .get(id.as_str())
                .filter(|item| !item.name.trim().is_empty() && item.name.len() <= 200)
                .map(|item| (id.clone(), item.name.clone()))
        })
        .collect();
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
        let equipment = if stash { raw.equipment_details() } else { None };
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
                raw.details_id
                    .as_deref()
                    .or(raw.item_id.as_deref())
                    .unwrap_or_default(),
                id
            )
        } else {
            id
        };
        quotes.push(Quote {
            id,
            name,
            details_id,
            base: raw
                .base_type
                .filter(|s| !s.trim().is_empty() && s.len() <= 200),
            variant: raw
                .variant
                .filter(|s| !s.trim().is_empty() && s.len() <= 200),
            corrupted: raw.corrupted.filter(|_| stash),
            price: raw.primary_value,
            volume: raw
                .volume_primary_value
                .filter(|v| !stash && v.is_finite() && *v >= 0.0),
            listings: raw.listing_count.filter(|_| stash),
            item_id: raw
                .item_id
                .filter(|s| stash && !s.is_empty() && s.len() <= 160),
            provider_category: raw
                .category
                .filter(|s| stash && !s.is_empty() && s.len() <= 160),
            level_required: raw.level_required.filter(|_| stash),
            high_volume_pair_id: raw
                .max_volume_currency
                .clone()
                .filter(|s| !stash && !s.is_empty() && s.len() <= 80),
            high_volume_rate: raw
                .max_volume_rate
                .filter(|rate| !stash && rate.is_finite() && *rate > 0.0),
            price_basis: Some("overview-line".into()),
            equipment,
            trend: raw
                .sparkline
                .map(|trend| trend.data.into_iter().take(60).collect())
                .unwrap_or_default(),
            trend_pair: raw
                .max_volume_currency
                .filter(|s| !stash && !s.is_empty() && s.len() <= 80)
                .map(|id| {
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
        for (id, units) in rates.clone().into_iter().chain([(primary.clone(), 1.0)]) {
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
                        item_id: None,
                        provider_category: None,
                        level_required: None,
                        high_volume_pair_id: None,
                        high_volume_rate: None,
                        price_basis: Some("core-rate".into()),
                        equipment: None,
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
        secondary,
        rates,
        rate_names,
        observed_at,
        valid_until,
        quotes,
        warning: None,
        needs_refresh: false,
    })
}

fn folder(app: &AppHandle) -> Result<PathBuf, String> {
    crate::data_dir_for_app(app)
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

fn is_private_league(name: &str) -> bool {
    let trimmed = name.trim();
    let Some(start) = trimmed.rfind("(PL") else {
        return false;
    };
    let rest = &trimmed[start + 3..];
    rest.ends_with(')')
        && rest.len() > 1
        && rest[..rest.len() - 1].bytes().all(|b| b.is_ascii_digit())
}

fn league_rank(name: &str) -> u8 {
    let clean = name.trim();
    if clean.is_empty() {
        return 7;
    }
    if is_private_league(clean) {
        return 6;
    }
    let lower = clean.to_ascii_lowercase();
    if lower == "standard" {
        return 2;
    }
    if lower == "hardcore" {
        return 3;
    }
    if lower == "early access" {
        return 4;
    }
    if lower == "hc early access" || lower == "hardcore early access" {
        return 5;
    }
    if lower.starts_with("hc ") || lower.starts_with("hardcore ") {
        return 1;
    }
    0
}

fn first_exchange_league(history: &CachedExchangeHistory) -> Option<String> {
    let mut counts: HashMap<String, usize> = HashMap::new();
    for row in &history.markets {
        let league = row.league.trim();
        if !league.is_empty() && league.len() <= 80 {
            *counts.entry(league.to_owned()).or_insert(0) += 1;
        }
    }
    counts
        .into_iter()
        .min_by(|(a_name, a_count), (b_name, b_count)| {
            (
                league_rank(a_name),
                std::cmp::Reverse(*a_count),
                a_name.as_str(),
            )
                .cmp(&(
                    league_rank(b_name),
                    std::cmp::Reverse(*b_count),
                    b_name.as_str(),
                ))
        })
        .map(|(name, _)| name)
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

pub(crate) const MAX_OBSERVATION_AGE_MS: u64 = 2 * 3_600_000;
const MAX_OBSERVATION_FUTURE_MS: u64 = 300_000;

fn snapshot_expired(snap: &Snapshot, now_ms: u64) -> bool {
    snap.valid_until <= now_ms
        || snap.observed_at == 0
        || snap.observed_at > now_ms.saturating_add(MAX_OBSERVATION_FUTURE_MS)
        || now_ms.saturating_sub(snap.observed_at) > MAX_OBSERVATION_AGE_MS
}

fn read_cached_snapshots_sync(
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
        row.snapshot.needs_refresh = snapshot_expired(&row.snapshot, now_ms);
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
            secondary: self.secondary.clone(),
            rates: self.rates.clone(),
            rate_names: self.rate_names.clone(),
            observed_at: self.observed_at,
            valid_until: self.valid_until,
            quotes: self
                .quotes
                .iter()
                .filter(|quote| quote.name.trim().to_lowercase() == name)
                .cloned()
                .collect(),
            warning: self.warning.clone(),
            needs_refresh: snapshot_expired(self, milliseconds()),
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
        if is_direct_poe_ninja(&url) {
            return Err(ECONOMY_PROXY_REQUIRED.into());
        }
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
    webview: Webview,
    provider: State<'_, MarketProvider>,
    proxy: String,
    online: Option<bool>,
) -> Result<Vec<League>, String> {
    if webview.label() != "main" || webview.window().label() != "main" {
        return Err("Open Exchange to refresh economy data.".into());
    }
    let url = origin(&proxy)?;
    let folder = folder(webview.app_handle())?;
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
    if is_direct_poe_ninja(&url) {
        return Err(ECONOMY_PROXY_REQUIRED.to_owned());
    }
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
    let policy = cache_policy_with_fallback(response.headers(), milliseconds(), 0);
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
    webview: Webview,
    provider: State<'_, MarketProvider>,
    proxy: String,
    league: String,
    category: String,
    online: bool,
    name: Option<String>,
) -> Result<Option<Snapshot>, String> {
    if !matches!(webview.label(), "main" | "overlay") || webview.window().label() != webview.label()
    {
        return Err("Economy quotes are only available inside Lumina.".into());
    }
    let url = origin(&proxy)?;
    let folder = folder(webview.app_handle())?;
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
                    .then(|| saved_only_snapshot(row.snapshot.named(&name), &url))
            })
            .await
            .map_err(|_| "The saved quote could not be read.".to_owned());
        }
        return Ok(saved_snapshot(&path, legacy, &url, &league, &category)
            .await
            .map(|mut row| {
                row.snapshot.needs_refresh = snapshot_expired(&row.snapshot, milliseconds());
                saved_only_snapshot(row.snapshot, &url)
            }));
    }
    if webview.label() != "main" {
        return Err("Open Exchange to refresh economy data.".into());
    }
    let mut session = provider.session.lock().await;
    let old = saved_snapshot(&path, legacy.clone(), &url, &league, &category).await;
    if is_direct_poe_ninja(&url) {
        return old
            .map(|row| Some(saved_only_snapshot(row.snapshot.select(name), &url)))
            .ok_or_else(|| ECONOMY_PROXY_REQUIRED.to_owned());
    }
    let now = milliseconds();
    if let Some(value) = old.as_ref().filter(|cached| {
        !snapshot_expired(&cached.snapshot, now) && cached.snapshot.warning.is_none()
    }) {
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
    let policy = cache_policy_with_fallback(response.headers(), now, 0);
    if !policy.retain || policy.must_revalidate {
        observed_history::clear(&path).await;
    }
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
        // A conditional confirmation extends cache validity, not the age of the price observation.
        if let Some(observed) = observed.filter(|observed| *observed < result.observed_at) {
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
            path.clone(),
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
        } else if !unchanged && !policy.must_revalidate && observed.is_some() {
            observed_history::remember(&path, &snapshot, now).await;
        }
    }
    Ok(Some(snapshot.select(name)))
}

#[tauri::command]
pub async fn local_market_observations(
    webview: Webview,
    proxy: String,
    league: String,
    category: String,
    item: observed_history::ItemKey,
    denomination: String,
    days: u64,
) -> Result<Vec<observed_history::Point>, String> {
    if webview.label() != "main" || webview.window().label() != "main" {
        return Err("Open Exchange to view local market history.".into());
    }
    let url = origin(&proxy)?;
    let scoped = file(
        &origin_folder(&folder(webview.app_handle())?, &url),
        &league,
        &category,
    )?;
    spawn_blocking(move || {
        observed_history::observed(&scoped, &item, &denomination, days, milliseconds())
    })
    .await
    .map_err(|_| "Local market history could not be read.".to_owned())
}

fn saved_only_snapshot(mut snapshot: Snapshot, url: &Url) -> Snapshot {
    if is_direct_poe_ninja(url) {
        snapshot.needs_refresh = false;
        snapshot.warning = Some(ECONOMY_PROXY_REQUIRED.to_owned());
    }
    snapshot
}

#[tauri::command]
pub async fn overlay_market_bundle(
    webview: Webview,
    proxy: Option<String>,
    league: Option<String>,
) -> Result<OverlayMarketBundle, String> {
    if !matches!(webview.label(), "overlay" | "main") || webview.window().label() != webview.label()
    {
        return Err("Economy cache is only available inside Lumina.".into());
    }
    let data_dir = crate::data_dir_for_app(webview.app_handle())?;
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
    let names = crate::catalog::exchange_names(webview.app_handle().clone())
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
                    .into_iter()
                    .map(|snapshot| saved_only_snapshot(snapshot, url))
                    .collect()
            }
            _ => Vec::new(),
        };
        let warning = proxy_url
            .as_ref()
            .filter(|url| is_direct_poe_ninja(url))
            .map(|_| ECONOMY_PROXY_REQUIRED.to_owned());
        OverlayMarketBundle {
            market,
            snapshots,
            league,
            warning,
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
    let matching_legacy = legacy_cache.is_some();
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
    let policy = cache_policy_with_fallback(response.headers(), milliseconds(), 0);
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

async fn fetch_category_internal(
    provider: &MarketProvider,
    folder: &Path,
    url: &Url,
    league: &str,
    category: &str,
    force: bool,
) -> Result<Option<Snapshot>, String> {
    let legacy = file(folder, league, category)?;
    let path = file(&origin_folder(folder, url), league, category)?;
    let mut session = provider.session.lock().await;
    let old = saved_snapshot(&path, legacy.clone(), url, league, category).await;
    let now = milliseconds();
    if !force
        && old.as_ref().is_some_and(|cached| {
            !snapshot_expired(&cached.snapshot, now) && cached.snapshot.warning.is_none()
        })
    {
        return Ok(None);
    }
    let endpoint = prices_endpoint(url, league, category);
    let response = session
        .request(endpoint, old.as_ref().and_then(|row| row.etag.as_deref()))
        .await?;
    let policy = cache_policy_with_fallback(response.headers(), now, 0);
    if !policy.retain || policy.must_revalidate {
        observed_history::clear(&path).await;
    }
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
        // A conditional confirmation extends cache validity, not the age of the price observation.
        if let Some(observed) = observed.filter(|observed| *observed < result.observed_at) {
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
        if let Err(warning) = save(
            path.clone(),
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
        } else if !unchanged && !policy.must_revalidate && observed.is_some() {
            observed_history::remember(&path, &snapshot, now).await;
        }
    }
    Ok(Some(snapshot))
}

#[tauri::command]
pub async fn refresh_overlay_economy(
    webview: Webview,
    provider: State<'_, MarketProvider>,
    proxy: Option<String>,
    league: Option<String>,
    force: Option<bool>,
) -> Result<OverlayMarketBundle, String> {
    if !matches!(webview.label(), "overlay" | "main") || webview.window().label() != webview.label()
    {
        return Err("Economy refresh is only available inside Lumina.".into());
    }
    let url = origin(proxy.as_deref().unwrap_or(""))?;
    if is_direct_poe_ninja(&url) {
        return overlay_market_bundle(webview, proxy, league).await;
    }
    let economy_folder = folder(webview.app_handle())?;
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
                .enumerate()
                .min_by_key(|(idx, row)| (league_rank(&row.id), *idx))
                .map(|(_, row)| row.id.clone())
                .ok_or("No PoE2 economy leagues are available.")?
        }
    };
    let force_refresh = force.unwrap_or(false);
    let mut any_ok = false;
    let mut first_error = None;
    let mut failed = Vec::new();
    let mut fresh = Vec::new();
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
            Ok(snapshot) => {
                any_ok = true;
                if let Some(snapshot) = snapshot {
                    fresh.push(snapshot);
                }
            }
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
        overlay_market_bundle(webview, Some(url.to_string()), Some(active_league)).await?;
    for snapshot in fresh {
        bundle
            .snapshots
            .retain(|existing| existing.category != snapshot.category);
        bundle.snapshots.push(snapshot);
    }
    if !any_ok && bundle.snapshots.is_empty() {
        if let Some(error) = first_error {
            return Err(error);
        }
    }
    bundle.warning = partial_refresh_warning(&failed).or_else(|| {
        bundle
            .snapshots
            .iter()
            .find_map(|snapshot| snapshot.warning.clone())
    });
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
    fn stash_tooltip_groups_are_bounded_scoped_and_cached_without_changing_quotes() {
        let overlong = "x".repeat(401);
        let raw = serde_json::json!({"core":{"primary":"exalted"},"lines":[{
            "id":18,"itemId":"base-variant","detailsId":"test-jewel","name":"Test jewel",
            "category":"Jewel","levelRequired":49,"variant":"Known variant","listingCount":0,"primaryValue":9,
            "propertyModifiers":[{"text":" Armour: 140 ", "optional":false}, {"html":"<strong>wrong</strong>"}, overlong],
            "requirementModifiers":["Level 49\r\nStrength: 48", "\u{202E}label"],
            "implicitModifiers":[{"text":"Implicit resistance"}],
            "explicitModifiers":["Explicit resistance"],
            "grantedSkillModifiers":[{"text":"Grants test skill"}],
            "utilityModifiers":[{ "text": "Utility effect" }],
            "flavourText":"Some lore\r\nAnother line",
            "limitedTo":1,"radius":"Large"
        },{
            "id":19,"name":"Missing metadata","primaryValue":42,
            "propertyModifiers":false,"requirementModifiers":{"name":"unsupported shape"},
            "utilityModifiers": [false,{"text":{}}],"limitedTo":{},"radius":-1
        },{
            "id":20,"name":"Overfull","primaryValue":3,
            "propertyModifiers":vec!["short"; 100]
        }]});
        let stash = normalize(
            serde_json::from_value(raw).unwrap(),
            "Test".into(),
            "UniqueJewels".into(),
            1,
            2,
        )
        .unwrap();
        assert_eq!(stash.quotes.len(), 3);
        let fixture_index = |name: &str| {
            stash
                .quotes
                .iter()
                .position(|quote| quote.name == name)
                .unwrap()
        };
        let fixture = fixture_index("Test jewel");
        let missing = fixture_index("Missing metadata");
        let overfull = fixture_index("Overfull");
        assert_eq!(stash.quotes[fixture].price, 9.0);
        assert_eq!(stash.quotes[fixture].listings, Some(0));
        assert_eq!(stash.quotes[fixture].level_required, Some(49));
        assert_eq!(stash.quotes[missing].price, 42.0);
        assert!(stash.quotes[missing].equipment.is_none());
        let bounded = stash.quotes[overfull].equipment.as_ref().unwrap();
        assert_eq!(bounded.properties.len(), EQUIPMENT_LINE_MAX);
        let encoded = serde_json::to_value(&stash).unwrap();
        assert_eq!(
            encoded["quotes"][fixture]["equipment"],
            serde_json::json!({
                "properties":["Armour: 140"],"requirements":["Level 49","Strength: 48"],
                "implicits":["Implicit resistance"],"explicits":["Explicit resistance"],
                "grants":["Grants test skill"],"utility":["Utility effect"],
                "flavour":["Some lore","Another line"],"limitedTo":"1","radius":"Large"
            })
        );
        assert!(encoded["quotes"][missing].get("equipment").is_none());
        let decoded: Snapshot = serde_json::from_value(encoded).unwrap();
        assert_eq!(
            decoded.quotes[fixture]
                .equipment
                .as_ref()
                .unwrap()
                .radius
                .as_deref(),
            Some("Large")
        );

        let exchange = normalize(
            serde_json::from_value(serde_json::json!({"core":{"primary":"exalted"},"lines":[{
                "id":"fixture","name":"Fixture Currency","primaryValue":5,
                "propertyModifiers":["Ignore stash details on exchange"],"radius":"Do not display"
            }]}))
            .unwrap(),
            "Test".into(),
            "Currency".into(),
            1,
            2,
        )
        .unwrap();
        assert_eq!(exchange.quotes[0].price, 5.0);
        assert!(exchange.quotes[0].equipment.is_none());
    }

    #[test]
    fn overview_metadata_separates_exchange_volume_and_stash_listing_evidence() {
        let mark = serde_json::from_value(serde_json::json!({
            "core": {"primary":"divine","secondary":"exalted","items":[{"id":"exalted","name":"Exalted Orb"}],
                "rates":{"exalted":200}},
            "lines":[{"id":"mark","name":"Fixture mark","primaryValue":0.25,"volumePrimaryValue":12,
                "maxVolumeCurrency":"exalted","maxVolumeRate":50,"listingCount":99,"sparkline":{"data":[0,null,3]}}]
        })).unwrap();
        let summary = normalize(mark, "Fixture".into(), "Forgemarks".into(), 100, 200).unwrap();
        let quote = &summary.quotes[0];
        assert_eq!(summary.secondary.as_deref(), Some("exalted"));
        assert_eq!(summary.rates["exalted"], 200.0);
        assert_eq!(summary.rate_names["exalted"], "Exalted Orb");
        assert_eq!(quote.volume, Some(12.0));
        assert_eq!(quote.listings, None);
        assert_eq!(quote.high_volume_pair_id.as_deref(), Some("exalted"));
        assert_eq!(quote.high_volume_rate, Some(50.0));
        assert_eq!(quote.trend, [Some(0.0), None, Some(3.0)]);

        let stash = serde_json::from_value(serde_json::json!({
            "core": {"primary":"divine"},
            "lines":[{"id":17,"itemId":1024,"name":"Fixture item","detailsId":"fixture-item","baseType":"Siege Crossbow",
                "category":"Crossbows","variant":"Known roll","corrupted":true,"primaryValue":4,
                "volumePrimaryValue":999,"listingCount":0,"levelRequired":72,"sparkLine":{"data":[0,null,3]}}]
        })).unwrap();
        let summary = normalize(stash, "Fixture".into(), "UniqueWeapons".into(), 100, 200).unwrap();
        let quote = &summary.quotes[0];
        assert_eq!(quote.item_id.as_deref(), Some("1024"));
        assert_eq!(quote.provider_category.as_deref(), Some("Crossbows"));
        assert_eq!(quote.base.as_deref(), Some("Siege Crossbow"));
        assert_eq!(quote.variant.as_deref(), Some("Known roll"));
        assert_eq!(quote.level_required, Some(72));
        assert_eq!(quote.listings, Some(0));
        assert_eq!(quote.volume, None);
        assert_eq!(quote.corrupted, Some(true));
    }

    #[test]
    fn desktop_refuses_legacy_direct_network_before_creating_http_client() {
        let url = origin("").unwrap();
        assert!(is_direct_poe_ninja(&url));
        let endpoint = prices_endpoint(&url, "Fixture", "Forgemarks");
        assert_eq!(endpoint.path(), "/v1/prices");
        let mut session = Session::default();
        let result = tauri::async_runtime::block_on(session.request(endpoint, None));
        assert_eq!(result.unwrap_err(), ECONOMY_PROXY_REQUIRED);
        assert!(session.client.is_none());
        let endpoint = leagues_endpoint(&origin("http://127.0.0.1:4388").unwrap());
        assert_eq!(endpoint.as_str(), "http://127.0.0.1:4388/v1/leagues");
    }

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
        assert_eq!(origin("").unwrap().as_str(), LEGACY_ECONOMY_ORIGIN);
        assert_eq!(
            origin("https://poe.ninja").unwrap().as_str(),
            LEGACY_ECONOMY_ORIGIN
        );
        assert_eq!(
            origin("https://www.poe.ninja/").unwrap().as_str(),
            LEGACY_ECONOMY_ORIGIN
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
                secondary: None,
                rates: HashMap::new(),
                rate_names: HashMap::new(),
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
                    item_id: None,
                    provider_category: None,
                    level_required: None,
                    high_volume_pair_id: None,
                    high_volume_rate: None,
                    price_basis: None,
                    equipment: None,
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
                secondary: None,
                rates: HashMap::new(),
                rate_names: HashMap::new(),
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
                    item_id: None,
                    provider_category: None,
                    level_required: None,
                    high_volume_pair_id: None,
                    high_volume_rate: None,
                    price_basis: None,
                    equipment: None,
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
                secondary: None,
                rates: HashMap::new(),
                rate_names: HashMap::new(),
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

    #[test]
    fn first_exchange_league_prefers_active_challenge_over_private_and_standard() {
        assert!(OVERLAY_CORE_CATEGORIES.contains(&"Forgemarks"));
        let hour = 10 * EXCHANGE_HOUR;
        let row = |league: &str| ExchangeRow {
            hour,
            league: league.to_owned(),
            from: "CurrencyModValues".into(),
            to: "CurrencyAddModToRare".into(),
            from_volume: 10,
            to_volume: 200,
        };
        let history = CachedExchangeHistory {
            markets: vec![
                row("Conflonquerors (PL89210)"),
                row("Early Access"),
                row("Standard"),
                row("HC Conquerors of Wraeclast"),
                row("Conquerors of Wraeclast"),
            ],
            names: HashMap::new(),
            missing_hours: 0,
            observed_at: hour,
            saved: true,
            warning: None,
        };
        assert_eq!(
            first_exchange_league(&history).as_deref(),
            Some("Conquerors of Wraeclast")
        );
    }

    #[test]
    fn snapshot_expired_enforces_two_hour_age_and_future_guard() {
        let now_ms = 1_800_000_000_000u64;
        let base = Snapshot {
            league: "Standard".into(),
            category: "Currency".into(),
            primary: "exalted".into(),
            primary_name: "Exalted Orb".into(),
            secondary: None,
            rates: HashMap::new(),
            rate_names: HashMap::new(),
            observed_at: now_ms - 60_000,
            valid_until: now_ms + 3_600_000,
            quotes: Vec::new(),
            warning: None,
            needs_refresh: false,
        };
        assert!(!snapshot_expired(&base, now_ms));
        let old = Snapshot {
            observed_at: now_ms - 2 * 3_600_000 - 1,
            ..base.clone()
        };
        assert!(snapshot_expired(&old, now_ms));
        let future = Snapshot {
            observed_at: now_ms + 300_001,
            ..base.clone()
        };
        assert!(snapshot_expired(&future, now_ms));
        let missing = Snapshot {
            observed_at: 0,
            ..base
        };
        assert!(snapshot_expired(&missing, now_ms));
    }
}
