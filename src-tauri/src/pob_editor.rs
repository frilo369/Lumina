use crate::pob::load_build;
use crate::pob_host::{already_running, wait_for_window, HiddenProcess, HostBounds, Hosted};
use quick_xml::{escape::escape, events::Event, Reader};
use sha2::{Digest, Sha256};
use std::{
    fs::{self, File},
    io::{Read, Write},
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
    process::{Command, Stdio},
};
use tauri::{
    async_runtime::{spawn_blocking, Mutex},
    AppHandle, Emitter, Manager, Webview, Window,
};

const SHA256: &str = include_str!("../../scripts/pob-portable.sha256");
const EXE: &str = "Path of Building-PoE2.exe";
const LEGACY: &str = "pob2-full-editor-0.23.1";
const PREVIOUS: &[&str] = &[
    "pob2-lumina-0.25.0-r1",
    "pob2-lumina-0.24.0-r1",
    "pob2-lumina-0.23.1-r3",
    "pob2-lumina-0.23.1-r2",
    "pob2-lumina-0.23.1-r1",
    LEGACY,
];
const STORE: &str = "pob2-lumina-0.25.0-r2";
const PRICE_PREVIEW_FILE: &str = ".lumina-price-preview";
const EDITOR_COMMAND_FILE: &str = ".lumina-editor-command";
const MAX_SETTINGS: u64 = 32 * 1024 * 1024;
const SHIPPED_FILES: &[(&str, &str)] = &[
    ("Launch.lua", "Launch.lua"),
    ("LaunchServer.lua", "LaunchServer.lua"),
    ("Main.lua", "Modules/Main.lua"),
    ("Build.lua", "Modules/Build.lua"),
    ("BuildList.lua", "Modules/BuildList.lua"),
    ("Lumina.lua", "Modules/Lumina.lua"),
    ("LuminaControls.lua", "Modules/LuminaControls.lua"),
    ("ButtonControl.lua", "Classes/ButtonControl.lua"),
    ("DropDownControl.lua", "Classes/DropDownControl.lua"),
    ("EditControl.lua", "Classes/EditControl.lua"),
    ("CheckBoxControl.lua", "Classes/CheckBoxControl.lua"),
    ("ListControl.lua", "Classes/ListControl.lua"),
    ("SectionControl.lua", "Classes/SectionControl.lua"),
    ("PopupDialog.lua", "Classes/PopupDialog.lua"),
    ("Tooltip.lua", "Classes/Tooltip.lua"),
    ("NotesTab.lua", "Classes/NotesTab.lua"),
    ("CalcsTab.lua", "Classes/CalcsTab.lua"),
    ("CalcSectionControl.lua", "Classes/CalcSectionControl.lua"),
    ("CompareTab.lua", "Classes/CompareTab.lua"),
    ("SkillsTab.lua", "Classes/SkillsTab.lua"),
    ("GemSelectControl.lua", "Classes/GemSelectControl.lua"),
    ("ItemsTab.lua", "Classes/ItemsTab.lua"),
    ("ImportTab.lua", "Classes/ImportTab.lua"),
    ("ConfigTab.lua", "Classes/ConfigTab.lua"),
    ("PoEAPI.lua", "Classes/PoEAPI.lua"),
    ("PassiveTreeView.lua", "Classes/PassiveTreeView.lua"),
    ("TreeTab.lua", "Classes/TreeTab.lua"),
    ("Citadel.jpg", "Assets/LuminaCitadel.jpg"),
    ("Stone.jpg", "Assets/LuminaStone.jpg"),
    ("Planner.jpg", "Assets/LuminaPlanner.jpg"),
];

enum EditorProcess {
    Active(HiddenProcess),
    Closing(HiddenProcess),
}

impl EditorProcess {
    fn inner(&self) -> &HiddenProcess {
        match self {
            Self::Active(child) | Self::Closing(child) => child,
        }
    }
}

fn decide_previous_process<T>(
    previous: Option<T>,
    is_closing: bool,
    exited: bool,
) -> (Option<T>, bool) {
    match previous {
        Some(child) if is_closing && !exited => (Some(child), true),
        Some(child) if !is_closing && !exited => (Some(child), false),
        _ => (None, false),
    }
}

#[derive(Default)]
pub struct Editor(
    std::sync::Mutex<Option<Hosted>>,
    Mutex<Option<EditorProcess>>,
    std::sync::Arc<std::sync::atomic::AtomicU64>,
);

fn main_webview(webview: &Webview) -> Result<(), String> {
    if webview.label() != "main" || webview.window().label() != "main" {
        return Err("Open the full PoB2 editor from Build Planner.".into());
    }
    Ok(())
}

fn editor_folder_for_app(app: &AppHandle) -> Result<PathBuf, String> {
    crate::data_dir_for_app(app)
        .map(|folder| folder.join(STORE))
        .map_err(|_| "Lumina’s local editor folder is unavailable.".into())
}

fn editor_folder(webview: &Webview) -> Result<PathBuf, String> {
    main_webview(webview)?;
    editor_folder_for_app(webview.app_handle())
}

pub(crate) fn builds_dir(app: &AppHandle) -> Result<PathBuf, String> {
    editor_folder_for_app(app).map(|folder| folder.join("Builds"))
}

fn stage_price_preview(
    directory: &Path,
    raw: &str,
    stamp: u64,
    ticket: &str,
) -> Result<(), String> {
    let mut lines = raw.lines();
    if raw.len() > 16384
        || raw.as_bytes().contains(&0)
        || !lines
            .next()
            .is_some_and(|line| line.starts_with("Item Class: "))
        || !lines
            .next()
            .is_some_and(|line| line.starts_with("Rarity: "))
    {
        return Err("Choose a complete copied game item to preview.".into());
    }
    fs::create_dir_all(directory).map_err(|_| "Could not open Lumina's preview folder.")?;
    let mut staged = tempfile::NamedTempFile::new_in(directory)
        .map_err(|_| "Could not prepare the local item preview.")?;
    write!(staged, "{stamp} {ticket}\n{raw}")
        .map_err(|_| "Could not write the local item preview.")?;
    staged
        .persist(directory.join(PRICE_PREVIEW_FILE))
        .map_err(|_| "Could not deliver the local item preview.")?;
    Ok(())
}

#[tauri::command]
pub fn queue_pob_price_preview(webview: Webview, raw: String) -> Result<String, String> {
    let folder = editor_folder(&webview)?;
    let directory = folder
        .parent()
        .ok_or("The local preview folder is unavailable.")?;
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|_| "The system time is unavailable.")?;
    let ticket = format!("{}-{}", std::process::id(), stamp.as_nanos());
    stage_price_preview(directory, raw.trim(), stamp.as_secs(), &ticket)?;
    Ok(ticket)
}

