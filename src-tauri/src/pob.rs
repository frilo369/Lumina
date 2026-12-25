use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use flate2::{read::ZlibDecoder, write::ZlibEncoder, Compression};
use mlua::{Function, Lua};
use quick_xml::{events::Event, Reader};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::{self, Read, Write},
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::Mutex,
    thread,
    time::{Duration, Instant},
};
use tauri::{async_runtime::spawn_blocking, AppHandle, Manager, Webview};

const REVISION: &str = "9a094f80853e72e5ca4a71530363dd5ea478dcb0";
pub(crate) const MAX_XML: usize = 2 * 1024 * 1024;
const MAX_IPC: usize = MAX_XML * 3;
pub(crate) const MAX_RESULT: usize = 4 * 1024 * 1024;
pub(crate) const CREATE_NO_WINDOW: u32 = 0x0800_0000;
pub(crate) static RUNNING: Mutex<()> = Mutex::new(());

#[derive(Serialize, Deserialize)]
struct Calculation {
    xml: String,
    item: Option<String>,
    slot: Option<String>,
    #[serde(default)]
    scenario: Option<Scenario>,
    #[serde(default)]
    save: bool,
    #[serde(default)]
    new_character: Option<NewCharacter>,
    #[serde(default)]
    character_json: Option<Value>,
}

#[derive(Serialize, Deserialize, Clone, Default, Debug)]
pub struct CharacterImportSummary {
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub class: String,
    #[serde(default)]
    pub ascendancy: String,
    #[serde(default)]
    pub level: u32,
    #[serde(default)]
    pub league: String,
    #[serde(default)]
    pub equipped: usize,
    #[serde(default)]
    pub jewels: usize,
    #[serde(default)]
    pub skill_groups: usize,
    #[serde(default)]
    pub passives: usize,
}

pub(crate) struct CharacterImport {
    pub xml: String,
    pub summary: CharacterImportSummary,
}

#[derive(Serialize, Deserialize)]
struct NewCharacter {
    class: String,
    level: u8,
}

#[derive(Serialize, Deserialize)]
pub struct Setting {
    key: String,
    value: Option<Value>,
}

#[derive(Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum Scenario {
    Gem {
        group: u16,
        index: u16,
        level: u8,
        quality: u8,
        enabled: Option<bool>,
    },
    Passive {
        node: u32,
        allocate: bool,
        /// Attribute choice for PoE2 attribute nodes: 1 Strength, 2 Dexterity, 3 Intelligence.
        attribute: Option<u8>,
        /// Shared (0), Weapon Set I (1), or Weapon Set II (2).
        alloc_mode: Option<u8>,
    },
    Config {
        enemy: String,
        power: bool,
        frenzy: bool,
        endurance: bool,
    },
    Settings {
        changes: Vec<Setting>,
    },
    Set {
        section: String,
        id: u16,
    },
    Skill {
        group: u16,
    },
    AddGem {
        id: String,
        group: Option<u16>,
        level: u8,
        quality: u8,
    },
    Ascendancy {
        id: u8,
    },
    Level {
        level: u8,
    },
    Gear {
        slot: String,
        item: String,
    },
}

impl Scenario {
    fn valid(&self) -> bool {
        match self {
            Self::Gem {
                group,
                index,
                level,
                quality,
                ..
            } => *group > 0 && *index > 0 && (1..=40).contains(level) && *quality <= 100,
            Self::Passive {
                node, attribute, ..
            } => *node > 0 && attribute.is_none_or(|value| (1..=3).contains(&value)),
            Self::Config { enemy, .. } => {
                matches!(enemy.as_str(), "None" | "Boss" | "Pinnacle" | "Uber")
            }
            Self::Settings { changes } => {
                !changes.is_empty()
                    && changes.len() <= 128
                    && changes.iter().all(|edit| {
                        !edit.key.is_empty()
                            && edit.key.len() <= 100
                            && edit.value.as_ref().is_none_or(|value| match value {
                                Value::Bool(_) => true,
                                Value::Number(value) => {
                                    value.as_f64().is_some_and(|value| value.abs() <= 1e10)
                                }
                                Value::String(value) => value.len() <= 16_384,
                                _ => false,
                            })
                    })
            }
            Self::Set { section, id } => {
                *id > 0 && matches!(section.as_str(), "skills" | "gear" | "tree" | "config")
            }
            Self::Skill { group } => *group > 0,
            Self::AddGem {
                id,
                group,
                level,
                quality,
            } => {
                !id.is_empty()
                    && id.len() <= 180
                    && group.is_none_or(|group| group > 0)
                    && (1..=40).contains(level)
                    && *quality <= 100
            }
            Self::Ascendancy { id } => *id <= 12,
            Self::Level { level } => (1..=100).contains(level),
            Self::Gear { slot, item } => {
                !slot.is_empty()
                    && slot.len() <= 48
                    && !item.is_empty()
                    && item.len() <= crate::overlay::MAX_ITEM_BYTES
            }
        }
    }
}
#[derive(Serialize)]
pub struct Imported {
    id: String,
    report: Value,
}

