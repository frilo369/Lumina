use reqwest::{header::HeaderMap, Client, StatusCode, Url};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    collections::{HashMap, VecDeque},
    sync::Mutex,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use tauri::WebviewWindow;

const TRADE_BASE: &str = "https://www.pathofexile.com/api/trade2";
const TRADE_WEB_BASE: &str = "https://www.pathofexile.com/trade2/search/poe2";
const USER_AGENT: &str = concat!(
    "OAuth poe2lumina/",
    env!("CARGO_PKG_VERSION"),
    " (contact: https://github.com/frilo369/Lumina)"
);
const LEAGUES_TTL_SECS: u64 = 1800;
const QUERY_CACHE_TTL_SECS: u64 = 60;
const QUERY_CACHE_MAX_ENTRIES: usize = 64;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct TradeLeague {
    pub id: String,
    pub text: String,
}

#[derive(Clone, Debug, Serialize)]
pub struct TradeRateLimit {
    pub remaining: u32,
    pub limit: u32,
    pub window_secs: u64,
    pub cooldown_secs: u64,
}

#[derive(Clone, Debug, Serialize)]
pub struct TradeListing {
    pub id: String,
    pub price_amount: Option<f64>,
    pub price_currency: Option<String>,
    pub price_type: Option<String>,
    pub indexed: Option<String>,
    pub account: String,
    pub character: Option<String>,
    pub online: bool,
    pub afk: bool,
    pub instant_buyout: bool,
    pub fee: Option<u64>,
    pub whisper: Option<String>,
    pub item_name: String,
    pub item_base: String,
    pub rarity: String,
    pub ilvl: Option<u32>,
    pub corrupted: bool,
    pub sockets: u32,
    pub quality: Option<u32>,
    pub dps: Option<f64>,
    pub pdps: Option<f64>,
    pub edps: Option<f64>,
    pub armour: Option<f64>,
    pub evasion: Option<f64>,
    pub energy_shield: Option<f64>,
    pub block: Option<f64>,
    pub spirit: Option<f64>,
    pub implicit_mods: Vec<String>,
    pub enchant_mods: Vec<String>,
    pub fractured_mods: Vec<String>,
    pub desecrated_mods: Vec<String>,
    pub crafted_mods: Vec<String>,
    pub explicit_mods: Vec<String>,
    pub rune_mods: Vec<String>,
    pub matched_hashes: Vec<String>,
}

#[derive(Clone, Debug, Serialize)]
pub struct TradePriceCheckResult {
    pub query_id: String,
    pub trade_url: String,
    pub league: String,
    pub total: u64,
    pub fetched_at: u64,
    pub listings: Vec<TradeListing>,
    pub more_ids: Vec<String>,
    pub cached: bool,
    pub rate_limit: TradeRateLimit,
    pub rate_limited_secs: Option<u64>,
}

#[derive(Clone, Debug, Serialize)]
pub struct TradeFetchMoreResult {
    pub listings: Vec<TradeListing>,
    pub rate_limit: TradeRateLimit,
    pub rate_limited_secs: Option<u64>,
}

#[derive(Clone, Debug)]
struct RateBucket {
    max: u32,
    window_secs: u64,
    server_used: u32,
    timestamps: VecDeque<Instant>,
}

#[derive(Clone, Debug)]
struct PolicyLimiter {
    buckets: Vec<RateBucket>,
    blocked_until: Option<Instant>,
    last_updated: Option<Instant>,
}

impl PolicyLimiter {
    fn new(default_rules: &[(u32, u64, u64)]) -> Self {
        let buckets = default_rules
            .iter()
            .map(|&(max, window_secs, _)| RateBucket {
                max,
                window_secs,
                server_used: 0,
                timestamps: VecDeque::new(),
            })
            .collect();
        Self {
            buckets,
            blocked_until: None,
            last_updated: None,
        }
    }

    fn prune(&mut self, now: Instant) {
        if let Some(until) = self.blocked_until {
            if now >= until {
                self.blocked_until = None;
            }
        }
        for bucket in &mut self.buckets {
            let window = Duration::from_secs(bucket.window_secs);
            while let Some(&front) = bucket.timestamps.front() {
                if now.duration_since(front) >= window {
                    bucket.timestamps.pop_front();
                } else {
                    break;
                }
            }
        }
    }

    fn effective_used(bucket: &RateBucket, now: Instant, last_updated: Option<Instant>) -> u32 {
        let local = bucket.timestamps.len() as u32;
        let server_valid = last_updated
            .is_some_and(|at| now.duration_since(at) < Duration::from_secs(bucket.window_secs));
        if server_valid {
            local.max(bucket.server_used)
        } else {
            local
        }
    }

    fn check_cooldown(&mut self, now: Instant) -> Option<u64> {
        self.prune(now);
        if let Some(until) = self.blocked_until {
            let secs = until.saturating_duration_since(now).as_secs().max(1);
            return Some(secs);
        }
        let mut max_wait: Option<u64> = None;
        for bucket in &self.buckets {
            let used = Self::effective_used(bucket, now, self.last_updated);
            if bucket.max > 0 && used >= bucket.max {
                let wait = if let Some(&oldest) = bucket.timestamps.front() {
                    let window = Duration::from_secs(bucket.window_secs);
                    window
                        .saturating_sub(now.duration_since(oldest))
                        .as_secs()
                        .max(1)
                } else {
                    bucket.window_secs.clamp(1, 15)
                };
                max_wait = Some(max_wait.map_or(wait, |prev| prev.max(wait)));
            }
        }
        max_wait
    }

