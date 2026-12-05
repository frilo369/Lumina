//! The planner's build library and commands.
//!
//! Each build has a stable id and its own folder in `pob-library-v2`:
//! `current.xml` (last save), `draft.xml` (unsaved edits, survives restarts), `meta.json`
//! (list summary) and `versions/<id>.xml` (named versions). All calculations run in the
//! persistent PoB2 session (`pob_session`).

use crate::{
    pob::{self, MAX_XML},
    pob_session::{self, Loaded},
};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use flate2::{write::ZlibEncoder, Compression};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    fs,
    io::{Read, Write},
    path::{Path, PathBuf},
    sync::Mutex,
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{async_runtime::spawn_blocking, WebviewWindow};

const MAX_BUILDS: usize = 500;
const MAX_VERSIONS: usize = 60;
static LIBRARY: Mutex<()> = Mutex::new(());

#[derive(Serialize, Deserialize, Clone, Default)]
pub struct Version {
    id: String,
    label: String,
    created: u64,
    #[serde(default)]
    dps: f64,
    #[serde(default)]
    life: f64,
}

#[derive(Serialize, Deserialize, Clone, Default)]
pub struct Meta {
    id: String,
    name: String,
    #[serde(default)]
    class: String,
    #[serde(default)]
    ascendancy: String,
    #[serde(default)]
    level: u32,
    #[serde(default)]
    skill: String,
    #[serde(default)]
    dps: f64,
    #[serde(default)]
    life: f64,
    #[serde(default)]
    es: f64,
    #[serde(default)]
    ehp: f64,
    created: u64,
    updated: u64,
    #[serde(default)]
    versions: Vec<Version>,
    /// The v1 content hash this build was migrated from.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    legacy: Option<String>,
    #[serde(default)]
    dirty: bool,
}

#[derive(Deserialize)]
pub struct LegacyBuild {
    id: String,
    name: String,
}

#[derive(Serialize)]
pub struct Opened {
    meta: Meta,
    report: Value,
    /// The worker restarted, so earlier undo steps are no longer available.
    restarted: bool,
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|time| time.as_millis() as u64)
        .unwrap_or_default()
}

fn root(window: &WebviewWindow) -> Result<PathBuf, String> {
    crate::data_dir(window)
        .map(|dir| dir.join("pob-library-v2"))
        .map_err(|_| "Local build storage is unavailable.".into())
}

pub fn valid_id(id: &str) -> bool {
    id.len() == 32
        && id
            .bytes()
            .all(|byte| matches!(byte, b'0'..=b'9' | b'a'..=b'f'))
}

fn folder(root: &Path, id: &str) -> Result<PathBuf, String> {
    if !valid_id(id) {
        return Err("Invalid saved build identifier.".into());
    }
    Ok(root.join(id))
}

fn new_id() -> Result<String, String> {
    let mut bytes = [0u8; 16];
    getrandom::fill(&mut bytes).map_err(|_| "Windows could not create a build identifier.")?;
    Ok(bytes.iter().map(|byte| format!("{byte:02x}")).collect())
}

fn clean_name(name: &str) -> Result<String, String> {
    let name = name.trim();
    if name.is_empty() || name.chars().count() > 80 || name.chars().any(char::is_control) {
        return Err("Use a build name of 1 to 80 characters.".into());
    }
    Ok(name.to_owned())
}

fn read_text(path: &Path, limit: usize) -> Result<Option<String>, String> {
    let file = match fs::File::open(path) {
        Ok(file) => file,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(_) => return Err("This saved build cannot be read.".into()),
    };
    let mut text = String::new();
    file.take(limit as u64 + 1)
        .read_to_string(&mut text)
        .map_err(|_| "This saved build cannot be read.")?;
    if text.len() > limit {
        return Err("This saved build exceeds 2 MB.".into());
    }
    Ok(Some(text))
}

