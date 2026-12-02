use notify::{RecommendedWatcher, RecursiveMode, Watcher};
use serde::Serialize;
use std::{
    fs::File,
    io::{Read, Seek, SeekFrom},
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Emitter};

const MAX_READ: u64 = 256 * 1024;

#[derive(Default)]
pub struct LogState(Mutex<Option<RecommendedWatcher>>);

#[derive(Clone, Serialize, Debug, PartialEq)]
#[serde(tag = "kind", rename_all = "camelCase")]
enum LogEvent {
    Zone { name: String, at: u64 },
    Level { level: u8, at: u64 },
    Death { at: u64 },
}

fn parse_line(line: &str, at: u64) -> Option<LogEvent> {
    let (_, client) = line.split_once("[INFO Client ")?;
    let (_, message) = client.split_once("] ")?;
    if let Some(zone) = message
        .strip_prefix("[SCENE] Set Source [")
        .and_then(|value| value.strip_suffix(']'))
    {
        if !zone.is_empty() && zone.chars().count() < 120 {
            return Some(LogEvent::Zone {
                name: zone.into(),
                at,
            });
        }
    }
    let system = message.strip_prefix(": ")?;
    if system.starts_with(['@', '#', '%', '$', '&', '<']) {
        return None;
    }
    if let Some((name, level)) = system.rsplit_once(" is now level ") {
        if is_character(name) {
            let level = level.trim_end_matches('.').parse::<u8>().ok()?;
            if (1..=100).contains(&level) {
                return Some(LogEvent::Level { level, at });
            }
        }
    }
    if let Some(name) = system.strip_suffix(" has been slain.") {
        if is_character(name) {
            return Some(LogEvent::Death { at });
        }
    }
    None
}

fn is_character(name: &str) -> bool {
    !name.is_empty()
        && name.chars().count() <= 32
        && name
            .chars()
            .all(|ch| ch.is_alphanumeric() || ch == '_' || ch == '-')
}

struct Tail {
    offset: u64,
    partial: Vec<u8>,
    last_zone: Option<String>,
}

impl Tail {
    fn pump(&mut self, path: &Path, app: &AppHandle) {
        let Ok(mut file) = File::open(path) else {
            self.offset = 0;
            self.partial.clear();
            self.last_zone = None;
            return;
        };
        let Ok(metadata) = file.metadata() else {
            return;
        };
        let len = metadata.len();
        if len < self.offset {
            self.offset = 0;
            self.partial.clear();
            self.last_zone = None;
        }
        if len.saturating_sub(self.offset) > MAX_READ {
            self.offset = len;
            self.partial.clear();
            return;
        }
        if len == self.offset || file.seek(SeekFrom::Start(self.offset)).is_err() {
            return;
        }
        let mut bytes = Vec::new();
        if file.take(MAX_READ).read_to_end(&mut bytes).is_err() {
            return;
        }
        self.offset += bytes.len() as u64;
        self.partial.extend(bytes);
        let Some(last_newline) = self.partial.iter().rposition(|byte| *byte == b'\n') else {
            if self.partial.len() > 8192 {
                self.partial.clear();
            }
            return;
        };
        let next = self.partial.split_off(last_newline + 1);
        let complete = std::mem::replace(&mut self.partial, next);
        let at = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as u64;
        for line in String::from_utf8_lossy(&complete).lines() {
            if let Some(event) = parse_line(line, at) {
                if let LogEvent::Zone { name, .. } = &event {
                    if self.last_zone.as_ref() == Some(name) {
                        continue;
                    }
                    self.last_zone = Some(name.clone());
                    let _ = app.emit_to("overlay", "overlay-zone", Some(name));
                }
                let _ = app.emit_to("main", "game-event", event);
            }
        }
    }
}

#[tauri::command]
pub fn watch_log(
    app: AppHandle,
    state: tauri::State<LogState>,
    path: Option<String>,
) -> Result<(), String> {
    let mut current = state
        .0
        .lock()
        .map_err(|_| "The log watcher is unavailable.")?;
    let Some(path) = path else {
        *current = None;
        let _ = app.emit_to("overlay", "overlay-zone", None::<String>);
        return Ok(());
    };
    let path = PathBuf::from(path);
    if !path.is_file()
        || !path
            .file_name()
            .and_then(|name| name.to_str())
            .is_some_and(|name| name.eq_ignore_ascii_case("Client.txt"))
    {
        return Err("Choose the Client.txt file in your Path of Exile 2 logs folder.".into());
    }

    let parent = path
        .parent()
        .ok_or("The log folder is unavailable.")?
        .to_owned();
    let offset = path
        .metadata()
        .map_err(|_| "Lumina could not open Client.txt.")?
        .len();
    let event_app = app.clone();
    let tail = Arc::new(Mutex::new(Tail {
        offset,
        partial: Vec::new(),
        last_zone: None,
    }));
    let mut watcher = notify::recommended_watcher(move |change: notify::Result<notify::Event>| {
        if let Ok(change) = change {
            if change.paths.iter().any(|candidate| candidate == &path) {
                if let Ok(mut tail) = tail.lock() {
                    tail.pump(&path, &app);
                }
            }
        }
    })
    .map_err(|_| "Windows could not initialize the log watcher.")?;
    watcher
        .watch(&parent, RecursiveMode::NonRecursive)
        .map_err(|_| "Windows could not watch this log folder.")?;
    *current = Some(watcher);
    let _ = event_app.emit_to("overlay", "overlay-zone", None::<String>);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recognizes_zone_and_death_without_storing_character() {
        assert_eq!(
            parse_line(
                "2026/12/02 [INFO Client 9] [SCENE] Set Source [Clearfell]",
                3
            ),
            Some(LogEvent::Zone {
                name: "Clearfell".into(),
                at: 3
            })
        );
        assert_eq!(
            parse_line("2026/12/02 [INFO Client 9] : ColdBuild has been slain.", 4),
            Some(LogEvent::Death { at: 4 })
        );
        assert_eq!(
            parse_line("2026/12/02 [INFO Client 9] : @ColdBuild has been slain.", 4),
            None
        );
        assert_eq!(
            parse_line("2026/12/02 [INFO Client 9] : ColdBuild is now level 15", 5),
            Some(LogEvent::Level { level: 15, at: 5 })
        );
    }
}
