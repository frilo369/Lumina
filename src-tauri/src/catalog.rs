use regex::Regex;
use rusqlite::{params, Connection, OpenFlags, Row};
use serde::{Deserialize, Serialize};
use std::{
    collections::{HashMap, HashSet},
    path::PathBuf,
    sync::LazyLock,
};
use tauri::{async_runtime::spawn_blocking, path::BaseDirectory, AppHandle, Manager, Webview};

static NUMBERS: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\d+(?:\.\d+)?").unwrap());
static COPY_RANGES: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(\d)\s*\(-?\d+(?:\.\d+)?[-–]-?\d+(?:\.\d+)?\)").unwrap());
const UNAVAILABLE: &str = "Lumina’s local game catalog could not be read.";

#[derive(Serialize)]
pub struct Info {
    patch: String,
    generated: String,
    records: u32,
}

#[derive(Serialize)]
pub struct Entry {
    id: String,
    kind: String,
    name: String,
    category: String,
    facts: Vec<String>,
    has_pool: bool,
}

#[derive(Serialize)]
pub struct CatalogPage {
    rows: Vec<Entry>,
    total: u32,
}

#[derive(Serialize)]
pub struct PoolRow {
    name: String,
    groups: Vec<String>,
    lines: Vec<String>,
    level: u16,
    weight: Option<u32>,
}

#[derive(Deserialize)]
pub struct Inspection {
    base: Option<String>,
    level: Option<u16>,
    rarity: String,
    #[serde(default)]
    standard_equipment: bool,
    modifiers: Vec<Modifier>,
}

#[derive(Deserialize)]
struct Modifier {
    kind: String,
    affix: Option<String>,
    name: Option<String>,
    tier: Option<u16>,
    lines: Vec<String>,
}

#[derive(Serialize)]
pub struct InspectionResult {
    patch: String,
    base: Option<Entry>,
    modifiers: Vec<Match>,
    crafting: Option<Crafting>,
}

#[derive(Serialize)]
struct Crafting {
    open_prefixes: usize,
    open_suffixes: usize,
    examples: Vec<String>,
}
#[derive(Serialize)]
struct Match {
    kind: String,
    tier: Option<u16>,
    state: &'static str,
    candidates: Vec<Affix>,
}

#[derive(Serialize)]
struct Affix {
    id: String,
    name: String,
    kind: String,
    groups: Vec<String>,
    minimum_level: u16,
    lines: Vec<String>,
    ranges: Vec<Vec<[f64; 2]>>,
    spawn_weight: Option<u32>,
    quality: Option<Vec<u8>>,
    essence_only: bool,
}

#[derive(Deserialize)]
struct Weight {
    tag: String,
    weight: u32,
}

struct Base {
    entry: Entry,
    pool: Option<i64>,
    implicits: HashSet<String>,
    tags: HashSet<String>,
}

fn decode<T: serde::de::DeserializeOwned>(text: String) -> rusqlite::Result<T> {
    serde_json::from_str(&text).map_err(|error| {
        rusqlite::Error::FromSqlConversionFailure(0, rusqlite::types::Type::Text, Box::new(error))
    })
}

fn entry_with_pool(row: &Row, has_pool: bool) -> rusqlite::Result<Entry> {
    Ok(Entry {
        id: row.get(0)?,
        kind: row.get(1)?,
        name: row.get(2)?,
        category: row.get(3)?,
        facts: decode(row.get(4)?)?,
        has_pool,
    })
}

fn entry(row: &Row) -> rusqlite::Result<Entry> {
    let has_pool: bool = row.get(5)?;
    entry_with_pool(row, has_pool)
}

fn info(db: &Connection) -> rusqlite::Result<Info> {
    db.query_row(
        "SELECT patch, generated, (SELECT count(*) FROM entry) FROM info WHERE game='poe2'",
        [],
        |row| {
            Ok(Info {
                patch: row.get(0)?,
                generated: row.get(1)?,
                records: row.get(2)?,
            })
        },
    )
}

fn open(path: PathBuf) -> Result<Connection, String> {
    let db = Connection::open_with_flags(
        path,
        OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
    )
    .map_err(|_| UNAVAILABLE)?;
    let version: i32 = db
        .query_row("PRAGMA user_version", [], |row| row.get(0))
        .map_err(|_| UNAVAILABLE)?;
    if version != 6 {
        return Err("This game catalog needs a compatible Lumina version.".into());
    }
    Ok(db)
}