fn write_text(path: &Path, text: &str) -> Result<(), String> {
    let parent = path.parent().ok_or("Could not save this build.")?;
    fs::create_dir_all(parent).map_err(|_| "Could not create the local build library.")?;
    let mut temp =
        tempfile::NamedTempFile::new_in(parent).map_err(|_| "Could not save this build.")?;
    temp.write_all(text.as_bytes())
        .map_err(|_| "Could not save this build.")?;
    temp.persist(path)
        .map_err(|_| "Could not save this build.")?;
    Ok(())
}

fn read_meta(dir: &Path) -> Option<Meta> {
    let text = read_text(&dir.join("meta.json"), 256 * 1024).ok()??;
    let mut meta: Meta = serde_json::from_str(&text).ok()?;
    meta.dirty = dir.join("draft.xml").exists();
    Some(meta)
}

fn write_meta(dir: &Path, meta: &Meta) -> Result<(), String> {
    let text = serde_json::to_string_pretty(meta).map_err(|_| "Could not save this build.")?;
    write_text(&dir.join("meta.json"), &text)
}

fn list_metas(root: &Path) -> Vec<Meta> {
    let mut metas: Vec<Meta> = fs::read_dir(root)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|entry| entry.file_name().to_str().is_some_and(valid_id))
        .filter_map(|entry| read_meta(&entry.path()))
        .collect();
    metas.sort_by_key(|meta| std::cmp::Reverse(meta.updated));
    metas
}

fn summarize(meta: &mut Meta, report: &Value) {
    let text = |key: &str| report.get(key).and_then(Value::as_str).unwrap_or_default();
    let stat = |key: &str| {
        report
            .get("stats")
            .and_then(|stats| stats.get(key))
            .and_then(Value::as_f64)
            .unwrap_or_default()
    };
    meta.class = text("class").to_owned();
    meta.ascendancy = text("ascendancy").to_owned();
    meta.level = report.get("level").and_then(Value::as_u64).unwrap_or(0) as u32;
    let full = stat("FullDPS");
    meta.dps = if full > 0.0 {
        full
    } else {
        stat("CombinedDPS")
    };
    meta.life = stat("Life");
    meta.es = stat("EnergyShield");
    meta.ehp = stat("TotalEHP");
    meta.skill = report
        .get("skill_groups")
        .and_then(Value::as_array)
        .and_then(|groups| {
            groups
                .iter()
                .find(|group| group.get("active").and_then(Value::as_bool) == Some(true))
        })
        .and_then(|group| group.get("name"))
        .and_then(Value::as_str)
        .unwrap_or_default()
        .chars()
        .take(80)
        .collect();
}

fn create(root: &Path, name: &str, xml: &str, legacy: Option<String>) -> Result<Meta, String> {
    if list_metas(root).len() >= MAX_BUILDS {
        return Err(format!(
            "The library holds {MAX_BUILDS} builds. Delete one first."
        ));
    }
    let id = new_id()?;
    let dir = folder(root, &id)?;
    write_text(&dir.join("current.xml"), xml)?;
    let time = now();
    let meta = Meta {
        id,
        name: clean_name(name)?,
        created: time,
        updated: time,
        legacy,
        ..Meta::default()
    };
    write_meta(&dir, &meta)?;
    Ok(meta)
}

/// Saved XML for a v2 build, used by the older calculation commands (Workbench previews).
pub fn current_xml(window: &WebviewWindow, id: &str) -> Result<String, String> {
    let dir = folder(&root(window)?, id)?;
    read_text(&dir.join("current.xml"), MAX_XML)?
        .ok_or_else(|| "This saved build is unavailable.".into())
}

fn strip_xml(mut value: Value) -> Value {
    if let Some(data) = value.as_object_mut() {
        data.remove("xml");
    }
    value
}

fn main_window(window: &WebviewWindow) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Open the Build Planner in the dashboard.".into());
    }
    Ok(())
}

async fn blocking<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    spawn_blocking(work)
        .await
        .map_err(|_| "The planner request was interrupted.".to_owned())?
}

