use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tauri::{async_runtime::Mutex, State};

const HOUR: u64 = 3600;
const HISTORY_HOURS: u32 = 6;

#[derive(Default)]
pub struct MarketState {
    cache: Mutex<HashMap<u64, Digest>>,
    recent: Mutex<Option<(u64, ExchangeHistory)>>,
}

#[derive(Clone, Serialize, Deserialize)]
struct Market {
    league: String,
    market_pair: Vec<String>,
    volume_traded: HashMap<String, u64>,
}

#[derive(Clone, Serialize, Deserialize)]
struct Digest {
    markets: Vec<Market>,
}

#[derive(Clone, Serialize)]
pub struct HourlyMarket {
    hour: u64,
    league: String,
    from: String,
    to: String,
    from_volume: u64,
    to_volume: u64,
}

#[derive(Clone, Serialize)]
pub struct ExchangeHistory {
    markets: Vec<HourlyMarket>,
    missing_hours: u32,
    observed_at: u64,
}

fn short_id(id: &str) -> &str {
    id.rsplit('/').next().unwrap_or(id)
}

#[tauri::command]
pub async fn exchange_history(state: State<'_, MarketState>) -> Result<ExchangeHistory, String> {
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|_| "Windows clock is invalid.")?
        .as_secs();
    let mut recent = state.recent.lock().await;
    if let Some((at, result)) = recent.as_ref() {
        if now.saturating_sub(*at) < 60 {
            return Ok(result.clone());
        }
    }
    let latest = now / HOUR * HOUR;
    let client = reqwest::Client::builder()
        .user_agent(concat!(
            "Lumina/",
            env!("CARGO_PKG_VERSION"),
            " (contact: https://github.com/frilo369)"
        ))
        .timeout(Duration::from_secs(6))
        .build()
        .map_err(|_| "Could not initialize the exchange connection.")?;
    let mut cache = state.cache.lock().await;
    cache.retain(|hour, _| *hour >= latest.saturating_sub(24 * HOUR));
    let mut markets = Vec::new();
    let mut missing_hours = 0;
    for offset in 1..=HISTORY_HOURS {
        let hour = latest.saturating_sub(u64::from(offset) * HOUR);
        let digest = if let Some(digest) = cache.get(&hour) {
            digest
        } else {
            let response = match client
                .get(format!(
                    "https://web.poecdn.com/api/currency-exchange/poe2/{hour}"
                ))
                .send()
                .await
            {
                Ok(response) if response.status().is_success() => response,
                _ => {
                    missing_hours += 1;
                    break;
                }
            };
            let Ok(digest) = response.json::<Digest>().await else {
                missing_hours += 1;
                continue;
            };
            if digest.markets.is_empty() {
                missing_hours += 1;
                continue;
            }
            cache.insert(hour, digest);
            &cache[&hour]
        };
        markets.extend(digest.markets.iter().filter_map(|market| {
            let [from, to] = market.market_pair.as_slice() else {
                return None;
            };
            let (from, to) = (from.as_str(), to.as_str());
            let (from_volume, to_volume) = (
                *market.volume_traded.get(from)?,
                *market.volume_traded.get(to)?,
            );
            if from_volume == 0 || to_volume == 0 {
                return None;
            }
            if ![from, to]
                .iter()
                .all(|id| id.starts_with("Metadata/Items/Currency/"))
            {
                return None;
            }
            if ![from, to].iter().any(|id| {
                matches!(
                    short_id(id),
                    "CurrencyRerollRare"
                        | "CurrencyModValues"
                        | "CurrencyAddModToRare"
                        | "CurrencyUpgradeToRare"
                        | "CurrencyCorrupt"
                        | "CurrencyUpgradeToMagic"
                        | "CurrencyAddModToMagic"
                )
            }) {
                return None;
            }
            Some(HourlyMarket {
                hour,
                league: market.league.clone(),
                from: short_id(from).into(),
                to: short_id(to).into(),
                from_volume,
                to_volume,
            })
        }));
    }
    if markets.is_empty() {
        return Err("No completed exchange snapshots were available. Try again later.".into());
    }
    let hours_available = markets
        .iter()
        .map(|market| market.hour)
        .collect::<std::collections::HashSet<_>>()
        .len();
    let result = ExchangeHistory {
        markets,
        missing_hours: (HISTORY_HOURS - hours_available as u32).max(missing_hours),
        observed_at: now,
    };
    *recent = Some((now, result.clone()));
    Ok(result)
}