fn stage_editor_command(directory: &Path, command: &str, stamp: u64) -> Result<(), String> {
    if command != "import-character" {
        return Err("Unsupported Build Planner command.".into());
    }
    fs::create_dir_all(directory).map_err(|_| "Could not open Lumina's Build Planner folder.")?;
    let mut staged = tempfile::NamedTempFile::new_in(directory)
        .map_err(|_| "Could not prepare the Build Planner command.")?;
    write!(staged, "{stamp} {command}")
        .map_err(|_| "Could not write the Build Planner command.")?;
    staged
        .persist(directory.join(EDITOR_COMMAND_FILE))
        .map_err(|_| "Could not deliver the Build Planner command.")?;
    Ok(())
}

#[tauri::command]
pub fn queue_pob_character_import(webview: Webview) -> Result<(), String> {
    let folder = editor_folder(&webview)?;
    let directory = folder
        .parent()
        .ok_or("The local Build Planner folder is unavailable.")?;
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|_| "The system time is unavailable.")?
        .as_secs();
    stage_editor_command(directory, "import-character", stamp)
}

enum PobHandoff {
    Swap,
    EquippedBase,
}

fn consume_pob_handoff(
    directory: &Path,
    now: u64,
    ticket: Option<&str>,
    kind: PobHandoff,
) -> Result<Option<String>, String> {
    let (file, prefix, max_bytes) = match kind {
        PobHandoff::Swap => (".lumina-swap-result", "Lumina PoB2 swap v3\n", 40000),
        PobHandoff::EquippedBase => (".lumina-equipped-base", "Lumina PoB2 base: ", 128),
    };
    let source = directory.join(file);
    if !source.is_file() {
        return Ok(None);
    }
    if let Some(expected) = ticket {
        let mut header = [0u8; 96];
        let count = match File::open(&source).and_then(|mut file| file.read(&mut header)) {
            Ok(count) => count,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
            Err(_) => return Err("Could not read the local handoff header.".into()),
        };
        let header = header[..count]
            .split(|byte| *byte == b'\n')
            .next()
            .unwrap_or_default();
        let actual = header.splitn(2, |byte| *byte == b' ').nth(1);
        if actual != Some(expected.as_bytes()) {
            return Ok(None);
        }
    }
    let scratch =
        tempfile::tempdir_in(directory).map_err(|_| "Could not prepare the local handoff.")?;
    let claimed = scratch.path().join("snapshot");
    match fs::rename(&source, &claimed) {
        Ok(()) => {}
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(_) => return Err("Could not retrieve the local handoff.".into()),
    }
    let mut envelope = String::new();
    File::open(&claimed)
        .and_then(|file| {
            file.take((max_bytes + 100) as u64)
                .read_to_string(&mut envelope)
        })
        .map_err(|_| "The local handoff could not be read.")?;
    let (stamp, payload) = envelope
        .split_once('\n')
        .ok_or("The local handoff is incomplete.")?;
    let (stamp, returned) = stamp.split_once(' ').unwrap_or((stamp, ""));
    if ticket.is_some_and(|expected| expected != returned) {
        return Ok(None);
    }
    let stamp = stamp
        .parse::<u64>()
        .map_err(|_| "The local handoff is invalid.")?;
    if now.checked_sub(stamp).is_none_or(|age| age > 120) {
        return Err("That handoff expired. Send it again from PoB2 Items.".into());
    }
    let valid_prefix = payload.starts_with(prefix)
        || (matches!(kind, PobHandoff::Swap) && payload.starts_with("Lumina PoB2 swap v4\n"));
    if payload.len() > max_bytes || !valid_prefix {
        return Err("The local handoff is invalid.".into());
    }
    Ok(Some(payload.to_owned()))
}

#[tauri::command]
pub fn take_pob_swap_result(
    webview: Webview,
    ticket: Option<String>,
) -> Result<Option<String>, String> {
    let folder = editor_folder(&webview)?;
    let directory = folder
        .parent()
        .ok_or("The local preview folder is unavailable.")?;
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|_| "The system time is unavailable.")?
        .as_secs();
    consume_pob_handoff(directory, now, ticket.as_deref(), PobHandoff::Swap)
}

#[tauri::command]
pub fn take_pob_equipped_base(webview: Webview) -> Result<Option<String>, String> {
    let folder = editor_folder(&webview)?;
    let directory = folder
        .parent()
        .ok_or("The local preview folder is unavailable.")?;
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|_| "The system time is unavailable.")?
        .as_secs();
    consume_pob_handoff(directory, now, None, PobHandoff::EquippedBase)
}

fn installed(folder: &Path) -> bool {
    folder.join(EXE).is_file()
        && folder.join("Modules/Main.lua").is_file()
        && folder.join("manifest.xml").is_file()
}

fn progress(app: &AppHandle, message: &str) {
    let _ = app.emit("pob-editor-progress", message);
}