    fn record_request(&mut self, now: Instant) {
        self.prune(now);
        for bucket in &mut self.buckets {
            bucket.timestamps.push_back(now);
        }
    }

    fn apply_headers(&mut self, headers: &HeaderMap, status: StatusCode, now: Instant) {
        self.prune(now);
        let limit_header = headers
            .get("x-rate-limit-ip")
            .and_then(|v| v.to_str().ok())
            .map(parse_rate_triples);
        let state_header = headers
            .get("x-rate-limit-ip-state")
            .and_then(|v| v.to_str().ok())
            .map(parse_rate_triples);

        if let Some(rules) = limit_header {
            if !rules.is_empty() {
                let old = self.buckets.clone();
                let mut next = Vec::with_capacity(rules.len());
                for (idx, (max, window_secs, _)) in rules.into_iter().enumerate() {
                    let mut timestamps = old
                        .iter()
                        .find(|b| b.window_secs == window_secs)
                        .or_else(|| old.get(idx))
                        .map(|b| b.timestamps.clone())
                        .unwrap_or_default();
                    let window = Duration::from_secs(window_secs);
                    while let Some(&front) = timestamps.front() {
                        if now.duration_since(front) >= window {
                            timestamps.pop_front();
                        } else {
                            break;
                        }
                    }
                    let server_used = state_header
                        .as_ref()
                        .and_then(|s| {
                            s.iter()
                                .find(|&&(_, w, _)| w == window_secs)
                                .or_else(|| s.get(idx))
                        })
                        .map(|&(used, _, _)| used)
                        .unwrap_or(0);
                    next.push(RateBucket {
                        max,
                        window_secs,
                        server_used,
                        timestamps,
                    });
                }
                self.buckets = next;
                self.last_updated = Some(now);
            }
        } else if let Some(states) = state_header.as_ref() {
            for (idx, &(used, window_secs, _)) in states.iter().enumerate() {
                if let Some(bucket) = self
                    .buckets
                    .iter_mut()
                    .find(|b| b.window_secs == window_secs)
                {
                    bucket.server_used = used;
                } else if let Some(bucket) = self.buckets.get_mut(idx) {
                    bucket.server_used = used;
                }
            }
            self.last_updated = Some(now);
        }

        if let Some(active_penalty) = state_header
            .into_iter()
            .flatten()
            .map(|(_, _, active_penalty)| active_penalty)
            .max()
            .filter(|&seconds| seconds > 0)
        {
            self.block_for(now, active_penalty.min(3600));
        }

        if status == StatusCode::TOO_MANY_REQUESTS {
            let retry_secs = headers
                .get("retry-after")
                .and_then(|v| v.to_str().ok())
                .and_then(|s| s.trim().parse::<u64>().ok())
                .unwrap_or(15)
                .clamp(2, 300);
            self.block_for(now, retry_secs);
        }
    }

    fn block_for(&mut self, now: Instant, seconds: u64) {
        if let Some(target) = now.checked_add(Duration::from_secs(seconds)) {
            self.blocked_until = Some(self.blocked_until.map_or(target, |p| p.max(target)));
        }
    }

    fn summary(&mut self, now: Instant) -> TradeRateLimit {
        self.prune(now);
        let cooldown_secs = self
            .blocked_until
            .map(|until| until.saturating_duration_since(now).as_secs())
            .unwrap_or(0);
        let mut worst_ratio = 2.0f64;
        let mut best_summary = TradeRateLimit {
            remaining: 5,
            limit: 5,
            window_secs: 10,
            cooldown_secs,
        };
        for bucket in &self.buckets {
            if bucket.max == 0 {
                continue;
            }
            let used = Self::effective_used(bucket, now, self.last_updated);
            let remaining = bucket.max.saturating_sub(used);
            let ratio = remaining as f64 / bucket.max as f64;
            if ratio < worst_ratio {
                worst_ratio = ratio;
                best_summary = TradeRateLimit {
                    remaining,
                    limit: bucket.max,
                    window_secs: bucket.window_secs,
                    cooldown_secs,
                };
            }
        }
        best_summary
    }
}

fn parse_rate_triples(raw: &str) -> Vec<(u32, u64, u64)> {
    raw.split(',')
        .filter_map(|part| {
            let mut nums = part.trim().split(':');
            let first = nums.next()?.trim().parse::<u32>().ok()?;
            let second = nums.next()?.trim().parse::<u64>().ok()?;
            let third = nums.next()?.trim().parse::<u64>().ok()?;
            Some((first, second, third))
        })
        .collect()
}

struct CachedLeagues {
    fetched_at: Instant,
    leagues: Vec<TradeLeague>,
}

struct CachedQuery {
    fetched_at: Instant,
    result: TradePriceCheckResult,
}

struct TradeInner {
    search_limiter: PolicyLimiter,
    fetch_limiter: PolicyLimiter,
    leagues_cache: Option<CachedLeagues>,
    query_cache: HashMap<String, CachedQuery>,
}

