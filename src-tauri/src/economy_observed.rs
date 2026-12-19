//! A bounded archive of actual dated proxy observations, not a remote history client.
use super::*;

const DAY: u64 = 86_400_000;
const DAYS: u64 = 120;
// A maximum of ~5 MiB even with full hashes and long float representations.
const MAX_VALUES: usize = 55_000;

#[derive(Serialize, Deserialize, Default)]
struct Archive {
    days: BTreeMap<u64, Observation>,
}

#[derive(Serialize, Deserialize)]
struct Observation {
    at: u64,
    primary: String,
    rates: HashMap<String, f64>,
    values: HashMap<String, f64>,
}

#[derive(Deserialize)]
pub struct ItemKey {
    id: String,
    name: String,
    base: Option<String>,
    variant: Option<String>,
    corrupted: Option<bool>,
}

#[derive(Serialize)]
pub struct Point {
    at: u64,
    price: f64,
}

fn key(
    id: &str,
    name: &str,
    base: Option<&str>,
    variant: Option<&str>,
    corrupted: Option<bool>,
) -> String {
    let bytes = serde_json::to_vec(&(
        id.trim(),
        name.trim(),
        base.map(str::trim),
        variant.map(str::trim),
        corrupted,
    ))
    .unwrap_or_default();
    format!("{:x}", Sha256::digest(bytes))
}

fn history_path(snapshot_path: &Path) -> Option<PathBuf> {
    Some(
        snapshot_path
            .parent()?
            .join("observed-v1")
            .join(snapshot_path.file_name()?),
    )
}

fn currency_id(value: &str) -> Option<&'static str> {
    match value.trim().to_ascii_lowercase().as_str() {
        "divine" | "divine orb" => Some("divine"),
        "chaos" | "chaos orb" => Some("chaos"),
        "exalted" | "exalted orb" => Some("exalted"),
        _ => None,
    }
}

fn positive(value: f64) -> bool {
    value.is_finite() && value > 0.0
}

impl Archive {
    fn record(&mut self, snap: &Snapshot, now: u64) -> bool {
        if snap.warning.is_some()
            || snap.observed_at == 0
            || snap.observed_at > now
            || now - snap.observed_at >= DAYS * DAY
        {
            return false;
        }
        let day = snap.observed_at / DAY;
        if self
            .days
            .get(&day)
            .is_some_and(|old| old.at >= snap.observed_at)
        {
            return false;
        }
        let Some(primary) = currency_id(&snap.primary).or_else(|| currency_id(&snap.primary_name))
        else {
            return false;
        };
        let mut rates = HashMap::new();
        for (id, &rate) in &snap.rates {
            if positive(rate) && currency_id(id).is_some_and(|currency| currency == id) {
                rates.insert(id.clone(), rate);
            }
        }
        let values: HashMap<_, _> = snap
            .quotes
            .iter()
            .filter(|quote| positive(quote.price))
            .map(|quote| {
                (
                    key(
                        &quote.id,
                        &quote.name,
                        quote.base.as_deref(),
                        quote.variant.as_deref(),
                        quote.corrupted,
                    ),
                    quote.price,
                )
            })
            .collect();
        if values.is_empty() || values.len() > MAX_VALUES {
            return false;
        }
        self.days.insert(
            day,
            Observation {
                at: snap.observed_at,
                primary: primary.to_owned(),
                rates,
                values,
            },
        );
        self.days
            .retain(|_, row| row.at <= now && now - row.at < DAYS * DAY);
        let mut count: usize = self.days.values().map(|row| row.values.len()).sum();
        while count > MAX_VALUES || self.days.len() > DAYS as usize {
            if let Some((_, row)) = self.days.pop_first() {
                count -= row.values.len();
            } else {
                break;
            }
        }
        true
    }

    fn read(&self, item: &ItemKey, denom: &str, days: u64, now: u64) -> Vec<Point> {
        let key = key(
            &item.id,
            &item.name,
            item.base.as_deref(),
            item.variant.as_deref(),
            item.corrupted,
        );
        self.days
            .values()
            .filter_map(|row| {
                if row.at > now || now - row.at >= days * DAY {
                    return None;
                }
                let value = *row.values.get(&key)?;
                let price = if row.primary == denom {
                    value
                } else {
                    value * row.rates.get(denom)?
                };
                positive(price).then_some(Point { at: row.at, price })
            })
            .collect()
    }
}

pub(super) async fn remember(path: &Path, snapshot: &Snapshot, now: u64) {
    let Some(archive_path) = history_path(path) else {
        return;
    };
    let owned = snapshot.clone();
    let read_path = archive_path.clone();
    let archive = spawn_blocking(move || {
        let mut archive = load_json_sync::<Archive>(&read_path).unwrap_or_default();
        archive.record(&owned, now).then_some(archive)
    })
    .await
    .ok()
    .flatten();
    if let Some(archive) = archive {
        let _ = save(archive_path, archive).await;
    }
}

