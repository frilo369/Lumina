use reqwest::{header::HeaderMap, Client, StatusCode, Url};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    collections::{HashMap, VecDeque},
    sync::Mutex,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use tauri::Webview;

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
    #[serde(skip_serializing_if = "Option::is_none")]
    pub gone: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub in_demand: Option<bool>,
    pub fee: Option<u64>,
    pub whisper: Option<String>,
    pub item_name: String,
    pub item_base: String,
    pub rarity: String,
    pub ilvl: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub area_level: Option<u32>,
    pub corrupted: bool,
    pub mirrored: bool,
    pub unidentified: bool,
    pub split: bool,
    pub stack_size: Option<u32>,
    pub sockets: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub gem_sockets: Option<u32>,
    pub quality: Option<u32>,
    pub dps: Option<f64>,
    pub pdps: Option<f64>,
    pub edps: Option<f64>,
    pub aps: Option<f64>,
    pub crit: Option<f64>,
    pub armour: Option<f64>,
    pub evasion: Option<f64>,
    pub energy_shield: Option<f64>,
    pub runic_ward: Option<f64>,
    pub block: Option<f64>,
    pub spirit: Option<f64>,
    pub gem_level: Option<u32>,
    pub map_tier: Option<u32>,
    pub map_iir: Option<u32>,
    pub map_packsize: Option<f64>,
    pub map_bonus: Option<f64>,
    pub map_rare_monsters: Option<f64>,
    pub map_magic_monsters: Option<f64>,
    pub reload_time: Option<f64>,
    pub map_revives: Option<u32>,
    pub implicit_mods: Vec<String>,
    pub enchant_mods: Vec<String>,
    pub fractured_mods: Vec<String>,
    pub desecrated_mods: Vec<String>,
    pub crafted_mods: Vec<String>,
    pub explicit_mods: Vec<String>,
    pub rune_mods: Vec<String>,
    pub sanctum_mods: Vec<String>,
    pub mutated_mods: Vec<String>,
    pub granted_skills: Vec<String>,
    pub matched_hashes: Vec<String>,
    #[serde(skip_serializing_if = "HashMap::is_empty")]
    pub mod_tiers: HashMap<String, Vec<Option<String>>>,
    pub double_corrupted: bool,
    pub sanctified: bool,
    pub unidentified_tier: Option<u32>,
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
    pub missing_details: usize,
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
                    if self.last_updated.is_some_and(|at| front <= at) {
                        bucket.server_used = bucket.server_used.saturating_sub(1);
                    }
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
        let rule_names: Vec<String> = headers
            .get("x-rate-limit-rules")
            .and_then(|v| v.to_str().ok())
            .map(|raw| {
                raw.split(',')
                    .map(|name| name.trim().to_ascii_lowercase())
                    .filter(|name| !name.is_empty())
                    .collect()
            })
            .filter(|names: &Vec<String>| !names.is_empty())
            .unwrap_or_else(|| vec!["ip".to_owned()]);
        let selected_rule = rule_names
            .iter()
            .find(|name| name.as_str() == "ip")
            .or_else(|| rule_names.first())
            .map(String::as_str)
            .unwrap_or("ip");
        let limit_key = format!("x-rate-limit-{selected_rule}");
        let state_key = format!("x-rate-limit-{selected_rule}-state");
        let limit_header = headers
            .get(&limit_key)
            .and_then(|v| v.to_str().ok())
            .map(parse_rate_triples);
        let state_header = headers
            .get(&state_key)
            .and_then(|v| v.to_str().ok())
            .map(parse_rate_triples);
        // Check penalty across every advertised rule in case a secondary rule blocks us.
        let mut max_penalty = state_header
            .iter()
            .flatten()
            .map(|(_, _, active_penalty)| *active_penalty)
            .max()
            .unwrap_or(0);
        for rule in &rule_names {
            if rule == selected_rule {
                continue;
            }
            if let Some(states) = headers
                .get(format!("x-rate-limit-{rule}-state"))
                .and_then(|v| v.to_str().ok())
                .map(parse_rate_triples)
            {
                if let Some(p) = states.into_iter().map(|(_, _, p)| p).max() {
                    max_penalty = max_penalty.max(p);
                }
            }
        }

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

        if max_penalty > 0 {
            self.block_for(now, max_penalty.min(3600));
        }

        if status == StatusCode::TOO_MANY_REQUESTS {
            let retry_secs = headers
                .get("retry-after")
                .and_then(|v| v.to_str().ok())
                .and_then(|s| s.trim().parse::<u64>().ok())
                .unwrap_or(15)
                .clamp(1, 3600);
            self.block_for(now, retry_secs);
        }
    }

    fn block_for(&mut self, now: Instant, seconds: u64) {
        if let Some(target) = now.checked_add(Duration::from_secs(seconds)) {
            self.blocked_until = Some(self.blocked_until.map_or(target, |p| p.max(target)));
        }
    }

    fn summary(&mut self, now: Instant) -> TradeRateLimit {
        let cooldown_secs = self.check_cooldown(now).unwrap_or(0);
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
    leagues_limiter: PolicyLimiter,
    leagues_cache: Option<CachedLeagues>,
    query_cache: HashMap<String, CachedQuery>,
}

