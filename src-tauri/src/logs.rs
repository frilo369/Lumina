use notify::{RecommendedWatcher, RecursiveMode, Watcher};
use serde::Serialize;
use std::{
    fs::File,
    io::{Read, Seek, SeekFrom},
    os::windows::io::AsRawHandle,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicU64, Ordering},
        Mutex,
    },
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};
use windows_sys::Win32::Storage::FileSystem::{
    GetFileInformationByHandle, BY_HANDLE_FILE_INFORMATION,
};

const MAX_READ: u64 = 256 * 1024;
const MAX_LINE: usize = 8 * 1024;

#[derive(Default)]
pub struct LogState {
    watcher: Mutex<Option<RecommendedWatcher>>,
    observation: Mutex<Observation>,
    next_id: AtomicU64,
}

#[derive(Default)]
struct Observation {
    id: u64,
    zone: ZoneUpdate,
    tail: Tail,
}

#[derive(Clone, Default, Serialize)]
pub struct ZoneUpdate {
    revision: u64,
    name: Option<String>,
}

impl ZoneUpdate {
    fn next(&self, name: Option<String>) -> Self {
        Self {
            revision: self.revision + 1,
            name,
        }
    }
}

#[derive(Clone, Serialize, Debug, PartialEq, Eq)]
#[serde(tag = "kind", rename_all = "camelCase")]
enum LogEvent {
    Zone { name: String, at: u64 },
    Level { level: u8, at: u64 },
    Death { at: u64 },
}

#[derive(Clone, Serialize)]
struct Batch {
    id: u64,
    reset: bool,
    events: Vec<LogEvent>,
}

fn parse_line(line: &str, at: u64) -> Option<LogEvent> {
    let (prefix, client) = line.split_once("[INFO Client ")?;
    if prefix.contains('[') {
        return None;
    }
    let (pid, message) = client.split_once("] ")?;
    if pid.is_empty() || !pid.bytes().all(|byte| byte.is_ascii_digit()) {
        return None;
    }
    if let Some(zone) = message
        .strip_prefix("[SCENE] Set Source [")
        .and_then(|value| value.strip_suffix(']'))
    {
        if !zone.is_empty() && zone.chars().count() < 120 && !zone.chars().any(char::is_control) {
            return Some(LogEvent::Zone {
                name: zone.into(),
                at,
            });
        }
    }
    let system = message.strip_prefix(": ")?;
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

type FileId = (u32, u32, u32);
fn file_id(file: &File) -> Option<FileId> {
    let mut info = BY_HANDLE_FILE_INFORMATION::default();
    if unsafe { GetFileInformationByHandle(file.as_raw_handle(), &mut info) } == 0 {
        return None;
    }
    Some((
        info.dwVolumeSerialNumber,
        info.nFileIndexHigh,
        info.nFileIndexLow,
    ))
}

fn read_anchor(file: &mut File, offset: u64) -> std::io::Result<Vec<u8>> {
    let length = offset.min(32);
    let mut anchor = vec![0; length as usize];
    file.seek(SeekFrom::Start(offset - length))?;
    file.read_exact(&mut anchor)?;
    Ok(anchor)
}

#[derive(Default)]
struct Tail {
    identity: Option<FileId>,
    offset: u64,
    anchor: Vec<u8>,
    line: Vec<u8>,
    skip_line: bool,
    last_zone: Option<String>,
}

impl Tail {
    fn attach(file: &mut File) -> std::io::Result<Self> {
        let offset = file.metadata()?.len();
        let anchor = read_anchor(file, offset)?;
        let skip_line = anchor.last().is_some_and(|last| *last != b'\n');
        Ok(Self {
            identity: file_id(file),
            offset,
            anchor,
            skip_line,
            ..Self::default()
        })
    }

    fn consume(&mut self, bytes: &[u8], at: u64) -> Vec<LogEvent> {
        let mut events = Vec::new();
        for chunk in bytes.split_inclusive(|byte| *byte == b'\n') {
            let complete = chunk.last() == Some(&b'\n');
            if self.line.len() + chunk.len() > MAX_LINE {
                self.line.clear();
                self.skip_line = true;
            }
            if !self.skip_line {
                self.line.extend_from_slice(chunk);
                if complete {
                    if let Ok(line) = std::str::from_utf8(&self.line) {
                        if let Some(event) = parse_line(line.trim_end_matches(['\r', '\n']), at) {
                            if let LogEvent::Zone { name, .. } = &event {
                                if self.last_zone.as_ref() != Some(name) {
                                    self.last_zone = Some(name.clone());
                                    events.push(event);
                                }
                            } else {
                                events.push(event);
                            }
                        }
                    }
                    self.line.clear();
                }
            }
            if complete {
                self.skip_line = false;
            }
        }
        events
    }

    fn pump(&mut self, path: &Path, at: u64) -> std::io::Result<(bool, Vec<LogEvent>)> {
        let mut file = match File::open(path) {
            Ok(file) => file,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                let reset = self.offset != 0 || self.last_zone.is_some();
                *self = Self::default();
                return Ok((reset, Vec::new()));
            }
            Err(error) => return Err(error),
        };
        let length = file.metadata()?.len();
        let identity = file_id(&file);
        let replaced = self
            .identity
            .is_some_and(|previous| identity != Some(previous))
            || length < self.offset
            || read_anchor(&mut file, self.offset)? != self.anchor;
        if replaced {
            *self = Self::default();
        }
        self.identity = identity;

        let mut reset = replaced;
        let mut start = self.offset;
        if length.saturating_sub(start) > MAX_READ {
            start = length - MAX_READ;
            self.line.clear();
            self.skip_line = start != 0;
            self.last_zone = None;
            reset = true;
        }
        if start == length {
            return Ok((reset, Vec::new()));
        }
        file.seek(SeekFrom::Start(start))?;
        let mut incoming = Vec::new();
        (&mut file).take(MAX_READ).read_to_end(&mut incoming)?;
        let offset = start + incoming.len() as u64;
        let anchor = read_anchor(&mut file, offset)?;
        self.offset = offset;
        self.anchor = anchor;
        Ok((reset, self.consume(&incoming, at)))
    }
}