impl Default for TradeInner {
    fn default() -> Self {
        Self {
            search_limiter: PolicyLimiter::new(&[(5, 10, 60), (15, 60, 300), (30, 300, 1800)]),
            fetch_limiter: PolicyLimiter::new(&[(12, 4, 10), (16, 12, 300), (50, 300, 300)]),
            leagues_cache: None,
            query_cache: HashMap::new(),
        }
    }
}

pub struct TradeState {
    client: Client,
    inner: Mutex<TradeInner>,
}

impl Default for TradeState {
    fn default() -> Self {
        let client = Client::builder()
            .user_agent(USER_AGENT)
            .timeout(Duration::from_secs(15))
            .build()
            .unwrap_or_else(|_| Client::new());
        Self {
            client,
            inner: Mutex::new(TradeInner::default()),
        }
    }
}

fn now_epoch_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

fn check_window(window: &WebviewWindow) -> Result<(), String> {
    if matches!(window.label(), "main" | "overlay") {
        Ok(())
    } else {
        Err("Live trade checks belong to Lumina.".into())
    }
}

fn validate_league(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.len() > 80 || trimmed.chars().any(|ch| ch.is_control()) {
        return Err("Choose a valid Path of Exile 2 league before price checking.".into());
    }
    Ok(trimmed.to_owned())
}

fn validate_query_id(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty()
        || trimmed.len() > 200
        || trimmed
            .chars()
            .any(|ch| ch.is_control() || matches!(ch, '/' | '\\' | '?' | '#' | '&'))
    {
        return Err("Invalid trade search handle.".into());
    }
    Ok(trimmed.to_owned())
}

fn trade_search_api_url(league: &str) -> Result<Url, String> {
    let mut url = Url::parse(TRADE_BASE).map_err(|_| "Invalid trade endpoint.")?;
    url.path_segments_mut()
        .map_err(|_| "Invalid trade URL.")?
        .push("search")
        .push("poe2")
        .push(league);
    Ok(url)
}

fn trade_web_url(league: &str, query_id: &str) -> String {
    let Ok(mut url) = Url::parse(TRADE_WEB_BASE) else {
        return TRADE_WEB_BASE.into();
    };
    if let Ok(mut segments) = url.path_segments_mut() {
        segments.push(league);
        if !query_id.is_empty() {
            segments.push(query_id);
        }
    }
    url.into()
}

fn trade_fetch_url(ids: &[String], query_id: &str) -> Result<Url, String> {
    let mut url = Url::parse(TRADE_BASE).map_err(|_| "Invalid trade endpoint.")?;
    url.path_segments_mut()
        .map_err(|_| "Invalid trade URL.")?
        .push("fetch")
        .push(&ids.join(","));
    url.query_pairs_mut()
        .append_pair("query", query_id)
        .append_pair("realm", "poe2");
    Ok(url)
}

pub fn strip_poe2_markup(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut chars = input.char_indices().peekable();
    while let Some((idx, ch)) = chars.next() {
        if ch != '[' {
            out.push(ch);
            continue;
        }
        let rest = &input[idx + 1..];
        if let Some(end_rel) = rest.find(']') {
            let inner = &rest[..end_rel];
            let display = inner
                .rsplit_once('|')
                .map(|(_, right)| right)
                .unwrap_or(inner);
            out.push_str(display);
            let target = idx + 1 + end_rel;
            while let Some(&(next_idx, _)) = chars.peek() {
                chars.next();
                if next_idx == target {
                    break;
                }
            }
        } else {
            out.push(ch);
        }
    }
    out
}

fn parse_first_f64(raw: &str) -> Option<f64> {
    let clean = strip_poe2_markup(raw);
    let mut start = None;
    for (idx, ch) in clean.char_indices() {
        if ch.is_ascii_digit() || (ch == '.' && start.is_some()) {
            if start.is_none() {
                start = Some(idx);
            }
        } else if let Some(s) = start {
            return clean[s..idx].replace(',', "").parse::<f64>().ok();
        }
    }
    start.and_then(|s| clean[s..].replace(',', "").parse::<f64>().ok())
}

pub fn extract_mod_strings(value: Option<&Value>) -> Vec<String> {
    let Some(arr) = value.and_then(|v| v.as_array()) else {
        return Vec::new();
    };
    arr.iter()
        .filter_map(|entry| {
            let raw = entry
                .as_str()
                .or_else(|| entry.get("description").and_then(|d| d.as_str()))
                .or_else(|| entry.get("text").and_then(|d| d.as_str()))?;
            let clean = strip_poe2_markup(raw).trim().to_owned();
            if clean.is_empty() {
                None
            } else {
                Some(clean)
            }
        })
        .collect()
}

fn property_number(item: &Value, names: &[&str]) -> Option<f64> {
    let props = item.get("properties")?.as_array()?;
    for prop in props {
        let name = strip_poe2_markup(prop.get("name").and_then(|v| v.as_str()).unwrap_or(""));
        if names
            .iter()
            .any(|candidate| name.eq_ignore_ascii_case(candidate))
        {
            if let Some(first_val) = prop
                .get("values")
                .and_then(|v| v.as_array())
                .and_then(|arr| arr.first())
                .and_then(|pair| pair.as_array())
                .and_then(|pair| pair.first())
                .and_then(|v| v.as_str())
            {
                if let Some(num) = parse_first_f64(first_val) {
                    return Some(num);
                }
            }
        }
    }
    None
}

