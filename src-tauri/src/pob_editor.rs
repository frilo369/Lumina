use crate::pob::load_build;
use quick_xml::{escape::escape, events::Event, Reader};
use sha2::{Digest, Sha256};
use std::{
    fs::{self, File},
    io::{Read, Write},
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
};
use tauri::{
    async_runtime::{spawn_blocking, Mutex},
    Emitter, Manager, WebviewWindow,
};

const SHA256: &str = "21cc9027d50ecdbca77bf6ff317aa9fc00f4f31ad49de81c39fb970ad207857a";
const EXE: &str = "Path of Building-PoE2.exe";
const LEGACY: &str = "pob2-full-editor-0.23.1";
const PREVIOUS: &[&str] = &[
    "pob2-lumina-0.23.1-r3",
    "pob2-lumina-0.23.1-r2",
    "pob2-lumina-0.23.1-r1",
    LEGACY,
];
const STORE: &str = "pob2-lumina-0.24.0-r1";
const MAX_SETTINGS: u64 = 32 * 1024 * 1024;

#[derive(Default)]
pub struct Editor(Mutex<Option<Child>>);

fn editor_folder(window: &WebviewWindow) -> Result<PathBuf, String> {
    if window.label() != "main" {
        return Err("Open the full PoB2 editor from Build Planner.".into());
    }
    crate::data_dir(window)
        .map(|folder| folder.join(STORE))
        .map_err(|_| "Lumina’s local editor folder is unavailable.".into())
}

pub(crate) fn builds_dir(window: &WebviewWindow) -> Result<PathBuf, String> {
    editor_folder(window).map(|folder| folder.join("Builds"))
}

fn installed(folder: &Path) -> bool {
    folder.join(EXE).is_file()
        && folder.join("Modules/Main.lua").is_file()
        && folder.join("manifest.xml").is_file()
}

fn progress(window: &WebviewWindow, message: &str) {
    let _ = window.emit("pob-editor-progress", message);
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
    if format!("{:x}", digest.finalize()) != SHA256 {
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
    for (name, path) in [
        ("Launch.lua", "Launch.lua"),
        ("Main.lua", "Modules/Main.lua"),
        ("Build.lua", "Modules/Build.lua"),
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
        ("ItemsTab.lua", "Classes/ItemsTab.lua"),
        ("PassiveTreeView.lua", "Classes/PassiveTreeView.lua"),
        ("TreeTab.lua", "Classes/TreeTab.lua"),
        ("Citadel.jpg", "Assets/LuminaCitadel.jpg"),
        ("Stone.jpg", "Assets/LuminaStone.jpg"),
        ("Planner.jpg", "Assets/LuminaPlanner.jpg"),
    ] {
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
    if legacy.join("Settings.xml").is_file() {
        let settings = read_settings(&legacy.join("Settings.xml"))?;
        // A previous session can reference an absolute path inside the old editor.
        let settings = with_startup_mode(&settings, "<Mode mode=\"LIST\"/>")?;
        fs::write(contents.join("Settings.xml"), settings).map_err(|e| e.to_string())?;
    }
    fs::rename(&contents, target).map_err(|_| "Could not install the full PoB2 editor.".into())
}

async fn install(window: &WebviewWindow, folder: &Path) -> Result<(), String> {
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
    let resources = window
        .path()
        .resolve("resources/pob-editor", tauri::path::BaseDirectory::Resource)
        .map_err(|_| "Could not locate the bundled PoB2 editor.")?;
    progress(window, "Preparing the bundled PoB2 editor…");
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

fn copy_build(window: &WebviewWindow, editor: &Path, id: &str, name: &str) -> Result<(), String> {
    let xml = load_build(window, id)?;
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
    let settings = read_settings(&settings_path)?;
    let settings = with_startup_build(
        &settings,
        &path.to_string_lossy().replace('\\', "/"),
        &title,
    )?;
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
    window: WebviewWindow,
    id: Option<String>,
    name: Option<String>,
) -> Result<(), String> {
    let folder = editor_folder(&window)?;
    let state = window.state::<Editor>();
    let mut editor = state
        .0
        .try_lock()
        .map_err(|_| "The full editor is already starting.")?;
    if let Some(child) = editor.as_mut() {
        if child
            .try_wait()
            .map_err(|_| "Could not check the running PoB2 editor.")?
            .is_none()
        {
            return Err(
                "The full PoB2 editor is already open. Close it before opening another copy."
                    .into(),
            );
        }
    }
    if !installed(&folder) {
        install(&window, &folder).await?;
    }
    let render_window = window.clone();
    *editor = Some(
        spawn_blocking(move || {
            if let Some(id) = id {
                copy_build(
                    &render_window,
                    &folder,
                    &id,
                    name.as_deref().unwrap_or_default(),
                )?;
            }
            Command::new(folder.join(EXE))
                .current_dir(&folder)
                .spawn()
                .map_err(|_| "Windows could not open the full PoB2 editor.".to_owned())
        })
        .await
        .map_err(|_| "Opening the full editor was interrupted.")??,
    );
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[ignore = "opens the real portable editor in a disposable profile"]
    fn bundled_editor_smoke() {
        let temp = tempfile::tempdir().unwrap();
        let legacy = temp.path().join(PREVIOUS[0]);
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
            fs::read_to_string(result).unwrap_or_else(|_| "Editor did not render a frame".into()),
            "PASS"
        );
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
}