fn copy_player_files(source: &Path, dest: &Path) -> Result<(), String> {
    use std::os::windows::fs::MetadataExt;
    let meta = fs::symlink_metadata(source).map_err(|e| e.to_string())?;
    if meta.file_attributes() & 0x400 != 0 {
        return Ok(());
    }
    if meta.is_dir() {
        fs::create_dir_all(dest).map_err(|e| e.to_string())?;
        for item in fs::read_dir(source).map_err(|e| e.to_string())? {
            let item = item.map_err(|e| e.to_string())?;
            copy_player_files(&item.path(), &dest.join(item.file_name()))?;
        }
    } else if meta.is_file() {
        fs::copy(source, dest).map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn unpack(resources: &Path, scratch: &Path, target: &Path) -> Result<(), String> {
    let archive = resources.join("portable.zip");
    let mut file = File::open(&archive).map_err(|_| "Bundled PoB2 archive is missing.")?;
    let mut digest = Sha256::new();
    std::io::copy(&mut file, &mut digest).map_err(|_| "Could not verify bundled PoB2.")?;
    if format!("{:x}", digest.finalize()) != SHA256.trim() {
        return Err("The bundled PoB2 archive failed verification.".into());
    }
    let system_root =
        std::env::var_os("SystemRoot").ok_or("Could not locate Windows’ archive tool.")?;
    let tar = PathBuf::from(system_root).join("System32").join("tar.exe");
    let contents = scratch.join("editor");
    fs::create_dir(&contents).map_err(|_| "Could not prepare the full editor folder.")?;
    let status = Command::new(tar)
        .arg("-xf")
        .arg(archive)
        .arg("-C")
        .arg(&contents)
        .creation_flags(0x0800_0000)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .map_err(|_| "Windows could not extract the PoB2 editor.")?;
    if !status.success() || !installed(&contents) {
        return Err("The portable PoB2 editor did not extract completely.".into());
    }
    for (name, path) in SHIPPED_FILES {
        fs::copy(resources.join(name), contents.join(path))
            .map_err(|_| "Could not prepare Lumina's editor theme.")?;
    }
    let parent = scratch.parent().ok_or("Missing editor parent folder.")?;
    let legacy = PREVIOUS
        .iter()
        .map(|name| parent.join(name))
        .find(|folder| folder.is_dir())
        .unwrap_or_else(|| parent.join(LEGACY));
    if legacy.join("Builds").is_dir() {
        copy_player_files(&legacy.join("Builds"), &contents.join("Builds"))?;
    }
    let legacy_settings = legacy.join("Settings.xml");
    if legacy_settings.is_file() {
        // A previous session can reference an absolute path inside the old editor; skip corrupt XML.
        if let Some(settings) = read_settings(&legacy_settings)
            .ok()
            .and_then(|raw| with_startup_mode(&raw, "<Mode mode=\"LIST\"/>").ok())
        {
            fs::write(contents.join("Settings.xml"), settings).map_err(|e| e.to_string())?;
        }
    }
    fs::rename(&contents, target).map_err(|_| "Could not install the full PoB2 editor.".into())
}

/// Only prepare files on an empty profile. Existing stores and legacy build
/// migrations stay on the explicit open path. Never start PoB from setup.
pub fn prepare_bundle(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        let Ok(folder) = editor_folder_for_app(&app) else {
            return;
        };
        let Some(parent) = folder.parent() else {
            return;
        };
        if folder.exists() || PREVIOUS.iter().any(|name| parent.join(name).exists()) {
            return;
        }
        let state = app.state::<Editor>();
        let _guard = state.1.lock().await;
        if !folder.exists() {
            // The explicit open retries any extraction failure with visible errors.
            let _ = install(&app, &folder).await;
        }
    });
}

async fn install(app: &AppHandle, folder: &Path) -> Result<(), String> {
    let parent = folder
        .parent()
        .ok_or("The full editor folder is unavailable.")?;
    fs::create_dir_all(parent)
        .map_err(|_| "Could not prepare local storage for the full editor.")?;
    if folder.exists() {
        return Err("The full editor folder exists with missing files.".into());
    }
    let staging =
        tempfile::tempdir_in(parent).map_err(|_| "Could not prepare a temporary editor folder.")?;
    let resources = app
        .path()
        .resolve("resources/pob-editor", tauri::path::BaseDirectory::Resource)
        .map_err(|_| "Could not locate the bundled PoB2 editor.")?;
    progress(app, "Preparing the bundled PoB2 editor…");
    let target = folder.to_owned();
    spawn_blocking(move || unpack(&resources, staging.path(), &target))
        .await
        .map_err(|_| "Preparing the PoB2 editor was interrupted.")?
}

fn with_startup_build(settings: &str, path: &str, title: &str) -> Result<String, String> {
    let mode = format!(
        "<Mode mode=\"BUILD\"><Arg string=\"{}\"/><Arg string=\"{}\"/></Mode>",
        escape(path),
        escape(title)
    );
    with_startup_mode(settings, &mode)
}

fn with_startup_mode(settings: &str, mode: &str) -> Result<String, String> {
    let mut reader = Reader::from_str(settings);
    let mut depth = 0;
    let mut existing = None;
    let mut start = None;
    loop {
        let before = reader.buffer_position() as usize;
        let event = reader
            .read_event()
            .map_err(|_| "The full editor settings file could not be read.")?;
        match event {
            Event::Start(node) => {
                if depth == 0 && node.name().as_ref() != b"PathOfBuilding2" {
                    return Err("The full editor settings file has an unexpected format.".into());
                }
                if depth == 1 && node.name().as_ref() == b"Mode" {
                    start = Some(before);
                }
                depth += 1;
            }
            Event::Empty(node) if depth == 1 && node.name().as_ref() == b"Mode" => {
                existing = Some(before..reader.buffer_position() as usize);
            }
            Event::End(_) => {
                depth -= 1;
                if depth == 1 {
                    if let Some(start) = start.take() {
                        existing = Some(start..reader.buffer_position() as usize);
                    }
                } else if depth == 0 {
                    let mut updated = settings.to_owned();
                    updated.replace_range(existing.unwrap_or(before..before), mode);
                    return Ok(updated);
                }
            }
            Event::Eof => return Err("The full editor settings file is incomplete.".into()),
            _ => {}
        }
    }
}

fn read_settings(settings_path: &Path) -> Result<String, String> {
    Ok(match File::open(settings_path) {
        Ok(file) => {
            let mut xml = String::new();
            file.take(MAX_SETTINGS + 1)
                .read_to_string(&mut xml)
                .map_err(|_| "Could not read the full editor settings.")?;
            if xml.len() as u64 > MAX_SETTINGS {
                return Err("The full editor settings file is too large.".into());
            }
            xml
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            "<PathOfBuilding2></PathOfBuilding2>".to_owned()
        }
        Err(_) => return Err("Could not open the full editor settings.".into()),
    })
}

fn copy_build(app: &AppHandle, editor: &Path, id: &str, name: &str) -> Result<(), String> {
    let xml = load_build(app, id)?;
    let title: String = name
        .chars()
        .filter(|ch| ch.is_alphanumeric() || matches!(ch, ' ' | '-' | '_'))
        .take(52)
        .collect();
    let title = format!(
        "{} - Lumina {}",
        if title.trim().is_empty() {
            "Build"
        } else {
            title.trim()
        },
        &id[..8]
    );
    let builds = editor.join("Builds");
    fs::create_dir_all(&builds).map_err(|_| "Could not prepare the full editor’s build folder.")?;
    let path = builds.join(format!("{title}.xml"));
    if !path.is_file() {
        let mut target = tempfile::NamedTempFile::new_in(&builds)
            .map_err(|_| "Could not prepare an editor copy.")?;
        target
            .write_all(xml.as_bytes())
            .map_err(|_| "Could not copy the build to the full editor.")?;
        target
            .persist_noclobber(&path)
            .map_err(|_| "Could not save the full editor copy.")?;
    }
    let settings_path = editor.join("Settings.xml");
    let path_str = path.to_string_lossy().replace('\\', "/");
    let settings = read_settings(&settings_path)
        .ok()
        .and_then(|raw| with_startup_build(&raw, &path_str, &title).ok());
    let settings = match settings {
        Some(updated) => updated,
        None => with_startup_build("<PathOfBuilding2></PathOfBuilding2>", &path_str, &title)?,
    };
    let mut target = tempfile::NamedTempFile::new_in(editor)
        .map_err(|_| "Could not prepare the full editor settings.")?;
    target
        .write_all(settings.as_bytes())
        .map_err(|_| "Could not update the full editor settings.")?;
    target
        .persist(settings_path)
        .map_err(|_| "Could not save the full editor settings.")?;
    Ok(())
}