fn collect_matched_hashes(item: &Value) -> Vec<String> {
    let mut hashes = Vec::new();
    let Some(obj) = item
        .get("extended")
        .and_then(|e| e.get("hashes"))
        .and_then(|h| h.as_object())
    else {
        return hashes;
    };
    for arr in obj.values() {
        if let Some(entries) = arr.as_array() {
            for entry in entries {
                if let Some(hash) = entry
                    .as_array()
                    .and_then(|pair| pair.first())
                    .and_then(|v| v.as_str())
                {
                    if !hashes.iter().any(|existing| existing == hash) {
                        hashes.push(hash.to_owned());
                    }
                }
            }
        }
    }
    hashes
}

pub fn parse_trade_listing(row: &Value) -> Option<TradeListing> {
    let id = row.get("id").and_then(|v| v.as_str())?.to_owned();
    let listing = row.get("listing")?;
    let item = row.get("item")?;

    let price = listing.get("price");
    let price_amount = price.and_then(|p| p.get("amount")).and_then(|v| v.as_f64());
    let price_currency = price
        .and_then(|p| p.get("currency"))
        .and_then(|v| v.as_str())
        .map(ToOwned::to_owned);
    let price_type = price
        .and_then(|p| p.get("type"))
        .and_then(|v| v.as_str())
        .map(ToOwned::to_owned);

    let indexed = listing
        .get("indexed")
        .and_then(|v| v.as_str())
        .map(ToOwned::to_owned);
    let account_obj = listing.get("account");
    let account = account_obj
        .and_then(|a| a.get("name"))
        .and_then(|v| v.as_str())
        .unwrap_or("Seller")
        .to_owned();
    let character = account_obj
        .and_then(|a| a.get("lastCharacterName"))
        .and_then(|v| v.as_str())
        .map(ToOwned::to_owned);
    let online_val = account_obj.and_then(|a| a.get("online"));
    let online = online_val.is_some_and(|v| !v.is_null());
    let afk = online_val
        .and_then(|v| v.get("status"))
        .and_then(|v| v.as_str())
        .is_some_and(|s| s.eq_ignore_ascii_case("afk"));

    let fee = listing.get("fee").and_then(|v| v.as_u64());
    let instant_buyout = fee.is_some()
        || listing
            .get("method")
            .and_then(|v| v.as_str())
            .is_some_and(|m| m.eq_ignore_ascii_case("merchant"));
    let whisper = listing
        .get("whisper")
        .and_then(|v| v.as_str())
        .map(ToOwned::to_owned);

    let name = strip_poe2_markup(item.get("name").and_then(|v| v.as_str()).unwrap_or(""))
        .trim()
        .to_owned();
    let type_line = strip_poe2_markup(
        item.get("typeLine")
            .and_then(|v| v.as_str())
            .or_else(|| item.get("baseType").and_then(|v| v.as_str()))
            .unwrap_or(""),
    )
    .trim()
    .to_owned();
    let base_type = strip_poe2_markup(
        item.get("baseType")
            .and_then(|v| v.as_str())
            .unwrap_or(&type_line),
    )
    .trim()
    .to_owned();

    let item_name = if !name.is_empty() {
        name
    } else {
        type_line.clone()
    };
    let item_base = if !base_type.is_empty() {
        base_type
    } else {
        type_line
    };
    let rarity = item
        .get("rarity")
        .and_then(|v| v.as_str())
        .unwrap_or("Normal")
        .to_owned();
    let ilvl = item
        .get("ilvl")
        .and_then(|v| v.as_u64())
        .and_then(|v| u32::try_from(v).ok());
    let corrupted = item
        .get("corrupted")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    let sockets = item
        .get("sockets")
        .and_then(|v| v.as_array())
        .map(|arr| arr.len() as u32)
        .unwrap_or(0);
    let quality = property_number(item, &["Quality"]).map(|n| n.round() as u32);

    let ext = item.get("extended");
    let dps = ext.and_then(|e| e.get("dps")).and_then(|v| v.as_f64());
    let pdps = ext.and_then(|e| e.get("pdps")).and_then(|v| v.as_f64());
    let edps = ext.and_then(|e| e.get("edps")).and_then(|v| v.as_f64());
    let armour = ext
        .and_then(|e| e.get("ar"))
        .and_then(|v| v.as_f64())
        .or_else(|| property_number(item, &["Armour"]));
    let evasion = ext
        .and_then(|e| e.get("ev"))
        .and_then(|v| v.as_f64())
        .or_else(|| property_number(item, &["Evasion Rating", "Evasion"]));
    let energy_shield = ext
        .and_then(|e| e.get("es"))
        .and_then(|v| v.as_f64())
        .or_else(|| property_number(item, &["Energy Shield"]));
    let block = ext
        .and_then(|e| e.get("block"))
        .and_then(|v| v.as_f64())
        .or_else(|| property_number(item, &["Block Chance", "Chance to Block"]));
    let spirit = ext
        .and_then(|e| e.get("spirit"))
        .and_then(|v| v.as_f64())
        .or_else(|| property_number(item, &["Spirit"]));

    Some(TradeListing {
        id,
        price_amount,
        price_currency,
        price_type,
        indexed,
        account,
        character,
        online,
        afk,
        instant_buyout,
        fee,
        whisper,
        item_name,
        item_base,
        rarity,
        ilvl,
        corrupted,
        sockets,
        quality,
        dps,
        pdps,
        edps,
        armour,
        evasion,
        energy_shield,
        block,
        spirit,
        implicit_mods: extract_mod_strings(item.get("implicitMods")),
        enchant_mods: extract_mod_strings(item.get("enchantMods")),
        fractured_mods: extract_mod_strings(item.get("fracturedMods")),
        desecrated_mods: extract_mod_strings(item.get("desecratedMods")),
        crafted_mods: extract_mod_strings(item.get("craftedMods")),
        explicit_mods: extract_mod_strings(item.get("explicitMods")),
        rune_mods: extract_mod_strings(item.get("runeMods")),
        matched_hashes: collect_matched_hashes(item),
    })
}

