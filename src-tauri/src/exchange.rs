use reqwest::{
    header::{HeaderMap, RETRY_AFTER},
    Client, StatusCode,
};
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, BTreeSet, HashMap},
    fs::{self, File},
    io::{Read, Write},
    path::{Path, PathBuf},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use tauri::{
    async_runtime::{spawn_blocking, Mutex},
    Manager, WebviewWindow,
};

const HOUR: u64 = 3600;
const HISTORY_HOURS: u32 = 6;
const MAX_CACHE_HOURS: usize = 12;
const MAX_CACHE_BYTES: u64 = 32 * 1024 * 1024;
const MAX_DIGEST_BYTES: usize = 32 * 1024 * 1024;
const MAX_MARKETS_PER_HOUR: usize = 24_000;
const MAX_SAFE_VOLUME: u64 = (1 << 53) - 1;

#[derive(Default)]
pub struct MarketState(Mutex<MarketSession>);

#[derive(Default)]
struct MarketSession {
    cache: Option<Cache>,
    names: Option<HashMap<String, String>>,
    blocked: Option<(Instant, String)>,
    end_of_stream: Option<(u64, u64, Instant)>,
}

#[derive(Default, Deserialize, Serialize)]
struct Cache {
    hours: BTreeMap<u64, Vec<Market>>,
    fetched_at: u64,
    #[serde(default)]
    complete_hours: BTreeSet<u64>,
}

#[derive(Clone, Deserialize, Serialize)]
struct Market {
    hour: u64,
    league: String,
    from: String,
    to: String,
    from_volume: u64,
    to_volume: u64,
}

#[derive(Deserialize)]
struct RawDigest {
    next_change_id: u64,
    markets: Vec<RawMarket>,
}

#[derive(Deserialize)]
struct RawMarket {
    league: String,
    market_pair: Vec<String>,
    volume_traded: HashMap<String, u64>,
}

#[derive(Serialize)]
pub struct ExchangeHistory {
    markets: Vec<Market>,
    names: HashMap<String, String>,
    missing_hours: u32,
    observed_at: u64,
    saved: bool,
    warning: Option<String>,
}

pub fn item_key(id: &str) -> &str {
    id.strip_prefix("Metadata/Items/Currency/").unwrap_or(id)
}

impl RawMarket {
    fn supported(self, hour: u64, names: &HashMap<String, String>) -> Option<Market> {
        let [from, to] = self.market_pair.as_slice() else {
            return None;
        };
        let (from_id, to_id) = (item_key(from), item_key(to));
        if !names.contains_key(from_id) || !names.contains_key(to_id) {
            return None;
        }
        let (from_volume, to_volume) =
            (*self.volume_traded.get(from)?, *self.volume_traded.get(to)?);
        if from_id == to_id
            || self.league.trim().is_empty()
            || self.league.len() > 100
            || !(1..=MAX_SAFE_VOLUME).contains(&from_volume)
            || !(1..=MAX_SAFE_VOLUME).contains(&to_volume)
        {
            return None;
        }
        Some(Market {
            hour,
            league: self.league,
            from: from_id.into(),
            to: to_id.into(),
            from_volume,
            to_volume,
        })
    }
}

impl Cache {
    fn load(path: &Path) -> Self {
        let Ok(file) = File::open(path) else {
            return Self::default();
        };
        let Ok(cache) = serde_json::from_reader::<_, Self>(file.take(MAX_CACHE_BYTES + 1)) else {
            return Self::default();
        };
        if cache.hours.len() > MAX_CACHE_HOURS
            || cache.complete_hours.len() > MAX_CACHE_HOURS
            || cache.hours.iter().any(|(hour, rows)| {
                hour % HOUR != 0
                    || rows.len() > MAX_MARKETS_PER_HOUR
                    || rows.iter().any(|row| {
                        row.hour != *hour
                            || row.from == row.to
                            || row.from.len() > 400
                            || row.to.len() > 400
                            || !(1..=MAX_SAFE_VOLUME).contains(&row.from_volume)
                            || !(1..=MAX_SAFE_VOLUME).contains(&row.to_volume)
                    })
            })
        {
            return Self::default();
        }
        cache
    }