#[tauri::command]
pub async fn open_pob_editor(
    webview: Webview,
    id: Option<String>,
    name: Option<String>,
) -> Result<(), String> {
    let folder = editor_folder(&webview)?;
    let app = webview.app_handle().clone();
    let state_app = app.clone();
    let state = state_app.state::<Editor>();
    let process = state.1.lock().await;
    if let Some(child) = process.as_ref() {
        if !child.inner().exited()? {
            return Ok(());
        }
    }
    if installed(&folder) && already_running(&folder.join(EXE))? {
        return Err("The bundled editor is already running.".into());
    }
    if !installed(&folder) {
        install(&app, &folder).await?;
    }
    if let Some(id) = id {
        spawn_blocking(move || copy_build(&app, &folder, &id, name.as_deref().unwrap_or_default()))
            .await
            .map_err(|_| "Preparing the editor copy was interrupted.")??;
    }
    Ok(())
}

/// SimpleGraphic may restore maximized or fullscreen geometry after its
/// initial SW_HIDE. These two engine settings are not PoB build preferences.
fn windowed_engine_settings(text: &str) -> String {
    let newline = if text.contains("\r\n") { "\r\n" } else { "\n" };
    let mut output = text
        .lines()
        .filter(|line| {
            let mut words = line.split_whitespace();
            !(words
                .next()
                .is_some_and(|word| word.eq_ignore_ascii_case("set"))
                && words.next().is_some_and(|word| {
                    word.eq_ignore_ascii_case("vid_fullscreen")
                        || word.eq_ignore_ascii_case("vid_last")
                }))
        })
        .collect::<Vec<_>>()
        .join(newline);
    if !output.is_empty() {
        output.push_str(newline);
    }
    output.push_str("set vid_fullscreen \"0\"");
    output.push_str(newline);
    output.push_str("set vid_last \"1024,700,32,32,0\"");
    output.push_str(newline);
    output
}

fn prepare_windowed_engine(folder: &Path) -> Result<(), String> {
    let cfg = folder.join("SimpleGraphic").join("SimpleGraphic.cfg");
    let text = match fs::read_to_string(&cfg) {
        Ok(text) => text,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => String::new(),
        Err(_) => return Err("Could not read the bundled editor window settings.".into()),
    };
    let safe = windowed_engine_settings(&text);
    if safe == text {
        return Ok(());
    }
    let directory = cfg
        .parent()
        .ok_or("Could not locate the editor window settings.")?;
    fs::create_dir_all(directory).map_err(|_| "Could not prepare the editor window settings.")?;
    let mut staged = tempfile::NamedTempFile::new_in(directory)
        .map_err(|_| "Could not prepare the editor window settings.")?;
    staged
        .write_all(safe.as_bytes())
        .map_err(|_| "Could not write the editor window settings.")?;
    staged
        .persist(cfg)
        .map_err(|_| "Could not save the editor window settings.")?;
    Ok(())
}

// Existing r2 profiles keep their own copy of the launch script. Only extend
// the pinned application file. Never replace a player-modified script.
// Refresh only Lumina's shipped module, never builds, settings, or an
// independently installed PoB2. Skip identical content on ordinary opens.
fn refresh_bundle_file(target: PathBuf, bundled: &Path) -> Result<(), String> {
    let expected =
        fs::read(bundled).map_err(|_| "Could not read Lumina's bundled editor module.")?;
    if fs::read(&target).as_deref().ok() == Some(expected.as_slice()) {
        return Ok(());
    }
    let directory = target
        .parent()
        .ok_or("Could not locate the editor's modules.")?;
    let mut staged = tempfile::NamedTempFile::new_in(directory).map_err(|e| e.to_string())?;
    staged.write_all(&expected).map_err(|e| e.to_string())?;
    staged.persist(target).map_err(|e| e.to_string())?;
    Ok(())
}

fn prepare_frame_signal(folder: &Path, bundled: &Path) -> Result<(), String> {
    let path = folder.join("Launch.lua");
    let original =
        fs::read_to_string(bundled).map_err(|_| "Could not read the bundled launcher.")?;
    let init = "errMsg = PCall(self.main.Init, self.main)";
    if !original.contains(init) {
        return Err("The editor launcher is incompatible with this version of Lumina.".into());
    }
    let mut hosted = original.replacen(
        init,
        &format!("{}\n{init}", include_str!("pob-textures.lua")),
        1,
    );
    hosted.push_str(include_str!("pob-ready.lua"));
    let current = fs::read_to_string(&path).map_err(|_| "Could not read the editor launcher.")?;
    let is_lumina_patched =
        current.contains("self.luminaEdition = true") && current.contains(".lumina-frame");
    if current != hosted {
        if current != original && !is_lumina_patched {
            return Err(
                "The editor launcher has changed. Could not safely add the display check.".into(),
            );
        }
        let mut staged = tempfile::NamedTempFile::new_in(folder).map_err(|e| e.to_string())?;
        staged
            .write_all(hosted.as_bytes())
            .map_err(|e| e.to_string())?;
        staged.persist(path).map_err(|e| e.to_string())?;
    }
    match fs::remove_file(folder.join(".lumina-frame")) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(_) => Err("Could not reset the editor's display check.".into()),
    }
}

fn wait_for_frame(folder: &Path, child: &HiddenProcess, expected: &[u8]) -> Result<(), String> {
    use std::time::{Duration, Instant};
    let deadline = Instant::now() + Duration::from_secs(45);
    let marker = folder.join(".lumina-frame");
    loop {
        if child.exited()? {
            return Err("Path of Building closed before drawing the editor.".into());
        }
        match fs::read(&marker).as_deref() {
            Ok(value) if value == expected => return Ok(()),
            Ok(b"error") => return Err("Path of Building could not draw the editor.".into()),
            _ => {}
        }
        if Instant::now() >= deadline {
            return Err(
                "Path of Building has not drawn the editor yet. Retry to reconnect.".into(),
            );
        }
        std::thread::sleep(Duration::from_millis(16));
    }
}