fn parse_error_message(body: &str, status: StatusCode) -> String {
    if let Ok(json) = serde_json::from_str::<Value>(body) {
        if let Some(msg) = json
            .get("error")
            .and_then(|e| e.get("message"))
            .and_then(|v| v.as_str())
        {
            return format!("PoE2 Trade returned an error: {msg}");
        }
    }
    format!("PoE2 Trade request failed ({}).", status.as_u16())
}

#[tauri::command]
pub async fn trade_leagues(
    window: WebviewWindow,
    state: tauri::State<'_, TradeState>,
) -> Result<Vec<TradeLeague>, String> {
    check_window(&window)?;
    {
        let inner = state
            .inner
            .lock()
            .map_err(|_| "Trade client is busy. Try again.")?;
        if let Some(cached) = &inner.leagues_cache {
            if cached.fetched_at.elapsed() < Duration::from_secs(LEAGUES_TTL_SECS) {
                return Ok(cached.leagues.clone());
            }
        }
    }

    let url = format!("{TRADE_BASE}/data/leagues");
    let resp = state
        .client
        .get(&url)
        .header("Accept", "application/json")
        .send()
        .await
        .map_err(|_| "Could not reach PoE2 Trade to load leagues.")?;
    let status = resp.status();
    let body = resp
        .text()
        .await
        .map_err(|_| "Could not read PoE2 Trade leagues.")?;
    if !status.is_success() {
        return Err(parse_error_message(&body, status));
    }
    let payload: Value =
        serde_json::from_str(&body).map_err(|_| "Unexpected PoE2 Trade league format.")?;
    let leagues: Vec<TradeLeague> = payload
        .get("result")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter(|row| row.get("realm").and_then(|v| v.as_str()) == Some("poe2"))
                .filter_map(|row| {
                    let id = row.get("id").and_then(|v| v.as_str())?.trim().to_owned();
                    let text = row
                        .get("text")
                        .and_then(|v| v.as_str())
                        .unwrap_or(&id)
                        .trim()
                        .to_owned();
                    if id.is_empty() {
                        None
                    } else {
                        Some(TradeLeague { id, text })
                    }
                })
                .collect()
        })
        .unwrap_or_default();

    if !leagues.is_empty() {
        if let Ok(mut inner) = state.inner.lock() {
            inner.leagues_cache = Some(CachedLeagues {
                fetched_at: Instant::now(),
                leagues: leagues.clone(),
            });
        }
    }
    Ok(leagues)
}