pub(super) async fn clear(path: &Path) {
    if let Some(history) = history_path(path) {
        discard_cache(history, PathBuf::new()).await;
    }
}

pub(super) fn observed(
    path: &Path,
    item: &ItemKey,
    denom: &str,
    days: u64,
    now: u64,
) -> Vec<Point> {
    if !matches!(days, 7 | 30 | 120)
        || item.id.is_empty()
        || item.id.len() > 322
        || item.name.is_empty()
        || item.name.len() > 200
        || item.base.as_ref().is_some_and(|part| part.len() > 200)
        || item.variant.as_ref().is_some_and(|part| part.len() > 200)
    {
        return Vec::new();
    }
    let Some(denom) = currency_id(denom) else {
        return Vec::new();
    };
    let Some(path) = history_path(path) else {
        return Vec::new();
    };
    load_json_sync::<Archive>(&path)
        .unwrap_or_default()
        .read(item, denom, days, now)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs::{create_dir_all, write};

    #[test]
    fn actual_dates_are_sparse_deduplicated_and_variant_scoped() {
        let source = r#"{"core":{"primary":"divine","items":[{"id":"divine","name":"Divine Orb"}],"rates":{"chaos":10}},"lines":[{"id":"test","name":"Test Orb","primaryValue":3}]}"#;
        let snap = |at| {
            normalize(
                serde_json::from_str(source).unwrap(),
                "Test".into(),
                "Currency".into(),
                at,
                at,
            )
            .unwrap()
        };
        let mut archive = Archive::default();
        let now = 200 * DAY;
        assert!(!archive.record(&snap(now - 121 * DAY), now));
        assert!(!archive.record(&snap(now + 1), now));
        assert!(archive.record(&snap(now - 9 * DAY + 123), now));
        assert!(archive.record(&snap(now - DAY - 2), now));
        assert!(archive.record(&snap(now - DAY - 1), now));
        assert!(!archive.record(&snap(now - DAY - 1), now));
        let item = ItemKey {
            id: "test".into(),
            name: "Test Orb".into(),
            base: None,
            variant: None,
            corrupted: None,
        };
        let points = archive.read(&item, "chaos", 30, now);
        assert_eq!(points.len(), 2);
        assert_eq!(points[0].at, now - 9 * DAY + 123);
        assert_eq!(points[1].at, now - DAY - 1);
        assert_eq!(points[1].price, 30.0);
        assert_eq!(archive.read(&item, "divine", 7, now).len(), 1);
        assert!(archive.read(&item, "exalted", 30, now).is_empty());
        let other = ItemKey {
            variant: Some("different".into()),
            ..item
        };
        assert!(archive.read(&other, "chaos", 30, now).is_empty());
    }

    #[test]
    fn archive_reads_only_exact_snapshot_scope_and_never_backfills() {
        let scope =
            std::env::temp_dir().join(format!("lumina-observed-test-{}", std::process::id()));
        let a = scope.join("test-proxy-a").join("league-a-Currency.json");
        let wrong_origin = scope.join("test-proxy-b").join("league-a-Currency.json");
        let wrong_league = scope.join("test-proxy-a").join("league-b-Currency.json");
        let wrong_category = scope.join("test-proxy-a").join("league-a-Other.json");
        let at = 250 * DAY;
        let source = r#"{"core":{"primary":"divine","items":[{"id":"divine","name":"Divine Orb"}]},"lines":[{"id":"test","name":"Test Orb","primaryValue":3,"sparkline":{"data":[0,9,8]}}]}"#;
        let snap = normalize(
            serde_json::from_str(source).unwrap(),
            "Test".into(),
            "Currency".into(),
            at,
            at,
        )
        .unwrap();
        let mut history = Archive::default();
        history.record(&snap, at);
        let history_path = history_path(&a).unwrap();
        create_dir_all(history_path.parent().unwrap()).unwrap();
        write(&history_path, serde_json::to_vec(&history).unwrap()).unwrap();
        let item = ItemKey {
            id: "test".into(),
            name: "Test Orb".into(),
            base: None,
            variant: None,
            corrupted: None,
        };
        assert_eq!(observed(&a, &item, "divine", 120, at).len(), 1);
        for wrong in [wrong_origin, wrong_league, wrong_category] {
            assert!(observed(&wrong, &item, "divine", 120, at).is_empty());
        }
        std::fs::remove_file(history_path).unwrap();
    }
}