pub(crate) fn inflate(input: &[u8]) -> Result<Vec<u8>, &'static str> {
    let mut result = Vec::new();
    ZlibDecoder::new(input)
        .take(MAX_XML as u64 + 1)
        .read_to_end(&mut result)
        .map_err(|_| "Invalid compressed PoB2 export.")?;
    if result.len() > MAX_XML {
        return Err("The expanded PoB2 file exceeds 2 MB.");
    }
    Ok(result)
}

pub(crate) fn xml_text(input: &str) -> Result<String, &'static str> {
    let input = input.trim().trim_start_matches('\u{feff}').trim();
    if input.len() > MAX_XML {
        return Err("The PoB2 file exceeds 2 MB.");
    }
    let xml = if input.starts_with('<') {
        input.to_owned()
    } else {
        let code: String = input.chars().filter(|c| !c.is_ascii_whitespace()).collect();
        let bytes = URL_SAFE_NO_PAD
            .decode(code.trim_end_matches('='))
            .map_err(|_| "Paste a PoB2 share code or open a local PoB2 XML file.")?;
        String::from_utf8(inflate(&bytes)?).map_err(|_| "PoB2 export is not UTF-8.")?
    };
    let mut reader = Reader::from_str(&xml);
    reader.config_mut().check_comments = true;
    let (mut depth, mut nodes, mut root) = (0, 0, false);
    loop {
        match reader.read_event().map_err(|_| "Invalid PoB2 XML.")? {
            Event::Start(node) => {
                if depth == 0 {
                    if root || node.name().as_ref() != b"PathOfBuilding2" {
                        return Err("This is not a Path of Building 2 build.");
                    }
                    root = true;
                }
                depth += 1;
                nodes += 1;
            }
            Event::Empty(_) if depth == 0 => return Err("This is not a Path of Building 2 build."),
            Event::Empty(_) => nodes += 1,
            Event::End(_) => depth -= 1,
            Event::DocType(_) => {
                return Err("PoB2 builds with XML document types are unsupported.")
            }
            Event::Eof => break,
            _ => {}
        }
        if depth > 70 || nodes > 100_000 {
            return Err("The PoB2 file has too many elements.");
        }
    }
    if !root || depth != 0 {
        return Err("Incomplete PoB2 XML.");
    }
    Ok(xml)
}

fn child_locked(request: Calculation) -> Result<Value, String> {
    let executable = std::env::current_exe().map_err(|_| "Could not locate the PoB2 worker.")?;
    let bytes = serde_json::to_vec(&request).map_err(|_| "Could not encode the PoB2 request.")?;
    if bytes.len() > MAX_IPC {
        return Err("The PoB2 request is too large.".into());
    }
    let mut worker = Command::new(executable)
        .arg("--pob-worker")
        .creation_flags(CREATE_NO_WINDOW)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| "Could not launch the local PoB2 worker.")?;
    let mut input = worker.stdin.take().expect("piped input");
    let output = worker.stdout.take().expect("piped output");
    let writer = thread::spawn(move || input.write_all(&bytes));
    let reader = thread::spawn(move || {
        let mut result = Vec::new();
        output
            .take(MAX_RESULT as u64 + 1)
            .read_to_end(&mut result)?;
        Ok::<_, io::Error>(result)
    });
    let deadline = Instant::now() + Duration::from_secs(22);
    loop {
        match worker.try_wait() {
            Ok(Some(_)) => break,
            Ok(None) if Instant::now() < deadline => thread::sleep(Duration::from_millis(25)),
            _ => {
                let _ = worker.kill();
                let _ = worker.wait();
                return Err("PoB2 took too long to calculate this build.".into());
            }
        }
    }
    let _ = writer.join();
    let result = reader
        .join()
        .map_err(|_| "PoB2 output was interrupted.")?
        .map_err(|_| "Could not read PoB2 output.")?;
    if result.len() > MAX_RESULT {
        return Err("The build exceeds the PoB2 output limit.".into());
    }
    let result: Value =
        serde_json::from_slice(&result).map_err(|_| "PoB2 did not return a calculation.")?;
    if let Some(error) = result.get("error").and_then(Value::as_str) {
        return Err(error.to_owned());
    }
    Ok(result)
}