#[tauri::command]
pub async fn trade_price_check(
    window: WebviewWindow,
    state: tauri::State<'_, TradeState>,
    league: String,
    query: Value,
    max_listings: Option<usize>,
    force: Option<bool>,
) -> Result<TradePriceCheckResult, String> {
    check_window(&window)?;
    let league = validate_league(&league)?;
    if !query.is_object() {
        return Err("Invalid trade search query.".into());
    }
    let canonical_query =
        serde_json::to_string(&query).map_err(|_| "Could not encode trade search query.")?;
    if canonical_query.len() > 32 * 1024 {
        return Err("Trade search query is too large.".into());
    }
    let force_refresh = force.unwrap_or(false);
    let batch_size = max_listings.unwrap_or(10).clamp(1, 10);
    let cache_key = format!("{league}\0{canonical_query}");
    let now = Instant::now();

    let mut search_rate_summary;
    {
        let mut inner = state
            .inner
            .lock()
            .map_err(|_| "Trade client is busy. Try again.")?;
        inner.query_cache.retain(|_, entry| {
            entry.fetched_at.elapsed() < Duration::from_secs(QUERY_CACHE_TTL_SECS)
        });
        if !force_refresh {
            if let Some(hit) = inner.query_cache.get(&cache_key) {
                let mut cloned = hit.result.clone();
                cloned.cached = true;
                cloned.rate_limit = inner.search_limiter.summary(now);
                return Ok(cloned);
            }
        }
        if let Some(wait_secs) = inner.search_limiter.check_cooldown(now) {
            return Ok(TradePriceCheckResult {
                query_id: String::new(),
                trade_url: trade_web_url(&league, ""),
                league,
                total: 0,
                fetched_at: now_epoch_ms(),
                listings: Vec::new(),
                more_ids: Vec::new(),
                cached: false,
                rate_limit: inner.search_limiter.summary(now),
                rate_limited_secs: Some(wait_secs),
            });
        }
        inner.search_limiter.record_request(now);
        search_rate_summary = inner.search_limiter.summary(now);
    }

    let search_url = trade_search_api_url(&league)?;
    let search_resp = state
        .client
        .post(search_url)
        .header("Accept", "application/json")
        .header("Content-Type", "application/json")
        .body(canonical_query)
        .send()
        .await
        .map_err(|_| "Could not reach PoE2 Trade. Check your internet connection.")?;
    let search_status = search_resp.status();
    let search_headers = search_resp.headers().clone();
    let search_body = search_resp
        .text()
        .await
        .map_err(|_| "Could not read PoE2 Trade search response.")?;

    {
        if let Ok(mut inner) = state.inner.lock() {
            let at = Instant::now();
            inner
                .search_limiter
                .apply_headers(&search_headers, search_status, at);
            search_rate_summary = inner.search_limiter.summary(at);
            if search_status == StatusCode::TOO_MANY_REQUESTS {
                let wait = search_rate_summary.cooldown_secs.max(10);
                return Ok(TradePriceCheckResult {
                    query_id: String::new(),
                    trade_url: trade_web_url(&league, ""),
                    league,
                    total: 0,
                    fetched_at: now_epoch_ms(),
                    listings: Vec::new(),
                    more_ids: Vec::new(),
                    cached: false,
                    rate_limit: search_rate_summary,
                    rate_limited_secs: Some(wait),
                });
            }
        }
    }

    if !search_status.is_success() {
        return Err(parse_error_message(&search_body, search_status));
    }

    let search_json: Value =
        serde_json::from_str(&search_body).map_err(|_| "Unexpected PoE2 Trade search response.")?;
    let query_id = search_json
        .get("id")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_owned();
    let total = search_json
        .get("total")
        .and_then(|v| v.as_u64())
        .unwrap_or(0);
    let ids: Vec<String> = search_json
        .get("result")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|v| v.as_str().map(ToOwned::to_owned))
                .take(40)
                .collect()
        })
        .unwrap_or_default();

    let trade_url = trade_web_url(&league, &query_id);
    if ids.is_empty() || query_id.is_empty() {
        let empty_result = TradePriceCheckResult {
            query_id,
            trade_url,
            league,
            total,
            fetched_at: now_epoch_ms(),
            listings: Vec::new(),
            more_ids: Vec::new(),
            cached: false,
            rate_limit: search_rate_summary,
            rate_limited_secs: None,
        };
        if let Ok(mut inner) = state.inner.lock() {
            if inner.query_cache.len() >= QUERY_CACHE_MAX_ENTRIES {
                if let Some(oldest_key) = inner
                    .query_cache
                    .iter()
                    .min_by_key(|(_, entry)| entry.fetched_at)
                    .map(|(k, _)| k.clone())
                {
                    inner.query_cache.remove(&oldest_key);
                }
            }
            inner.query_cache.insert(
                cache_key,
                CachedQuery {
                    fetched_at: Instant::now(),
                    result: empty_result.clone(),
                },
            );
        }
        return Ok(empty_result);
    }

    let first_batch: Vec<String> = ids.iter().take(batch_size).cloned().collect();
    let more_ids: Vec<String> = ids.iter().skip(batch_size).cloned().collect();

    {
        let mut inner = state
            .inner
            .lock()
            .map_err(|_| "Trade client is busy. Try again.")?;
        let fetch_now = Instant::now();
        if let Some(wait_secs) = inner.fetch_limiter.check_cooldown(fetch_now) {
            return Ok(TradePriceCheckResult {
                query_id,
                trade_url,
                league,
                total,
                fetched_at: now_epoch_ms(),
                listings: Vec::new(),
                more_ids: ids,
                cached: false,
                rate_limit: inner.fetch_limiter.summary(fetch_now),
                rate_limited_secs: Some(wait_secs),
            });
        }
        inner.fetch_limiter.record_request(fetch_now);
    }

    let fetch_url = trade_fetch_url(&first_batch, &query_id)?;
    let fetch_resp = state
        .client
        .get(fetch_url)
        .header("Accept", "application/json")
        .send()
        .await
        .map_err(|_| "Could not load PoE2 Trade listings.")?;
    let fetch_status = fetch_resp.status();
    let fetch_headers = fetch_resp.headers().clone();
    let fetch_body = fetch_resp
        .text()
        .await
        .map_err(|_| "Could not read PoE2 Trade listings.")?;

    let mut fetch_rate_summary = search_rate_summary.clone();
    if let Ok(mut inner) = state.inner.lock() {
        let at = Instant::now();
        inner
            .fetch_limiter
            .apply_headers(&fetch_headers, fetch_status, at);
        fetch_rate_summary = inner.fetch_limiter.summary(at);
        if fetch_status == StatusCode::TOO_MANY_REQUESTS {
            let wait = fetch_rate_summary.cooldown_secs.max(10);
            return Ok(TradePriceCheckResult {
                query_id,
                trade_url,
                league,
                total,
                fetched_at: now_epoch_ms(),
                listings: Vec::new(),
                more_ids: ids,
                cached: false,
                rate_limit: fetch_rate_summary,
                rate_limited_secs: Some(wait),
            });
        }
    }

    if !fetch_status.is_success() {
        return Err(parse_error_message(&fetch_body, fetch_status));
    }

    let fetch_json: Value =
        serde_json::from_str(&fetch_body).map_err(|_| "Unexpected PoE2 Trade listing payload.")?;
    let listings: Vec<TradeListing> = fetch_json
        .get("result")
        .and_then(|v| v.as_array())
        .map(|arr| arr.iter().filter_map(parse_trade_listing).collect())
        .unwrap_or_default();

    let combined_limit = if fetch_rate_summary.remaining < search_rate_summary.remaining {
        fetch_rate_summary
    } else {
        search_rate_summary
    };

    let result = TradePriceCheckResult {
        query_id,
        trade_url,
        league,
        total,
        fetched_at: now_epoch_ms(),
        listings,
        more_ids,
        cached: false,
        rate_limit: combined_limit,
        rate_limited_secs: None,
    };

    if let Ok(mut inner) = state.inner.lock() {
        if inner.query_cache.len() >= QUERY_CACHE_MAX_ENTRIES {
            if let Some(oldest_key) = inner
                .query_cache
                .iter()
                .min_by_key(|(_, entry)| entry.fetched_at)
                .map(|(k, _)| k.clone())
            {
                inner.query_cache.remove(&oldest_key);
            }
        }
        inner.query_cache.insert(
            cache_key,
            CachedQuery {
                fetched_at: Instant::now(),
                result: result.clone(),
            },
        );
    }

    Ok(result)
}