/// Starts or resumes Lumina's own PoB2 process. The process and its open build
/// remain intact when the editor surface is hidden or detached.
#[tauri::command]
pub async fn open_pob_editor_host(
    webview: Webview,
    bounds: Option<HostBounds>,
) -> Result<(), String> {
    let folder = editor_folder(&webview)?;
    let size = bounds.ok_or("Open Build Planner to display the editor.")?;
    let host_window: Window = webview.window();
    let app = webview.app_handle().clone();
    let parent = host_window
        .hwnd()
        .map_err(|_| "Could not locate Lumina's window.")?
        .0 as isize;
    let state = app.state::<Editor>();
    let mut editor = state.1.lock().await;
    let resume = {
        let mut host = state
            .0
            .lock()
            .map_err(|_| "Could not access the editor host.")?;
        if let Some(current) = host.as_ref().filter(|host| host.alive()) {
            Some(*current)
        } else {
            if let Some(stale) = host.take() {
                let _ = stale.place(None);
            }
            None
        }
    };
    if let Some(current) = resume {
        let marker_path = folder.join(".lumina-frame");
        if fs::read(&marker_path).as_deref().ok() != Some(b"ready") {
            let child = match editor.take().ok_or("Editor process unavailable.")? {
                EditorProcess::Active(child) => child,
                EditorProcess::Closing(child) => {
                    *editor = Some(EditorProcess::Closing(child));
                    return Err("Path of Building 2 is still closing from the previous attempt. Wait a moment and click Retry.".into());
                }
            };
            let work_folder = folder.clone();
            let (child, result) = spawn_blocking(move || {
                let res = current
                    .stage(size)
                    .and_then(|()| wait_for_frame(&work_folder, &child, b"ready"));
                (child, res)
            })
            .await
            .map_err(|_| "Resuming the bundled PoB2 editor was interrupted.")?;
            if result.is_err() {
                let _ = current.request_close();
                if let Ok(mut active) = state.0.lock() {
                    if active.as_ref().is_some_and(|h| *h == current) {
                        let _ = current.place(None);
                        *active = None;
                    }
                }
                let _ = fs::remove_file(&marker_path);
                let exited = spawn_blocking({
                    let pid = child.id();
                    move || {
                        let deadline =
                            std::time::Instant::now() + std::time::Duration::from_secs(2);
                        while std::time::Instant::now() < deadline {
                            if child.exited().unwrap_or(false) {
                                return (child, true);
                            }
                            std::thread::sleep(std::time::Duration::from_millis(50));
                        }
                        crate::pob_host::close_startup_window(pid);
                        let done = child.exited().unwrap_or(false);
                        (child, done)
                    }
                })
                .await
                .ok();
                if let Some((child, false)) = exited {
                    *editor = Some(EditorProcess::Closing(child));
                } else {
                    *editor = None;
                }
            } else {
                *editor = Some(EditorProcess::Active(child));
            }
            return result;
        }
        return Ok(());
    }
    if !installed(&folder) {
        install(&app, &folder).await?;
    }
    // A standalone process is never eligible for reparenting. We track only
    // the process started by this host and can reuse it after a delayed startup.
    let bundled = app
        .path()
        .resolve(
            "resources/pob-editor/Launch.lua",
            tauri::path::BaseDirectory::Resource,
        )
        .map_err(|_| "Could not locate the bundled launcher.")?;
    let previous = match editor.take() {
        Some(child) => {
            let is_closing = matches!(child, EditorProcess::Closing(_));
            let exited = child.inner().exited()?;
            let (kept, wait_closing) = decide_previous_process(Some(child), is_closing, exited);
            if wait_closing {
                *editor = kept;
                return Err("Path of Building 2 is still closing from the previous attempt. Wait a moment and click Retry.".into());
            }
            kept.map(|entry| match entry {
                EditorProcess::Active(p) | EditorProcess::Closing(p) => p,
            })
        }
        None => None,
    };
    let worker_app = app.clone();
    let cleanup_folder = folder.clone();
    let (child, result) = spawn_blocking(move || {
        let mut child = match previous {
            Some(child) if !child.exited()? => child,
            _ => {
                if crate::quit_pending() {
                    return Err("Lumina is closing.".into());
                }
                let executable = folder.join(EXE);
                if already_running(&executable)? {
                    return Err("An earlier copy of the bundled PoB2 editor is already open. Save and close that copy, then retry here.".into());
                }
                prepare_windowed_engine(&folder)?;
                prepare_frame_signal(&folder, &bundled)?;
                for &(file, rel_path) in SHIPPED_FILES {
                    // Launch.lua is extended by prepare_frame_signal above.
                    if file == "Launch.lua" {
                        continue;
                    }
                    refresh_bundle_file(folder.join(rel_path), &bundled.with_file_name(file))?;
                }
                HiddenProcess::spawn(&executable, &folder)?
            }
        };
        let result = wait_for_window(child.id(), || child.exited())
            .and_then(|hwnd| {
                wait_for_frame(&folder, &child, b"loaded")?;
                Hosted::attach(hwnd, parent, child.id(), None)
            })
            .and_then(|host| {
                let state = worker_app.state::<Editor>();
                let mut active = state
                    .0
                    .lock()
                    .map_err(|_| "Could not access the editor host.")?;
                *active = Some(host);
                drop(active);
                child.complete_startup();
                host.stage(size)?;
                fs::write(folder.join(".lumina-frame"), b"docked").map_err(|e| e.to_string())?;
                wait_for_frame(&folder, &child, b"ready")
            });
        Ok::<_, String>((child, result))
    })
    .await
    .map_err(|_| "Opening the bundled PoB2 editor was interrupted.")??;
    if result.is_err() {
        let stale_host = state.0.lock().ok().and_then(|mut active| active.take());
        if let Some(stale) = stale_host {
            let _ = stale.request_close();
            let _ = stale.place(None);
        }
        let _ = fs::remove_file(cleanup_folder.join(".lumina-frame"));
        let exited = spawn_blocking({
            let pid = child.id();
            move || {
                crate::pob_host::close_startup_window(pid);
                let deadline = std::time::Instant::now() + std::time::Duration::from_secs(2);
                while std::time::Instant::now() < deadline {
                    if child.exited().unwrap_or(false) {
                        return (child, true);
                    }
                    std::thread::sleep(std::time::Duration::from_millis(50));
                }
                let done = child.exited().unwrap_or(false);
                (child, done)
            }
        })
        .await
        .ok();
        if let Some((child, false)) = exited {
            *editor = Some(EditorProcess::Closing(child));
        } else {
            *editor = None;
        }
    } else {
        *editor = Some(EditorProcess::Active(child));
    }
    result
}