fn child(request: Calculation) -> Result<Value, String> {
    let _run = RUNNING
        .try_lock()
        .map_err(|_| "A PoB2 calculation is already running.")?;
    child_locked(request)
}

/// Runs a read-only one-shot PoB2 calculation against arbitrary validated XML, queueing
/// cleanly behind any in-flight one-shot worker without touching the live planner session.
pub(crate) fn calculate_xml(
    xml: String,
    item: Option<String>,
    slot: Option<String>,
) -> Result<Value, String> {
    let xml = xml_text(&xml)?;
    let _run = RUNNING
        .lock()
        .map_err(|_| "The PoB2 calculation worker is unavailable.")?;
    child_locked(Calculation {
        xml,
        item,
        slot,
        scenario: None,
        save: false,
        new_character: None,
        character_json: None,
    })
}

pub(crate) fn import_character_json(
    char_json: Value,
    base_xml: Option<String>,
) -> Result<CharacterImport, String> {
    let encoded_len = serde_json::to_vec(&char_json)
        .map(|bytes| bytes.len())
        .unwrap_or(usize::MAX);
    if encoded_len > MAX_XML {
        return Err("Character data exceeds 2 MB.".into());
    }
    let xml = match base_xml {
        Some(existing) if !existing.trim().is_empty() => xml_text(&existing)?,
        _ => String::new(),
    };
    let _run = RUNNING
        .lock()
        .map_err(|_| "The PoB2 calculation worker is unavailable.")?;
    let mut result = child_locked(Calculation {
        xml,
        item: None,
        slot: None,
        scenario: None,
        save: false,
        new_character: None,
        character_json: Some(char_json),
    })?;
    let xml = result
        .as_object_mut()
        .and_then(|map| map.remove("xml"))
        .and_then(|val| val.as_str().map(str::to_owned))
        .ok_or("PoB2 did not export the synced character.")?;
    let xml = xml_text(&xml)?;
    let summary = result
        .get("summary")
        .cloned()
        .and_then(|value| serde_json::from_value(value).ok())
        .unwrap_or_default();
    Ok(CharacterImport { xml, summary })
}

#[cfg(test)]
pub(crate) fn looks_like_character_json(text: &str) -> bool {
    let trimmed = text.trim().trim_start_matches('\u{feff}').trim();
    if !trimmed.starts_with('{') {
        return false;
    }
    let Ok(value) = serde_json::from_str::<Value>(trimmed) else {
        return false;
    };
    let Some(obj) = value.as_object() else {
        return false;
    };
    obj.get("character").is_some_and(Value::is_object)
        || obj.get("class").is_some_and(Value::is_string)
        || obj.get("passives").is_some_and(Value::is_object)
        || obj.get("equipment").is_some_and(Value::is_array)
}

pub(crate) fn resolve_build_xml(
    text: &str,
    base_xml: Option<String>,
) -> Result<(String, Option<CharacterImportSummary>), String> {
    let trimmed = text.trim().trim_start_matches('\u{feff}').trim();
    if trimmed.len() > MAX_XML {
        return Err("The PoB2 file exceeds 2 MB.".into());
    }
    if trimmed.starts_with('{') {
        let value: Value = serde_json::from_str(trimmed).map_err(|_| {
            "Invalid JSON. Paste GGG character JSON, a PoB2 share code, a pobb.in link, or XML."
        })?;
        let imported = import_character_json(value, base_xml)?;
        return Ok((imported.xml, Some(imported.summary)));
    }
    let xml = xml_text(trimmed)?;
    Ok((xml, None))
}

pub(crate) fn normalized_pobb_in_url(text: &str) -> Option<String> {
    let input = text.trim().trim_start_matches('\u{feff}').trim();
    let mut url = raw_share_url(input).ok()?;
    let trimmed_path = url.path().trim_end_matches("/raw").to_owned();
    url.set_path(&trimmed_path);
    Some(url.to_string())
}

