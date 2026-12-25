//! The planner's build library and commands.
//!
//! Each build has a stable id and its own folder in `pob-library-v2`:
//! `current.xml` (last save), `draft.xml` (unsaved edits, survives restarts), `meta.json`
//! (list summary) and `versions/<id>.xml` (named versions). All calculations run in the
//! persistent PoB2 session (`pob_session`).

use crate::{
    account::{self, Section},
    pob::{self, CharacterImportSummary, MAX_XML},
    pob_editor,
    pob_session::{self, Loaded},
};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use flate2::{write::ZlibEncoder, Compression};
use quick_xml::{events::Event, Reader};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::{self, Read, Write},
    os::windows::fs::MetadataExt,
    path::{Path, PathBuf},
    sync::Mutex,
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{async_runtime::spawn_blocking, AppHandle, Manager, Webview};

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
    #[serde(default)]
    es: f64,
    #[serde(default)]
    ehp: f64,
}

#[derive(Serialize, Deserialize, Clone, PartialEq, Eq, Debug)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum BuildSource {
    GggAccount {
        character: String,
        #[serde(default, skip_serializing_if = "String::is_empty")]
        league: String,
    },
    PobFile {
        path: String,
        #[serde(default, skip_serializing_if = "String::is_empty")]
        origin: String,
    },
    PobbIn {
        url: String,
    },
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
    #[serde(default, skip_serializing_if = "Option::is_none")]
    source: Option<BuildSource>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    synced_at: Option<u64>,
}