impl Default for TradeInner {
    fn default() -> Self {
        Self {
            search_limiter: PolicyLimiter::new(&[(5, 10, 60), (15, 60, 300), (30, 300, 1800)]),
            fetch_limiter: PolicyLimiter::new(&[(12, 4, 10), (16, 12, 300), (50, 300, 300)]),
            leagues_limiter: PolicyLimiter::new(&[(5, 10, 60), (15, 60, 300), (30, 300, 1800)]),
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

fn check_window(webview: &Webview) -> Result<(), String> {
    if matches!(webview.label(), "main" | "overlay") && webview.window().label() == webview.label()
    {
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
        // Trade2 issued 251-byte handles in 1.0. Treat these as opaque, bounded URL segments.
        || trimmed.len() > 4096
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
        let thousands_sep = ch == ','
            && start.is_some()
            && clean[idx + 1..]
                .chars()
                .next()
                .is_some_and(|c| c.is_ascii_digit());
        if ch.is_ascii_digit() || (ch == '.' && start.is_some()) || thousands_sep {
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

fn extract_granted_skills(value: Option<&Value>) -> Vec<String> {
    let Some(arr) = value.and_then(|v| v.as_array()) else {
        return Vec::new();
    };
    arr.iter()
        .filter_map(|entry| {
            if let Some(raw) = entry.as_str() {
                let clean = strip_poe2_markup(raw).trim().to_owned();
                return (!clean.is_empty()).then_some(clean);
            }
            let name = entry
                .get("name")
                .and_then(|v| v.as_str())
                .map(strip_poe2_markup)
                .map(|s| s.trim().to_owned())
                .unwrap_or_default();
            if name.is_empty() {
                let raw = entry
                    .get("description")
                    .or_else(|| entry.get("text"))
                    .and_then(|v| v.as_str())?;
                let clean = strip_poe2_markup(raw).trim().to_owned();
                return (!clean.is_empty()).then_some(clean);
            }
            let level = entry
                .get("values")
                .and_then(|v| v.as_array())
                .and_then(|rows| rows.first())
                .and_then(|pair| pair.as_array())
                .and_then(|pair| pair.first())
                .and_then(|v| v.as_str())
                .map(strip_poe2_markup)
                .map(|s| s.trim().to_owned())
                .filter(|s| !s.is_empty());
            if let Some(lvl) = level {
                // Trade2 also uses a property layout: name="Grants Skill",
                // values=[["Parry", 0]]. The value is the entire skill description.
                if name
                    .trim_end_matches(':')
                    .eq_ignore_ascii_case("Grants Skill")
                {
                    return Some(if lvl.to_ascii_lowercase().starts_with("grants skill:") {
                        lvl
                    } else {
                        format!("Grants Skill: {lvl}")
                    });
                }
                let lvl_text = if lvl.to_ascii_lowercase().starts_with("level ") {
                    lvl
                } else {
                    format!("Level {lvl}")
                };
                Some(format!("Grants Skill: {lvl_text} {name}"))
            } else if name.to_ascii_lowercase().starts_with("grants skill") {
                Some(name)
            } else {
                Some(format!("Grants Skill: {name}"))
            }
        })
        .collect()
}

fn first_property_f64(prop: &Value) -> Option<f64> {
    let first_val = prop
        .get("values")?
        .as_array()?
        .first()?
        .as_array()?
        .first()?
        .as_str()?;
    parse_first_f64(first_val)
}

fn property_number(item: &Value, names: &[&str]) -> Option<f64> {
    let props = item.get("properties")?.as_array()?;
    for prop in props {
        let name = strip_poe2_markup(prop.get("name").and_then(|v| v.as_str()).unwrap_or(""));
        if names
            .iter()
            .any(|candidate| name.eq_ignore_ascii_case(candidate))
        {
            if let Some(num) = first_property_f64(prop) {
                return Some(num);
            }
        }
    }
    None
}

fn quality_number(item: &Value) -> Option<u32> {
    if let Some(num) = property_number(item, &["Quality"]) {
        return Some(num.round() as u32);
    }
    let props = item.get("properties")?.as_array()?;
    for prop in props {
        let name = strip_poe2_markup(prop.get("name").and_then(|v| v.as_str()).unwrap_or(""));
        let lower = name.trim().to_ascii_lowercase();
        if lower.starts_with("quality (") && lower.ends_with(')') {
            if let Some(num) = first_property_f64(prop) {
                return Some(num.round() as u32);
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

// Trade2 has used both inline metadata and a legacy hash-to-metadata link.
// Keep this presentation evidence separate from price matching/stat hashes.
fn trade_mod_tiers(item: &Value) -> HashMap<String, Vec<Option<String>>> {
    let fields = [
        ("implicit", "implicitMods", "implicit_mods"),
        ("enchant", "enchantMods", "enchant_mods"),
        ("fractured", "fracturedMods", "fractured_mods"),
        ("desecrated", "desecratedMods", "desecrated_mods"),
        ("crafted", "craftedMods", "crafted_mods"),
        ("explicit", "explicitMods", "explicit_mods"),
        ("rune", "runeMods", "rune_mods"),
        ("sanctum", "sanctumMods", "sanctum_mods"),
        ("mutated", "mutatedMods", "mutated_mods"),
    ];
    let mut result = HashMap::new();
    let extended = item.get("extended");
    let metadata = extended.and_then(|ext| ext.get("mods"));
    let hashes = extended.and_then(|ext| ext.get("hashes"));
    for (origin, api_key, output_key) in fields {
        let Some(entries) = item.get(api_key).and_then(Value::as_array) else {
            continue;
        };
        let tiers: Vec<_> = entries
            .iter()
            .enumerate()
            .filter_map(|(index, entry)| {
                // Match extract_mod_strings' retention, but use the original
                // zero-based position before any discarded display lines.
                let raw = entry
                    .as_str()
                    .or_else(|| entry.get("description").and_then(Value::as_str))
                    .or_else(|| entry.get("text").and_then(Value::as_str))?;
                if strip_poe2_markup(raw).trim().is_empty() {
                    return None;
                }

                let mut labels = Vec::new();
                if let Some(inline) = entry.get("mods").and_then(Value::as_array) {
                    labels.extend(inline.iter().filter_map(read_affix_tier));
                } else if entry.is_string() {
                    let indices = hashes
                        .and_then(|map| map.get(origin))
                        .and_then(|rows| rows.get(index))
                        .and_then(|pair| pair.get(1))
                        .and_then(Value::as_array);
                    if let (Some(indices), Some(metadata)) =
                        (indices, metadata.and_then(|map| map.get(origin)))
                    {
                        labels.extend(indices.iter().filter_map(|value| {
                            let i = usize::try_from(value.as_u64()?).ok()?;
                            read_affix_tier(metadata.get(i)?)
                        }));
                    }
                }
                Some((!labels.is_empty()).then(|| labels.join(" + ")))
            })
            .collect();
        if tiers.iter().any(Option::is_some) {
            result.insert(output_key.to_owned(), tiers);
        }
    }
    result
}

fn read_affix_tier(data: &Value) -> Option<&str> {
    // Known Trade2 tier labels are P<n>/S<n>. An empty, malformed or future
    // label is absent evidence, never a new inferred tier.
    let label = data.get("tier")?.as_str()?.trim();
    let (prefix, digits) = label.as_bytes().split_first()?;
    if matches!(prefix, b'P' | b'S')
        && !digits.is_empty()
        && digits.len() <= 3
        && digits.iter().all(u8::is_ascii_digit)
        && digits.iter().any(|digit| *digit != b'0')
    {
        Some(label)
    } else {
        None
    }
}

// Gem support slots are not equipment rune sockets. When a listing embeds
// multiple skills, no one slot count can truthfully describe the listing.
fn listing_gem_sockets(item: &Value) -> Option<u32> {
    let observed = |value: &Value| {
        let slots = value.as_array()?;
        (!slots.is_empty() && slots.len() <= 32 && slots.iter().all(Value::is_string))
            .then_some(slots.len() as u32)
    };
    if let Some(slots) = item.get("gemSockets") {
        return observed(slots);
    }
    let mut socketed = item
        .get("socketedItems")?
        .as_array()?
        .iter()
        .filter_map(|skill| skill.get("gemSockets"));
    let slots = socketed.next()?;
    if socketed.next().is_some() {
        return None;
    }
    observed(slots)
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
        // Keep missing accounts distinct from a real seller with this display name.
        .map(str::trim)
        .unwrap_or_default()
        .to_owned();
    let character = account_obj
        .and_then(|a| a.get("lastCharacterName"))
        .and_then(|v| v.as_str())
        .map(ToOwned::to_owned);
    let online_val = account_obj.and_then(|a| a.get("online"));
    let online = online_val.is_some_and(|v| v.is_object() || v.as_bool() == Some(true));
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
    let area_level = property_number(item, &["Area Level"]).map(|n| n.round() as u32);
    let ilvl = item
        .get("ilvl")
        .and_then(|v| v.as_u64())
        .filter(|&v| v > 0)
        .and_then(|v| u32::try_from(v).ok());
    let double_corrupted = item.get("doubleCorrupted").and_then(Value::as_bool) == Some(true);
    let corrupted =
        double_corrupted || item.get("corrupted").and_then(Value::as_bool) == Some(true);
    let mirrored = item.get("mirrored").and_then(Value::as_bool) == Some(true)
        || item.get("duplicated").and_then(Value::as_bool) == Some(true);
    let unidentified = item.get("identified").and_then(Value::as_bool) == Some(false);
    let unidentified_tier = unidentified
        .then(|| item.get("unidentifiedTier").and_then(Value::as_u64))
        .flatten()
        .and_then(|tier| u32::try_from(tier).ok())
        .filter(|tier| *tier > 0);
    let sanctified = item.get("sanctified").and_then(Value::as_bool) == Some(true);
    let split = item.get("split").and_then(|v| v.as_bool()).unwrap_or(false);
    let stack_size = item
        .get("stackSize")
        .and_then(|v| v.as_u64())
        .filter(|&v| v > 1)
        .and_then(|v| u32::try_from(v).ok());
    let sockets = item
        .get("sockets")
        .and_then(|v| v.as_array())
        .map(|arr| arr.len() as u32)
        .unwrap_or(0);
    let quality = quality_number(item);

    let ext = item.get("extended");
    let dps = ext.and_then(|e| e.get("dps")).and_then(|v| v.as_f64());
    let pdps = ext.and_then(|e| e.get("pdps")).and_then(|v| v.as_f64());
    let edps = ext.and_then(|e| e.get("edps")).and_then(|v| v.as_f64());
    let aps = ext
        .and_then(|e| e.get("aps"))
        .and_then(|v| v.as_f64())
        .or_else(|| property_number(item, &["Attacks per Second"]));
    let crit = ext
        .and_then(|e| e.get("crit"))
        .and_then(|v| v.as_f64())
        .or_else(|| property_number(item, &["Critical Hit Chance"]));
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
    let runic_ward = ext
        .and_then(|e| e.get("ward"))
        .and_then(|v| v.as_f64())
        .or_else(|| property_number(item, &["Runic Ward"]));
    let block = ext
        .and_then(|e| e.get("block"))
        .and_then(|v| v.as_f64())
        .or_else(|| property_number(item, &["Block Chance", "Chance to Block"]));
    let spirit = ext
        .and_then(|e| e.get("spirit"))
        .and_then(|v| v.as_f64())
        .or_else(|| property_number(item, &["Spirit"]));
    let gem_level = if rarity.eq_ignore_ascii_case("Gem")
        || item.get("frameType").and_then(|v| v.as_u64()) == Some(4)
        || item_base.to_ascii_lowercase().contains("gem")
    {
        property_number(item, &["Level"]).map(|n| n.round() as u32)
    } else {
        None
    };
    let map_tier = property_number(item, &["Waystone Tier", "Map Tier"]).map(|n| n.round() as u32);
    let map_iir = property_number(item, &["Item Rarity"]).map(|n| n.round() as u32);
    let map_revives =
        property_number(item, &["Revives Available", "Revives"]).map(|n| n.round() as u32);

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
        gone: row.get("gone").and_then(Value::as_bool),
        in_demand: listing.get("in_demand").and_then(Value::as_bool),
        fee,
        whisper,
        item_name,
        item_base,
        rarity,
        ilvl,
        area_level,
        corrupted,
        mirrored,
        unidentified,
        split,
        stack_size,
        sockets,
        gem_sockets: listing_gem_sockets(item),
        quality,
        dps,
        pdps,
        edps,
        aps,
        crit,
        armour,
        evasion,
        energy_shield,
        runic_ward,
        block,
        spirit,
        gem_level,
        map_tier,
        map_iir,
        map_packsize: property_number(item, &["Monster Pack Size", "Pack Size"]),
        map_bonus: property_number(item, &["Waystone Drop Chance"]),
        map_rare_monsters: property_number(item, &["Monster Rarity"]),
        map_magic_monsters: property_number(item, &["Monster Effectiveness"]),
        reload_time: property_number(item, &["Reload Time"]),
        map_revives,
        implicit_mods: extract_mod_strings(item.get("implicitMods")),
        enchant_mods: extract_mod_strings(item.get("enchantMods")),
        fractured_mods: extract_mod_strings(item.get("fracturedMods")),
        desecrated_mods: extract_mod_strings(item.get("desecratedMods")),
        crafted_mods: extract_mod_strings(item.get("craftedMods")),
        explicit_mods: extract_mod_strings(item.get("explicitMods")),
        rune_mods: extract_mod_strings(item.get("runeMods")),
        sanctum_mods: extract_mod_strings(item.get("sanctumMods")),
        mutated_mods: extract_mod_strings(item.get("mutatedMods")),
        granted_skills: extract_granted_skills(item.get("grantedSkills")),
        matched_hashes: collect_matched_hashes(item),
        mod_tiers: trade_mod_tiers(item),
        double_corrupted,
        sanctified,
        unidentified_tier,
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
    match status.as_u16() {
        403 => "PoE2 Trade blocked this request (403). Open the search in your browser to verify access.".into(),
        502..=504 => format!("PoE2 Trade is temporarily unavailable ({}). Try again shortly.", status.as_u16()),
        code => format!("PoE2 Trade request failed ({code})."),
    }
}

fn format_reqwest_error(err: &reqwest::Error, default_msg: &str) -> String {
    if err.is_timeout() {
        "PoE2 Trade timed out. Try again or open the search in your browser.".into()
    } else {
        default_msg.into()
    }
}

#[tauri::command]
pub async fn trade_leagues(
    webview: Webview,
    state: tauri::State<'_, TradeState>,
) -> Result<Vec<TradeLeague>, String> {
    check_window(&webview)?;
    {
        let mut inner = state
            .inner
            .lock()
            .map_err(|_| "Trade client is busy. Try again.")?;
        if let Some(cached) = &inner.leagues_cache {
            if cached.fetched_at.elapsed() < Duration::from_secs(LEAGUES_TTL_SECS) {
                return Ok(cached.leagues.clone());
            }
        }
        if let Some(wait) = inner.leagues_limiter.check_cooldown(Instant::now()) {
            return Err(format!(
                "PoE2 Trade rate limit cooling down while loading leagues. Try again in {wait}s."
            ));
        }
        inner.leagues_limiter.record_request(Instant::now());
    }

    let url = format!("{TRADE_BASE}/data/leagues");
    let resp = state
        .client
        .get(&url)
        .header("Accept", "application/json")
        .send()
        .await
        .map_err(|err| format_reqwest_error(&err, "Could not reach PoE2 Trade to load leagues."))?;
    let status = resp.status();
    let headers = resp.headers().clone();
    let body = resp
        .text()
        .await
        .map_err(|_| "Could not read PoE2 Trade leagues.")?;
    if let Ok(mut inner) = state.inner.lock() {
        inner
            .leagues_limiter
            .apply_headers(&headers, status, Instant::now());
    }
    if status == StatusCode::TOO_MANY_REQUESTS {
        return Err(
            "PoE2 Trade rate limit cooling down while loading leagues. Try again shortly.".into(),
        );
    }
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
    webview: Webview,
    state: tauri::State<'_, TradeState>,
    league: String,
    query: Value,
    max_listings: Option<usize>,
    force: Option<bool>,
) -> Result<TradePriceCheckResult, String> {
    check_window(&webview)?;
    run_price_check(&state, league, query, max_listings, force).await
}

fn parse_search(json: &Value) -> Result<(String, u64, Vec<String>), String> {
    let err = "Unexpected PoE2 Trade search data. Try opening Trade in your browser.";
    #[cfg(test)]
    if std::env::var_os("LUMINA_QA_QUERY").is_some() {
        println!(
            "Trade summary: id length {}, result length {:?}, total {:?}",
            json["id"].as_str().map_or(0, str::len),
            json["result"].as_array().map(Vec::len),
            json["total"].as_u64()
        );
    }
    let id = validate_query_id(json["id"].as_str().ok_or(err)?)?;
    let total = json["total"].as_u64().ok_or(err)?;
    let rows = json["result"].as_array().ok_or(err)?;
    let mut ids = Vec::new();
    for row in rows.iter().take(40) {
        let value = row
            .as_str()
            .filter(|s| {
                !s.is_empty() && s.len() <= 96 && s.chars().all(|c| c.is_ascii_alphanumeric())
            })
            .ok_or(err)?;
        if !ids.iter().any(|id| id == value) {
            ids.push(value.to_owned());
        }
    }
    if (total == 0) != ids.is_empty() {
        return Err(
            "Trade returned an incomplete match list. Refresh or open Trade in your browser."
                .into(),
        );
    }
    Ok((id, total, ids))
}

fn parse_listings(json: &Value) -> Result<Vec<TradeListing>, String> {
    let error = "Unexpected PoE2 Trade listing format. Open Trade to inspect listings.";
    let rows = json["result"].as_array().ok_or(error)?;
    let mut listings = Vec::new();
    for row in rows.iter().filter(|r| !r.is_null()) {
        let listing = parse_trade_listing(row).ok_or(error)?;
        if !listings.iter().any(|l: &TradeListing| l.id == listing.id) {
            listings.push(listing);
        }
    }
    Ok(listings)
}

fn parse_requested_listings(json: &Value, batch: &[String]) -> Result<Vec<TradeListing>, String> {
    let listings = parse_listings(json)?;
    if listings.iter().any(|row| !batch.contains(&row.id)) {
        return Err(
            "Trade returned unexpected listing details. Refresh or open Trade in your browser."
                .into(),
        );
    }
    let mut by_id: HashMap<_, _> = listings
        .into_iter()
        .map(|row| (row.id.clone(), row))
        .collect();
    Ok(batch.iter().filter_map(|id| by_id.remove(id)).collect())
}

fn store_cached_query(
    cache: &mut HashMap<String, CachedQuery>,
    key: String,
    result: TradePriceCheckResult,
) {
    if cache.len() >= QUERY_CACHE_MAX_ENTRIES {
        if let Some(oldest_key) = cache
            .iter()
            .min_by_key(|(_, entry)| entry.fetched_at)
            .map(|(k, _)| k.clone())
        {
            cache.remove(&oldest_key);
        }
    }
    cache.insert(
        key,
        CachedQuery {
            fetched_at: Instant::now(),
            result,
        },
    );
}

async fn run_price_check(
    state: &TradeState,
    league: String,
    query: Value,
    max_listings: Option<usize>,
    force: Option<bool>,
) -> Result<TradePriceCheckResult, String> {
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
    let cache_key = format!("{league}\0{batch_size}\0{canonical_query}");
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
        let search_wait = inner.search_limiter.check_cooldown(now);
        let fetch_wait = inner.fetch_limiter.check_cooldown(now);
        if search_wait.is_some() || fetch_wait.is_some() {
            let wait_secs = search_wait.unwrap_or(0).max(fetch_wait.unwrap_or(0));
            let rate_limit = if fetch_wait.unwrap_or(0) > search_wait.unwrap_or(0) {
                inner.fetch_limiter.summary(now)
            } else {
                inner.search_limiter.summary(now)
            };
            return Ok(TradePriceCheckResult {
                query_id: String::new(),
                trade_url: trade_web_url(&league, ""),
                league,
                total: 0,
                fetched_at: now_epoch_ms(),
                listings: Vec::new(),
                more_ids: Vec::new(),
                missing_details: 0,
                cached: false,
                rate_limit,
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
        .map_err(|err| {
            format_reqwest_error(
                &err,
                "Could not reach PoE2 Trade. Check your internet connection.",
            )
        })?;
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
                let wait = search_rate_summary.cooldown_secs.max(1);
                return Ok(TradePriceCheckResult {
                    query_id: String::new(),
                    trade_url: trade_web_url(&league, ""),
                    league,
                    total: 0,
                    fetched_at: now_epoch_ms(),
                    listings: Vec::new(),
                    more_ids: Vec::new(),
                    missing_details: 0,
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
    let (query_id, total, ids) = parse_search(&search_json)?;

    let trade_url = trade_web_url(&league, &query_id);
    if ids.is_empty() {
        let empty_result = TradePriceCheckResult {
            query_id,
            trade_url,
            league,
            total,
            fetched_at: now_epoch_ms(),
            listings: Vec::new(),
            more_ids: Vec::new(),
            missing_details: 0,
            cached: false,
            rate_limit: search_rate_summary,
            rate_limited_secs: None,
        };
        if let Ok(mut inner) = state.inner.lock() {
            store_cached_query(&mut inner.query_cache, cache_key, empty_result.clone());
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
                missing_details: 0,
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
        .map_err(|err| format_reqwest_error(&err, "Could not load PoE2 Trade listings."))?;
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
            let wait = fetch_rate_summary.cooldown_secs.max(1);
            return Ok(TradePriceCheckResult {
                query_id,
                trade_url,
                league,
                total,
                fetched_at: now_epoch_ms(),
                listings: Vec::new(),
                more_ids: ids,
                missing_details: 0,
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
    let listings = parse_requested_listings(&fetch_json, &first_batch)?;
    let missing_details = first_batch.len() - listings.len();

    let mut combined_limit = if fetch_rate_summary.remaining < search_rate_summary.remaining {
        fetch_rate_summary.clone()
    } else {
        search_rate_summary.clone()
    };
    combined_limit.cooldown_secs = search_rate_summary
        .cooldown_secs
        .max(fetch_rate_summary.cooldown_secs);

    let result = TradePriceCheckResult {
        query_id,
        trade_url,
        league,
        total,
        fetched_at: now_epoch_ms(),
        listings,
        more_ids,
        missing_details,
        cached: false,
        rate_limit: combined_limit,
        rate_limited_secs: None,
    };

    if result.total == 0 || !result.listings.is_empty() {
        if let Ok(mut inner) = state.inner.lock() {
            store_cached_query(&mut inner.query_cache, cache_key, result.clone());
        }
    }

    Ok(result)
}

#[tauri::command]
pub async fn trade_fetch_more(
    webview: Webview,
    state: tauri::State<'_, TradeState>,
    league: String,
    query_id: String,
    ids: Vec<String>,
) -> Result<TradeFetchMoreResult, String> {
    check_window(&webview)?;
    fetch_page(&state, league, query_id, ids).await
}

async fn fetch_page(
    state: &TradeState,
    league: String,
    query_id: String,
    ids: Vec<String>,
) -> Result<TradeFetchMoreResult, String> {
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
        .map_err(|err| {
            format_reqwest_error(&err, "Could not load additional PoE2 Trade listings.")
        })?;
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
            let wait = rate_summary.cooldown_secs.max(1);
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
    let listings = parse_requested_listings(&payload, &batch)?;

    Ok(TradeFetchMoreResult {
        listings,
        rate_limit: rate_summary,
        rate_limited_secs: None,
    })
}

#[cfg(test)]
mod tests {
    #[test]
    fn trade2_listing_reads_runic_ward_from_extended_or_copied_property() {
        let mut row = serde_json::json!({
            "id": "ward-fixture",
            "listing": {},
            "item": {
                "extended": {"ward": 61},
                "properties": [{"name": "Runic Ward", "values": [["57", 1]]}]
            }
        });
        assert_eq!(
            super::parse_trade_listing(&row).unwrap().runic_ward,
            Some(61.0)
        );
        row["item"]["extended"] = serde_json::Value::Null;
        assert_eq!(
            super::parse_trade_listing(&row).unwrap().runic_ward,
            Some(57.0)
        );
        row["item"]["properties"] = serde_json::Value::Null;
        assert_eq!(super::parse_trade_listing(&row).unwrap().runic_ward, None);
    }

    #[test]
    fn trade2_listing_mod_tiers_align_after_invalid_rows() {
        let row = serde_json::json!({
            "id": "fixture",
            "listing": {},
            "item": {
                "implicitMods": [
                    {"description": "", "mods": [{"tier": "P1"}]},
                    {"description": "+10 to Spirit", "mods": [{"tier": "S3"}]},
                    {"description": "Adds Damage", "mods": [{"tier": "P2"}, {"tier": "P5"}, {"tier": "<tag>"}]}
                ],
                "explicitMods": ["Adds Damage", " ", "+30 to maximum Life", "Other"],
                "extended": {
                    "mods": {"explicit": [{"tier": "P7"}, {"tier": "S5"}]},
                    "hashes": {"explicit": [["explicit.1", [0]], ["explicit.2", [0]], ["explicit.3", [0, 1]], ["explicit.4", [27, -1]]]}
                },
                "identified": false,
                "unidentifiedTier": 6,
                "doubleCorrupted": true,
                "duplicated": true,
                "sanctified": true
            }
        });
        let listing = super::parse_trade_listing(&row).expect("listing");
        assert_eq!(listing.implicit_mods, ["+10 to Spirit", "Adds Damage"]);
        assert_eq!(
            listing.explicit_mods,
            ["Adds Damage", "+30 to maximum Life", "Other"]
        );
        assert_eq!(
            listing.mod_tiers["implicit_mods"],
            [Some("S3".to_owned()), Some("P2 + P5".to_owned())]
        );
        assert_eq!(
            listing.mod_tiers["explicit_mods"],
            [Some("P7".to_owned()), Some("P7 + S5".to_owned()), None]
        );
        assert_eq!(listing.unidentified_tier, Some(6));
        assert!(
            listing.double_corrupted && listing.corrupted && listing.mirrored && listing.sanctified
        );
    }

    #[test]
    fn trade2_listing_omits_unobserved_affix_tiers() {
        let row = serde_json::json!({
            "id": "fixture",
            "listing": {},
            "item": {
                "identified": true,
                "unidentifiedTier": 8,
                "runeMods": [{"description": "+5 to Spirit", "mods": [{"tier": ""}]}],
                "explicitMods": ["Adds Damage"]
            }
        });
        let listing = super::parse_trade_listing(&row).expect("listing");
        assert!(listing.mod_tiers.is_empty());
        assert!(listing.unidentified_tier.is_none());
        assert!(serde_json::to_value(listing)
            .expect("JSON")
            .get("mod_tiers")
            .is_none());
    }
    use super::*;
    use reqwest::header::HeaderValue;

    #[test]
    fn parses_granted_skills_in_both_trade_layouts() {
        let skills = serde_json::json!([
            {"name":"Grants Skill","values":[["Parry",0]]},
            {"name":"Grants Skill:","values":[["Level 16 Fireball",0]]},
            {"name":"Blink","values":[["18",0]]},
            {"name":"Raise Shield"}
        ]);
        assert_eq!(
            extract_granted_skills(Some(&skills)),
            [
                "Grants Skill: Parry",
                "Grants Skill: Level 16 Fireball",
                "Grants Skill: Level 18 Blink",
                "Grants Skill: Raise Shield"
            ]
        );
    }

    #[test]
    #[ignore = "Opt-in public listing round trips via scripts/check-live-comparables.ts"]
    fn live_comparable_items() -> Result<(), String> {
        use std::io::{BufRead, Write};
        let state = TradeState::default();
        for (i, line) in std::io::stdin().lock().lines().take(10).enumerate() {
            let mut query: serde_json::Value =
                serde_json::from_str(&line.map_err(|e| e.to_string())?)
                    .map_err(|_| "Invalid comparison query")?;
            if i > 0 {
                std::thread::sleep(std::time::Duration::from_secs(15));
            }
            // Test-only paging controls stay outside the Trade payload.
            let options = query.as_object_mut().and_then(|q| q.remove("_audit"));
            let pages = options
                .as_ref()
                .and_then(|o| o["pages"].as_u64())
                .unwrap_or(1)
                .clamp(1, 4);
            let league = if options.as_ref().is_some_and(|o| o["standard"] == true) {
                "Standard"
            } else {
                "Conquerors of Wraeclast"
            };
            let mut result = tauri::async_runtime::block_on(run_price_check(
                &state,
                league.into(),
                query,
                Some(10),
                Some(false),
            ))?;
            if let Some(wait) = result.rate_limited_secs {
                return Err(format!("Trade cooldown of {wait} seconds. Stopping."));
            }
            for ids in result.more_ids.chunks(10).take(pages as usize - 1) {
                std::thread::sleep(std::time::Duration::from_secs(3));
                let more = tauri::async_runtime::block_on(fetch_page(
                    &state,
                    league.into(),
                    result.query_id.clone(),
                    ids.to_vec(),
                ))?;
                if let Some(wait) = more.rate_limited_secs {
                    return Err(format!("Trade cooldown of {wait} seconds. Stopping."));
                }
                result.listings.extend(more.listings);
            }
            // Allowlist item evidence only. No accounts, messages, listing or search IDs.
            let rows: Vec<_> = result
                .listings
                .iter()
                .map(|l| {
                    serde_json::json!({
                        "base": l.item_base, "rarity": l.rarity, "corrupted": l.corrupted,
                        "unidentified": l.unidentified, "hashes": l.matched_hashes,
                        "mods": {
                            "implicit": l.implicit_mods, "explicit": l.explicit_mods,
                            "enchant": l.enchant_mods, "fractured": l.fractured_mods,
                            "rune": l.rune_mods, "crafted": l.crafted_mods,
                            "desecrated": l.desecrated_mods, "skill": l.granted_skills,
                            "sanctum": l.sanctum_mods, "mutated": l.mutated_mods
                        }
                    })
                })
                .collect();
            println!(
                "LUMINA_ITEMS {}",
                serde_json::json!({"total":result.total,"rows":rows})
            );
            std::io::stdout().flush().map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    #[test]
    #[ignore = "One live request with the built-in fixture. Use scripts/check-live-prices.ps1"]
    fn live_price_fixture() -> Result<(), String> {
        let input =
            std::env::var("LUMINA_QA_QUERY").map_err(|_| "Run scripts/check-live-prices.ps1")?;
        let query = serde_json::from_str(&input).map_err(|_| "Invalid sample")?;
        let state = TradeState::default();
        let mut result = tauri::async_runtime::block_on(run_price_check(
            &state,
            "Conquerors of Wraeclast".into(),
            query,
            Some(10),
            Some(false),
        ))?;
        if let Some(wait) = result.rate_limited_secs {
            return Err(format!(
                "Trade cooldown of {wait} seconds. No automatic retry."
            ));
        }
        println!(
            "Trade returned {} matches and {} listings",
            result.total,
            result.listings.len()
        );
        if result.listings.is_empty() {
            return Err("No live listings to verify".into());
        }
        let requested = result.more_ids.iter().take(10).cloned().collect::<Vec<_>>();
        if requested.is_empty() {
            if result.total > 10 {
                return Err("Trade reported more matches but returned no next-page IDs.".into());
            }
            println!("Pagination skipped: all matches fit on the first page.");
        } else {
            let next = tauri::async_runtime::block_on(fetch_page(
                &state,
                result.league.clone(),
                result.query_id.clone(),
                requested.clone(),
            ))?;
            let mut seen = std::collections::HashSet::new();
            if next.listings.is_empty()
                || next.listings.iter().any(|row| {
                    !requested.contains(&row.id)
                        || !seen.insert(&row.id)
                        || result.listings.iter().any(|old| old.id == row.id)
                })
            {
                return Err("Additional listings missing or incorrect.".into());
            }
            println!(
                "Next page returned {} distinct listings from requested IDs",
                next.listings.len()
            );
            result.listings.extend(next.listings);
        }
        let speed_matches = result
            .listings
            .iter()
            .filter(|l| {
                l.explicit_mods
                    .iter()
                    .chain(&l.fractured_mods)
                    .chain(&l.desecrated_mods)
                    .chain(&l.crafted_mods)
                    .any(|line| {
                        line.to_lowercase().contains("increased movement speed")
                            && parse_first_f64(line).is_some_and(|n| (18.0..=22.0).contains(&n))
                    })
            })
            .count();
        println!("Direct movement rolls in 18–22% range: {speed_matches}/{} (other sources require review)",result.listings.len());
        // Export only the amounts and currency identifiers needed to recalculate the median.
        let rows: Vec<_> = result
            .listings
            .drain(..)
            .map(|l| {
                serde_json::json!({
                    "price_amount":l.price_amount, "price_currency":l.price_currency, "account":""
                })
            })
            .collect();
        let safe = serde_json::json!({"listings":rows,"league":result.league,"fetched_at":result.fetched_at,"total":result.total});
        println!("LUMINA_SAMPLE {safe}");
        Ok(())
    }

    #[test]
    fn current_search_handles_survive_pagination_and_url_encoding() {
        let handle = "a_B-".repeat(64);
        let checked = validate_query_id(&handle).unwrap();
        let url = trade_fetch_url(&["a1".into()], &checked).unwrap();
        assert!(url.query_pairs().any(|(k, v)| k == "query" && v == handle));
        assert!(trade_web_url("Standard", &checked).ends_with(&handle));
        for bad in ["a/b", "a?b", "a#b", "a&b", "", &"x".repeat(4097)] {
            assert!(validate_query_id(bad).is_err());
        }
    }

    #[test]
    fn malformed_search_is_not_an_empty_market() {
        for bad in [
            serde_json::json!({}),
            serde_json::json!({"id":"q","result":[],"total":9}),
            serde_json::json!({"id":"q","result":[null],"total":1}),
        ] {
            assert!(parse_search(&bad).is_err());
        }
        assert!(
            parse_search(&serde_json::json!({"id":"q","total":0,"result":[]}))
                .unwrap()
                .2
                .is_empty()
        );
        assert_eq!(
            parse_search(&serde_json::json!({"id":"q","total":2,"result":["a","a","b"]}))
                .unwrap()
                .2,
            vec!["a", "b"]
        );
    }

    #[test]
    fn expired_rows_can_be_null_but_invalid_batches_fail() {
        assert!(parse_listings(&serde_json::json!({"result":[null]}))
            .unwrap()
            .is_empty());
        assert!(parse_listings(&serde_json::json!({"result":[{}]})).is_err());
        assert!(parse_listings(&serde_json::json!({"error":"offline"})).is_err());
    }

    #[test]
    fn trade_batch_ignores_duplicates_orders_matches_and_rejects_foreign_details() {
        let row = |id: &str| serde_json::json!({"id": id, "listing": {}, "item": {}});
        let ids = vec!["first".to_owned(), "missing".to_owned(), "later".to_owned()];
        let rows = serde_json::json!({"result": [row("later"), null, row("first"), row("later")]});
        let result = parse_requested_listings(&rows, &ids).unwrap();
        assert_eq!(
            result
                .iter()
                .map(|item| item.id.as_str())
                .collect::<Vec<_>>(),
            ["first", "later"]
        );
        let wrong = serde_json::json!({"result": [row("first"), row("foreign")]});
        assert!(parse_requested_listings(&wrong, &ids).is_err());
    }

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
    fn missing_accounts_do_not_share_a_synthetic_seller_name() {
        for account in [serde_json::Value::Null, serde_json::json!({"name":"   "})] {
            let row = serde_json::json!({"id":"r", "listing":{"account":account}, "item":{}});
            assert!(parse_trade_listing(&row).unwrap().account.is_empty());
        }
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
                    { "name": "Critical Hit Chance", "values": [["6.50%", 0]] },
                    { "name": "Attacks per Second", "values": [["1.45", 0]] },
                    { "name": "Armour", "values": [["1,240", 1]] },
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
        assert_eq!(parsed.aps, Some(1.45));
        assert_eq!(parsed.crit, Some(6.5));
        assert_eq!(parsed.armour, Some(1240.0));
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

    #[test]
    fn parses_comma_formatted_numbers_and_gem_or_waystone_properties() {
        assert_eq!(parse_first_f64("1,240"), Some(1240.0));
        assert_eq!(parse_first_f64("1,240 (augmented)"), Some(1240.0));
        assert_eq!(parse_first_f64("12,345.5"), Some(12345.5));
        assert_eq!(parse_first_f64("10, 20"), Some(10.0));

        let gem = serde_json::json!({
            "id": "gem1",
            "listing": { "account": { "name": "Seller" } },
            "item": {
                "typeLine": "Uncut Skill Gem",
                "baseType": "Uncut Skill Gem",
                "rarity": "Gem",
                "properties": [{ "name": "Level", "values": [["19", 0]] }]
            }
        });
        assert_eq!(parse_trade_listing(&gem).unwrap().gem_level, Some(19));

        let waystone = serde_json::json!({
            "id": "map1",
            "listing": { "account": { "name": "Seller" } },
            "item": {
                "typeLine": "Waystone",
                "baseType": "Waystone",
                "rarity": "Rare",
                "properties": [
                    { "name": "Waystone Tier", "values": [["15", 0]] },
                    { "name": "Item Rarity", "values": [["+85%", 1]] },
                    { "name": "Pack Size", "values": [["+24%", 1]] },
                    { "name": "Monster Rarity", "values": [["+23%", 1]] },
                    { "name": "Monster Effectiveness", "values": [["+15%", 1]] },
                    { "name": "Waystone Drop Chance", "values": [["+110%", 1]] },
                    { "name": "Revives Available", "values": [["2", 0]] }
                ]
            }
        });
        let parsed_map = parse_trade_listing(&waystone).unwrap();
        assert_eq!(parsed_map.map_tier, Some(15));
        assert_eq!(parsed_map.map_iir, Some(85));
        assert_eq!(parsed_map.map_packsize, Some(24.0));
        assert_eq!(parsed_map.map_rare_monsters, Some(23.0));
        assert_eq!(parsed_map.map_magic_monsters, Some(15.0));
        assert_eq!(parsed_map.map_bonus, Some(110.0));
        assert_eq!(parsed_map.map_revives, Some(2));

        let catalyst_ring = serde_json::json!({
            "id": "ring1",
            "listing": { "account": { "name": "Seller" } },
            "item": {
                "typeLine": "Breach Ring",
                "baseType": "Breach Ring",
                "rarity": "Rare",
                "properties": [
                    { "name": "Quality (Attack Modifiers)", "values": [["+50%", 1]] }
                ]
            }
        });
        assert_eq!(
            parse_trade_listing(&catalyst_ring).unwrap().quality,
            Some(50)
        );

        let barya = serde_json::json!({
            "id": "barya1",
            "listing": { "account": { "name": "Seller" } },
            "item": {
                "typeLine": "Djinn Barya",
                "baseType": "Djinn Barya",
                "rarity": "Currency",
                "ilvl": 0,
                "properties": [{ "name": "Area Level", "values": [["80", 0]] }]
            }
        });
        let parsed = parse_trade_listing(&barya).unwrap();
        assert_eq!(parsed.ilvl, None);
        assert_eq!(parsed.area_level, Some(80));
    }

    #[test]
    fn fetch_cooldown_blocks_price_check_before_spending_search_quota() {
        let state = TradeState::default();
        let mut headers = HeaderMap::new();
        headers.insert("retry-after", HeaderValue::from_static("20"));
        {
            let mut inner = state.inner.lock().unwrap();
            inner.fetch_limiter.apply_headers(
                &headers,
                StatusCode::TOO_MANY_REQUESTS,
                Instant::now(),
            );
        }
        let res = tauri::async_runtime::block_on(run_price_check(
            &state,
            "Standard".into(),
            serde_json::json!({ "query": {} }),
            Some(10),
            Some(false),
        ))
        .expect("cooldown should return cleanly");
        assert!(res.rate_limited_secs.unwrap_or(0) >= 19);
        let search_remaining = state
            .inner
            .lock()
            .unwrap()
            .search_limiter
            .summary(Instant::now())
            .remaining;
        assert_eq!(search_remaining, 5);
    }

    #[test]
    fn parses_poe2_flags_sanctum_granted_skills_and_proactive_cooldown() {
        let mut limiter = PolicyLimiter::new(&[(2, 10, 60)]);
        let now = Instant::now();
        limiter.record_request(now);
        assert_eq!(limiter.summary(now).cooldown_secs, 0);
        limiter.record_request(now);
        let exhausted = limiter.summary(now);
        assert_eq!(exhausted.remaining, 0);
        assert!(exhausted.cooldown_secs >= 9);

        let sample = serde_json::json!({
            "id": "poe2x",
            "listing": { "account": { "name": "Seller" } },
            "item": {
                "name": "Astramentis",
                "typeLine": "Stellar Amulet",
                "baseType": "Stellar Amulet",
                "rarity": "Unique",
                "identified": false,
                "mirrored": true,
                "split": true,
                "stackSize": 10,
                "sanctumMods": ["12% increased [Honour|Maximum Honour]"],
                "mutatedMods": ["+20 to Strength"],
                "grantedSkills": [{ "name": "Blink", "values": [["Level 18", 0]] }]
            }
        });
        let parsed = parse_trade_listing(&sample).expect("listing should parse");
        assert!(parsed.unidentified);
        assert!(parsed.mirrored);
        assert!(parsed.split);
        assert_eq!(parsed.stack_size, Some(10));
        assert_eq!(parsed.sanctum_mods, ["12% increased Maximum Honour"]);
        assert_eq!(parsed.mutated_mods, ["+20 to Strength"]);
        assert_eq!(parsed.granted_skills, ["Grants Skill: Level 18 Blink"]);
    }

    #[test]
    fn preserves_trade_availability_and_separate_observed_gem_slots() {
        let mut response = serde_json::json!({
            "id": "fixture",
            "gone": true,
            "listing": { "in_demand": false, "price": { "amount": 8, "currency": "exalted" } },
            "item": { "baseType": "Fixture Bow", "sockets": [{}],
                "gemSockets": ["R", "G", "B"], "socketedItems": [{ "gemSockets": ["R"] }] }
        });
        let parsed = parse_trade_listing(&response).unwrap();
        assert_eq!(parsed.gone, Some(true));
        assert_eq!(parsed.in_demand, Some(false));
        assert_eq!(parsed.price_amount, Some(8.0));
        assert_eq!(parsed.sockets, 1);
        assert_eq!(parsed.gem_sockets, Some(3));

        response["gone"] = serde_json::json!("true");
        response["listing"]["in_demand"] = serde_json::json!(1);
        response["item"]
            .as_object_mut()
            .unwrap()
            .remove("gemSockets");
        let parsed = parse_trade_listing(&response).unwrap();
        assert_eq!(parsed.gem_sockets, Some(1));
        let payload = serde_json::to_value(parsed).unwrap();
        assert!(payload.get("gone").is_none());
        assert!(payload.get("in_demand").is_none());

        response["item"]["socketedItems"] =
            serde_json::json!([{ "gemSockets": ["R"] }, { "gemSockets": ["R", "B"] }]);
        assert_eq!(parse_trade_listing(&response).unwrap().gem_sockets, None);
        response["item"]["gemSockets"] = serde_json::json!(["R", null]);
        assert_eq!(parse_trade_listing(&response).unwrap().gem_sockets, None);
    }

    #[test]
    fn rate_limiter_decays_server_used_as_local_requests_expire() {
        let mut limiter = PolicyLimiter::new(&[(2, 60, 0)]);
        let t0 = Instant::now();
        limiter.record_request(t0);
        limiter.record_request(t0 + Duration::from_secs(10));

        let mut headers = HeaderMap::new();
        headers.insert("x-rate-limit-ip", HeaderValue::from_static("2:60:0"));
        headers.insert("x-rate-limit-ip-state", HeaderValue::from_static("2:60:0"));
        limiter.apply_headers(&headers, StatusCode::OK, t0 + Duration::from_secs(10));
        assert!(limiter
            .check_cooldown(t0 + Duration::from_secs(10))
            .is_some());

        // Once t0 expires at t0 + 60s, server_used must drop from 2 to 1 and end the cooldown.
        assert_eq!(limiter.check_cooldown(t0 + Duration::from_secs(60)), None);
        assert_eq!(limiter.summary(t0 + Duration::from_secs(60)).remaining, 1);
    }

    #[test]
    fn parses_area_level_separately_and_honors_short_and_long_retry_after() {
        let barya = serde_json::json!({
            "id": "barya-1",
            "listing": { "account": { "name": "Seller" }, "price": { "amount": 5, "currency": "exalted" } },
            "item": {
                "baseType": "Djinn Barya",
                "rarity": "Currency",
                "properties": [{ "name": "Area Level", "values": [["80", 0]] }]
            }
        });
        let parsed = parse_trade_listing(&barya).expect("barya should parse");
        assert_eq!(parsed.area_level, Some(80));
        assert_eq!(parsed.ilvl, None);

        let mut short_limiter = PolicyLimiter::new(&[(5, 10, 60)]);
        let mut short_headers = HeaderMap::new();
        short_headers.insert("retry-after", HeaderValue::from_static("3"));
        let now = Instant::now();
        short_limiter.apply_headers(&short_headers, StatusCode::TOO_MANY_REQUESTS, now);
        assert!(short_limiter.summary(now).cooldown_secs <= 3);

        let mut long_limiter = PolicyLimiter::new(&[(5, 10, 60)]);
        let mut long_headers = HeaderMap::new();
        long_headers.insert("retry-after", HeaderValue::from_static("900"));
        long_limiter.apply_headers(&long_headers, StatusCode::TOO_MANY_REQUESTS, now);
        assert!(long_limiter.summary(now).cooldown_secs >= 899);
    }

    #[test]
    fn leagues_limiter_does_not_overwrite_search_limiter() {
        let mut inner = TradeInner::default();
        let search_before: Vec<(u32, u64)> = inner
            .search_limiter
            .buckets
            .iter()
            .map(|b| (b.max, b.window_secs))
            .collect();
        let mut headers = HeaderMap::new();
        headers.insert("x-rate-limit-rules", HeaderValue::from_static("ip"));
        headers.insert("x-rate-limit-ip", HeaderValue::from_static("2:10:60"));
        headers.insert("x-rate-limit-ip-state", HeaderValue::from_static("2:10:0"));
        inner
            .leagues_limiter
            .apply_headers(&headers, StatusCode::OK, Instant::now());
        let search_after: Vec<(u32, u64)> = inner
            .search_limiter
            .buckets
            .iter()
            .map(|b| (b.max, b.window_secs))
            .collect();
        assert_eq!(search_before, search_after);
        assert!(inner
            .search_limiter
            .buckets
            .iter()
            .all(|b| b.server_used == 0));
    }
}