#[tauri::command]
pub async fn planner_list(
    window: WebviewWindow,
    legacy: Vec<LegacyBuild>,
) -> Result<Vec<Meta>, String> {
    main_window(&window)?;
    let root = root(&window)?;
    let old = pob::builds(&window)?;
    blocking(move || {
        let _guard = LIBRARY.lock().map_err(|_| "The build library is busy.")?;
        let known: Vec<String> = list_metas(&root)
            .into_iter()
            .filter_map(|meta| meta.legacy)
            .collect();
        // One-time migration of saved v1 builds; the v1 files stay for older Lumina versions.
        for build in legacy.iter().take(MAX_BUILDS) {
            let hash = build.id.as_str();
            if hash.len() != 64
                || !hash.bytes().all(|byte| byte.is_ascii_hexdigit())
                || known.iter().any(|known| known == hash)
            {
                continue;
            }
            if let Ok(Some(xml)) = read_text(&old.join(format!("{hash}.xml")), MAX_XML) {
                let name = clean_name(&build.name).unwrap_or_else(|_| "Imported build".into());
                let _ = create(&root, &name, &xml, Some(hash.to_owned()));
            }
        }
        Ok(list_metas(&root))
    })
    .await
}

fn open_build(root: &Path, id: &str) -> Result<Opened, String> {
    let dir = folder(root, id)?;
    let mut meta = read_meta(&dir).ok_or("This saved build is unavailable.")?;
    let current =
        read_text(&dir.join("current.xml"), MAX_XML)?.ok_or("This saved build is unavailable.")?;
    let draft = read_text(&dir.join("draft.xml"), MAX_XML)?;
    meta.dirty = draft.is_some();
    let report = pob_session::open(
        Loaded {
            id: id.to_owned(),
            draft: draft.unwrap_or_else(|| current.clone()),
            base: current,
        },
        None,
    )?;
    if meta.dirty && report.get("clean").and_then(Value::as_bool) == Some(true) {
        // The draft calculates to the saved build: nothing to keep.
        let _ = fs::remove_file(dir.join("draft.xml"));
        if let Some(mut loaded) = pob_session::loaded() {
            loaded.draft = loaded.base.clone();
            pob_session::set_loaded(Some(loaded));
        }
        meta.dirty = false;
    }
    if !meta.dirty {
        summarize(&mut meta, &report);
        let _ = write_meta(&dir, &meta);
    }
    Ok(Opened {
        meta,
        report,
        restarted: false,
    })
}

#[tauri::command]
pub async fn planner_open(window: WebviewWindow, id: String) -> Result<Opened, String> {
    main_window(&window)?;
    let root = root(&window)?;
    blocking(move || open_build(&root, &id)).await
}

#[tauri::command]
pub async fn planner_new(
    window: WebviewWindow,
    class: String,
    level: u8,
    name: String,
) -> Result<Opened, String> {
    main_window(&window)?;
    if !(1..=100).contains(&level) || class.is_empty() || class.len() > 40 {
        return Err("Choose a character class and a level between 1 and 100.".into());
    }
    let name = clean_name(&name)?;
    let root = root(&window)?;
    blocking(move || {
        let _guard = LIBRARY.lock().map_err(|_| "The build library is busy.")?;
        pob_session::open(
            Loaded {
                id: String::new(),
                draft: String::new(),
                base: String::new(),
            },
            Some(json!({"class": class, "level": level})),
        )?;
        let saved = pob_session::request(json!({"cmd": "save"}))?;
        let xml = saved
            .get("xml")
            .and_then(Value::as_str)
            .ok_or("PoB2 did not export this build.")?;
        let xml = pob::xml_text(xml)?;
        let meta = create(&root, &name, &xml, None)?;
        drop(_guard);
        open_build(&root, &meta.id)
    })
    .await
}

#[tauri::command]
pub async fn planner_import(
    window: WebviewWindow,
    text: String,
    name: String,
) -> Result<Meta, String> {
    main_window(&window)?;
    let name = clean_name(&name)?;
    let root = root(&window)?;
    let text = pob::import_text(text).await?;
    blocking(move || {
        let xml = pob::xml_text(&text)?;
        let _guard = LIBRARY.lock().map_err(|_| "The build library is busy.")?;
        create(&root, &name, &xml, None)
    })
    .await
}