pub fn current_zone(app: &AppHandle) -> ZoneUpdate {
    app.state::<LogState>()
        .observation
        .lock()
        .ok()
        .map(|value| value.zone.clone())
        .unwrap_or_default()
}

pub fn stop(app: &AppHandle) {
    let state = app.state::<LogState>();
    if let Ok(mut observation) = state.observation.lock() {
        *observation = Observation::default();
    }
    if let Ok(mut watcher) = state.watcher.lock() {
        *watcher = None;
    };
}

fn start(app: &AppHandle, path: Option<String>) -> Result<Option<u64>, String> {
    let state = app.state::<LogState>();
    let mut current = state
        .watcher
        .lock()
        .map_err(|_| "The log watcher is unavailable.")?;
    let Some(path) = path.map(PathBuf::from) else {
        let zone = {
            let mut observation = state
                .observation
                .lock()
                .map_err(|_| "The log watcher is unavailable.")?;
            let zone = observation.zone.next(None);
            *observation = Observation {
                zone: zone.clone(),
                ..Observation::default()
            };
            zone
        };
        *current = None;
        let _ = app.emit_to("overlay", "overlay-zone", zone);
        return Ok(None);
    };
    if !crate::local_path(&path)
        || !path
            .file_name()
            .and_then(|name| name.to_str())
            .is_some_and(|name| name.eq_ignore_ascii_case("Client.txt"))
        || !path.is_file()
    {
        return Err("Choose Path of Exile 2’s Client.txt on a local drive.".into());
    }
    let parent = path
        .parent()
        .ok_or("The log folder is unavailable.")?
        .to_owned();
    let id = state.next_id.fetch_add(1, Ordering::Relaxed) + 1;
    let event_app = app.clone();
    let log_path = path.clone();
    let mut watcher =
        notify::recommended_watcher(move |notification: notify::Result<notify::Event>| {
            let Ok(notification) = notification else {
                return;
            };
            if !notification.paths.iter().any(|candidate| {
                candidate
                    .file_name()
                    .is_some_and(|name| name.eq_ignore_ascii_case("Client.txt"))
            }) {
                return;
            }
            let state = event_app.state::<LogState>();
            let Ok(mut observation) = state.observation.lock() else {
                return;
            };
            if observation.id != id {
                return;
            }
            let timestamp = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_millis() as u64;
            let Ok((reset, events)) = observation.tail.pump(&log_path, timestamp) else {
                return;
            };
            let name = events.iter().rev().find_map(|event| match event {
                LogEvent::Zone { name, .. } => Some(name.clone()),
                _ => None,
            });
            let zone = (reset || name.is_some()).then(|| {
                observation.zone = observation.zone.next(name);
                observation.zone.clone()
            });
            drop(observation);
            if reset || !events.is_empty() {
                let _ = event_app.emit_to("main", "game-events", Batch { id, reset, events });
            }
            if let Some(zone) = zone.filter(|_| crate::overlay::has_request(&event_app)) {
                let _ = event_app.emit_to("overlay", "overlay-zone", zone);
            }
        })
        .map_err(|_| "Windows could not initialize the log watcher.")?;

    let zone = {
        let mut observation = state
            .observation
            .lock()
            .map_err(|_| "The log watcher is unavailable.")?;
        watcher
            .watch(&parent, RecursiveMode::NonRecursive)
            .map_err(|_| "Windows could not watch this log folder.")?;
        // Register before taking the starting offset so an append cannot fall between them.
        let tail = File::open(&path)
            .and_then(|mut file| Tail::attach(&mut file))
            .map_err(|_| "Lumina could not open Client.txt.")?;
        let zone = observation.zone.next(None);
        *observation = Observation {
            id,
            zone: zone.clone(),
            tail,
        };
        zone
    };
    *current = Some(watcher);
    let _ = app.emit_to("overlay", "overlay-zone", zone);
    Ok(Some(id))
}