    fn write(&self, path: &Path) -> std::io::Result<()> {
        let Some(parent) = path.parent() else {
            return Ok(());
        };
        let payload = serde_json::to_vec(self)?;
        if payload.len() as u64 > MAX_CACHE_BYTES {
            return Err(std::io::Error::other(
                "Exchange cache exceeds its size limit",
            ));
        }
        fs::create_dir_all(parent)?;
        let temporary = path.with_extension("tmp");
        let write_result = (|| -> std::io::Result<()> {
            let mut file = File::create(&temporary)?;
            file.write_all(&payload)?;
            file.sync_all()?;
            drop(file);
            fs::rename(&temporary, path)
        })();
        if write_result.is_err() {
            let _ = fs::remove_file(&temporary);
        }
        write_result
    }

    fn insert(&mut self, hour: u64, rows: Vec<Market>, now: u64) {
        self.hours.insert(hour, rows);
        self.complete_hours.insert(hour);
        self.fetched_at = now;
        while self.hours.len() > MAX_CACHE_HOURS {
            if let Some((previous, _)) = self.hours.pop_first() {
                self.complete_hours.remove(&previous);
            }
        }
    }

    fn history(
        &self,
        boundary: u64,
        saved: bool,
        warning: Option<String>,
        names: &HashMap<String, String>,
    ) -> Option<ExchangeHistory> {
        let start = boundary.saturating_sub(HOUR * u64::from(HISTORY_HOURS));
        let current = self.hours.range(start..boundary);
        let count = current.clone().count();
        let mut markets: Vec<_> = current.flat_map(|(_, rows)| rows.iter().cloned()).collect();
        let saved = if markets.is_empty() {
            markets.extend(
                self.hours
                    .range(..boundary)
                    .rev()
                    .take(HISTORY_HOURS as usize)
                    .flat_map(|(_, rows)| rows.iter().cloned()),
            );
            true
        } else {
            saved
        };
        markets.retain(|row| names.contains_key(&row.from) && names.contains_key(&row.to));
        let names = markets
            .iter()
            .flat_map(|row| [&row.from, &row.to])
            .map(|key| (key.clone(), names[key].clone()))
            .collect();
        (!markets.is_empty()).then_some(ExchangeHistory {
            markets,
            names,
            missing_hours: HISTORY_HOURS - count as u32,
            observed_at: self.fetched_at,
            saved,
            warning,
        })
    }
}

pub(crate) fn retry_after(headers: &HeaderMap, now: SystemTime) -> Option<Duration> {
    let raw = headers.get(RETRY_AFTER)?.to_str().ok()?;
    raw.parse::<u64>()
        .ok()
        .map(Duration::from_secs)
        .or_else(|| {
            let deadline = httpdate::parse_http_date(raw).ok()?;
            Some(deadline.duration_since(now).unwrap_or(Duration::ZERO))
        })
}

pub(crate) fn rate_delay(headers: &HeaderMap) -> Option<Duration> {
    let names = headers.get("x-rate-limit-rules")?.to_str().ok()?;
    let mut duration = 0;
    for name in names
        .split(',')
        .map(str::trim)
        .filter(|name| !name.is_empty())
    {
        let Some(rules) = headers
            .get(format!("x-rate-limit-{name}"))
            .and_then(|value| value.to_str().ok())
        else {
            continue;
        };
        let Some(states) = headers
            .get(format!("x-rate-limit-{name}-state"))
            .and_then(|value| value.to_str().ok())
        else {
            continue;
        };
        for rule in rules.split(',').filter_map(rate_values) {
            for state in states.split(',').filter_map(rate_values) {
                if rule[1] == state[1] {
                    duration = duration.max(state[2]);
                    if state[0] >= rule[0] {
                        duration = duration.max(rule[1]);
                    }
                }
            }
        }
    }
    (duration > 0).then(|| Duration::from_secs(duration))
}

fn rate_values(input: &str) -> Option<[u64; 3]> {
    let mut parts = input.trim().split(':');
    let values = [
        parts.next()?.parse().ok()?,
        parts.next()?.parse().ok()?,
        parts.next()?.parse().ok()?,
    ];
    parts.next().is_none().then_some(values)
}

