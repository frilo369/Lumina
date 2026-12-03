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
use tauri::{async_runtime::spawn_blocking, Manager, WebviewWindow};

const REVISION: &str = "7d6f530cbdab20389ff8bc6ba97a37ac27f74e41";
const MAX_XML: usize = 2 * 1024 * 1024;
const MAX_IPC: usize = MAX_XML * 3;
const MAX_RESULT: usize = 512 * 1024;
const CREATE_NO_WINDOW: u32 = 0x0800_0000;
static RUNNING: Mutex<()> = Mutex::new(());

#[derive(Serialize, Deserialize)]
struct Calculation {
    xml: String,
    item: Option<String>,
    slot: Option<String>,
    #[serde(default)]
    scenario: Option<Scenario>,
}

#[derive(Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum Scenario {
    Gem {
        group: u16,
        index: u16,
        level: u8,
        quality: u8,
    },
    Passive {
        node: u32,
        allocate: bool,
    },
    Config {
        enemy: String,
        power: bool,
        frenzy: bool,
        endurance: bool,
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
            } => {
                (1..=80).contains(group)
                    && (1..=12).contains(index)
                    && (1..=40).contains(level)
                    && *quality <= 100
            }
            Self::Passive { node, .. } => *node > 0,
            Self::Config { enemy, .. } => {
                matches!(enemy.as_str(), "None" | "Boss" | "Pinnacle" | "Uber")
            }
        }
    }
}
#[derive(Serialize)]
pub struct Imported {
    id: String,
    report: Value,
}

fn inflate(input: &[u8]) -> Result<Vec<u8>, &'static str> {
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

fn xml_text(input: &str) -> Result<String, &'static str> {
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

fn child(request: Calculation) -> Result<Value, String> {
    let _run = RUNNING
        .try_lock()
        .map_err(|_| "A PoB2 calculation is already running.")?;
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

fn run_worker() -> Result<Value, Box<dyn std::error::Error>> {
    let home = std::env::current_exe()?
        .parent()
        .ok_or("Worker path unavailable")?
        .join("resources/pob2");
    if fs::read_to_string(home.join("REVISION"))?.trim() != REVISION {
        return Err("This PoB2 engine is incompatible with this version of Lumina.".into());
    }
    let mut buffer = Vec::new();
    io::stdin()
        .take(MAX_IPC as u64 + 1)
        .read_to_end(&mut buffer)?;
    if buffer.len() > MAX_IPC {
        return Err("The PoB2 request is too large.".into());
    }
    let request: Calculation = serde_json::from_slice(&buffer)?;
    let xml = xml_text(&request.xml)?;
    std::env::set_current_dir(home.join("src"))?;
    let lua = Lua::new();
    lua.set_memory_limit(440 * 1024 * 1024)?;
    // Only the pinned upstream scripts are executed. Build XML and item text are values.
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
    lua.load(include_str!("pob-bridge.lua"))
        .set_name("Lumina PoB2 bridge")
        .exec()?;
    let run: Function = globals.get("lumina_calculate")?;
    let scenario = request
        .scenario
        .map(|value| serde_json::to_string(&value))
        .transpose()?;
    let output: String = run.call((xml, request.item, request.slot, scenario))?;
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
            let message = if detail.contains("does not fit that equipped slot") {
                "PoB2 could not equip this candidate in the selected slot."
            } else if detail.contains("Scenario:") {
                "PoB2 could not apply this scenario. Check the selected gem or passive node and its allocation path."
            } else {
                "The pinned PoB2 engine could not calculate this build. Check its tree version and configuration in PoB2."
            };
            serde_json::json!({ "error": message })
        }
    };
    let _ = serde_json::to_writer(io::stdout().lock(), &result);
}

fn builds(window: &WebviewWindow) -> Result<PathBuf, String> {
    window
        .path()
        .app_local_data_dir()
        .map(|dir| dir.join("pob-builds-v1"))
        .map_err(|_| "Local build storage is unavailable.".into())
}

fn build_path(folder: &Path, id: &str) -> Result<PathBuf, String> {
    if id.len() != 64 || !id.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        return Err("Invalid saved build identifier.".into());
    }
    Ok(folder.join(format!("{id}.xml")))
}

#[tauri::command]
pub async fn import_pob(window: WebviewWindow, text: String) -> Result<Imported, String> {
    if window.label() != "main" {
        return Err("Import builds from Build Planner.".into());
    }
    let folder = builds(&window)?;
    spawn_blocking(move || {
        let xml = xml_text(&text)?;
        let id = format!("{:x}", Sha256::digest(xml.as_bytes()));
        let report = child(Calculation {
            xml: xml.clone(),
            item: None,
            slot: None,
            scenario: None,
        })?;
        let path = build_path(&folder, &id)?;
        fs::create_dir_all(&folder).map_err(|_| "Could not create the local build library.")?;
        let temp = path.with_extension("tmp");
        fs::write(&temp, xml)
            .and_then(|_| fs::rename(&temp, path))
            .map_err(|_| "Could not save this build.")?;
        Ok(Imported { id, report })
    })
    .await
    .map_err(|_| "PoB2 import was interrupted.")?
}

#[tauri::command]
pub async fn calculate_pob(
    window: WebviewWindow,
    id: String,
    item: Option<String>,
    slot: Option<String>,
    scenario: Option<Scenario>,
) -> Result<Value, String> {
    if window.label() != "main" {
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
    let path = build_path(&builds(&window)?, &id)?;
    spawn_blocking(move || {
        let file = fs::File::open(path).map_err(|_| "This saved build is unavailable.")?;
        let mut xml = String::new();
        file.take(MAX_XML as u64 + 1)
            .read_to_string(&mut xml)
            .map_err(|_| "This saved build cannot be read.")?;
        child(Calculation {
            xml,
            item,
            slot,
            scenario,
        })
    })
    .await
    .map_err(|_| "PoB2 calculation was interrupted.")?
}

#[cfg(test)]
mod tests {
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
}