fn record(root: &Path, id: &str, result: (Value, bool)) -> Result<Value, String> {
    let (value, restarted) = result;
    if let Some(loaded) = pob_session::loaded().filter(|loaded| loaded.id == id) {
        let dir = folder(root, id)?;
        if loaded.draft == loaded.base {
            let _ = fs::remove_file(dir.join("draft.xml"));
        } else {
            write_text(&dir.join("draft.xml"), &loaded.draft)?;
        }
    }
    let mut value = strip_xml(value);
    if let Some(data) = value.as_object_mut() {
        data.insert("restarted".into(), Value::Bool(restarted));
    }
    Ok(value)
}

fn checked_ops(ops: &[Value]) -> Result<(), String> {
    if ops.is_empty() || ops.len() > 64 {
        return Err("Choose a change first.".into());
    }
    let size = serde_json::to_vec(ops)
        .map(|bytes| bytes.len())
        .unwrap_or(usize::MAX);
    if size > 512 * 1024 {
        return Err("The planner change is too large.".into());
    }
    if ops.iter().any(|op| {
        op.get("kind")
            .and_then(Value::as_str)
            .is_none_or(str::is_empty)
    }) {
        return Err("Choose a valid change.".into());
    }
    Ok(())
}

#[tauri::command]
pub async fn planner_apply(
    window: WebviewWindow,
    id: String,
    ops: Vec<Value>,
    label: String,
    full: Option<bool>,
) -> Result<Value, String> {
    main_window(&window)?;
    checked_ops(&ops)?;
    let root = root(&window)?;
    let label: String = label.chars().filter(|c| !c.is_control()).take(80).collect();
    blocking(move || {
        let result = pob_session::edit(
            &id,
            json!({"cmd": "apply", "ops": ops, "label": label, "full": full.unwrap_or(false)}),
        )?;
        record(&root, &id, result)
    })
    .await
}

#[tauri::command]
pub async fn planner_history(
    window: WebviewWindow,
    id: String,
    redo: bool,
) -> Result<Value, String> {
    main_window(&window)?;
    let root = root(&window)?;
    blocking(move || {
        let cmd = if redo { "redo" } else { "undo" };
        let result = pob_session::edit(&id, json!({ "cmd": cmd }))?;
        record(&root, &id, result)
    })
    .await
}

#[tauri::command]
pub async fn planner_query(
    window: WebviewWindow,
    id: String,
    query: Value,
) -> Result<Value, String> {
    main_window(&window)?;
    let cmd = query.get("cmd").and_then(Value::as_str).unwrap_or_default();
    if !matches!(
        cmd,
        "preview"
            | "node_power"
            | "gem_power"
            | "geometry"
            | "report"
            | "item_bases"
            | "craft"
            | "uniques"
            | "unique"
            | "anoints"
            | "item_info"
            | "calcs"
            | "notes"
            | "breakdown"
    ) {
        return Err("Unknown planner query.".into());
    }
    if serde_json::to_vec(&query)
        .map(|bytes| bytes.len())
        .unwrap_or(usize::MAX)
        > 512 * 1024
    {
        return Err("The planner query is too large.".into());
    }
    blocking(move || pob_session::edit(&id, query).map(|(value, _)| strip_xml(value))).await
}

#[tauri::command]
pub async fn planner_save(window: WebviewWindow, id: String) -> Result<Meta, String> {
    main_window(&window)?;
    let root = root(&window)?;
    blocking(move || {
        let _guard = LIBRARY.lock().map_err(|_| "The build library is busy.")?;
        let dir = folder(&root, &id)?;
        let mut meta = read_meta(&dir).ok_or("This saved build is unavailable.")?;
        let mut loaded = pob_session::loaded()
            .filter(|loaded| loaded.id == id)
            .ok_or("Open this build in the planner first.")?;
        let xml = pob::xml_text(&loaded.draft)?;
        write_text(&dir.join("current.xml"), &xml)?;
        let _ = fs::remove_file(dir.join("draft.xml"));
        loaded.base = xml.clone();
        loaded.draft = xml;
        pob_session::set_loaded(Some(loaded));
        let (report, _) = pob_session::edit(&id, json!({"cmd": "report", "full": false}))?;
        summarize(&mut meta, &report);
        meta.updated = now();
        meta.dirty = false;
        write_meta(&dir, &meta)?;
        Ok(meta)
    })
    .await
}