fn block(session: &mut MarketSession, duration: Duration, message: &str) {
    // Guard Instant arithmetic against malformed provider headers.
    let until = Instant::now()
        .checked_add(duration.max(Duration::from_secs(1)))
        .unwrap_or_else(|| Instant::now() + Duration::from_secs(HOUR));
    session.blocked = Some((until, message.into()));
}

async fn digest(mut response: reqwest::Response) -> Result<RawDigest, String> {
    if response
        .content_length()
        .is_some_and(|length| length > MAX_DIGEST_BYTES as u64)
    {
        return Err("GGG’s exchange snapshot exceeds Lumina’s size limit.".into());
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|_| "The exchange snapshot download was interrupted.")?
    {
        if bytes.len() + chunk.len() > MAX_DIGEST_BYTES {
            return Err("GGG’s exchange snapshot exceeds Lumina’s size limit.".into());
        }
        bytes.extend_from_slice(&chunk);
    }
    spawn_blocking(move || {
        serde_json::from_slice(&bytes)
            .map_err(|_| "GGG returned an invalid exchange snapshot.".into())
    })
    .await
    .map_err(|_| "Exchange processing was interrupted.")?
}

async fn setup_cache(window: &WebviewWindow) -> Result<(PathBuf, u64), String> {
    if window.label() != "main" {
        return Err("Open Exchange from the dashboard.".into());
    }
    let path = crate::data_dir(window)?.join("exchange-v2.json");
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|_| "Windows clock is invalid.")?
        .as_secs();
    Ok((path, now))
}

async fn load_once(
    session: &mut MarketSession,
    path: &Path,
    window: &WebviewWindow,
) -> Result<(), String> {
    if session.names.is_none() {
        session.names = Some(crate::catalog::exchange_names(window.app_handle().clone()).await?);
    }
    if session.cache.is_none() {
        let path = path.to_owned();
        session.cache = Some(
            spawn_blocking(move || {
                let upgraded = Cache::load(&path);
                if upgraded.hours.is_empty() {
                    Cache::load(&path.with_file_name("exchange-v1.json"))
                } else {
                    upgraded
                }
            })
            .await
            .unwrap_or_default(),
        );
    }
    Ok(())
}

#[tauri::command]
pub async fn cached_exchange(window: WebviewWindow) -> Result<Option<ExchangeHistory>, String> {
    let (path, now) = setup_cache(&window).await?;
    let state = window.state::<MarketState>();
    let mut session = state.0.lock().await;
    load_once(&mut session, &path, &window).await?;
    Ok(session.cache.as_ref().and_then(|cache| {
        cache.history(
            now / HOUR * HOUR,
            true,
            None,
            session.names.as_ref().unwrap(),
        )
    }))
}