#[tauri::command]
pub async fn watch_log(window: WebviewWindow, path: Option<String>) -> Result<Option<u64>, String> {
    if window.label() != "main" {
        return Err("Configure the game log in the dashboard.".into());
    }
    let app = window.app_handle().clone();
    tauri::async_runtime::spawn_blocking(move || start(&app, path))
        .await
        .map_err(|error| error.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    #[test]
    fn parses_only_supported_game_messages() {
        assert_eq!(
            parse_line("2026/12/02 [INFO Client 9] : ColdBuild is now level 15", 5),
            Some(LogEvent::Level { level: 15, at: 5 })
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
            parse_line("[CHAT] [INFO Client 9] : ColdBuild has been slain.", 4),
            None
        );
    }

    #[test]
    fn handles_split_utf8_duplicate_zones_and_discards_overlong_lines() {
        let mut tail = Tail::default();
        let partial = "[INFO Client 9] [SCENE] Set Source [Cité";
        assert!(tail
            .consume(&partial.as_bytes()[..partial.len() - 1], 0)
            .is_empty());
        let mut rest = partial.as_bytes()[partial.len() - 1..].to_vec();
        rest.extend_from_slice(b"]\r\n");
        assert_eq!(
            tail.consume(&rest, 1),
            [LogEvent::Zone {
                name: "Cité".into(),
                at: 1
            }]
        );
        let mut duplicate = partial.as_bytes().to_vec();
        duplicate.extend_from_slice(b"]\n");
        assert!(tail.consume(&duplicate, 2).is_empty());
        tail.consume(&vec![b'x'; MAX_LINE + 1], 2);
        assert!(tail
            .consume(b"[INFO Client 9] : Fake has been slain.\n", 2)
            .is_empty());
    }

    #[test]
    fn skips_initial_history_and_detects_in_place_rewrite() {
        let path = std::env::temp_dir().join(format!("lumina-tail-{}.txt", std::process::id()));
        std::fs::write(&path, b"[INFO Client 9] : Old has been slain.\n").unwrap();
        let mut tail = Tail::attach(&mut File::open(&path).unwrap()).unwrap();
        assert_eq!(tail.pump(&path, 1).unwrap(), (false, vec![]));
        let mut file = std::fs::OpenOptions::new()
            .append(true)
            .open(&path)
            .unwrap();
        writeln!(file, "[INFO Client 9] : New has been slain.").unwrap();
        drop(file);
        assert_eq!(
            tail.pump(&path, 2).unwrap(),
            (false, vec![LogEvent::Death { at: 2 }])
        );
        std::fs::write(
            &path,
            format!(
                "{}\n[INFO Client 9] [SCENE] Set Source [Ogham]\n",
                "replacement".repeat(20)
            ),
        )
        .unwrap();
        let result = tail.pump(&path, 3).unwrap();
        std::fs::remove_file(&path).unwrap();
        assert_eq!(
            result,
            (
                true,
                vec![LogEvent::Zone {
                    name: "Ogham".into(),
                    at: 3
                }]
            )
        );
    }

    #[test]
    fn handles_truncation_replacement_and_avoids_duplicates() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("Client.txt");
        std::fs::write(&path, b"[INFO Client 1] [SCENE] Set Source [OldTown]\n").unwrap();
        let mut tail = Tail::attach(&mut File::open(&path).unwrap()).unwrap();
        // Old history is skipped on attach.
        assert_eq!(tail.pump(&path, 1).unwrap(), (false, vec![]));

        // Truncate to empty, then append a fresh zone and level.
        std::fs::write(&path, b"").unwrap();
        assert_eq!(tail.pump(&path, 2).unwrap(), (true, vec![]));
        std::fs::write(
            &path,
            b"[INFO Client 2] [SCENE] Set Source [Clearfell]\n[INFO Client 2] : Exile is now level 12\n",
        )
        .unwrap();
        assert_eq!(
            tail.pump(&path, 3).unwrap(),
            (
                false,
                vec![
                    LogEvent::Zone {
                        name: "Clearfell".into(),
                        at: 3
                    },
                    LogEvent::Level { level: 12, at: 3 }
                ]
            )
        );
        // Re-pumping with no new bytes produces zero duplicates.
        assert_eq!(tail.pump(&path, 4).unwrap(), (false, vec![]));

        // Delete and replace with a brand new file containing the same zone again.
        std::fs::remove_file(&path).unwrap();
        assert_eq!(tail.pump(&path, 5).unwrap(), (true, vec![]));
        std::fs::write(&path, b"[INFO Client 3] [SCENE] Set Source [Clearfell]\n").unwrap();
        assert_eq!(
            tail.pump(&path, 6).unwrap(),
            (
                false,
                vec![LogEvent::Zone {
                    name: "Clearfell".into(),
                    at: 6
                }]
            )
        );
    }
}