#[tauri::command]
pub async fn planner_discard(window: WebviewWindow, id: String) -> Result<Opened, String> {
    main_window(&window)?;
    let root = root(&window)?;
    blocking(move || {
        let dir = folder(&root, &id)?;
        let _ = fs::remove_file(dir.join("draft.xml"));
        open_build(&root, &id)
    })
    .await
}

#[tauri::command]
pub async fn planner_version(
    window: WebviewWindow,
    id: String,
    action: String,
    version: Option<String>,
    label: Option<String>,
) -> Result<Value, String> {
    main_window(&window)?;
    let root = root(&window)?;
    blocking(move || {
        let _guard = LIBRARY.lock().map_err(|_| "The build library is busy.")?;
        let dir = folder(&root, &id)?;
        let mut meta = read_meta(&dir).ok_or("This saved build is unavailable.")?;
        let version_path = |vid: &str| -> Result<PathBuf, String> {
            if vid.is_empty() || vid.len() > 20 || !vid.bytes().all(|b| b.is_ascii_digit()) {
                return Err("Invalid version.".into());
            }
            Ok(dir.join("versions").join(format!("{vid}.xml")))
        };
        match action.as_str() {
            "save" => {
                if meta.versions.len() >= MAX_VERSIONS {
                    return Err(format!("A build keeps up to {MAX_VERSIONS} versions."));
                }
                // The version keeps the build as the player sees it, unsaved edits included.
                let (xml, summary) = match pob_session::loaded().filter(|loaded| loaded.id == id) {
                    Some(loaded) => {
                        let mut summary = meta.clone();
                        if let Ok((report, _)) =
                            pob_session::edit(&id, json!({"cmd": "report", "full": false}))
                        {
                            summarize(&mut summary, &report);
                        }
                        (loaded.draft, summary)
                    }
                    None => (current_xml_at(&dir)?, meta.clone()),
                };
                let label = clean_name(label.as_deref().unwrap_or("Version"))?;
                let vid = now().to_string();
                write_text(&version_path(&vid)?, &xml)?;
                meta.versions.push(Version {
                    id: vid,
                    label,
                    created: now(),
                    dps: summary.dps,
                    life: summary.life,
                });
                write_meta(&dir, &meta)?;
                Ok(json!({ "meta": meta }))
            }
            "restore" => {
                let vid = version.ok_or("Choose a version.")?;
                let xml = read_text(&version_path(&vid)?, MAX_XML)?
                    .ok_or("This version is unavailable.")?;
                write_text(&dir.join("draft.xml"), &xml)?;
                drop(_guard);
                let opened = open_build(&root, &id)?;
                Ok(serde_json::to_value(opened).map_err(|_| "Could not open this version.")?)
            }
            "delete" => {
                let vid = version.ok_or("Choose a version.")?;
                let _ = fs::remove_file(version_path(&vid)?);
                meta.versions.retain(|entry| entry.id != vid);
                write_meta(&dir, &meta)?;
                Ok(json!({ "meta": meta }))
            }
            _ => Err("Unknown version action.".into()),
        }
    })
    .await
}

fn current_xml_at(dir: &Path) -> Result<String, String> {
    read_text(&dir.join("current.xml"), MAX_XML)?
        .ok_or_else(|| "This saved build is unavailable.".into())
}