#[tauri::command]
pub async fn update_pob_editor_host(
    webview: Webview,
    bounds: Option<HostBounds>,
) -> Result<(), String> {
    editor_folder(&webview)?;
    let state = webview.app_handle().state::<Editor>();
    let generation = state.2.clone();
    let my_gen = generation.fetch_add(1, std::sync::atomic::Ordering::AcqRel) + 1;
    let active_host = {
        let mut slot = state
            .0
            .lock()
            .map_err(|_| "Could not access the editor host.")?;
        if let Some(host) = slot.as_ref() {
            if host.alive() {
                Some(*host)
            } else {
                let _ = host.place(None);
                *slot = None;
                return Err("The bundled PoB2 editor closed. Retry to start it again.".into());
            }
        } else {
            None
        }
    };
    if let Some(host) = active_host {
        return spawn_blocking(move || {
            host.place(bounds)?;
            if bounds.is_some() {
                host.verify_display_while(|| {
                    generation.load(std::sync::atomic::Ordering::Acquire) == my_gen
                })
            } else {
                Ok(())
            }
        })
        .await
        .map_err(|_| "Updating the bundled PoB2 editor was interrupted.")?;
    }
    if bounds.is_some() {
        return Err("The editor is disconnected. Retry to reconnect.".into());
    }
    Ok(())
}

fn release_pob_editor_host(app: &tauri::AppHandle) -> Result<bool, String> {
    let state = app.state::<Editor>();
    let slot = state
        .0
        .lock()
        .map_err(|_| "Could not access the editor host.")?;
    if let Some(host) = slot.as_ref().filter(|host| host.alive()) {
        host.request_close()?;
        return Ok(true);
    }
    Ok(false)
}

#[tauri::command]
pub async fn close_pob_editor_host(webview: Webview) -> Result<bool, String> {
    editor_folder(&webview)?;
    close_owned_editor(webview.app_handle().clone()).await
}

pub async fn close_owned_editor(app: tauri::AppHandle) -> Result<bool, String> {
    let state = app.state::<Editor>();
    // Wait for any in-flight start to finish so quitting doesn't leave a
    // newly launched editor behind, and don't hold a UI-thread mutex while it starts.
    let process = state.1.lock().await;
    let Some(entry) = process.as_ref() else {
        return Ok(true);
    };
    let child = entry.inner();
    if child.exited()? {
        return Ok(true);
    }
    let worker = app.clone();
    let pid = child.id();
    let exit = child.exit_handle()?;
    spawn_blocking(move || {
        if !release_pob_editor_host(&worker)? {
            // A failed first frame can leave only the guarded window.
            crate::pob_host::close_startup_window(pid);
        }
        // A destroyed HWND can precede process exit. A pending save prompt
        // keeps the app alive, and immediate relaunch waits for a clean exit.
        crate::pob_host::wait_for_exit(exit, 1000)
    })
    .await
    .map_err(|_| "Closing the bundled editor was interrupted.")?
}