#[tauri::command]
pub async fn exchange_history(window: WebviewWindow) -> Result<ExchangeHistory, String> {
    let (path, now) = setup_cache(&window).await?;
    let boundary = now / HOUR * HOUR;
    let state = window.state::<MarketState>();
    let mut session = state.0.lock().await;
    load_once(&mut session, &path, &window).await?;
    let pending = (1..=HISTORY_HOURS)
        .map(|offset| boundary.saturating_sub(HOUR * u64::from(offset)))
        .filter(|hour| {
            *hour != 0
                && !session
                    .cache
                    .as_ref()
                    .unwrap()
                    .complete_hours
                    .contains(hour)
        })
        .collect::<Vec<_>>();
    let mut warning = session
        .blocked
        .as_ref()
        .filter(|(until, _)| *until > Instant::now())
        .map(|(_, message)| message.clone());
    let mut changed = false;
    if warning.is_none() && !pending.is_empty() {
        let client = Client::builder()
            .redirect(reqwest::redirect::Policy::none())
            .connect_timeout(Duration::from_secs(3))
            .user_agent(concat!(
                "Lumina/",
                env!("CARGO_PKG_VERSION"),
                " (contact: https://github.com/frilo369)"
            ))
            .build()
            .map_err(|_| "Could not initialize the exchange connection.")?;
        let deadline = Instant::now() + Duration::from_secs(18);
        for hour in pending {
            if session
                .end_of_stream
                .is_some_and(|(seen_boundary, end, seen_at)| {
                    seen_boundary == boundary
                        && hour >= end
                        && seen_at.elapsed() < Duration::from_secs(180)
                })
            {
                continue;
            }
            let remaining = deadline.saturating_duration_since(Instant::now());
            if remaining.is_zero() {
                warning = Some("Exchange refresh timed out. Remaining hours can be fetched on the next refresh.".into());
                break;
            }
            let url = format!("https://web.poecdn.com/api/currency-exchange/poe2/{hour}");
            let response = client
                .get(url)
                .timeout(remaining.min(Duration::from_secs(8)))
                .send()
                .await;
            let response = match response {
                Ok(value) => value,
                Err(_) => {
                    let message = "GGG’s exchange feed could not be reached. Retry in a minute.";
                    warning = Some(message.into());
                    block(&mut session, Duration::from_secs(60), message);
                    break;
                }
            };
            let header_delay = rate_delay(response.headers());
            let retry = retry_after(response.headers(), SystemTime::now());
            if !response.status().is_success() {
                let message = if response.status() == StatusCode::TOO_MANY_REQUESTS {
                    "GGG is limiting exchange requests. Lumina will wait before retrying."
                } else {
                    "GGG’s exchange feed is temporarily unavailable."
                };
                warning = Some(message.into());
                block(
                    &mut session,
                    retry
                        .into_iter()
                        .chain(header_delay)
                        .max()
                        .unwrap_or(Duration::from_secs(60)),
                    message,
                );
                break;
            }

            match digest(response).await {
                Ok(data) if data.next_change_id == hour && data.markets.is_empty() => {
                    session.end_of_stream = Some((boundary, hour, Instant::now()));
                }
                Ok(data) if data.next_change_id == hour + HOUR => {
                    let mut rows: Vec<_> = data
                        .markets
                        .into_iter()
                        .filter_map(|row| row.supported(hour, session.names.as_ref().unwrap()))
                        .take(MAX_MARKETS_PER_HOUR)
                        .collect();
                    rows.sort_unstable_by(|left, right| {
                        (&left.league, &left.from, &left.to).cmp(&(
                            &right.league,
                            &right.from,
                            &right.to,
                        ))
                    });
                    rows.dedup_by(|left, right| {
                        left.league == right.league
                            && left.from == right.from
                            && left.to == right.to
                    });
                    session.cache.as_mut().unwrap().insert(hour, rows, now);
                    changed = true;
                }
                result => {
                    let message = result
                        .err()
                        .unwrap_or_else(|| "GGG returned an unexpected exchange hour.".into());
                    block(&mut session, Duration::from_secs(60), &message);
                    warning = Some(message);
                    break;
                }
            }
            if let Some(delay) = header_delay {
                let message =
                    "GGG’s exchange rate limit was reached. Lumina will wait before retrying.";
                block(&mut session, delay, message);
                warning = Some(message.into());
                break;
            }
        }
    }
    let cache = session.cache.as_ref().unwrap();
    if changed {
        // Snapshot data is small after filtering. A failed write leaves the previous file intact.
        if cache.write(&path).is_err() && warning.is_none() {
            warning = Some(
                "Exchange results are in memory. Windows could not save them for offline use."
                    .into(),
            );
        }
    }
    cache
        .history(
            boundary,
            false,
            warning.clone(),
            session.names.as_ref().unwrap(),
        )
        .ok_or_else(|| {
            warning.unwrap_or_else(|| {
                "No completed exchange snapshots are available for these currencies.".into()
            })
        })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[ignore = "One completed public PoE2 Exchange hour. Use scripts/check-live-prices.ps1"]
    fn live_price_fixture() -> Result<(), String> {
        tauri::async_runtime::block_on(async {
            let hour = (SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_secs()
                / HOUR
                - 2)
                * HOUR;
            let response = Client::builder()
                .user_agent(concat!(
                    "Lumina/",
                    env!("CARGO_PKG_VERSION"),
                    " (contact: https://github.com/frilo369)"
                ))
                .timeout(Duration::from_secs(12))
                .build()
                .unwrap()
                .get(format!(
                    "https://web.poecdn.com/api/currency-exchange/poe2/{hour}"
                ))
                .send()
                .await
                .map_err(|_| "GGG Exchange unavailable")?;
            if !response.status().is_success() {
                return Err(format!("GGG Exchange returned {}", response.status()));
            }
            let data = digest(response).await?;
            if data.next_change_id != hour + HOUR {
                return Err("Exchange hour not published yet".into());
            }
            let names = HashMap::from([
                ("CurrencyModValues".into(), "Divine Orb".to_string()),
                ("CurrencyAddModToRare".into(), "Exalted Orb".to_string()),
                ("CurrencyRerollRare".into(), "Chaos Orb".to_string()),
                ("CurrencyUpgradeToRare".into(), "Orb of Alchemy".to_string()),
            ]);
            let count = data.markets.len();
            let mut verified = Vec::new();
            for row in data
                .markets
                .into_iter()
                .filter_map(|r| r.supported(hour, &names))
            {
                if row.league == "Conquerors of Wraeclast" {
                    println!(
                        "Exchange hour {} Conquerors of Wraeclast {} {} / {} {} from {count} markets",
                        row.hour, row.from_volume, names[&row.from], row.to_volume, names[&row.to]
                    );
                    verified.push(row);
                }
            }
            let market = serde_json::json!({"markets":verified,"names":names,"observed_at":(hour+HOUR)*1000,"saved":false,"missing_hours":0,"warning":null});
            println!("LUMINA_MARKET {market}");
            if verified.is_empty() {
                return Err("No matching exchange pairs".into());
            }
            Ok(())
        })
    }

    #[test]
    fn honors_retry_after_and_exhausted_ggg_windows() {
        let mut headers = HeaderMap::new();
        headers.insert(RETRY_AFTER, "120".parse().unwrap());
        assert_eq!(
            retry_after(&headers, UNIX_EPOCH),
            Some(Duration::from_secs(120))
        );
        headers.insert("x-rate-limit-rules", "ip, client".parse().unwrap());
        headers.insert("x-rate-limit-ip", "6:15:45,10:60:90".parse().unwrap());
        headers.insert("x-rate-limit-ip-state", "6:15:0,8:60:82".parse().unwrap());
        assert_eq!(rate_delay(&headers), Some(Duration::from_secs(82)));
    }

    #[test]
    fn shows_saved_older_data_without_marking_recent_hours_complete() {
        let mut cache = Cache::default();
        let names = HashMap::from([
            ("CurrencyRerollRare".into(), "Chaos Orb".into()),
            ("CurrencyModValues".into(), "Divine Orb".into()),
        ]);
        cache.insert(
            HOUR,
            vec![Market {
                hour: HOUR,
                league: "Standard".into(),
                from: "CurrencyRerollRare".into(),
                to: "CurrencyModValues".into(),
                from_volume: 8,
                to_volume: 1,
            }],
            2 * HOUR,
        );
        let history = cache
            .history(20 * HOUR, false, Some("offline".into()), &names)
            .unwrap();
        assert!(history.saved);
        assert_eq!(history.missing_hours, 6);
        assert_eq!(history.markets[0].hour, HOUR);
        assert_eq!(history.warning.as_deref(), Some("offline"));
    }

    #[test]
    fn recognizes_league_materials_and_gems_from_the_catalog() {
        let gem = "Metadata/Items/Gems/SkillGemUncut20";
        let orb = "Metadata/Items/Currency/CurrencyModValues";
        let names = HashMap::from([
            (gem.into(), "Uncut Skill Gem (Level 20)".into()),
            (item_key(orb).into(), "Divine Orb".into()),
        ]);
        let row = RawMarket {
            league: "Standard".into(),
            market_pair: vec![gem.into(), orb.into()],
            volume_traded: HashMap::from([(gem.into(), 5), (orb.into(), 2)]),
        };
        let result = row
            .supported(HOUR, &names)
            .expect("both items are in the catalog");
        assert_eq!(result.from, gem);
        assert_eq!(result.to, "CurrencyModValues");
        assert_eq!(result.from_volume, 5);
    }
}