#[tauri::command]
pub async fn planner_manage(
    window: WebviewWindow,
    id: String,
    action: String,
    name: Option<String>,
) -> Result<Option<Meta>, String> {
    main_window(&window)?;
    let root = root(&window)?;
    blocking(move || {
        let _guard = LIBRARY.lock().map_err(|_| "The build library is busy.")?;
        let dir = folder(&root, &id)?;
        let mut meta = read_meta(&dir).ok_or("This saved build is unavailable.")?;
        match action.as_str() {
            "rename" => {
                meta.name = clean_name(name.as_deref().unwrap_or_default())?;
                write_meta(&dir, &meta)?;
                Ok(Some(meta))
            }
            "duplicate" => {
                let xml = match read_text(&dir.join("draft.xml"), MAX_XML)? {
                    Some(draft) => draft,
                    None => current_xml_at(&dir)?,
                };
                let name = clean_name(name.as_deref().unwrap_or(&format!(
                    "{} (copy)",
                    meta.name.chars().take(70).collect::<String>()
                )))?;
                let mut copy = create(&root, &name, &xml, None)?;
                copy.class = meta.class.clone();
                copy.ascendancy = meta.ascendancy.clone();
                copy.level = meta.level;
                copy.skill = meta.skill.clone();
                copy.dps = meta.dps;
                copy.life = meta.life;
                copy.es = meta.es;
                copy.ehp = meta.ehp;
                write_meta(&folder(&root, &copy.id)?, &copy)?;
                Ok(Some(copy))
            }
            "delete" => {
                if pob_session::loaded().is_some_and(|loaded| loaded.id == id) {
                    pob_session::set_loaded(None);
                }
                fs::remove_dir_all(&dir)
                    .map_err(|_| "Windows could not remove this saved build.")?;
                Ok(None)
            }
            _ => Err("Unknown library action.".into()),
        }
    })
    .await
}

#[tauri::command]
pub async fn planner_export(
    window: WebviewWindow,
    id: String,
    share_code: bool,
) -> Result<String, String> {
    main_window(&window)?;
    let root = root(&window)?;
    blocking(move || {
        let dir = folder(&root, &id)?;
        let xml = match pob_session::loaded().filter(|loaded| loaded.id == id) {
            Some(loaded) => loaded.draft,
            None => current_xml_at(&dir)?,
        };
        if !share_code {
            return Ok(xml);
        }
        let mut encoder = ZlibEncoder::new(Vec::new(), Compression::default());
        encoder
            .write_all(xml.as_bytes())
            .map_err(|_| "Could not encode this build.")?;
        let bytes = encoder
            .finish()
            .map_err(|_| "Could not encode this build.")?;
        Ok(URL_SAFE_NO_PAD.encode(bytes))
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn library_ids_are_strict_lowercase_hex() {
        assert!(valid_id(&"a1".repeat(16)));
        for bad in [
            "",
            "../x",
            &"A".repeat(32),
            &"g".repeat(32),
            &"a".repeat(64),
        ] {
            assert!(!valid_id(bad), "{bad}");
        }
        assert!(folder(Path::new("C:\\lib"), "../../etc").is_err());
    }

    #[test]
    fn build_names_are_trimmed_and_bounded() {
        assert_eq!(clean_name("  Ranger  ").unwrap(), "Ranger");
        assert!(clean_name("").is_err());
        assert!(clean_name(&"x".repeat(81)).is_err());
        assert!(clean_name("bad\nname").is_err());
    }

    #[test]
    fn summaries_prefer_full_dps_and_the_active_group() {
        let mut meta = Meta::default();
        summarize(
            &mut meta,
            &json!({"class": "Ranger", "ascendancy": "Deadeye", "level": 30,
                "stats": {"FullDPS": 0, "CombinedDPS": 17.5, "Life": 452, "TotalEHP": 360},
                "skill_groups": [{"name": "Bow Shot", "active": false}, {"name": "Lightning Arrow", "active": true}]}),
        );
        assert_eq!(meta.class, "Ranger");
        assert_eq!(meta.dps, 17.5);
        assert_eq!(meta.skill, "Lightning Arrow");
        assert_eq!(meta.level, 30);
    }
}