async fn read<T: Send + 'static>(
    app: AppHandle,
    operation: impl FnOnce(&Connection) -> rusqlite::Result<T> + Send + 'static,
) -> Result<T, String> {
    let path = app
        .path()
        .resolve("resources/catalog.sqlite3", BaseDirectory::Resource)
        .map_err(|_| UNAVAILABLE)?;
    spawn_blocking(move || {
        let db = open(path)?;
        operation(&db).map_err(|_| UNAVAILABLE.into())
    })
    .await
    .map_err(|_| UNAVAILABLE)?
}

fn search_words(query: &str) -> String {
    query
        .split(|character: char| !character.is_alphanumeric())
        .filter(|word| word.chars().count() >= 2 || word.parse::<u32>().is_ok())
        .take(7)
        .map(|word| {
            if word.parse::<u32>().is_ok() {
                format!("\"{word}\"")
            } else {
                format!("\"{word}\"*")
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
}

fn search(db: &Connection, query: &str) -> rusqlite::Result<Vec<Entry>> {
    let words = search_words(query);
    if words.is_empty() {
        return Ok(Vec::new());
    }
    let mut statement = db.prepare(
        "SELECT e.id,e.kind,e.name,e.category,e.facts,EXISTS(SELECT 1 FROM base b WHERE b.id=e.id AND b.pool IS NOT NULL) FROM search
         JOIN entry e ON e.id=search.id WHERE search MATCH ?1
         AND lower(ltrim(e.name)) NOT LIKE '[unused%' AND lower(ltrim(e.name)) NOT LIKE '[dnt%'
         AND e.category NOT LIKE 'Heist%' AND e.category NOT IN ('Contracts','Blueprints','Sentinels','Trinkets')
         ORDER BY (e.name = ?2 COLLATE NOCASE) DESC, bm25(search,0,9,2,1),e.id LIMIT 12",
    )?;
    let results = statement.query_map(params![words, query.trim()], entry)?;
    results.collect()
}

fn browse(db: &Connection, query: &str, kind: &str, offset: u32) -> rusqlite::Result<CatalogPage> {
    let words = search_words(query);
    let (total, rows) = if words.is_empty() {
        let contains = query.trim();
        let total = db.query_row(
            "SELECT count(*) FROM entry WHERE (?1='' OR kind=?1) AND (?2='' OR instr(lower(name),lower(?2))>0)
             AND lower(ltrim(name)) NOT LIKE '[unused%' AND lower(ltrim(name)) NOT LIKE '[dnt%'
             AND category NOT LIKE 'Heist%' AND category NOT IN ('Contracts','Blueprints','Sentinels','Trinkets')",
            params![kind, contains], |row| row.get(0))?;
        let mut list = db.prepare(
            "SELECT id,kind,name,category,facts,EXISTS(SELECT 1 FROM base b WHERE b.id=entry.id AND b.pool IS NOT NULL) FROM entry
            WHERE (?1='' OR kind=?1) AND (?2='' OR instr(lower(name),lower(?2))>0)
            AND lower(ltrim(name)) NOT LIKE '[unused%' AND lower(ltrim(name)) NOT LIKE '[dnt%'
            AND category NOT LIKE 'Heist%' AND category NOT IN ('Contracts','Blueprints','Sentinels','Trinkets')
            ORDER BY CASE WHEN ?1='' THEN CASE kind
                WHEN 'gem' THEN 0 WHEN 'unique' THEN 1 WHEN 'currency' THEN 2 WHEN 'base' THEN 3
                WHEN 'class' THEN 4 WHEN 'ascendancy' THEN 5 WHEN 'passive' THEN 6 WHEN 'mechanic' THEN 7
                WHEN 'boss' THEN 8 WHEN 'area' THEN 9 ELSE 10 END ELSE 0 END,
                CASE WHEN substr(ltrim(name), 1, 1) IN ('(', '+', '-', '#', '%') THEN 1 ELSE 0 END,
                name COLLATE NOCASE, id LIMIT 24 OFFSET ?3",
        )?;
        let rows = list
            .query_map(params![kind, contains, offset], entry)?
            .collect::<rusqlite::Result<_>>()?;
        (total, rows)
    } else {
        let total = db.query_row(
            "SELECT count(*) FROM search JOIN entry e ON e.id=search.id
            WHERE search MATCH ?1 AND (?2='' OR e.kind=?2)
            AND lower(ltrim(e.name)) NOT LIKE '[unused%' AND lower(ltrim(e.name)) NOT LIKE '[dnt%'
            AND e.category NOT LIKE 'Heist%' AND e.category NOT IN ('Contracts','Blueprints','Sentinels','Trinkets')",
            params![words, kind],
            |row| row.get(0),
        )?;
        let mut list = db.prepare("SELECT e.id,e.kind,e.name,e.category,e.facts,EXISTS(SELECT 1 FROM base b WHERE b.id=e.id AND b.pool IS NOT NULL) FROM search JOIN entry e ON e.id=search.id
            WHERE search MATCH ?1 AND (?2='' OR e.kind=?2)
            AND lower(ltrim(e.name)) NOT LIKE '[unused%' AND lower(ltrim(e.name)) NOT LIKE '[dnt%'
            AND e.category NOT LIKE 'Heist%' AND e.category NOT IN ('Contracts','Blueprints','Sentinels','Trinkets')
            ORDER BY (e.name=?3 COLLATE NOCASE) DESC, bm25(search,0,9,2,1),e.name,e.id LIMIT 24 OFFSET ?4")?;
        let rows = list
            .query_map(params![words, kind, query.trim(), offset], entry)?
            .collect::<rusqlite::Result<_>>()?;
        (total, rows)
    };
    Ok(CatalogPage { rows, total })
}

fn pool_rows(db: &Connection, id: &str, level: u16, side: &str) -> rusqlite::Result<Vec<PoolRow>> {
    let pool = db.query_row(
        "SELECT pool,tags FROM base WHERE id=?1 AND pool IS NOT NULL",
        [id],
        |row| {
            Ok((
                row.get::<_, i64>(0)?,
                decode::<HashSet<String>>(row.get(1)?)?,
            ))
        },
    );
    let (pool, tags) = match pool {
        Ok(row) => row,
        Err(rusqlite::Error::QueryReturnedNoRows) => return Ok(Vec::new()),
        Err(error) => return Err(error),
    };
    let mut list = db.prepare("SELECT a.name, a.groups_json, a.lines_json, a.required, a.weights_json
        FROM pool p JOIN affix a USING(id) WHERE p.pool=?1 AND a.required<=?2 AND a.kind=?3 AND a.essence=0
        ORDER BY a.name COLLATE NOCASE, a.required DESC, a.id LIMIT 600")?;
    let rows = list.query_map(params![pool, level, side], |row| {
        let weights: Vec<Weight> = decode(row.get(4)?)?;
        Ok(PoolRow {
            name: row.get(0)?,
            groups: decode(row.get(1)?)?,
            lines: decode(row.get(2)?)?,
            level: row.get(3)?,
            weight: weights
                .iter()
                .find(|weight| tags.contains(&weight.tag))
                .map(|weight| weight.weight),
        })
    })?;
    rows.collect()
}

#[tauri::command]
pub async fn catalog_browse(
    webview: Webview,
    query: String,
    kind: String,
    offset: u32,
) -> Result<CatalogPage, String> {
    if webview.label() != "main"
        || webview.window().label() != "main"
        || query.len() > 512
        || offset > 30_000
        || !matches!(
            kind.as_str(),
            "" | "base"
                | "unique"
                | "affix"
                | "gem"
                | "currency"
                | "passive"
                | "area"
                | "boss"
                | "class"
                | "atlas"
                | "ascendancy"
                | "mechanic"
        )
    {
        return Err("Choose a valid catalog query.".into());
    }
    read(webview.app_handle().clone(), move |db| {
        browse(db, &query, &kind, offset)
    })
    .await
}

#[tauri::command]
pub async fn catalog_pool(
    webview: Webview,
    id: String,
    level: u16,
    side: String,
) -> Result<Vec<PoolRow>, String> {
    if webview.label() != "main"
        || webview.window().label() != "main"
        || id.len() > 350
        || !id.starts_with("base:")
        || !(1..=100).contains(&level)
        || !matches!(side.as_str(), "prefix" | "suffix")
    {
        return Err("Choose an equipment base, item level, and affix type.".into());
    }
    read(webview.app_handle().clone(), move |db| {
        pool_rows(db, &id, level, &side)
    })
    .await
}

pub async fn exchange_names(app: AppHandle) -> Result<HashMap<String, String>, String> {
    read(app, |db| {
        let mut query =
            db.prepare("SELECT id,name FROM entry WHERE kind IN ('base','currency','gem')")?;
        let rows = query.query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })?;
        let mut entries = HashMap::new();
        for row in rows {
            let (key, name) = row?;
            let Some((_, id)) = key.split_once(':') else {
                continue;
            };
            if id.starts_with("Metadata/Items/") {
                entries.insert(crate::exchange::item_key(id).to_owned(), name);
            }
        }
        Ok(entries)
    })
    .await
}

fn base_for(db: &Connection, title: Option<&str>) -> rusqlite::Result<Option<Base>> {
    let Some(title) = title else {
        return Ok(None);
    };
    let mut select = db.prepare_cached(
        "SELECT e.id,e.kind,e.name,e.category,e.facts,b.pool,coalesce(b.implicits,'[]'),coalesce(b.tags,'[]')
         FROM entry e LEFT JOIN base b USING(id) WHERE e.name=?1 AND e.kind IN ('base','currency') LIMIT 2",
    )?;
    let mut values = select.query_map([title], |row| {
        let pool: Option<i64> = row.get(5)?;
        Ok(Base {
            entry: entry_with_pool(row, pool.is_some())?,
            pool,
            implicits: decode(row.get(6)?)?,
            tags: decode(row.get(7)?)?,
        })
    })?;
    let first = values.next().transpose()?;
    if values.next().transpose()?.is_some() {
        return Ok(None);
    }
    Ok(first)
}

fn copy_line(line: &str) -> String {
    COPY_RANGES.replace_all(line, "$1").trim().to_owned()
}

fn shape(text: &str) -> String {
    NUMBERS
        .replace_all(text, "#")
        .to_lowercase()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn score(lines: &[String], ranges: &[Vec<[f64; 2]>]) -> Option<Vec<u8>> {
    let mut quality = Vec::new();
    for (line, bounds) in lines.iter().zip(ranges) {
        let values = NUMBERS
            .find_iter(line)
            .map(|number| number.as_str().parse::<f64>().ok())
            .collect::<Option<Vec<_>>>()?;
        if values.len() != bounds.len() {
            return None;
        }
        for (value, [min, max]) in values.into_iter().zip(bounds) {
            if value < *min || value > *max {
                return None;
            }
            if min < max {
                quality.push(((value - min) / (max - min) * 100.0).round() as u8);
            }
        }
    }
    Some(quality)
}

fn match_modifier(
    db: &Connection,
    input: Modifier,
    base: Option<&Base>,
    level: Option<u16>,
    rarity: &str,
) -> rusqlite::Result<Match> {
    let mut result = Match {
        kind: input.kind,
        tier: input.tier,
        state: "unmatched",
        candidates: Vec::new(),
    };
    let lines = input
        .lines
        .iter()
        .map(|line| copy_line(line))
        .collect::<Vec<_>>();
    let signatures = lines.iter().map(|line| shape(line)).collect::<Vec<_>>();
    let Some(first) = signatures.first() else {
        return Ok(result);
    };
    let known_special = matches!(
        result.kind.as_str(),
        "enchant"
            | "rune"
            | "crafted"
            | "desecrated"
            | "socketed"
            | "sanctified"
            | "fractured"
            | "special"
    );
    let named = input.name.as_deref().filter(|name| !name.is_empty());
    let pool = base.and_then(|b| b.pool);
    if (known_special && named.is_none())
        || (rarity == "Unique" && !matches!(result.kind.as_str(), "implicit" | "corrupted"))
    {
        return Ok(result);
    }
    if pool.is_none() && named.is_none() && result.kind != "implicit" {
        return Ok(result);
    }

    let mut search = db.prepare_cached(
        "SELECT a.id,a.name,a.kind,a.groups_json,a.required,a.lines_json,a.bounds_json,a.weights_json,a.essence
         FROM affix_shape s JOIN affix a ON s.id=a.id WHERE s.shape=?1
         AND (?2 IS NULL OR a.name=?2 COLLATE NOCASE)
         AND (?3 IS NULL OR a.kind=?3) AND (a.required<=?4 OR ?6)
         AND (?5 IS NULL OR ?6 OR EXISTS(SELECT 1 FROM pool WHERE pool=?5 AND id=a.id))
         ORDER BY a.required DESC,a.id LIMIT 300",
    )?;
    let kind = if result.kind == "corrupted" {
        Some("corrupted")
    } else {
        input.affix.as_deref()
    };
    let rows = search.query_map(
        params![
            first,
            named,
            kind,
            level.unwrap_or(1000),
            if result.kind == "implicit" {
                None
            } else {
                pool
            },
            known_special,
        ],
        |row| {
            let weights: Vec<Weight> = decode(row.get(7)?)?;
            Ok(Affix {
                id: row.get(0)?,
                name: row.get(1)?,
                kind: row.get(2)?,
                groups: decode(row.get(3)?)?,
                minimum_level: row.get(4)?,
                lines: decode(row.get(5)?)?,
                ranges: decode(row.get(6)?)?,
                spawn_weight: base
                    .and_then(|b| weights.iter().find(|weight| b.tags.contains(&weight.tag)))
                    .map(|weight| weight.weight),
                quality: None,
                essence_only: row.get(8)?,
            })
        },
    )?;
    let mut candidates = Vec::new();
    for candidate in rows {
        let mut candidate = candidate?;
        let implicit = base.is_some_and(|b| b.implicits.contains(&candidate.id));
        if (result.kind == "implicit" && !implicit)
            || (matches!(result.kind.as_str(), "unknown" | "explicit")
                && named.is_none()
                && (!matches!(candidate.kind.as_str(), "prefix" | "suffix")
                    || candidate.essence_only))
            || candidate.lines.len() != signatures.len()
            || candidate.lines.iter().zip(&signatures).any(|(line, key)| {
                let no_ranges = regex_range(line);
                shape(&no_ranges) != *key
            })
        {
            continue;
        }
        let Some(quality) = score(&lines, &candidate.ranges) else {
            continue;
        };
        candidate.quality = (!quality.is_empty()).then_some(quality);
        candidates.push(candidate);
    }
    result.state = match candidates.len() {
        0 => "unmatched",
        1 if (result.kind == "unknown" && named.is_none())
            || (pool.is_none() && matches!(result.kind.as_str(), "explicit" | "unknown")) =>
        {
            "possible"
        }
        1 => "matched",
        _ => "ambiguous",
    };
    if result.state != "matched" {
        for candidate in &mut candidates {
            candidate.quality = None;
        }
    }
    candidates.truncate(5);
    result.candidates = candidates;
    Ok(result)
}

fn regex_range(line: &str) -> String {
    static RANGE: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"\(-?\d+(?:\.\d+)?[-–]-?\d+(?:\.\d+)?\)").unwrap());
    RANGE.replace_all(line, "#").into_owned()
}

fn crafting(
    db: &Connection,
    pool: i64,
    level: u16,
    rarity: &str,
    modifiers: &[Match],
) -> rusqlite::Result<Option<Crafting>> {
    let limit = match rarity {
        "Magic" => 1_usize,
        "Rare" => 3,
        _ => return Ok(None),
    };
    let mut used = HashSet::new();
    let (mut prefixes, mut suffixes) = (0, 0);
    for row in modifiers {
        if row.kind == "implicit" {
            continue;
        }
        if row.kind != "explicit" || row.state != "matched" {
            return Ok(None);
        }
        let candidate = &row.candidates[0];
        match candidate.kind.as_str() {
            "prefix" => prefixes += 1,
            "suffix" => suffixes += 1,
            _ => return Ok(None),
        }
        used.extend(candidate.groups.iter().cloned());
    }
    if prefixes > limit || suffixes > limit || modifiers.is_empty() {
        return Ok(None);
    }
    let mut statement = db.prepare_cached(
        "SELECT a.groups_json,a.lines_json FROM pool p JOIN affix a USING(id)
         WHERE p.pool=?1 AND a.required<=?2 AND a.kind=?3 AND a.essence=0
         ORDER BY a.required DESC,a.id",
    )?;
    let mut examples = Vec::new();
    for (kind, open) in [("prefix", limit - prefixes), ("suffix", limit - suffixes)] {
        if open == 0 {
            continue;
        }
        let rows = statement.query_map(params![pool, level, kind], |row| {
            Ok((
                decode::<Vec<String>>(row.get(0)?)?,
                decode::<Vec<String>>(row.get(1)?)?,
            ))
        })?;
        let mut shown = 0;
        for row in rows {
            let (groups, lines) = row?;
            if groups.is_empty() || groups.iter().any(|group| used.contains(group)) {
                continue;
            }
            examples.push(format!("{kind} · {}", lines.join(" / ")));
            used.extend(groups);
            shown += 1;
            if shown == 3 {
                break;
            }
        }
    }
    Ok(Some(Crafting {
        open_prefixes: limit - prefixes,
        open_suffixes: limit - suffixes,
        examples,
    }))
}

fn inspect(db: &Connection, input: Inspection) -> rusqlite::Result<InspectionResult> {
    let patch = info(db)?.patch;
    let base = base_for(db, input.base.as_deref())?;
    let modifiers: Vec<_> = input
        .modifiers
        .into_iter()
        .map(|modifier| match_modifier(db, modifier, base.as_ref(), input.level, &input.rarity))
        .collect::<rusqlite::Result<_>>()?;
    let craft = match (
        input.standard_equipment,
        base.as_ref().and_then(|b| b.pool),
        input.level,
    ) {
        (true, Some(pool), Some(level)) => crafting(db, pool, level, &input.rarity, &modifiers)?,
        _ => None,
    };
    Ok(InspectionResult {
        patch,
        base: base.map(|b| b.entry),
        modifiers,
        crafting: craft,
    })
}

#[tauri::command]
pub async fn catalog_info(webview: Webview) -> Result<Info, String> {
    if !matches!(webview.label(), "main" | "overlay") || webview.window().label() != webview.label()
    {
        return Err(UNAVAILABLE.into());
    }
    read(webview.app_handle().clone(), info).await
}

#[tauri::command]
pub async fn catalog_live_patch(webview: Webview) -> Result<String, String> {
    if webview.label() != "main" || webview.window().label() != "main" {
        return Err("Check dataset versions from Settings.".into());
    }
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(8))
        .redirect(reqwest::redirect::Policy::none())
        .user_agent(concat!(
            "Lumina/",
            env!("CARGO_PKG_VERSION"),
            " (https://github.com/frilo369)"
        ))
        .build()
        .map_err(|_| "Unable to check the game patch.")?;
    let mut response = client
        .get("https://data.exiledata.dev/current.json")
        .send()
        .await
        .and_then(reqwest::Response::error_for_status)
        .map_err(|_| "ExileData’s live patch catalog is unavailable.")?;
    let mut body = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|_| "The patch check was interrupted.")?
    {
        if body.len() + chunk.len() > 8192 {
            return Err("Invalid patch response.".into());
        }
        body.extend_from_slice(&chunk);
    }
    let data: serde_json::Value =
        serde_json::from_slice(&body).map_err(|_| "Invalid patch response.")?;
    data["games"]["poe2"]
        .as_str()
        .filter(|version| {
            !version.is_empty()
                && version.len() <= 24
                && version
                    .bytes()
                    .all(|byte| byte.is_ascii_digit() || byte == b'.')
        })
        .map(str::to_owned)
        .ok_or("No live PoE2 patch was reported.".into())
}

