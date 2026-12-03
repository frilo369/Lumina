use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
};
use tauri::{Manager, WebviewWindow};

// Imports are capped at 2 MB in the dashboard. Generated overrides add at most a few kilobytes.
const MAX_FILTER_BYTES: usize = 3 * 1024 * 1024;

fn valid_name(name: &str) -> bool {
    let Some(stem) = name
        .strip_prefix("Lumina-")
        .and_then(|rest| rest.strip_suffix(".filter"))
    else {
        return false;
    };
    (1..=40).contains(&stem.len())
        && stem
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-')
}

/// Writes a Lumina-named filter into an existing folder and never touches other filter files.
fn write_filter(folder: &Path, name: &str, content: &str) -> Result<PathBuf, String> {
    if !valid_name(name) {
        return Err("Lumina saves only its own Lumina-*.filter files.".into());
    }
    if content.is_empty() || content.len() > MAX_FILTER_BYTES || content.contains('\0') {
        return Err("This filter is empty or too large to save.".into());
    }
    if !fs::metadata(folder).is_ok_and(|meta| meta.is_dir()) {
        return Err(
            "The Path of Exile 2 folder was not found in Documents → My Games. Start PoE2 once or use Export .filter."
                .into(),
        );
    }
    let path = folder.join(name);
    let mut temp = tempfile::NamedTempFile::new_in(folder)
        .map_err(|_| "Could not prepare the filter for saving.")?;
    temp.write_all(content.as_bytes())
        .map_err(|_| "Could not save the filter.")?;
    temp.persist(&path).map_err(|_| {
        "Could not save the filter. Close any editor that has it open and try again."
    })?;
    Ok(path)
}

#[tauri::command]
pub async fn save_loot_filter(
    window: WebviewWindow,
    name: String,
    content: String,
) -> Result<String, String> {
    if window.label() != "main" {
        return Err("Save filters from the dashboard.".into());
    }
    let folder = window
        .app_handle()
        .path()
        .document_dir()
        .map_err(|_| "Windows did not report a Documents folder.")?
        .join("My Games")
        .join("Path of Exile 2");
    tauri::async_runtime::spawn_blocking(move || {
        write_filter(&folder, &name, &content).map(|path| path.display().to_string())
    })
    .await
    .map_err(|_| "Could not save the filter.".to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_only_lumina_filter_names() {
        assert!(valid_name("Lumina-maps.filter"));
        assert!(valid_name("Lumina-overrides-copy.filter"));
        for name in [
            "Lumina-.filter",
            "NeverSink.filter",
            "Lumina-../x.filter",
            "Lumina-maps.filter.txt",
            "Lumina-a b.filter",
            "Lumina-maps\\x.filter",
        ] {
            assert!(!valid_name(name), "{name}");
        }
    }

    #[test]
    fn replaces_its_own_file_and_requires_the_game_folder() {
        let root = tempfile::tempdir().unwrap();
        let missing = root.path().join("Path of Exile 2");
        assert!(write_filter(&missing, "Lumina-maps.filter", "Show").is_err());
        fs::create_dir(&missing).unwrap();
        fs::write(missing.join("Original.filter"), "Hide").unwrap();
        let saved = write_filter(&missing, "Lumina-maps.filter", "Show\r\n").unwrap();
        write_filter(
            &missing,
            "Lumina-maps.filter",
            "Show\r\n    Rarity = Unique",
        )
        .unwrap();
        assert_eq!(
            fs::read_to_string(&saved).unwrap(),
            "Show\r\n    Rarity = Unique"
        );
        assert_eq!(
            fs::read_to_string(missing.join("Original.filter")).unwrap(),
            "Hide"
        );
        assert!(write_filter(&missing, "Original.filter", "Show").is_err());
        assert!(write_filter(&missing, "Lumina-maps.filter", "").is_err());
        assert_eq!(fs::read_dir(&missing).unwrap().count(), 2);
    }
}