#[tauri::command]
pub async fn trade_fetch_more(
    window: WebviewWindow,
    state: tauri::State<'_, TradeState>,
    league: String,
    query_id: String,
    ids: Vec<String>,
) -> Result<TradeFetchMoreResult, String> {
    check_window(&window)?;
    let _ = validate_league(&league)?;
    let query_id = validate_query_id(&query_id)?;
    let batch: Vec<String> = ids
        .into_iter()
        .map(|id| id.trim().to_owned())
        .filter(|id| {
            !id.is_empty() && id.len() <= 96 && id.chars().all(|c| c.is_ascii_alphanumeric())
        })
        .take(10)
        .collect();
    if batch.is_empty() {
        let rate_limit = state
            .inner
            .lock()
            .map(|mut inner| inner.fetch_limiter.summary(Instant::now()))
            .unwrap_or(TradeRateLimit {
                remaining: 1,
                limit: 1,
                window_secs: 4,
                cooldown_secs: 0,
            });
        return Ok(TradeFetchMoreResult {
            listings: Vec::new(),
            rate_limit,
            rate_limited_secs: None,
        });
    }

    {
        let mut inner = state
            .inner
            .lock()
            .map_err(|_| "Trade client is busy. Try again.")?;
        let now = Instant::now();
        if let Some(wait_secs) = inner.fetch_limiter.check_cooldown(now) {
            return Ok(TradeFetchMoreResult {
                listings: Vec::new(),
                rate_limit: inner.fetch_limiter.summary(now),
                rate_limited_secs: Some(wait_secs),
            });
        }
        inner.fetch_limiter.record_request(now);
    }

    let url = trade_fetch_url(&batch, &query_id)?;
    let resp = state
        .client
        .get(url)
        .header("Accept", "application/json")
        .send()
        .await
        .map_err(|_| "Could not load additional PoE2 Trade listings.")?;
    let status = resp.status();
    let headers = resp.headers().clone();
    let body = resp
        .text()
        .await
        .map_err(|_| "Could not read additional PoE2 Trade listings.")?;

    let mut rate_summary = TradeRateLimit {
        remaining: 1,
        limit: 12,
        window_secs: 4,
        cooldown_secs: 0,
    };
    if let Ok(mut inner) = state.inner.lock() {
        let at = Instant::now();
        inner.fetch_limiter.apply_headers(&headers, status, at);
        rate_summary = inner.fetch_limiter.summary(at);
        if status == StatusCode::TOO_MANY_REQUESTS {
            let wait = rate_summary.cooldown_secs.max(10);
            return Ok(TradeFetchMoreResult {
                listings: Vec::new(),
                rate_limit: rate_summary,
                rate_limited_secs: Some(wait),
            });
        }
    }

    if !status.is_success() {
        return Err(parse_error_message(&body, status));
    }

    let payload: Value =
        serde_json::from_str(&body).map_err(|_| "Unexpected PoE2 Trade listing payload.")?;
    let listings = payload
        .get("result")
        .and_then(|v| v.as_array())
        .map(|arr| arr.iter().filter_map(parse_trade_listing).collect())
        .unwrap_or_default();

    Ok(TradeFetchMoreResult {
        listings,
        rate_limit: rate_summary,
        rate_limited_secs: None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use reqwest::header::HeaderValue;

    #[test]
    fn strips_poe2_markup_links_cleanly() {
        assert_eq!(
            strip_poe2_markup("[Critical|Critical Hit] Chance"),
            "Critical Hit Chance"
        );
        assert_eq!(
            strip_poe2_markup("79% increased [Physical] Damage"),
            "79% increased Physical Damage"
        );
        assert_eq!(
            strip_poe2_markup("Adds 4 to 7 [Fire|Fire] Damage"),
            "Adds 4 to 7 Fire Damage"
        );
    }

    #[test]
    fn parses_rate_limit_headers_and_enforces_cooldown() {
        let mut limiter = PolicyLimiter::new(&[(5, 10, 60)]);
        let mut headers = HeaderMap::new();
        headers.insert(
            "x-rate-limit-ip",
            HeaderValue::from_static("5:10:60,15:60:300"),
        );
        headers.insert(
            "x-rate-limit-ip-state",
            HeaderValue::from_static("5:10:0,5:60:0"),
        );
        let now = Instant::now();
        limiter.apply_headers(&headers, StatusCode::OK, now);
        assert!(limiter.check_cooldown(now).is_some());
        let summary = limiter.summary(now);
        assert_eq!(summary.remaining, 0);
        assert_eq!(summary.limit, 5);

        let mut penalty_headers = HeaderMap::new();
        penalty_headers.insert(
            "x-rate-limit-ip-state",
            HeaderValue::from_static("5:10:60,5:60:0"),
        );
        penalty_headers.insert("retry-after", HeaderValue::from_static("30"));
        limiter.apply_headers(&penalty_headers, StatusCode::TOO_MANY_REQUESTS, now);
        assert!(limiter.check_cooldown(now).unwrap() >= 30);
    }

    #[test]
    fn clamps_a_penalty_header_at_u64_max() {
        let mut limiter = PolicyLimiter::new(&[(5, 10, 60)]);
        let mut headers = HeaderMap::new();
        headers.insert(
            "x-rate-limit-ip-state",
            HeaderValue::from_str(&format!("1:10:{}", u64::MAX)).unwrap(),
        );
        let now = Instant::now();
        limiter.apply_headers(&headers, StatusCode::OK, now);
        assert_eq!(limiter.check_cooldown(now), Some(3600));
        assert_eq!(
            limiter.check_cooldown(now + Duration::from_secs(3600)),
            None
        );
    }

    #[test]
    fn uses_remaining_penalty_instead_of_the_full_rule_penalty() {
        let mut limiter = PolicyLimiter::new(&[(5, 10, 60)]);
        let mut headers = HeaderMap::new();
        headers.insert("x-rate-limit-ip", HeaderValue::from_static("5:10:1800"));
        headers.insert("x-rate-limit-ip-state", HeaderValue::from_static("1:10:12"));
        let now = Instant::now();
        limiter.apply_headers(&headers, StatusCode::OK, now);
        assert_eq!(limiter.check_cooldown(now), Some(12));
        headers.insert("x-rate-limit-ip-state", HeaderValue::from_static("1:10:10"));
        limiter.apply_headers(&headers, StatusCode::OK, now + Duration::from_secs(2));
        assert_eq!(limiter.check_cooldown(now + Duration::from_secs(12)), None);
    }

    #[test]
    fn parses_trade2_fetch_listing_objects_and_buyout_fees() {
        let sample = serde_json::json!({
            "id": "abc123",
            "listing": {
                "method": "psapi",
                "indexed": "2026-12-06T20:14:27Z",
                "price": { "type": "~b/o", "amount": 2.5, "currency": "divine" },
                "fee": 20097,
                "account": {
                    "name": "Exile#1234",
                    "online": { "league": "Forbidden Rites", "status": "afk" },
                    "lastCharacterName": "DeadeyeTester"
                },
                "whisper": "@DeadeyeTester Hi, I would like to buy your Gale Song"
            },
            "item": {
                "name": "Gale Song",
                "typeLine": "Gemini Bow",
                "baseType": "Gemini Bow",
                "rarity": "Rare",
                "ilvl": 82,
                "corrupted": true,
                "sockets": [{ "group": 0 }, { "group": 0 }],
                "properties": [
                    { "name": "Quality", "values": [["+20%", 1]] },
                    { "name": "Spirit", "values": [["30", 0]] }
                ],
                "implicitMods": ["+2 [Projectile|Projectile]"],
                "craftedMods": [{ "description": "+35% to [Fire] Resistance" }],
                "explicitMods": [
                    { "description": "140% increased [Physical] Damage" },
                    "+4 to Level of all [Projectile] Skills"
                ],
                "extended": {
                    "dps": 412.5,
                    "pdps": 340.0,
                    "edps": 72.5,
                    "hashes": {
                        "explicit": [["explicit.stat_1509134228", [0]], ["explicit.stat_1202301673", [1]]]
                    }
                }
            }
        });
        let parsed = parse_trade_listing(&sample).expect("listing should parse");
        assert_eq!(parsed.id, "abc123");
        assert_eq!(parsed.price_amount, Some(2.5));
        assert_eq!(parsed.price_currency.as_deref(), Some("divine"));
        assert!(parsed.instant_buyout);
        assert_eq!(parsed.fee, Some(20097));
        assert!(parsed.online);
        assert!(parsed.afk);
        assert_eq!(parsed.sockets, 2);
        assert_eq!(parsed.quality, Some(20));
        assert_eq!(parsed.spirit, Some(30.0));
        assert_eq!(parsed.dps, Some(412.5));
        assert_eq!(parsed.crafted_mods, ["+35% to Fire Resistance"]);
        assert_eq!(parsed.explicit_mods[0], "140% increased Physical Damage");
        assert_eq!(
            parsed.explicit_mods[1],
            "+4 to Level of all Projectile Skills"
        );
        assert_eq!(parsed.matched_hashes.len(), 2);
    }
}