pub async fn wait_for_owned_editor(app: tauri::AppHandle) -> Result<bool, String> {
    let state = app.state::<Editor>();
    let process = state.1.lock().await;
    let Some(entry) = process.as_ref() else {
        return Ok(true);
    };
    let exit = entry.inner().exit_handle()?;
    drop(process);
    spawn_blocking(move || crate::pob_host::wait_for_exit(exit, 60000))
        .await
        .map_err(|_| "Waiting for the bundled editor was interrupted.")?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn closing_editor_process_is_not_reused_until_exited() {
        let (kept, wait_closing) = decide_previous_process(Some("pid"), true, false);
        assert_eq!(kept, Some("pid"));
        assert!(wait_closing);

        let (kept, wait_closing) = decide_previous_process(Some("pid"), true, true);
        assert_eq!(kept, None);
        assert!(!wait_closing);

        let (kept, wait_closing) = decide_previous_process(Some("pid"), false, false);
        assert_eq!(kept, Some("pid"));
        assert!(!wait_closing);
    }

    #[test]
    fn hosted_launcher_is_idempotent_and_resets_readiness() {
        let temp = tempfile::tempdir().unwrap();
        let folder = temp.path();
        let source = folder.join("bundle.lua");
        let launcher = folder.join("Launch.lua");
        let signal = folder.join(".lumina-frame");
        let settings = folder.join("Settings.xml");
        fs::write(&source, "errMsg = PCall(self.main.Init, self.main)").unwrap();
        fs::copy(&source, &launcher).unwrap();
        fs::write(&settings, "keep me").unwrap();
        prepare_frame_signal(folder, &source).unwrap();
        let first = fs::read(&launcher).unwrap();
        assert!(first.ends_with(include_bytes!("pob-ready.lua")));
        fs::write(&signal, "ready").unwrap();
        prepare_frame_signal(folder, &source).unwrap();
        assert!(!signal.exists());
        assert_eq!(fs::read(&launcher).unwrap(), first);
        assert_eq!(fs::read_to_string(settings).unwrap(), "keep me");
        fs::write(&launcher, "custom launcher").unwrap();
        assert!(prepare_frame_signal(folder, &source).is_err());
        assert_eq!(fs::read_to_string(&launcher).unwrap(), "custom launcher");
        // Earlier Lumina-patched Launch.lua should upgrade cleanly.
        let older_lumina = "self.luminaEdition = true\n-- .lumina-frame older patch\nerrMsg = PCall(self.main.Init, self.main)";
        fs::write(&launcher, older_lumina).unwrap();
        prepare_frame_signal(folder, &source).unwrap();
        assert_eq!(fs::read(&launcher).unwrap(), first);
    }

    #[test]
    fn windowed_engine_settings_creates_missing_directory() {
        let temp = tempfile::tempdir().unwrap();
        let folder = temp.path();
        assert!(!folder.join("SimpleGraphic").exists());
        prepare_windowed_engine(folder).unwrap();
        let text =
            fs::read_to_string(folder.join("SimpleGraphic").join("SimpleGraphic.cfg")).unwrap();
        assert!(text.contains("set vid_fullscreen \"0\""));
        assert!(text.contains("set vid_last \"1024,700,32,32,0\""));
    }

    // The interactive native smoke test uses its own editor profile and a
    // disposable Win32 parent. We never discover or operate on external editors.
    fn exercise_native_host(folder: &Path) {
        use std::{mem::zeroed, ptr::null_mut, sync::mpsc::sync_channel, thread, time::Duration};
        use windows_sys::Win32::UI::WindowsAndMessaging::*;
        let (window_sender, window_receiver) = sync_channel(1);
        let message_thread = thread::spawn(move || unsafe {
            let class = "STATIC\0".encode_utf16().collect::<Vec<_>>();
            let window = CreateWindowExW(
                0,
                class.as_ptr(),
                class.as_ptr(),
                WS_POPUP | WS_VISIBLE,
                -12000,
                -12000,
                900,
                700,
                null_mut(),
                null_mut(),
                null_mut(),
                null_mut(),
            );
            window_sender.send(window as isize).unwrap();
            assert!(!window.is_null());
            let mut message = zeroed();
            while GetMessageW(&mut message, null_mut(), 0, 0) > 0 {
                if message.message == WM_APP {
                    DestroyWindow(window);
                    break;
                }
                TranslateMessage(&message);
                DispatchMessageW(&message);
            }
        });
        let parent = window_receiver
            .recv_timeout(Duration::from_secs(5))
            .unwrap();
        let config = folder.join("SimpleGraphic/SimpleGraphic.cfg");
        fs::write(&config, "set vid_mode \"8\"\nset vid_fullscreen \"1\"\nset vid_last \"2560,1346,0,29,1\"\nset con_fontSize \"14\"\n").unwrap();
        let existing_settings = fs::read(folder.join("Settings.xml")).unwrap();
        prepare_windowed_engine(folder).unwrap();
        assert_eq!(
            fs::read(folder.join("Settings.xml")).unwrap(),
            existing_settings
        );
        assert!(fs::read_to_string(&config)
            .unwrap()
            .contains("set con_fontSize \"14\""));
        let executable = folder.join(EXE);
        assert!(!already_running(&executable).unwrap());
        // Match the production handshake: attach hidden, stage at the final
        // size, wait for stable drawn frames, then verify visible and responsive.
        let source = folder.join("Launch.lua");
        let canonical = folder.join(".lumina-smoke-launch.lua");
        fs::copy(&source, &canonical).unwrap();
        prepare_frame_signal(folder, &canonical).unwrap();
        let started = std::time::Instant::now();
        let mut child = HiddenProcess::spawn(&executable, folder).unwrap();
        assert!(already_running(&executable).unwrap());
        // Poll for the real HWND and validate that a native window started with
        // SW_HIDE is not visible before reparenting it into our own test host.
        let hwnd = wait_for_window(child.id(), || child.exited()).unwrap();
        assert!(crate::pob_host::is_render_window(hwnd));
        unsafe {
            assert_eq!(
                GetWindowLongPtrW(hwnd as _, GWL_STYLE) & WS_VISIBLE as isize,
                0
            );
        }
        wait_for_frame(folder, &child, b"loaded").unwrap();
        let hosted = Hosted::attach(hwnd, parent, child.id(), None).unwrap();
        unsafe {
            assert_eq!(GetParent(hwnd as _), parent as _);
        }
        child.complete_startup();
        let bounds = HostBounds {
            x: 12,
            y: 15,
            width: 800,
            height: 620,
        };
        hosted.stage(bounds).unwrap();
        fs::write(folder.join(".lumina-frame"), b"docked").unwrap();
        wait_for_frame(folder, &child, b"ready").unwrap();
        let staged_at = started.elapsed();
        hosted.place(Some(bounds)).unwrap();
        hosted.verify_display().unwrap();
        eprintln!(
            "Disposable PoB2 host: rendered at {staged_at:?}, responsive at {:?}",
            started.elapsed()
        );
        hosted.place(None).unwrap();
        hosted
            .place(Some(HostBounds {
                x: 20,
                y: 30,
                width: 750,
                height: 550,
            }))
            .unwrap();
        let deadline = std::time::Instant::now() + Duration::from_secs(5);
        loop {
            let mut rectangle = unsafe { zeroed() };
            unsafe {
                GetClientRect(hwnd as _, &mut rectangle);
            }
            if rectangle.right == 750 && rectangle.bottom == 550 {
                break;
            }
            assert!(
                std::time::Instant::now() < deadline,
                "native editor did not resize: {}x{}",
                rectangle.right,
                rectangle.bottom
            );
            thread::sleep(Duration::from_millis(30));
        }
        assert!(!child.exited().unwrap(), "parking quit PoB2");
        hosted.request_close().unwrap();
        let deadline = std::time::Instant::now() + Duration::from_secs(2);
        while hosted.alive() && std::time::Instant::now() < deadline {
            thread::sleep(Duration::from_millis(30));
        }
        // This synthetic STATIC parent has no real app focus or close UI.
        // Production checks orderly shutdown in a full Lumina application
        // fixture. Here we confirm no standalone fallback was shown, then
        // dispose of the temporary profile's own process if still alive.
        if hosted.alive() {
            unsafe {
                assert_eq!(GetParent(hwnd as _), parent as _);
            }
        }
        child.dispose_test_process();
        unsafe {
            assert_ne!(PostMessageW(parent as _, WM_APP, 0, 0), 0);
        }
        message_thread.join().unwrap();
    }

    #[test]
    #[ignore = "opens the real portable editor in a disposable profile"]
    fn bundled_editor_smoke() {
        let temp = tempfile::tempdir().unwrap();
        let legacy = temp.path().join("pob2-lumina-0.24.0-r1");
        let builds = legacy.join("Builds");
        fs::create_dir_all(&builds).unwrap();
        let target = temp.path().join(STORE);
        let fixture = "Lumina QA.xml";
        fs::write(
            builds.join(fixture),
            include_bytes!("../../tests/fixtures/pob-ranger.xml"),
        )
        .unwrap();
        let settings = with_startup_build(
            "<PathOfBuilding2></PathOfBuilding2>",
            &target
                .join("Builds")
                .join(fixture)
                .to_string_lossy()
                .replace('\\', "/"),
            "Lumina QA",
        )
        .unwrap();
        fs::write(legacy.join("Settings.xml"), &settings).unwrap();
        let scratch = tempfile::tempdir_in(temp.path()).unwrap();
        let resources = std::env::var_os("LUMINA_EDITOR_TEST_RESOURCES")
            .map(PathBuf::from)
            .unwrap_or_else(|| Path::new(env!("CARGO_MANIFEST_DIR")).join("resources/pob-editor"));
        unpack(&resources, scratch.path(), &target).unwrap();
        assert!(read_settings(&target.join("Settings.xml"))
            .unwrap()
            .contains("mode=\"LIST\""));
        fs::write(target.join("Settings.xml"), settings).unwrap();
        let mut entry = fs::OpenOptions::new()
            .append(true)
            .open(target.join("Launch.lua"))
            .unwrap();
        writeln!(
            entry,
            "\n{}",
            include_str!("../../scripts/smoke-pob-editor.lua")
        )
        .unwrap();
        drop(entry);
        let mut child = Command::new(target.join(EXE))
            .current_dir(&target)
            .spawn()
            .unwrap();
        let result = target.join("lumina-smoke.txt");
        let limit = std::time::Instant::now() + std::time::Duration::from_secs(45);
        while !result.is_file()
            && std::time::Instant::now() < limit
            && child.try_wait().unwrap().is_none()
        {
            std::thread::sleep(std::time::Duration::from_millis(200));
        }
        if std::env::var_os("LUMINA_EDITOR_PREVIEW").is_some() {
            std::thread::sleep(std::time::Duration::from_secs(12));
        }
        let _ = child.kill();
        let _ = child.wait();
        assert_eq!(
            fs::read(target.join("Builds").join(fixture)).unwrap(),
            include_bytes!("../../tests/fixtures/pob-ranger.xml"),
            "read-only editor preview rewrote the fixture build"
        );
        assert_eq!(
            fs::read_to_string(result).unwrap_or_else(|_| "Editor did not render a frame".into()),
            "PASS"
        );
        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_secs();
        assert!(
            consume_pob_handoff(temp.path(), now, Some("old-preview"), PobHandoff::Swap)
                .unwrap()
                .is_none()
        );
        let sent = consume_pob_handoff(temp.path(), now, Some("123-456"), PobHandoff::Swap)
            .unwrap()
            .unwrap();
        assert!(sent.contains("\nRing 2\t"));
        let base = consume_pob_handoff(temp.path(), now, None, PobHandoff::EquippedBase).unwrap();
        assert_eq!(base.as_deref(), Some("Lumina PoB2 base: Sapphire Ring"));
        assert!(
            consume_pob_handoff(temp.path(), now, None, PobHandoff::EquippedBase)
                .unwrap()
                .is_none()
        );
        assert!(
            consume_pob_handoff(temp.path(), now, None, PobHandoff::Swap)
                .unwrap()
                .is_none()
        );
        if std::env::var_os("LUMINA_EDITOR_HOST_SMOKE").is_some() {
            // The renderer exercise above deliberately enters several panels
            // and edit modes. Verify normal exit on an unmodified Lua session.
            fs::copy(resources.join("Launch.lua"), target.join("Launch.lua")).unwrap();
            fs::write(
                target.join("Settings.xml"),
                "<PathOfBuilding2></PathOfBuilding2>",
            )
            .unwrap();
            exercise_native_host(&target);
        }
    }

    #[test]
    fn engine_window_settings_preserve_other_lines() {
        let old = "set vid_mode \"8\"\r\nset VID_FULLSCREEN \"1\"\r\nset vid_last \"2560,1346,0,29,1\"\r\nset con_fontSize \"14\"\r\n";
        let new = windowed_engine_settings(old);
        assert_eq!(new, "set vid_mode \"8\"\r\nset con_fontSize \"14\"\r\nset vid_fullscreen \"0\"\r\nset vid_last \"1024,700,32,32,0\"\r\n");
        assert_eq!(windowed_engine_settings(&new), new);
    }

    #[test]
    fn startup_build_keeps_the_editors_other_settings() {
        let input = r#"<PathOfBuilding2><Mode mode="LIST"><Arg boolean="false"/></Mode><Misc buildSortMode="NAME"/></PathOfBuilding2>"#;
        let result = with_startup_build(input, "C:/Builds/A&B.xml", "A&B").unwrap();
        assert_eq!(
            result,
            r#"<PathOfBuilding2><Mode mode="BUILD"><Arg string="C:/Builds/A&amp;B.xml"/><Arg string="A&amp;B"/></Mode><Misc buildSortMode="NAME"/></PathOfBuilding2>"#
        );
        assert!(with_startup_build(
            "<PathOfBuilding2></PathOfBuilding2>",
            "C:/build.xml",
            "Build"
        )
        .unwrap()
        .contains("<Mode mode=\"BUILD\">"));
        assert!(with_startup_build("<Other></Other>", "x", "y").is_err());
    }

    #[test]
    fn stage_editor_command_writes_valid_command_and_rejects_unknown() {
        let temp = tempfile::tempdir().unwrap();
        assert!(stage_editor_command(temp.path(), "unknown", 100).is_err());
        assert!(!temp.path().join(EDITOR_COMMAND_FILE).exists());
        stage_editor_command(temp.path(), "import-character", 12345).unwrap();
        assert_eq!(
            fs::read_to_string(temp.path().join(EDITOR_COMMAND_FILE)).unwrap(),
            "12345 import-character"
        );
    }

    #[test]
    fn shipped_files_cover_patched_tabs_and_refresh_preserves_player_files() {
        for required in [
            "NotesTab.lua",
            "DropDownControl.lua",
            "TreeTab.lua",
            "ImportTab.lua",
            "ItemsTab.lua",
            "PoEAPI.lua",
            "LaunchServer.lua",
        ] {
            assert!(
                SHIPPED_FILES.iter().any(|(name, _)| *name == required),
                "SHIPPED_FILES missing {required}"
            );
        }
        let temp = tempfile::tempdir().unwrap();
        let bundled = temp.path().join("bundled.lua");
        let target = temp.path().join("Classes/NotesTab.lua");
        let settings = temp.path().join("Settings.xml");
        fs::create_dir_all(target.parent().unwrap()).unwrap();
        fs::write(&bundled, "-- refreshed notes").unwrap();
        fs::write(&target, "-- stale notes").unwrap();
        fs::write(&settings, "<PathOfBuilding2/>").unwrap();
        refresh_bundle_file(target.clone(), &bundled).unwrap();
        assert_eq!(fs::read_to_string(&target).unwrap(), "-- refreshed notes");
        assert_eq!(fs::read_to_string(&settings).unwrap(), "<PathOfBuilding2/>");
    }
}