#[derive(Serialize)]
pub struct SyncedBuild {
    opened: Opened,
    previous_version: Option<String>,
    summary: Option<CharacterImportSummary>,
}

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
pub struct PobLocalBuild {
    pub path: String,
    pub name: String,
    pub origin: String,
    pub modified: u64,
    pub class: String,
    pub ascendancy: String,
    pub level: u32,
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

fn root(app: &AppHandle) -> Result<PathBuf, String> {
    crate::data_dir(app)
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

fn bounded_name(raw: &str, fallback: &str) -> String {
    let filtered: String = raw
        .trim()
        .chars()
        .filter(|c| !c.is_control())
        .take(80)
        .collect();
    let trimmed = filtered.trim();
    if trimmed.is_empty() {
        fallback.to_owned()
    } else {
        trimmed.to_owned()
    }
}

fn strip_verbatim(path: &Path) -> String {
    let raw = path.to_string_lossy();
    raw.strip_prefix(r"\\?\").unwrap_or(&raw).to_owned()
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

fn remove_file_if_exists(path: &Path, label: &str) -> Result<(), String> {
    match fs::remove_file(path) {
        Ok(()) => {}
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        Err(_) => {
            return Err(format!(
                "Could not remove the {label} (it may be read-only or in use by another program)."
            ))
        }
    }
    if path.exists() {
        return Err(format!(
            "Could not remove the {label} (it may still be on disk or locked)."
        ));
    }
    Ok(())
}

fn write_text(path: &Path, text: &str) -> Result<(), String> {
    let parent = path.parent().ok_or("Could not save this build.")?;
    fs::create_dir_all(parent).map_err(|_| "Could not create the local build library.")?;
    let mut temp =
        tempfile::NamedTempFile::new_in(parent).map_err(|_| "Could not save this build.")?;
    temp.write_all(text.as_bytes())
        .map_err(|_| "Could not save this build.")?;
    temp.as_file()
        .sync_all()
        .map_err(|_| "Could not save this build.")?;
    temp.persist(path)
        .map_err(|_| "Could not save this build.")?;
    Ok(())
}

fn read_meta(dir: &Path) -> Option<Meta> {
    let folder_id = dir.file_name().and_then(|name| name.to_str())?;
    let text = read_text(&dir.join("meta.json"), 256 * 1024).ok()??;
    let mut meta: Meta = serde_json::from_str(&text).ok()?;
    if !valid_id(&meta.id) || (valid_id(folder_id) && meta.id != folder_id) {
        return None;
    }
    meta.dirty = dir.join("draft.xml").exists();
    Some(meta)
}

fn write_meta(dir: &Path, meta: &Meta) -> Result<(), String> {
    let text = serde_json::to_string_pretty(meta).map_err(|_| "Could not save this build.")?;
    write_text(&dir.join("meta.json"), &text)
}

fn list_metas(root: &Path) -> Result<Vec<Meta>, String> {
    let entries = match fs::read_dir(root) {
        Ok(entries) => entries,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(_) => return Err("Local build library could not be read.".into()),
    };
    let mut metas: Vec<Meta> = entries
        .flatten()
        .filter(|entry| entry.file_name().to_str().is_some_and(valid_id))
        .filter_map(|entry| read_meta(&entry.path()))
        .collect();
    metas.sort_by_key(|meta| std::cmp::Reverse(meta.updated));
    Ok(metas)
}

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
pub struct PlannerIssue {
    pub id: String,
    pub kind: &'static str,
    pub message: String,
    pub has_current_xml: bool,
    pub has_draft_xml: bool,
    pub name_hint: String,
    pub class_hint: String,
    pub ascendancy_hint: String,
    pub level_hint: u32,
    pub version_count: usize,
}

fn count_version_files(dir: &Path) -> usize {
    fs::read_dir(dir.join("versions"))
        .ok()
        .into_iter()
        .flatten()
        .flatten()
        .filter(|entry| entry.path().extension().and_then(|e| e.to_str()) == Some("xml"))
        .count()
}

fn diagnose_library(root: &Path) -> Result<Vec<PlannerIssue>, String> {
    let entries = match fs::read_dir(root) {
        Ok(entries) => entries,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(_) => return Err("Local build library could not be read.".into()),
    };
    let mut issues = Vec::new();
    for entry in entries.flatten() {
        let Some(id) = entry.file_name().to_str().map(str::to_owned) else {
            continue;
        };
        if !valid_id(&id) {
            continue;
        }
        let dir = entry.path();
        if !dir.is_dir() {
            continue;
        }
        let current_path = dir.join("current.xml");
        let draft_path = dir.join("draft.xml");
        let has_current = read_text(&current_path, MAX_XML)
            .ok()
            .flatten()
            .is_some_and(|xml| pob::xml_text(&xml).is_ok());
        let has_draft = draft_path.exists();
        let (class_hint, ascendancy_hint, level_hint) =
            peek_pob2_xml(&current_path).unwrap_or_default();
        let version_count = count_version_files(&dir);
        match read_meta(&dir) {
            None => {
                if has_current || has_draft || version_count > 0 {
                    let hint = if !ascendancy_hint.is_empty() && ascendancy_hint != "None" {
                        ascendancy_hint.clone()
                    } else if !class_hint.is_empty() {
                        class_hint.clone()
                    } else {
                        "Recovered build".to_owned()
                    };
                    issues.push(PlannerIssue {
                        id,
                        kind: "damaged_meta",
                        message: if has_current {
                            "Saved build XML is intact, but its library index (meta.json) is missing or damaged.".into()
                        } else {
                            "Build folder has unreadable saved data; inspect versions or draft files.".into()
                        },
                        has_current_xml: has_current,
                        has_draft_xml: has_draft,
                        name_hint: if level_hint > 0 {
                            format!("{hint} Lv.{level_hint}")
                        } else {
                            hint
                        },
                        class_hint,
                        ascendancy_hint,
                        level_hint,
                        version_count,
                    });
                }
            }
            Some(meta) => {
                if has_draft {
                    let draft_ok = read_text(&draft_path, MAX_XML)
                        .ok()
                        .flatten()
                        .is_some_and(|xml| pob::xml_text(&xml).is_ok());
                    if !draft_ok {
                        issues.push(PlannerIssue {
                            id,
                            kind: "corrupt_draft",
                            message: "Unsaved draft (draft.xml) is unreadable or damaged. Saved build XML is intact.".into(),
                            has_current_xml: has_current,
                            has_draft_xml: true,
                            name_hint: meta.name,
                            class_hint: meta.class,
                            ascendancy_hint: meta.ascendancy,
                            level_hint: meta.level,
                            version_count: meta.versions.len().max(version_count),
                        });
                    }
                }
            }
        }
    }
    Ok(issues)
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
    let clean = clean_name(name)?;
    if list_metas(root)?.len() >= MAX_BUILDS {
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
        name: clean,
        created: time,
        updated: time,
        legacy,
        ..Meta::default()
    };
    write_meta(&dir, &meta)?;
    Ok(meta)
}

/// Saved XML for a v2 build, used by the older calculation commands (Workbench previews).
pub fn current_xml(app: &AppHandle, id: &str) -> Result<String, String> {
    let dir = folder(&root(app)?, id)?;
    read_text(&dir.join("current.xml"), MAX_XML)?
        .ok_or_else(|| "This saved build is unavailable.".into())
}

fn strip_xml(mut value: Value) -> Value {
    if let Some(data) = value.as_object_mut() {
        data.remove("xml");
    }
    value
}

fn main_window(webview: &Webview) -> Result<(), String> {
    if webview.label() != "main" || webview.window().label() != "main" {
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
pub async fn planner_list(webview: Webview, legacy: Vec<LegacyBuild>) -> Result<Vec<Meta>, String> {
    main_window(&webview)?;
    let app = webview.app_handle();
    let root = root(app)?;
    let old = pob::builds(app)?;
    blocking(move || {
        let _guard = LIBRARY.lock().map_err(|_| "The build library is busy.")?;
        let known: Vec<String> = list_metas(&root)?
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
        list_metas(&root)
    })
    .await
}

// The caller holds LIBRARY while opening the build in SESSION.
fn open_build(root: &Path, id: &str) -> Result<Opened, String> {
    let dir = folder(root, id)?;
    let mut meta = read_meta(&dir)
        .ok_or("This saved build’s metadata is missing or damaged. Use Build recovery to recover or export it.")?;
    let current = read_text(&dir.join("current.xml"), MAX_XML)?
        .ok_or("This saved build’s XML is missing.")?;
    let current = pob::xml_text(&current)?;
    let draft_path = dir.join("draft.xml");
    let draft = if draft_path.exists() {
        let text = read_text(&draft_path, MAX_XML)
            .map_err(|_| "This build has an unreadable unsaved draft. Quarantine or discard the draft, or export the intact saved XML.".to_owned())?
            .ok_or_else(|| "This build has an unreadable unsaved draft.".to_owned())?;
        Some(pob::xml_text(&text).map_err(|_| {
            "This build has a damaged unsaved draft. Quarantine or discard the draft, or export the intact saved XML.".to_owned()
        })?)
    } else {
        None
    };
    meta.dirty = draft.is_some();
    let had_draft = meta.dirty;
    let report = match pob_session::open(
        Loaded {
            id: id.to_owned(),
            draft: draft.unwrap_or_else(|| current.clone()),
            base: current,
        },
        None,
    ) {
        Ok(report) => report,
        Err(err) if had_draft => {
            return Err(format!(
                "Could not open the unsaved draft ({err}). Your last saved build is still intact — quarantine or discard the draft, or export the saved XML."
            ));
        }
        Err(err) => return Err(err),
    };
    if meta.dirty && report.get("clean").and_then(Value::as_bool) == Some(true) {
        // The draft calculates to the saved build: nothing to keep.
        remove_file_if_exists(&draft_path, "unsaved draft file")?;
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
pub async fn planner_open(webview: Webview, id: String) -> Result<Opened, String> {
    main_window(&webview)?;
    let root = root(webview.app_handle())?;
    blocking(move || {
        let _guard = LIBRARY.lock().map_err(|_| "The build library is busy.")?;
        open_build(&root, &id)
    })
    .await
}

#[tauri::command]
pub async fn planner_new(
    webview: Webview,
    class: String,
    level: u8,
    name: String,
) -> Result<Opened, String> {
    main_window(&webview)?;
    if !(1..=100).contains(&level) || class.is_empty() || class.len() > 40 {
        return Err("Choose a character class and a level between 1 and 100.".into());
    }
    let name = clean_name(&name)?;
    let root = root(webview.app_handle())?;
    blocking(move || {
        let _guard = LIBRARY.lock().map_err(|_| "The build library is busy.")?;
        if list_metas(&root)?.len() >= MAX_BUILDS {
            return Err(format!(
                "The library holds {MAX_BUILDS} builds. Delete one first."
            ));
        }
        let previous = pob_session::loaded();
        let outcome = (|| -> Result<Opened, String> {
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
            open_build(&root, &meta.id)
        })();
        if outcome.is_err() {
            pob_session::restore_loaded(previous);
        }
        outcome
    })
    .await
}

fn next_version_id(meta: &Meta) -> String {
    let mut candidate = now();
    while meta
        .versions
        .iter()
        .any(|version| version.id == candidate.to_string())
    {
        candidate += 1;
    }
    candidate.to_string()
}

fn snapshot_before_sync(
    dir: &Path,
    meta: &mut Meta,
    previous_xml: &str,
) -> Result<Option<String>, String> {
    if meta.versions.len() >= MAX_VERSIONS {
        let auto_index = meta
            .versions
            .iter()
            .position(|version| version.label.starts_with("Before sync"));
        match auto_index {
            Some(index) => {
                let removed = meta.versions.remove(index);
                if let Ok(path) = valid_version_path(dir, &removed.id) {
                    let _ = fs::remove_file(path);
                }
            }
            None => return Ok(None),
        }
    }
    let vid = next_version_id(meta);
    let label = if meta.level > 0 {
        bounded_name(&format!("Before sync · Lv. {}", meta.level), "Before sync")
    } else {
        "Before sync".to_owned()
    };
    write_text(&valid_version_path(dir, &vid)?, previous_xml)?;
    meta.versions.push(Version {
        id: vid.clone(),
        label,
        created: now(),
        dps: meta.dps,
        life: meta.life,
        es: meta.es,
        ehp: meta.ehp,
    });
    Ok(Some(vid))
}

fn read_existing_xml(dir: &Path) -> Result<String, String> {
    match read_text(&dir.join("draft.xml"), MAX_XML)? {
        Some(draft) => Ok(draft),
        None => current_xml_at(dir),
    }
}

fn apply_synced_xml(
    root: &Path,
    target_id: Option<&str>,
    default_name: &str,
    xml: &str,
    source: Option<BuildSource>,
    summary: Option<CharacterImportSummary>,
) -> Result<SyncedBuild, String> {
    let _guard = LIBRARY.lock().map_err(|_| "The build library is busy.")?;
    let (id, previous_version) = if let Some(existing_id) = target_id {
        let dir = folder(root, existing_id)?;
        let mut meta = read_meta(&dir).ok_or("This saved build is unavailable.")?;
        let previous_xml = read_existing_xml(&dir)?;
        let previous_version = snapshot_before_sync(&dir, &mut meta, &previous_xml)?;
        write_text(&dir.join("current.xml"), xml)?;
        remove_file_if_exists(&dir.join("draft.xml"), "unsaved draft file")?;
        if let Some(next_source) = source {
            meta.source = Some(next_source);
        }
        let time = now();
        meta.synced_at = Some(time);
        meta.updated = time;
        meta.dirty = false;
        write_meta(&dir, &meta)?;
        (existing_id.to_owned(), previous_version)
    } else {
        let safe_name = bounded_name(default_name, "Imported build");
        let mut meta = create(root, &safe_name, xml, None)?;
        meta.source = source;
        meta.synced_at = Some(now());
        write_meta(&folder(root, &meta.id)?, &meta)?;
        (meta.id, None)
    };
    let opened = open_build(root, &id)?;
    Ok(SyncedBuild {
        opened,
        previous_version,
        summary,
    })
}

fn pob_build_roots(app: &AppHandle) -> Vec<(PathBuf, &'static str)> {
    let mut candidates: Vec<(PathBuf, &'static str)> = Vec::new();
    if let Ok(bundled) = pob_editor::builds_dir(app) {
        candidates.push((bundled, "bundled"));
    }
    if let Some(profile) = std::env::var_os("USERPROFILE").filter(|v| !v.is_empty()) {
        let base = PathBuf::from(profile);
        candidates.push((
            base.join("Documents")
                .join("Path of Exile 2")
                .join("Path of Building")
                .join("Builds"),
            "standalone",
        ));
        candidates.push((
            base.join("Documents")
                .join("Path of Building (PoE2)")
                .join("Builds"),
            "standalone",
        ));
    }
    if let Some(onedrive) = std::env::var_os("OneDrive").filter(|v| !v.is_empty()) {
        candidates.push((
            PathBuf::from(onedrive)
                .join("Documents")
                .join("Path of Exile 2")
                .join("Path of Building")
                .join("Builds"),
            "standalone",
        ));
    }
    if let Some(appdata) = std::env::var_os("APPDATA").filter(|v| !v.is_empty()) {
        candidates.push((
            PathBuf::from(appdata)
                .join("Path of Building Community (PoE2)")
                .join("Builds"),
            "standalone",
        ));
    }
    let mut roots = Vec::new();
    let mut seen: Vec<PathBuf> = Vec::new();
    for (candidate, origin) in candidates {
        if let Ok(canon) = fs::canonicalize(&candidate) {
            if fs::symlink_metadata(&candidate)
                .map(|m| m.is_dir() && (m.file_attributes() & 0x400 == 0))
                .unwrap_or(false)
                && !seen.iter().any(|existing| existing == &canon)
            {
                seen.push(canon);
                roots.push((candidate, origin));
            }
        }
    }
    roots
}

fn peek_pob2_xml(path: &Path) -> Option<(String, String, u32)> {
    let meta = fs::symlink_metadata(path).ok()?;
    if !meta.is_file() || (meta.file_attributes() & 0x400 != 0) || meta.len() > MAX_XML as u64 {
        return None;
    }
    let mut buf = String::new();
    fs::File::open(path)
        .ok()?
        .take(32 * 1024)
        .read_to_string(&mut buf)
        .ok()?;
    let mut reader = Reader::from_str(&buf);
    let mut saw_root = false;
    let mut class = String::new();
    let mut ascendancy = String::new();
    let mut level = 0u32;
    let mut events = 0usize;
    while events < 64 {
        events += 1;
        match reader.read_event() {
            Ok(Event::Start(node) | Event::Empty(node)) => {
                if !saw_root {
                    if node.name().as_ref() != b"PathOfBuilding2" {
                        return None;
                    }
                    saw_root = true;
                } else if node.name().as_ref() == b"Build" {
                    for attr in node.attributes().flatten() {
                        let Ok(val) = attr.decoded_and_normalized_value(
                            quick_xml::XmlVersion::Implicit1_0,
                            reader.decoder(),
                        ) else {
                            continue;
                        };
                        match attr.key.as_ref() {
                            b"className" => class = val.into_owned(),
                            b"ascendClassName" => ascendancy = val.into_owned(),
                            b"level" => level = val.parse::<u32>().unwrap_or(0),
                            _ => {}
                        }
                    }
                    break;
                }
            }
            Ok(Event::DocType(_)) | Err(_) => return None,
            Ok(Event::Eof) => break,
            _ => {}
        }
    }
    if saw_root {
        Some((class, ascendancy, level))
    } else {
        None
    }
}

fn collect_pob_xmls(
    base: &Path,
    dir: &Path,
    origin: &str,
    depth: usize,
    out: &mut Vec<PobLocalBuild>,
) {
    if depth > 3 || out.len() >= 200 {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        if out.len() >= 200 {
            break;
        }
        let path = entry.path();
        let Ok(meta) = fs::symlink_metadata(&path) else {
            continue;
        };
        if meta.file_attributes() & 0x400 != 0 {
            continue;
        }
        if meta.is_dir() {
            collect_pob_xmls(base, &path, origin, depth + 1, out);
            continue;
        }
        if !meta.is_file()
            || !path
                .extension()
                .and_then(|ext| ext.to_str())
                .is_some_and(|ext| ext.eq_ignore_ascii_case("xml"))
        {
            continue;
        }
        let Some((class, ascendancy, level)) = peek_pob2_xml(&path) else {
            continue;
        };
        let rel = path.strip_prefix(base).unwrap_or(&path);
        let rel_no_ext = rel.with_extension("");
        let name = bounded_name(
            &rel_no_ext.to_string_lossy().replace('\\', " / "),
            "PoB2 Build",
        );
        let modified = meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as u64)
            .unwrap_or_default();
        let canon = fs::canonicalize(&path).unwrap_or(path);
        out.push(PobLocalBuild {
            path: strip_verbatim(&canon),
            name,
            origin: origin.to_owned(),
            modified,
            class,
            ascendancy,
            level,
        });
    }
}

pub(crate) fn scan_pob_builds_in_roots(roots: &[(PathBuf, &'static str)]) -> Vec<PobLocalBuild> {
    let mut found = Vec::new();
    for (root, origin) in roots {
        collect_pob_xmls(root, root, origin, 0, &mut found);
    }
    found.sort_by_key(|row| std::cmp::Reverse(row.modified));
    found
}

pub(crate) fn validate_pob_file_in_roots(
    path: &Path,
    roots: &[(PathBuf, &'static str)],
) -> Result<(PathBuf, &'static str), String> {
    if !path
        .extension()
        .and_then(|ext| ext.to_str())
        .is_some_and(|ext| ext.eq_ignore_ascii_case("xml"))
    {
        return Err("Choose a PoB2 .xml build file.".into());
    }
    let meta = fs::symlink_metadata(path).map_err(|_| {
        "That PoB2 build file could not be found. Re-export or choose another build."
    })?;
    if !meta.is_file() || (meta.file_attributes() & 0x400 != 0) || meta.len() > MAX_XML as u64 {
        return Err("This PoB2 build file cannot be read.".into());
    }
    let canon = fs::canonicalize(path).map_err(|_| {
        "That PoB2 build file could not be found. Re-export or choose another build."
    })?;
    for (root, origin) in roots {
        if let Ok(canon_root) = fs::canonicalize(root) {
            if canon.starts_with(&canon_root) {
                return Ok((canon, *origin));
            }
        }
    }
    Err("Choose a PoB2 build inside a recognized Path of Building folder, or use Open file.".into())
}

#[tauri::command]
pub async fn planner_import(webview: Webview, text: String, name: String) -> Result<Meta, String> {
    main_window(&webview)?;
    let name = clean_name(&name)?;
    let root = root(webview.app_handle())?;
    let source = pob::normalized_pobb_in_url(&text).map(|url| BuildSource::PobbIn { url });
    let text = pob::import_text(text).await?;
    blocking(move || {
        let (xml, _) = pob::resolve_build_xml(&text, None)?;
        let _guard = LIBRARY.lock().map_err(|_| "The build library is busy.")?;
        let mut meta = create(&root, &name, &xml, None)?;
        if let Some(src) = source {
            meta.source = Some(src);
            meta.synced_at = Some(now());
            write_meta(&folder(&root, &meta.id)?, &meta)?;
        }
        Ok(meta)
    })
    .await
}

#[tauri::command]
pub async fn planner_import_sync(
    webview: Webview,
    text: String,
    name: String,
    target_id: Option<String>,
) -> Result<SyncedBuild, String> {
    main_window(&webview)?;
    let root = root(webview.app_handle())?;
    let source = pob::normalized_pobb_in_url(&text).map(|url| BuildSource::PobbIn { url });
    let text = pob::import_text(text).await?;
    blocking(move || {
        let base_xml = match target_id.as_deref() {
            Some(id) => {
                let dir = folder(&root, id)?;
                Some(read_existing_xml(&dir)?)
            }
            None => None,
        };
        let (xml, summary) = pob::resolve_build_xml(&text, base_xml)?;
        let fallback = summary
            .as_ref()
            .filter(|s| !s.name.is_empty())
            .map(|s| s.name.as_str())
            .unwrap_or("Imported build");
        let resolved_name = if name.trim().is_empty() {
            fallback.to_owned()
        } else {
            clean_name(&name)?
        };
        apply_synced_xml(
            &root,
            target_id.as_deref(),
            &resolved_name,
            &xml,
            source,
            summary,
        )
    })
    .await
}

#[tauri::command]
pub async fn planner_sync_account(
    webview: Webview,
    character: String,
    target_id: Option<String>,
    refresh: bool,
) -> Result<SyncedBuild, String> {
    main_window(&webview)?;
    let root = root(webview.app_handle())?;
    let snapshot = account::account_read(
        webview,
        Section::Character,
        Some(character.clone()),
        refresh,
    )
    .await?;
    blocking(move || {
        let char_obj = snapshot
            .data
            .get("character")
            .and_then(Value::as_object)
            .ok_or("GGG did not return details for that character.")?;
        let char_name = char_obj
            .get("name")
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty())
            .unwrap_or(&character)
            .to_owned();
        let league = char_obj
            .get("league")
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_owned();
        let base_xml = match target_id.as_deref() {
            Some(id) => {
                let dir = folder(&root, id)?;
                Some(read_existing_xml(&dir)?)
            }
            None => None,
        };
        let imported = pob::import_character_json(snapshot.data, base_xml)?;
        apply_synced_xml(
            &root,
            target_id.as_deref(),
            &char_name,
            &imported.xml,
            Some(BuildSource::GggAccount {
                character: char_name.clone(),
                league,
            }),
            Some(imported.summary),
        )
    })
    .await
}

#[tauri::command]
pub async fn planner_scan_pob_builds(webview: Webview) -> Result<Vec<PobLocalBuild>, String> {
    main_window(&webview)?;
    let roots = pob_build_roots(webview.app_handle());
    blocking(move || Ok(scan_pob_builds_in_roots(&roots))).await
}

#[tauri::command]
pub async fn planner_import_pob_file(
    webview: Webview,
    path: String,
    target_id: Option<String>,
    name: Option<String>,
) -> Result<SyncedBuild, String> {
    main_window(&webview)?;
    let app = webview.app_handle();
    let root = root(app)?;
    let roots = pob_build_roots(app);
    blocking(move || {
        let (canon, origin) = validate_pob_file_in_roots(Path::new(&path), &roots)?;
        let raw = read_text(&canon, MAX_XML)?
            .ok_or_else(|| "That PoB2 build file could not be read.".to_owned())?;
        let xml = pob::xml_text(&raw)?;
        let stem = canon
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("PoB2 build");
        let chosen = name
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or(stem)
            .to_owned();
        let stored_path = strip_verbatim(&canon);
        apply_synced_xml(
            &root,
            target_id.as_deref(),
            &chosen,
            &xml,
            Some(BuildSource::PobFile {
                path: stored_path,
                origin: origin.to_owned(),
            }),
            None,
        )
    })
    .await
}

#[tauri::command]
pub async fn planner_sync_source(webview: Webview, id: String) -> Result<SyncedBuild, String> {
    main_window(&webview)?;
    let root = root(webview.app_handle())?;
    let dir = folder(&root, &id)?;
    let meta = read_meta(&dir).ok_or("This saved build is unavailable.")?;
    let source = meta
        .source
        .ok_or("This build is not linked to an account, PoB2 file, or pobb.in link yet.")?;
    match source {
        BuildSource::GggAccount { character, .. } => {
            planner_sync_account(webview, character, Some(id), true).await
        }
        BuildSource::PobFile { path, .. } => {
            planner_import_pob_file(webview, path, Some(id), None).await
        }
        BuildSource::PobbIn { url } => {
            let text = pob::import_text(url.clone()).await?;
            blocking(move || {
                let (xml, summary) = pob::resolve_build_xml(&text, None)?;
                apply_synced_xml(
                    &root,
                    Some(&id),
                    &meta.name,
                    &xml,
                    Some(BuildSource::PobbIn { url }),
                    summary,
                )
            })
            .await
        }
    }
}

fn record(root: &Path, id: &str, result: (Value, bool)) -> Result<Value, String> {
    let (value, restarted) = result;
    if let Some(loaded) = pob_session::loaded().filter(|loaded| loaded.id == id) {
        let dir = folder(root, id)?;
        if loaded.draft == loaded.base {
            remove_file_if_exists(&dir.join("draft.xml"), "unsaved draft file")?;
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

fn edit_and_record(root: &Path, id: &str, request: Value) -> Result<Value, String> {
    // Keep the session edit and its disk write together with respect to save and open.
    let _guard = LIBRARY.lock().map_err(|_| "The build library is busy.")?;
    let result = pob_session::edit(id, request)?;
    record(root, id, result)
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
    webview: Webview,
    id: String,
    ops: Vec<Value>,
    label: String,
    full: Option<bool>,
) -> Result<Value, String> {
    main_window(&webview)?;
    checked_ops(&ops)?;
    let root = root(webview.app_handle())?;
    let label: String = label.chars().filter(|c| !c.is_control()).take(80).collect();
    blocking(move || {
        edit_and_record(
            &root,
            &id,
            json!({"cmd": "apply", "ops": ops, "label": label, "full": full.unwrap_or(false)}),
        )
    })
    .await
}

#[tauri::command]
pub async fn planner_history(
    webview: Webview,
    id: String,
    redo: bool,
    steps: Option<usize>,
) -> Result<Value, String> {
    main_window(&webview)?;
    let root = root(webview.app_handle())?;
    blocking(move || {
        if !redo && steps.unwrap_or(1) > 1 {
            return edit_and_record(
                &root,
                &id,
                json!({ "cmd": "undo_to", "steps": steps.unwrap_or(1) }),
            );
        }
        let cmd = if redo { "redo" } else { "undo" };
        edit_and_record(&root, &id, json!({ "cmd": cmd }))
    })
    .await
}

#[tauri::command]
pub async fn planner_query(webview: Webview, id: String, query: Value) -> Result<Value, String> {
    main_window(&webview)?;
    let cmd = query.get("cmd").and_then(Value::as_str).unwrap_or_default();
    if !matches!(
        cmd,
        "preview"
            | "node_power"
            | "gem_power"
            | "active_replace_preview"
            | "geometry"
            | "report"
            | "item_bases"
            | "craft"
            | "craft_from_item"
            | "uniques"
            | "unique"
            | "anoints"
            | "rank_anoints"
            | "item_runes"
            | "item_info"
            | "gem_info"
            | "calcs"
            | "notes"
            | "class_check"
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
    blocking(move || pob_session::query(&id, query).map(strip_xml)).await
}

fn finalize_save_on_disk(
    dir: &Path,
    meta: &mut Meta,
    xml: &str,
    report: &Value,
) -> Result<(), String> {
    write_text(&dir.join("current.xml"), xml)?;
    let draft_path = dir.join("draft.xml");
    remove_file_if_exists(&draft_path, "unsaved draft file")?;
    summarize(meta, report);
    meta.updated = now();
    meta.dirty = false;
    write_meta(dir, meta)?;
    let saved_ok = read_text(&dir.join("current.xml"), MAX_XML)?.is_some();
    if !saved_ok || draft_path.exists() {
        return Err("Saved state on disk did not match what Lumina expected.".into());
    }
    Ok(())
}

#[tauri::command]
pub async fn planner_save(webview: Webview, id: String) -> Result<Meta, String> {
    main_window(&webview)?;
    let root = root(webview.app_handle())?;
    blocking(move || {
        let _guard = LIBRARY.lock().map_err(|_| "The build library is busy.")?;
        let dir = folder(&root, &id)?;
        let mut meta = read_meta(&dir).ok_or("This saved build is unavailable.")?;
        let mut loaded = pob_session::loaded()
            .filter(|loaded| loaded.id == id)
            .ok_or("Open this build in the planner first.")?;
        let xml = pob::xml_text(&loaded.draft)?;
        let report = pob_session::query(&id, json!({"cmd": "report", "full": false}))?;
        finalize_save_on_disk(&dir, &mut meta, &xml, &report)?;
        let _ = pob_session::query(&id, json!({"cmd": "mark_saved"}));
        loaded.base = xml.clone();
        loaded.draft = xml;
        pob_session::set_loaded(Some(loaded));
        Ok(meta)
    })
    .await
}

fn discard_draft_on_disk(dir: &Path) -> Result<(), String> {
    let draft_path = dir.join("draft.xml");
    remove_file_if_exists(&draft_path, "unsaved draft file")?;
    if draft_path.exists() {
        return Err("The unsaved draft file could not be removed from disk.".into());
    }
    Ok(())
}

#[tauri::command]
pub async fn planner_discard(webview: Webview, id: String) -> Result<Opened, String> {
    main_window(&webview)?;
    let root = root(webview.app_handle())?;
    blocking(move || {
        let _guard = LIBRARY.lock().map_err(|_| "The build library is busy.")?;
        let dir = folder(&root, &id)?;
        discard_draft_on_disk(&dir)?;
        let opened = open_build(&root, &id)?;
        if opened.meta.dirty || dir.join("draft.xml").exists() {
            return Err("Could not verify that the unsaved draft was removed.".into());
        }
        Ok(opened)
    })
    .await
}

#[tauri::command]
pub async fn planner_version(
    webview: Webview,
    id: String,
    action: String,
    version: Option<String>,
    label: Option<String>,
) -> Result<Value, String> {
    main_window(&webview)?;
    let root = root(webview.app_handle())?;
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
                        if let Ok(report) =
                            pob_session::query(&id, json!({"cmd": "report", "full": false}))
                        {
                            summarize(&mut summary, &report);
                        }
                        (loaded.draft, summary)
                    }
                    None => (current_xml_at(&dir)?, meta.clone()),
                };
                let label = clean_name(label.as_deref().unwrap_or("Version"))?;
                let vid = next_version_id(&meta);
                write_text(&version_path(&vid)?, &xml)?;
                meta.versions.push(Version {
                    id: vid,
                    label,
                    created: now(),
                    dps: summary.dps,
                    life: summary.life,
                    es: summary.es,
                    ehp: summary.ehp,
                });
                write_meta(&dir, &meta)?;
                Ok(json!({ "meta": meta }))
            }
            "restore" => {
                let vid = version.ok_or("Choose a version.")?;
                let raw_xml = read_text(&version_path(&vid)?, MAX_XML)?
                    .ok_or("This version is unavailable.")?;
                let xml = pob::xml_text(&raw_xml).map_err(|_| {
                    "This version XML is damaged and could not be restored.".to_owned()
                })?;
                let draft_path = dir.join("draft.xml");
                let prev_draft = read_text(&draft_path, MAX_XML).ok().flatten();
                write_text(&draft_path, &xml)?;
                match open_build(&root, &id) {
                    Ok(opened) => {
                        Ok(serde_json::to_value(opened)
                            .map_err(|_| "Could not open this version.")?)
                    }
                    Err(err) => {
                        if let Some(old) = prev_draft {
                            let _ = write_text(&draft_path, &old);
                        } else {
                            let _ = remove_file_if_exists(&draft_path, "unsaved draft file");
                        }
                        Err(err)
                    }
                }
            }
            "delete" => {
                let vid = version.ok_or("Choose a version.")?;
                remove_file_if_exists(&version_path(&vid)?, "saved version file")?;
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
    webview: Webview,
    id: String,
    action: String,
    name: Option<String>,
) -> Result<Option<Meta>, String> {
    main_window(&webview)?;
    let root = root(webview.app_handle())?;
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
    webview: Webview,
    id: String,
    share_code: bool,
) -> Result<String, String> {
    main_window(&webview)?;
    let root = root(webview.app_handle())?;
    blocking(move || {
        let dir = folder(&root, &id)?;
        let xml = match pob_session::loaded().filter(|loaded| loaded.id == id) {
            Some(loaded) => loaded.draft,
            None => current_xml_at(&dir)?,
        };
        encode_export_xml(&xml, share_code)
    })
    .await
}

fn encode_export_xml(xml: &str, share_code: bool) -> Result<String, String> {
    if !share_code {
        return Ok(xml.to_owned());
    }
    let mut encoder = ZlibEncoder::new(Vec::new(), Compression::default());
    encoder
        .write_all(xml.as_bytes())
        .map_err(|_| "Could not encode this build.")?;
    let bytes = encoder
        .finish()
        .map_err(|_| "Could not encode this build.")?;
    Ok(URL_SAFE_NO_PAD.encode(bytes))
}

fn recover_meta_at(root: &Path, id: &str, name: Option<&str>) -> Result<Meta, String> {
    let dir = folder(root, id)?;
    let xml = current_xml_at(&dir)?;
    let _ = pob::xml_text(&xml)?;
    let meta_path = dir.join("meta.json");
    if meta_path.exists() {
        let backup = dir.join(format!("meta.json.corrupt-{}", now()));
        if fs::rename(&meta_path, &backup).is_err() {
            if let Some(raw) = read_text(&meta_path, 256 * 1024).ok().flatten() {
                let _ = write_text(&backup, &raw);
            }
        }
    }
    let (class, ascendancy, level) = peek_pob2_xml(&dir.join("current.xml")).unwrap_or_default();
    let fallback_name = if !ascendancy.is_empty() && ascendancy != "None" {
        ascendancy.clone()
    } else if !class.is_empty() {
        class.clone()
    } else {
        "Recovered build".to_owned()
    };
    let clean = clean_name(name.unwrap_or(&fallback_name)).unwrap_or(fallback_name);
    let mut versions: Vec<Version> = fs::read_dir(dir.join("versions"))
        .ok()
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|entry| {
            let p = entry.path();
            if p.extension().and_then(|e| e.to_str()) != Some("xml") {
                return None;
            }
            let stem = p.file_stem()?.to_str()?;
            let created = stem.parse::<u64>().unwrap_or_default();
            Some(Version {
                id: stem.to_owned(),
                label: format!("Recovered snapshot {stem}"),
                created,
                dps: 0.0,
                life: 0.0,
                es: 0.0,
                ehp: 0.0,
            })
        })
        .collect();
    versions.sort_by_key(|v| v.created);
    let time = now();
    let meta = Meta {
        id: id.to_owned(),
        name: clean,
        class,
        ascendancy,
        level,
        created: time,
        updated: time,
        versions,
        dirty: dir.join("draft.xml").exists(),
        ..Meta::default()
    };
    write_meta(&dir, &meta)?;
    Ok(meta)
}

fn copy_draft_prefix(draft: &Path, backup: &Path, dir: &Path) -> io::Result<()> {
    let mut source = fs::File::open(draft)?.take(MAX_XML as u64);
    let mut temp = tempfile::NamedTempFile::new_in(dir)?;
    io::copy(&mut source, &mut temp)?;
    temp.as_file().sync_all()?;
    temp.persist(backup)?;
    Ok(())
}

fn quarantine_draft_at(root: &Path, id: &str) -> Result<Option<Meta>, String> {
    let dir = folder(root, id)?;
    let draft_path = dir.join("draft.xml");
    if draft_path.exists() {
        let backup = dir.join(format!("draft.xml.corrupt-{}", now()));
        if fs::rename(&draft_path, &backup).is_err() {
            copy_draft_prefix(&draft_path, &backup, &dir)
                .map_err(|_| "Could not make a quarantine copy of the damaged draft file.")?;
            remove_file_if_exists(&draft_path, "unsaved draft file")?;
        }
        if draft_path.exists() {
            return Err("Could not remove or quarantine the damaged draft file (it may be read-only or locked).".into());
        }
    }
    if let Some(mut meta) = read_meta(&dir) {
        meta.dirty = false;
        write_meta(&dir, &meta)?;
        return Ok(Some(meta));
    }
    Ok(None)
}

#[tauri::command]
pub async fn planner_diagnose(webview: Webview) -> Result<Vec<PlannerIssue>, String> {
    main_window(&webview)?;
    let root = root(webview.app_handle())?;
    blocking(move || {
        let _guard = LIBRARY.lock().map_err(|_| "The build library is busy.")?;
        diagnose_library(&root)
    })
    .await
}

#[tauri::command]
pub async fn planner_export_saved(
    webview: Webview,
    id: String,
    share_code: bool,
) -> Result<String, String> {
    main_window(&webview)?;
    let root = root(webview.app_handle())?;
    blocking(move || {
        let dir = folder(&root, &id)?;
        let xml = current_xml_at(&dir)?;
        let xml = pob::xml_text(&xml)?;
        encode_export_xml(&xml, share_code)
    })
    .await
}

#[tauri::command]
pub async fn planner_recover_meta(
    webview: Webview,
    id: String,
    name: Option<String>,
) -> Result<Meta, String> {
    main_window(&webview)?;
    let root = root(webview.app_handle())?;
    blocking(move || {
        let _guard = LIBRARY.lock().map_err(|_| "The build library is busy.")?;
        recover_meta_at(&root, &id, name.as_deref())
    })
    .await
}

#[tauri::command]
pub async fn planner_quarantine_draft(
    webview: Webview,
    id: String,
) -> Result<Option<Meta>, String> {
    main_window(&webview)?;
    let root = root(webview.app_handle())?;
    blocking(move || {
        let _guard = LIBRARY.lock().map_err(|_| "The build library is busy.")?;
        quarantine_draft_at(&root, &id)
    })
    .await
}

#[derive(Serialize)]
pub struct GearPreviewResult {
    report: Value,
    source_used: String,
    has_draft: bool,
    same_as_saved: bool,
    revision: String,
}

fn revision_hash(xml: &str) -> String {
    let digest = Sha256::digest(xml.as_bytes());
    digest[..8].iter().map(|b| format!("{b:02x}")).collect()
}

fn valid_version_path(dir: &Path, vid: &str) -> Result<PathBuf, String> {
    if vid.is_empty() || vid.len() > 20 || !vid.bytes().all(|b| b.is_ascii_digit()) {
        return Err("Invalid version.".into());
    }
    Ok(dir.join("versions").join(format!("{vid}.xml")))
}

fn resolve_build_source(
    root: &Path,
    id: &str,
    source: &str,
) -> Result<(String, &'static str, bool), String> {
    if !matches!(source, "saved" | "draft") {
        return Err("Choose either last save or current draft.".into());
    }
    let dir = folder(root, id)?;
    let (saved_xml, draft_xml) = match pob_session::loaded().filter(|loaded| loaded.id == id) {
        Some(loaded) => {
            let draft = if loaded.draft != loaded.base {
                Some(loaded.draft)
            } else {
                None
            };
            (loaded.base, draft)
        }
        None => {
            let saved = current_xml_at(&dir)?;
            let draft = read_text(&dir.join("draft.xml"), MAX_XML)?.filter(|draft| draft != &saved);
            (saved, draft)
        }
    };
    let has_draft = draft_xml.is_some();
    if source == "draft" {
        if let Some(draft) = draft_xml {
            return Ok((draft, "draft", true));
        }
    }
    Ok((saved_xml, "saved", has_draft))
}

/// Read-only gear preview (or base report) against a build's last save or current draft.
/// Never mutates the live planner session, draft file, or saved XML.
#[tauri::command]
pub async fn planner_gear_preview(
    webview: Webview,
    id: String,
    source: String,
    item: Option<String>,
    slot: Option<String>,
) -> Result<GearPreviewResult, String> {
    main_window(&webview)?;
    if item
        .as_ref()
        .is_some_and(|item| item.len() > crate::overlay::MAX_ITEM_BYTES)
        || slot.as_ref().is_some_and(|slot| slot.len() > 48)
        || item.is_some() != slot.is_some()
    {
        return Err("Invalid PoB2 equipment comparison.".into());
    }
    let root = root(webview.app_handle())?;
    blocking(move || {
        let (xml, source_used, has_draft) = resolve_build_source(&root, &id, &source)?;
        let revision = revision_hash(&xml);
        let report = pob::calculate_xml(xml, item, slot)?;
        Ok(GearPreviewResult {
            report,
            source_used: source_used.to_owned(),
            has_draft,
            same_as_saved: !has_draft,
            revision,
        })
    })
    .await
}

/// Read-only PoB2 report for a build's last save, current draft, or a named saved version.
/// Never touches the active planner session, draft, undo history, loadout, or version files.
#[tauri::command]
pub async fn planner_compare_snapshot(
    webview: Webview,
    id: String,
    target: String,
    version: Option<String>,
) -> Result<Value, String> {
    main_window(&webview)?;
    let root = root(webview.app_handle())?;
    blocking(move || {
        let dir = folder(&root, &id)?;
        let xml = match target.as_str() {
            "saved" => current_xml_at(&dir)?,
            "draft" => resolve_build_source(&root, &id, "draft")?.0,
            "version" => {
                let vid = version.ok_or("Choose a saved version.")?;
                read_text(&valid_version_path(&dir, &vid)?, MAX_XML)?
                    .ok_or("This version is unavailable.")?
            }
            _ => return Err("Unknown comparison target.".into()),
        };
        pob::calculate_xml(xml, None, None)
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

    #[test]
    fn resolves_saved_and_draft_sources_and_validates_versions() {
        let dir = tempfile::tempdir().unwrap();
        let id = "a1".repeat(16);
        let build_dir = dir.path().join(&id);
        fs::create_dir_all(build_dir.join("versions")).unwrap();
        let saved_xml = "<PathOfBuilding2><Build level=\"30\"/></PathOfBuilding2>";
        let draft_xml = "<PathOfBuilding2><Build level=\"35\"/></PathOfBuilding2>";
        write_text(&build_dir.join("current.xml"), saved_xml).unwrap();

        // Without draft.xml, requesting draft falls back cleanly to saved with has_draft=false.
        let (xml, used, has_draft) = resolve_build_source(dir.path(), &id, "draft").unwrap();
        assert_eq!(xml, saved_xml);
        assert_eq!(used, "saved");
        assert!(!has_draft);

        // With a distinct draft.xml, saved and draft return their respective XMLs.
        write_text(&build_dir.join("draft.xml"), draft_xml).unwrap();
        let (xml_d, used_d, has_draft_d) = resolve_build_source(dir.path(), &id, "draft").unwrap();
        assert_eq!(xml_d, draft_xml);
        assert_eq!(used_d, "draft");
        assert!(has_draft_d);
        let (xml_s, used_s, has_draft_s) = resolve_build_source(dir.path(), &id, "saved").unwrap();
        assert_eq!(xml_s, saved_xml);
        assert_eq!(used_s, "saved");
        assert!(has_draft_s);
        assert_ne!(revision_hash(&xml_d), revision_hash(&xml_s));

        // Invalid sources and version ids are rejected.
        assert!(resolve_build_source(dir.path(), &id, "other").is_err());
        assert!(valid_version_path(&build_dir, "1700000000000").is_ok());
        assert!(valid_version_path(&build_dir, "../bad").is_err());
        assert!(valid_version_path(&build_dir, "").is_err());
    }

    #[test]
    fn scans_validated_pob2_folders_and_snapshots_before_sync() {
        let temp = tempfile::tempdir().unwrap();
        let bundled = temp.path().join("bundled");
        let nested = bundled.join("League");
        let outside = temp.path().join("outside");
        fs::create_dir_all(&nested).unwrap();
        fs::create_dir_all(&outside).unwrap();

        let pob2_xml = "<PathOfBuilding2><Build level=\"88\" className=\"Ranger\" ascendClassName=\"Deadeye\"/></PathOfBuilding2>";
        let pob1_xml = "<PathOfBuilding><Build level=\"90\"/></PathOfBuilding>";
        let valid_file = nested.join("DeadeyeMap.xml");
        fs::write(&valid_file, pob2_xml).unwrap();
        fs::write(bundled.join("OldPoe1.xml"), pob1_xml).unwrap();
        fs::write(outside.join("Escape.xml"), pob2_xml).unwrap();

        let roots = vec![(bundled.clone(), "bundled")];
        let found = scan_pob_builds_in_roots(&roots);
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].name, "League / DeadeyeMap");
        assert_eq!(found[0].class, "Ranger");
        assert_eq!(found[0].ascendancy, "Deadeye");
        assert_eq!(found[0].level, 88);
        assert_eq!(found[0].origin, "bundled");

        assert!(validate_pob_file_in_roots(&valid_file, &roots).is_ok());
        assert!(validate_pob_file_in_roots(&outside.join("Escape.xml"), &roots).is_err());
        assert!(validate_pob_file_in_roots(&bundled.join("missing.xml"), &roots).is_err());

        // Legacy Meta without source/synced_at deserializes cleanly.
        let legacy_meta: Meta = serde_json::from_str(
            r#"{"id":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","name":"Test","created":1,"updated":1}"#,
        )
        .unwrap();
        assert!(legacy_meta.source.is_none());
        assert!(legacy_meta.synced_at.is_none());

        // snapshot_before_sync prunes oldest auto-snapshot when MAX_VERSIONS is reached.
        let build_dir = temp.path().join("build");
        fs::create_dir_all(build_dir.join("versions")).unwrap();
        let mut meta = Meta {
            id: "a1".repeat(16),
            name: "SyncTest".into(),
            level: 80,
            ..Meta::default()
        };
        for i in 0..MAX_VERSIONS {
            let vid = (1000 + i).to_string();
            let label = if i == 5 {
                "Before sync · Lv. 70".to_owned()
            } else {
                format!("Manual {i}")
            };
            fs::write(valid_version_path(&build_dir, &vid).unwrap(), pob2_xml).unwrap();
            meta.versions.push(Version {
                id: vid,
                label,
                created: 1000 + i as u64,
                dps: 0.0,
                life: 0.0,
                es: 0.0,
                ehp: 0.0,
            });
        }
        let added = snapshot_before_sync(&build_dir, &mut meta, pob2_xml).unwrap();
        assert!(added.is_some());
        assert_eq!(meta.versions.len(), MAX_VERSIONS);
        assert!(!meta.versions.iter().any(|v| v.id == "1005"));
    }

    #[test]
    fn library_diagnostics_recovery_quarantine_and_unremovable_draft_checks() {
        let temp = tempfile::tempdir().unwrap();
        let lib_root = temp.path().join("lib");

        // 1. Missing library root returns Ok([]) while file-as-root returns Err.
        assert!(list_metas(&lib_root).unwrap().is_empty());
        let file_root = temp.path().join("not-a-dir");
        fs::write(&file_root, "x").unwrap();
        assert!(list_metas(&file_root).is_err());

        // 2. Build with intact current.xml + corrupt meta.json is flagged, exported intact, and recovered cleanly.
        let xml = "<PathOfBuilding2><Build level=\"84\" className=\"Ranger\" ascendClassName=\"Deadeye\"/></PathOfBuilding2>";
        let meta = create(&lib_root, "Deadeye Recovery", xml, None).unwrap();
        let build_dir = folder(&lib_root, &meta.id).unwrap();
        write_text(&build_dir.join("meta.json"), "{corrupt json").unwrap();

        assert!(list_metas(&lib_root).unwrap().is_empty());
        let issues = diagnose_library(&lib_root).unwrap();
        assert_eq!(issues.len(), 1);
        assert_eq!(issues[0].kind, "damaged_meta");
        assert!(issues[0].has_current_xml);
        assert_eq!(issues[0].class_hint, "Ranger");

        let exported = encode_export_xml(&current_xml_at(&build_dir).unwrap(), false).unwrap();
        assert_eq!(exported, xml);

        let recovered = recover_meta_at(&lib_root, &meta.id, Some("Recovered Ranger")).unwrap();
        assert_eq!(recovered.name, "Recovered Ranger");
        assert_eq!(current_xml_at(&build_dir).unwrap(), xml);
        assert_eq!(list_metas(&lib_root).unwrap().len(), 1);

        // 3. Unreadable/corrupt draft.xml is flagged and quarantined cleanly without touching current.xml.
        fs::write(build_dir.join("draft.xml"), "<broken").unwrap();
        let draft_issues = diagnose_library(&lib_root).unwrap();
        assert!(draft_issues
            .iter()
            .any(|i| i.kind == "corrupt_draft" && i.id == meta.id));
        let after_quarantine = quarantine_draft_at(&lib_root, &meta.id).unwrap().unwrap();
        assert!(!after_quarantine.dirty);
        assert!(!build_dir.join("draft.xml").exists());
        assert_eq!(current_xml_at(&build_dir).unwrap(), xml);

        // 4. Draft replaced by a directory (cannot be removed via remove_file) fails save/discard honestly.
        fs::create_dir_all(build_dir.join("draft.xml")).unwrap();
        assert!(discard_draft_on_disk(&build_dir).is_err());
        let mut fake_meta = after_quarantine.clone();
        assert!(finalize_save_on_disk(&build_dir, &mut fake_meta, xml, &json!({})).is_err());
        fs::remove_dir_all(build_dir.join("draft.xml")).unwrap();

        // 5. Unascended recovered build uses class name instead of "None".
        let unascended_xml = "<PathOfBuilding2><Build level=\"12\" className=\"Ranger\" ascendClassName=\"None\"/></PathOfBuilding2>";
        let unascended_meta = create(&lib_root, "Unascended", unascended_xml, None).unwrap();
        let unascended_dir = folder(&lib_root, &unascended_meta.id).unwrap();
        fs::remove_file(unascended_dir.join("meta.json")).unwrap();
        let recovered_unascended = recover_meta_at(&lib_root, &unascended_meta.id, None).unwrap();
        assert_eq!(recovered_unascended.name, "Ranger");
    }
}