/// Starts the sandboxed PoB2 engine with Lumina's bridge loaded.
pub(crate) fn engine() -> Result<Lua, Box<dyn std::error::Error>> {
    let home = std::env::current_exe()?
        .parent()
        .ok_or("Worker path unavailable")?
        .join("resources/pob2");
    if fs::read_to_string(home.join("REVISION"))?.trim() != REVISION {
        return Err("This PoB2 engine is incompatible with this version of Lumina.".into());
    }
    std::env::set_current_dir(home.join("src"))?;
    let lua = Lua::new();
    lua.set_memory_limit(440 * 1024 * 1024)?;
    // Only the pinned upstream scripts are executed. Build XML and item text are values.
    {
        let globals = lua.globals();
        globals.set(
            "lumina_reverse",
            lua.create_function(|_, text: String| Ok(text.chars().rev().collect::<String>()))?,
        )?;
        globals.set(
            "lumina_inflate",
            lua.create_function(|lua, value: mlua::String| {
                let raw = inflate(&value.as_bytes()).map_err(mlua::Error::runtime)?;
                lua.create_string(raw)
            })?,
        )?;
        globals.set(
            "lumina_deflate",
            lua.create_function(|lua, value: mlua::String| {
                let mut encoder = ZlibEncoder::new(Vec::new(), Compression::default());
                encoder
                    .write_all(&value.as_bytes())
                    .map_err(mlua::Error::external)?;
                lua.create_string(encoder.finish().map_err(mlua::Error::external)?)
            })?,
        )?;
    }
    lua.load(include_str!("pob-bridge.lua"))
        .set_name("Lumina PoB2 bridge")
        .exec()?;
    Ok(lua)
}

/// Maps engine failures to messages without Lua stacks, paths or player data. Lumina's own
/// `Scenario:` messages pass through when they are short plain sentences.
pub(crate) fn public_error(detail: &str) -> String {
    if detail.contains("does not fit that equipped slot") {
        return "PoB2 could not equip this candidate in the selected slot.".into();
    }
    if let Some(index) = detail.rfind("Scenario: ") {
        let text = detail[index + 10..].lines().next().unwrap_or("").trim();
        let plain = text
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || " ,'-()".contains(c));
        if plain && (8..=140).contains(&text.len()) {
            let mut chars = text.chars();
            let first = chars
                .next()
                .map(|c| c.to_ascii_uppercase())
                .unwrap_or_default();
            return format!("{first}{}.", chars.as_str());
        }
        return "PoB2 could not apply this change. Check the selected gem, item or passive and its allocation path.".into();
    }
    "The pinned PoB2 engine could not calculate this build. Check its tree version and configuration in PoB2.".into()
}

fn run_worker() -> Result<Value, Box<dyn std::error::Error>> {
    let mut buffer = Vec::new();
    io::stdin()
        .take(MAX_IPC as u64 + 1)
        .read_to_end(&mut buffer)?;
    if buffer.len() > MAX_IPC {
        return Err("The PoB2 request is too large.".into());
    }
    let request: Calculation = serde_json::from_slice(&buffer)?;
    if let Some(character_json) = request.character_json {
        let base_xml = if request.xml.trim().is_empty() {
            String::new()
        } else {
            xml_text(&request.xml)?
        };
        let lua = engine()?;
        let globals = lua.globals();
        let run: Function = globals.get("lumina_import_character")?;
        let output: String = run.call((serde_json::to_string(&character_json)?, base_xml))?;
        return Ok(serde_json::from_str(&output)?);
    }
    let xml = if request.new_character.is_some() {
        String::new()
    } else {
        xml_text(&request.xml)?
    };
    let lua = engine()?;
    let globals = lua.globals();
    let run: Function = globals.get("lumina_calculate")?;
    let scenario = request
        .scenario
        .map(|value| serde_json::to_string(&value))
        .transpose()?;
    let new_character = request
        .new_character
        .map(|value| serde_json::to_string(&value))
        .transpose()?;
    let output: String = run.call((
        xml,
        request.item,
        request.slot,
        scenario,
        request.save,
        new_character,
    ))?;
    Ok(serde_json::from_str(&output)?)
}

