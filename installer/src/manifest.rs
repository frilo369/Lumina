use crate::archive::{managed_path, path_key, MAX_FILES};
use serde::{Deserialize, Serialize};
use std::{
    collections::HashSet,
    fs::{self, File},
    io::{self, Read},
    path::Path,
};

pub const NAME: &str = ".lumina-manifest.json";

#[derive(Debug, Deserialize, Serialize)]
pub struct Manifest {
    pub version: String,
    pub files: Vec<String>,
}

impl Manifest {
    pub fn read(path: &Path) -> Result<Option<Self>, String> {
        let error =
            |err: &dyn std::fmt::Display| format!("Could not read {}: {err}", path.display());
        let input = match File::open(path) {
            Ok(input) => input,
            Err(err) if err.kind() == io::ErrorKind::NotFound => return Ok(None),
            Err(err) => return Err(error(&err)),
        };
        let mut bytes = Vec::new();
        const LIMIT: u64 = 16 * 1024 * 1024;
        input
            .take(LIMIT + 1)
            .read_to_end(&mut bytes)
            .map_err(|err| error(&err))?;
        if bytes.len() as u64 > LIMIT {
            return Err(error(&"manifest is too large"));
        }
        let manifest: Self = serde_json::from_slice(&bytes).map_err(|err| error(&err))?;
        if manifest.version.is_empty() || manifest.files.len() > MAX_FILES as usize {
            return Err(error(&"invalid manifest"));
        }
        let mut seen = HashSet::new();
        for file in &manifest.files {
            managed_path(file)?;
            if !seen.insert(path_key(file)) {
                return Err(error(&"duplicate file paths"));
            }
        }
        if !seen.contains("LUMINA.EXE") {
            return Err(error(&"missing Lumina executable entry"));
        }
        Ok(Some(manifest))
    }

    pub fn write(&self, path: &Path) -> Result<(), String> {
        let json = serde_json::to_vec(self).map_err(|err| err.to_string())?;
        fs::write(path, json).map_err(|err| format!("Could not write {}: {err}", path.display()))
    }
}

pub fn stale_files<'a>(old: &'a [String], new: &[String]) -> Vec<&'a str> {
    let current: HashSet<_> = new.iter().map(|path| path_key(path)).collect();
    old.iter()
        .filter(|path| !current.contains(&path_key(path)))
        .map(String::as_str)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn upgrade_diff_removes_only_old_managed_paths() {
        let old = [
            "Lumina.exe",
            "resources/pob2/old.lua",
            "resources/catalog.sqlite3",
        ]
        .map(String::from);
        let new = [
            "lumina.exe",
            "resources/pob2/new.lua",
            "RESOURCES/catalog.sqlite3",
        ]
        .map(String::from);
        assert_eq!(stale_files(&old, &new), ["resources/pob2/old.lua"]);
        assert!(stale_files(&[], &new).is_empty());
        assert_eq!(stale_files(&old, &[]), old);
    }
}