#[tauri::command]
pub async fn catalog_search(webview: Webview, query: String) -> Result<Vec<Entry>, String> {
    if webview.label() != "main" || webview.window().label() != "main" || query.len() > 256 {
        return Ok(Vec::new());
    }
    read(webview.app_handle().clone(), move |db| search(db, &query)).await
}

#[tauri::command]
pub async fn catalog_inspect(
    webview: Webview,
    input: Inspection,
) -> Result<InspectionResult, String> {
    if !matches!(webview.label(), "main" | "overlay") || webview.window().label() != webview.label()
    {
        return Err(UNAVAILABLE.into());
    }
    if input.base.as_ref().is_some_and(|name| name.len() > 180)
        || input.rarity.len() > 30
        || input.modifiers.len() > 60
        || input.modifiers.iter().any(|modifier| {
            modifier.kind.len() > 32
                || modifier.lines.len() > 12
                || modifier.lines.iter().any(|line| line.len() > 800)
                || modifier.name.as_ref().is_some_and(|name| name.len() > 160)
                || modifier
                    .affix
                    .as_ref()
                    .is_some_and(|affix| !matches!(affix.as_str(), "prefix" | "suffix"))
        })
    {
        return Err("The item exceeds the game catalog’s lookup limits.".into());
    }
    read(webview.app_handle().clone(), move |db| inspect(db, input)).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exact_craft_copy_affix_requires_an_observed_roll_in_range() {
        let db = open(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("resources/catalog.sqlite3"))
            .unwrap();
        let inspect_roll = |roll: u8| {
            inspect(
                &db,
                Inspection {
                    base: Some("Sapphire Ring".into()),
                    level: Some(80),
                    rarity: "Rare".into(),
                    standard_equipment: true,
                    modifiers: vec![Modifier {
                        kind: "explicit".into(),
                        affix: Some("prefix".into()),
                        name: Some("Frosted".into()),
                        tier: Some(8),
                        lines: vec![format!("Adds 1 to {roll} Cold damage to Attacks")],
                    }],
                },
            )
            .unwrap()
        };
        let exact = inspect_roll(3);
        assert_eq!(exact.base.as_ref().unwrap().name, "Sapphire Ring");
        assert_eq!(exact.modifiers[0].state, "matched");
        assert_eq!(exact.modifiers[0].candidates.len(), 1);
        let affix = &exact.modifiers[0].candidates[0];
        assert_eq!(affix.name, "Frosted");
        assert_eq!(affix.kind, "prefix");
        assert_eq!(affix.lines, ["Adds 1 to (2-3) Cold damage to Attacks"]);
        assert!(!affix.essence_only);
        assert_eq!(inspect_roll(99).modifiers[0].state, "unmatched");
    }

    #[test]
    fn browses_player_facing_kinds_first_and_puts_punctuation_last_within_each_kind() {
        let db = Connection::open_in_memory().unwrap();
        db.execute_batch(
            "CREATE TABLE entry (id TEXT PRIMARY KEY, kind TEXT, name TEXT, category TEXT, facts TEXT);
             CREATE TABLE base (id TEXT PRIMARY KEY, pool INTEGER);
             INSERT INTO entry VALUES
                ('range', 'affix', '(-10-10)% increased Charm Charges used', '', '[]'),
                ('plus', 'affix', ' +4 to Armour', '', '[]'),
                ('named', 'affix', 'Healthy', '', '[]'),
                ('base', 'base', 'Advanced Bow', '', '[]'),
                ('currency', 'currency', 'Chaos Orb', '', '[]'),
                ('unique', 'unique', 'Doomfletch', '', '[]'),
                ('symbol-gem', 'gem', '#Test Gem', '', '[]'),
                ('gem', 'gem', 'Ice Shot', '', '[]');",
        )
        .unwrap();

        for (kind, expected) in [
            (
                "",
                &[
                    "gem",
                    "symbol-gem",
                    "unique",
                    "currency",
                    "base",
                    "named",
                    "plus",
                    "range",
                ][..],
            ),
            ("affix", &["named", "plus", "range"][..]),
        ] {
            let page = browse(&db, "", kind, 0).unwrap();
            let ids: Vec<_> = page.rows.iter().map(|row| row.id.as_str()).collect();
            assert_eq!(ids, expected);
        }
    }

    #[test]
    fn patch_currency_records_include_socket_effects_by_target() {
        let db = open(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("resources/catalog.sqlite3"))
            .unwrap();
        let core = base_for(&db, Some("Jiquani's Soul Core of Quaking"))
            .unwrap()
            .unwrap()
            .entry;
        assert_eq!(core.kind, "currency");
        assert!(core.facts.iter().any(|line| line == "Required level · 50"));
        assert!(core.facts.iter().any(|line| line == "Limit · 1"));
        assert!(core
            .facts
            .iter()
            .any(|line| line == "Martial Or Caster Weapon · +1 to Level of all Slam Skill Gems"));
        let core = base_for(&db, Some("Soul Core of Jiquani"))
            .unwrap()
            .unwrap()
            .entry;
        assert!(core
            .facts
            .iter()
            .any(|line| line.starts_with("Body Armour · ")));
        assert!(core
            .facts
            .iter()
            .any(|line| line.starts_with("Martial Weapon · ")));
    }

    #[test]
    fn paginates_exact_names_and_constrains_natural_affixes_by_level_and_side() {
        let db = open(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("resources/catalog.sqlite3"))
            .unwrap();
        let page = browse(&db, "", "currency", 0).unwrap();
        assert!(page.total > 100);
        assert_eq!(page.rows.len(), 24);
        assert!(page.rows.iter().all(|row| row.kind == "currency"));
        let second = browse(&db, "", "currency", 24).unwrap();
        assert_eq!(page.total, second.total);
        assert!(page
            .rows
            .iter()
            .all(|row| second.rows.iter().all(|next| next.id != row.id)));
        let search = browse(&db, "Wrapped Sandals", "base", 0).unwrap();
        let base = &search.rows[0];
        assert_eq!(base.name, "Wrapped Sandals");
        let low = pool_rows(&db, &base.id, 1, "prefix").unwrap();
        let high = pool_rows(&db, &base.id, 32, "prefix").unwrap();
        let suffix = pool_rows(&db, &base.id, 32, "suffix").unwrap();
        assert!(low.iter().all(|row| row.level <= 1));
        assert!(high.iter().all(|row| row.level <= 32));
        assert!(high
            .iter()
            .any(|row| row.name == "Healthy" && row.weight.is_some()));
        assert!(suffix.iter().all(|row| row.name != "Healthy"));
    }

    #[test]
    fn release_catalog_covers_new_areas_atlas_gems_and_equipment() {
        let db = open(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("resources/catalog.sqlite3"))
            .unwrap();
        let pin: serde_json::Value =
            serde_json::from_str(include_str!("../../scripts/catalog-source.json")).unwrap();
        assert_eq!(info(&db).unwrap().patch, pin["patch"]);
        for (kind, name, fact) in [
            (
                "area",
                "Square of the Saviour",
                "Connections · Noble Terraces",
            ),
            ("area", "Nexus of Nightmare", "Boss · The Beast"),
            ("gem", "Infusion", "Supports Persistent Buff Skills"),
            ("base", "Golden Blade", "Physical damage · "),
            ("currency", "Sanguar Resin", "Stack size · 20"),
        ] {
            let page = browse(&db, name, kind, 0).unwrap();
            let first = page.rows.first().unwrap();
            assert_eq!(first.name, name);
            assert!(first.facts.iter().any(|line| line.starts_with(fact)));
        }
        assert!(browse(&db, "", "atlas", 0).unwrap().total > 200);
        assert_eq!(search_words("Act 6"), "\"Act\"* \"6\"");
    }

    #[test]
    fn opens_patch_catalog_and_matches_an_advanced_copy() {
        let db = open(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("resources/catalog.sqlite3"))
            .unwrap();
        assert!(info(&db).unwrap().records > 2000);
        let placeholders: u32 = db
            .query_row(
                "SELECT count(*) FROM entry WHERE lower(ltrim(name)) LIKE '[dnt%'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(placeholders, 0);
        let first_bases = browse(&db, "", "base", 0).unwrap();
        assert!(!first_bases.rows.is_empty());
        assert!(first_bases.rows.iter().all(|entry| !entry
            .name
            .trim_start()
            .to_ascii_lowercase()
            .starts_with("[unused")
            && !entry.category.starts_with("Heist")));
        assert_eq!(search(&db, "divine orb").unwrap()[0].name, "Divine Orb");
        assert_eq!(
            browse(&db, "DIVINE ORB", "currency", 0).unwrap().rows[0].name,
            "Divine Orb"
        );
        assert!(search(&db, "Divine Orb")
            .unwrap()
            .iter()
            .any(|entry| entry.name == "Divine Orb"));
        assert!(search(&db, "\" -- ").unwrap().is_empty());
        assert_eq!(
            base_for(&db, Some("Divine Orb"))
                .unwrap()
                .unwrap()
                .entry
                .kind,
            "currency"
        );
        let mods = vec![Modifier {
            kind: "explicit".into(),
            affix: Some("prefix".into()),
            name: Some("Healthy".into()),
            tier: None,
            lines: vec!["+26 to maximum Life".into()],
        }];
        let result = inspect(
            &db,
            Inspection {
                base: Some("Wrapped Sandals".into()),
                level: Some(32),
                rarity: "Rare".into(),
                standard_equipment: true,
                modifiers: mods,
            },
        )
        .unwrap();
        assert_eq!(result.base.unwrap().name, "Wrapped Sandals");
        assert_eq!(result.modifiers[0].candidates[0].id, "IncreasedLife2");
        assert_eq!(result.modifiers[0].candidates[0].quality, Some(vec![67]));
        assert_eq!(result.crafting.unwrap().open_prefixes, 2);
        assert_eq!(
            score(&["+26 to maximum Life".into()], &[vec![[21.0, 31.0]]]),
            Some(vec![50])
        );
        assert!(score(&["+1 to maximum Life".into()], &[vec![[21.0, 31.0]]]).is_none());
    }

    #[test]
    fn known_base_and_level_constrain_named_explicit_affixes() {
        let db = open(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("resources/catalog.sqlite3"))
            .unwrap();
        let modifier = || Modifier {
            kind: "explicit".into(),
            affix: Some("prefix".into()),
            name: Some("Healthy".into()),
            tier: None,
            lines: vec!["+26 to maximum Life".into()],
        };
        let boots = base_for(&db, Some("Wrapped Sandals")).unwrap().unwrap();
        assert_eq!(
            match_modifier(&db, modifier(), Some(&boots), Some(1), "Rare")
                .unwrap()
                .state,
            "unmatched"
        );
        assert_eq!(
            match_modifier(&db, modifier(), None, Some(32), "Rare")
                .unwrap()
                .state,
            "possible"
        );
    }

    #[test]
    fn entry_reports_has_pool_for_rollable_and_non_rollable_bases() {
        let db = open(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("resources/catalog.sqlite3"))
            .unwrap();
        let craftable = search(&db, "Wrapped Sandals").unwrap();
        let boots = craftable
            .iter()
            .find(|e| e.kind == "base" && e.name == "Wrapped Sandals")
            .unwrap();
        assert!(boots.has_pool);
        let non_rollable: Entry = db
            .query_row(
                "SELECT e.id,e.kind,e.name,e.category,e.facts,EXISTS(SELECT 1 FROM base b WHERE b.id=e.id AND b.pool IS NOT NULL)
                 FROM entry e JOIN base b ON b.id=e.id WHERE b.pool IS NULL LIMIT 1",
                [],
                entry,
            )
            .unwrap();
        assert!(!non_rollable.has_pool);
    }
}
