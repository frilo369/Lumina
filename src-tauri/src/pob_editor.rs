use crate::pob::load_build;
use quick_xml::{escape::escape, events::Event, Reader};
use sha2::{Digest, Sha256};
use std::{
    fs::{self, File},
    io::{Read, Write},
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    time::Duration,
};
use tauri::{
    async_runtime::{spawn_blocking, Mutex},
    Emitter, Manager, WebviewWindow,
};

const RELEASE: &str = "https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/releases/download/v0.23.1/PathOfBuildingCommunity-PoE2-Portable.zip";
const SIZE: u64 = 382_640_331;
const SHA256: &str = "7e190d3b66191b09416a9cd4d12394d37df374d6d6e59ab4f2366f3d9e81baf7";
const EXE: &str = "Path of Building-PoE2.exe";
const STORE: &str = "pob2-full-editor-0.23.1";
const MAX_SETTINGS: u64 = 32 * 1024 * 1024;

#[derive(Default)]
pub struct Editor(Mutex<Option<Child>>);

fn editor_folder(window: &WebviewWindow) -> Result<PathBuf, String> {
    if window.label() != "main" {
        return Err("Open the full PoB2 editor from Build Planner.".into());
    }
    window
        .path()
        .app_local_data_dir()
        .map(|folder| folder.join(STORE))
        .map_err(|_| "Lumina’s local editor folder is unavailable.".into())
}

fn installed(folder: &Path) -> bool {
    folder.join(EXE).is_file()
        && folder.join("Modules/Main.lua").is_file()
        && folder.join("manifest.xml").is_file()
}

fn progress(window: &WebviewWindow, message: &str) {
    let _ = window.emit("pob-editor-progress", message);
}

async fn download(window: &WebviewWindow, archive: &Path) -> Result<(), String> {
    let client = reqwest::Client::builder()
        .user_agent(concat!(
            "Lumina/",
            env!("CARGO_PKG_VERSION"),
            " (https://github.com/frilo369)"
        ))
        .redirect(reqwest::redirect::Policy::custom(|attempt| {
            if attempt.previous().len() <= 2
                && attempt.url().scheme() == "https"
                && matches!(
                    attempt.url().host_str(),
                    Some("release-assets.githubusercontent.com" | "objects.githubusercontent.com")
                )
            {
                attempt.follow()
            } else {
                attempt.stop()
            }
        }))
        .connect_timeout(Duration::from_secs(12))
        .timeout(Duration::from_secs(300))
        .build()
        .map_err(|_| "The PoB2 download connection is unavailable.")?;
    let mut response = client
        .get(RELEASE)
        .send()
        .await
        .and_then(reqwest::Response::error_for_status)
        .map_err(|_| "Could not download the official PoB2 editor.")?;
    if !response.status().is_success()
        || response.content_length().is_some_and(|bytes| bytes != SIZE)
    {
        return Err("GitHub did not return the expected PoB2 release archive.".into());
    }
    let mut file = File::create(archive).map_err(|_| "Could not prepare the PoB2 download.")?;
    let mut hash = Sha256::new();
    let mut bytes = 0_u64;
    let mut reported = 0;
    progress(window, "Downloading the full PoB2 editor…");
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|_| "The PoB2 download was interrupted.")?
    {
        bytes += chunk.len() as u64;
        if bytes > SIZE {
            return Err("The PoB2 archive exceeded its published size.".into());
        }
        hash.update(&chunk);
        file.write_all(&chunk)
            .map_err(|_| "Could not write the PoB2 download.")?;
        let percent = bytes * 100 / SIZE;
        if percent >= reported + 5 {
            reported = percent;
            progress(
                window,
                &format!("Downloading the full PoB2 editor… {percent}%"),
            );
        }
    }
    if bytes != SIZE || format!("{:x}", hash.finalize()) != SHA256 {
        return Err("The downloaded PoB2 archive failed its release checksum.".into());
    }
    Ok(())
}

fn unpack(archive: &Path, scratch: &Path, target: &Path) -> Result<(), String> {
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
    let archive = staging.path().join("pob2.zip");
    download(window, &archive).await?;
    progress(window, "Preparing the verified PoB2 editor…");
    let target = folder.to_owned();
    spawn_blocking(move || unpack(&archive, staging.path(), &target))
        .await
        .map_err(|_| "Preparing the PoB2 editor was interrupted.")?
}

fn with_startup_build(settings: &str, path: &str, title: &str) -> Result<String, String> {
    let mode = format!(
        "<Mode mode=\"BUILD\"><Arg string=\"{}\"/><Arg string=\"{}\"/></Mode>",
        escape(path),
        escape(title)
    );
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
                    updated.replace_range(existing.unwrap_or(before..before), &mode);
                    return Ok(updated);
                }
            }
            Event::Eof => return Err("The full editor settings file is incomplete.".into()),
            _ => {}
        }
    }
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
    let settings = match File::open(&settings_path) {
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
    };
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
pub fn pob_editor_ready(window: WebviewWindow) -> Result<bool, String> {
    editor_folder(&window).map(|folder| installed(&folder))
}

#[tauri::command]
pub async fn open_pob_editor(
    window: WebviewWindow,
    id: Option<String>,
    name: Option<String>,
    allow_install: bool,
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
        if !allow_install {
            return Err("Download the full editor from Build Planner first.".into());
        }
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