pub fn worker() {
    let result = match run_worker() {
        Ok(result) => result,
        Err(error) => {
            // Do not pass Lua stacks, filesystem paths or copied player data to the renderer.
            let detail = error.to_string();
            if cfg!(debug_assertions) {
                eprintln!("{detail}");
            }
            let message = public_error(&detail);
            serde_json::json!({ "error": message })
        }
    };
    let _ = serde_json::to_writer(io::stdout().lock(), &result);
}

pub(crate) fn builds(app: &AppHandle) -> Result<PathBuf, String> {
    crate::data_dir(app)
        .map(|dir| dir.join("pob-builds-v1"))
        .map_err(|_| "Local build storage is unavailable.".into())
}

fn build_path(folder: &Path, id: &str) -> Result<PathBuf, String> {
    if id.len() != 64 || !id.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        return Err("Invalid saved build identifier.".into());
    }
    Ok(folder.join(format!("{id}.xml")))
}

pub fn load_build(app: &AppHandle, id: &str) -> Result<String, String> {
    if crate::planner::valid_id(id) {
        return crate::planner::current_xml(app, id);
    }
    let path = build_path(&builds(app)?, id)?;
    let file = fs::File::open(path).map_err(|_| "This saved build is unavailable.")?;
    let mut text = String::new();
    file.take(MAX_XML as u64 + 1)
        .read_to_string(&mut text)
        .map_err(|_| "This saved build cannot be read.")?;
    if text.len() > MAX_XML {
        return Err("This saved build exceeds 2 MB.".into());
    }
    Ok(text)
}

fn store_build(folder: &Path, xml: &str, report: Value) -> Result<Imported, String> {
    let id = format!("{:x}", Sha256::digest(xml.as_bytes()));
    let path = build_path(folder, &id)?;
    fs::create_dir_all(folder).map_err(|_| "Could not create the local build library.")?;
    let mut temp = tempfile::NamedTempFile::new_in(folder)
        .map_err(|_| "Could not prepare this build for saving.")?;
    temp.write_all(xml.as_bytes())
        .map_err(|_| "Could not save this build.")?;
    temp.persist(path)
        .map_err(|_| "Could not save this build.")?;
    Ok(Imported { id, report })
}

fn store_worker_build(folder: &Path, mut report: Value) -> Result<Imported, String> {
    let value = report
        .as_object_mut()
        .and_then(|data| data.remove("xml"))
        .ok_or("PoB2 did not export this build.")?;
    let xml = xml_text(
        value
            .as_str()
            .ok_or("PoB2 returned an invalid build export.")?,
    )?;
    store_build(folder, &xml, report)
}

fn raw_share_url(input: &str) -> Result<reqwest::Url, String> {
    let mut url = reqwest::Url::parse(input).map_err(|_| "Enter a valid pobb.in share link.")?;
    if url.scheme() != "https"
        || url.host_str() != Some("pobb.in")
        || url.port().is_some()
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err("Use a pobb.in link, a PoB2 share code, or a local XML file.".into());
    }
    let mut parts: Vec<_> = url.path().trim_matches('/').split('/').collect();
    if parts.last() == Some(&"raw") {
        parts.pop();
    }
    let valid_part = |part: &str| {
        !part.is_empty()
            && part.len() <= 100
            && part
                .bytes()
                .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.'))
            && !matches!(part, "." | "..")
    };
    if !matches!(parts.as_slice(), [_] | ["u", _, _]) || !parts.iter().all(|part| valid_part(part))
    {
        return Err("Enter a pobb.in link to a specific build.".into());
    }
    let endpoint = format!("/{}/raw", parts.join("/"));
    url.set_path(&endpoint);
    url.set_query(None);
    url.set_fragment(None);
    Ok(url)
}

pub(crate) async fn import_text(text: String) -> Result<String, String> {
    let input = text.trim().trim_start_matches('\u{feff}').trim();
    if !input.starts_with("https://") && !input.starts_with("http://") {
        return Ok(text);
    }
    let url = raw_share_url(input)?;
    let mut response = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(12))
        .user_agent(concat!(
            "Lumina/",
            env!("CARGO_PKG_VERSION"),
            " (contact: https://github.com/frilo369)"
        ))
        .build()
        .map_err(|_| "The PoB2 share connection could not be started.")?
        .get(url)
        .send()
        .await
        .map_err(|_| "Could not reach pobb.in.")?;
    if !response.status().is_success() {
        return Err(
            "pobb.in could not return that build. Copy its share code to import it directly."
                .into(),
        );
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|_| "The PoB2 download was interrupted.")?
    {
        if bytes.len() + chunk.len() > MAX_XML {
            return Err("The shared PoB2 build exceeds 2 MB.".into());
        }
        bytes.extend_from_slice(&chunk);
    }
    String::from_utf8(bytes).map_err(|_| "pobb.in returned unreadable build text.".into())
}

fn main_webview(webview: &Webview) -> bool {
    webview.label() == "main" && webview.window().label() == "main"
}

#[tauri::command]
pub async fn import_pob(webview: Webview, text: String) -> Result<Imported, String> {
    if !main_webview(&webview) {
        return Err("Import builds from Build Planner.".into());
    }
    let folder = builds(webview.app_handle())?;
    let text = import_text(text).await?;
    spawn_blocking(move || {
        let (xml, _) = resolve_build_xml(&text, None)?;
        let report = child(Calculation {
            xml: xml.clone(),
            item: None,
            slot: None,
            scenario: None,
            save: false,
            new_character: None,
            character_json: None,
        })?;
        store_build(&folder, &xml, report)
    })
    .await
    .map_err(|_| "PoB2 import was interrupted.")?
}

/// Calculates a pasted build code, XML, GGG character JSON or pobb.in link for comparison without saving it.
#[tauri::command]
pub async fn compare_pob(webview: Webview, text: String) -> Result<Value, String> {
    if !main_webview(&webview) {
        return Err("Compare builds from Build Planner.".into());
    }
    let text = import_text(text).await?;
    spawn_blocking(move || {
        let (xml, _) = resolve_build_xml(&text, None)?;
        child(Calculation {
            xml,
            item: None,
            slot: None,
            scenario: None,
            save: false,
            new_character: None,
            character_json: None,
        })
    })
    .await
    .map_err(|_| "PoB2 comparison was interrupted.")?
}

#[tauri::command]
pub async fn calculate_pob(
    webview: Webview,
    id: String,
    item: Option<String>,
    slot: Option<String>,
    scenario: Option<Scenario>,
) -> Result<Value, String> {
    if !main_webview(&webview) {
        return Err("Open the dashboard to run a PoB2 calculation.".into());
    }
    if item
        .as_ref()
        .is_some_and(|item| item.len() > crate::overlay::MAX_ITEM_BYTES)
        || slot.as_ref().is_some_and(|slot| slot.len() > 48)
        || item.is_some() != slot.is_some()
        || scenario
            .as_ref()
            .is_some_and(|scenario| !scenario.valid() || item.is_some())
    {
        return Err("Invalid PoB2 equipment comparison.".into());
    }
    let app = webview.app_handle().clone();
    spawn_blocking(move || {
        child(Calculation {
            xml: load_build(&app, &id)?,
            item,
            slot,
            scenario,
            save: false,
            new_character: None,
            character_json: None,
        })
    })
    .await
    .map_err(|_| "PoB2 calculation was interrupted.")?
}

#[tauri::command]
pub async fn new_pob(webview: Webview, class: String, level: u8) -> Result<Imported, String> {
    if !main_webview(&webview) || !(1..=100).contains(&level) || class.len() > 40 {
        return Err("Choose a character class and a level between 1 and 100.".into());
    }
    let app = webview.app_handle().clone();
    spawn_blocking(move || {
        let result = child(Calculation {
            xml: String::new(),
            item: None,
            slot: None,
            scenario: None,
            save: true,
            new_character: Some(NewCharacter { class, level }),
            character_json: None,
        })?;
        store_worker_build(&builds(&app)?, result)
    })
    .await
    .map_err(|_| "Creating the PoB2 build was interrupted.")?
}

#[tauri::command]
pub async fn save_pob_variant(
    webview: Webview,
    id: String,
    scenario: Scenario,
) -> Result<Imported, String> {
    if !main_webview(&webview) || !scenario.valid() {
        return Err("Choose a valid what-if change first.".into());
    }
    let app = webview.app_handle().clone();
    spawn_blocking(move || {
        let result = child(Calculation {
            xml: load_build(&app, &id)?,
            item: None,
            slot: None,
            scenario: Some(scenario),
            save: true,
            new_character: None,
            character_json: None,
        })?;
        store_worker_build(&builds(&app)?, result)
    })
    .await
    .map_err(|_| "Saving the PoB2 build was interrupted.")?
}

#[tauri::command]
pub async fn delete_pob(webview: Webview, id: String) -> Result<(), String> {
    if !main_webview(&webview) {
        return Err("Manage builds from Build Planner.".into());
    }
    let folder = builds(webview.app_handle())?;
    let path = build_path(&folder, &id)?;
    spawn_blocking(move || match fs::remove_file(&path) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(()),
        Err(_) => Err("Windows could not remove this saved build file.".to_owned()),
    })
    .await
    .map_err(|_| "Removing the PoB2 build was interrupted.".to_owned())?
}

#[tauri::command]
pub async fn export_pob(webview: Webview, id: String, share_code: bool) -> Result<String, String> {
    if !main_webview(&webview) {
        return Err("Export builds from Build Planner.".into());
    }
    let app = webview.app_handle().clone();
    spawn_blocking(move || {
        let xml = load_build(&app, &id)?;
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
    .map_err(|_| "Exporting the PoB2 build was interrupted.")?
}

#[cfg(test)]
mod tests {
    #[test]
    fn public_errors_keep_only_plain_scenario_sentences() {
        let stack = "runtime error: [string \"Lumina PoB2 session\"]:441: [string \"x\"]:131: Scenario: a build keeps at least one passive tree\nstack traceback:\n\t[C]: in ?";
        assert_eq!(
            super::public_error(stack),
            "A build keeps at least one passive tree."
        );
        assert!(super::public_error("Scenario: C:\\Users\\name\\file.lua")
            .starts_with("PoB2 could not apply"));
        assert!(super::public_error("bad").starts_with("The pinned PoB2 engine"));
        assert_eq!(
            super::public_error("x does not fit that equipped slot"),
            "PoB2 could not equip this candidate in the selected slot."
        );
    }

    use super::*;

    #[test]
    fn recognizes_poe2_exports_and_refuses_other_xml() {
        let xml = "<PathOfBuilding2><Build level=\"28\"/></PathOfBuilding2>";
        let mut encoder = ZlibEncoder::new(Vec::new(), Compression::default());
        encoder.write_all(xml.as_bytes()).unwrap();
        let code = URL_SAFE_NO_PAD.encode(encoder.finish().unwrap());
        assert_eq!(xml_text(&format!("{code}=")).unwrap(), xml);
        assert!(xml_text("<PathOfBuilding><Build/></PathOfBuilding>").is_err());
        assert!(xml_text(
            "<!DOCTYPE PathOfBuilding2 SYSTEM 'https://example.org/test'><PathOfBuilding2/>"
        )
        .is_err());
        assert!(xml_text("<PathOfBuilding2><Build></PathOfBuilding2>").is_err());
    }

    #[test]
    fn only_uses_public_raw_endpoints_for_pobb_in_links() {
        assert_eq!(
            raw_share_url("https://pobb.in/a_01?any=123#example")
                .unwrap()
                .as_str(),
            "https://pobb.in/a_01/raw"
        );
        assert_eq!(
            raw_share_url("https://pobb.in/u/example/guide/raw")
                .unwrap()
                .as_str(),
            "https://pobb.in/u/example/guide/raw"
        );
        for url in [
            "https://pobb.in.evil.example/a",
            "http://pobb.in/id",
            "https://pobb.in//user/id",
            "https://pobb.in/id%2fprivate",
        ] {
            assert!(raw_share_url(url).is_err(), "{url}");
        }
    }

    #[test]
    fn validates_saved_build_identifiers_before_disk_operations() {
        let dir = Path::new("C:\\temp\\builds");
        let valid = "a".repeat(64);
        assert_eq!(
            build_path(dir, &valid).unwrap(),
            dir.join(format!("{valid}.xml"))
        );
        for bad in ["", "short", "../escape", &"z".repeat(64)] {
            assert!(build_path(dir, bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn detects_character_json_and_normalizes_pobb_in_links() {
        assert!(looks_like_character_json(
            r#"{"character":{"name":"Exile","class":"Deadeye","level":80}}"#
        ));
        assert!(looks_like_character_json(
            r#"{"class":"Witch","equipment":[],"passives":{}}"#
        ));
        assert!(!looks_like_character_json("<PathOfBuilding2/>"));
        assert!(!looks_like_character_json(r#"{"foo":"bar"}"#));
        assert_eq!(
            normalized_pobb_in_url("https://pobb.in/abc_123/raw?ref=1#top").as_deref(),
            Some("https://pobb.in/abc_123")
        );
        assert_eq!(normalized_pobb_in_url("https://example.com/abc"), None);
    }
}
