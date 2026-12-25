use notify::{RecommendedWatcher, RecursiveMode, Watcher};
use serde::Serialize;
use std::{
    fs::{self, File},
    io::{Read, Seek, SeekFrom},
    os::windows::{fs::MetadataExt, io::AsRawHandle},
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicU64, Ordering},
        Mutex,
    },
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Emitter, Manager, Webview};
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
    Zone {
        name: String,
        at: u64,
    },
    Level {
        level: u8,
        at: u64,
    },
    Death {
        at: u64,
    },
    RewardSignal {
        signal: RewardSignal,
        points: u8,
        at: u64,
    },
}

#[derive(Clone, Serialize, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
enum RewardSignal {
    PassivePoints,
    WeaponSetPoints,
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
        if !zone.is_empty()
            && !zone.eq_ignore_ascii_case("(unknown)")
            && zone.chars().count() < 120
            && !zone.chars().any(char::is_control)
        {
            return Some(LogEvent::Zone {
                name: zone.into(),
                at,
            });
        }
    }
    let system = message.strip_prefix(": ")?;
    // Measured PoE2 1.0 messages: these report a grant, not a character, quest,
    // or reward item. Keep them as review evidence; never mark a checklist.
    let signal = match system {
        "You have received 2 Passive Skill Points." => Some(RewardSignal::PassivePoints),
        "You have received 2 Weapon Set Passive Skill Points." => {
            Some(RewardSignal::WeaponSetPoints)
        }
        _ => None,
    };
    if let Some(signal) = signal {
        return parse_stamp(line).map(|_| LogEvent::RewardSignal {
            signal,
            points: 2,
            at,
        });
    }

    if let Some((name, level)) = system.rsplit_once(" is now level ") {
        let char_name = name
            .strip_suffix(')')
            .and_then(|rest| rest.rsplit_once(" ("))
            .filter(|(_, class)| {
                !class.is_empty()
                    && class.len() <= 40
                    && class
                        .chars()
                        .all(|c| c.is_ascii_alphabetic() || matches!(c, ' ' | '-' | '\''))
            })
            .map_or(name, |(char_name, _)| char_name);
        if is_character(char_name) {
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

type LogStamp = (u16, u8, u8, u8, u8, u8);

#[derive(Clone, Serialize, PartialEq, Eq)]
struct LogStatus {
    id: u64,
    status: &'static str,
    message: String,
}

fn parse_stamp(line: &str) -> Option<LogStamp> {
    let prefix = line
        .split_once("[INFO Client ")?
        .0
        .trim_start_matches('\u{FEFF}')
        .trim_start();
    let bytes = prefix.as_bytes();
    if bytes.len() < 19
        || !bytes[..19].is_ascii()
        || bytes[4] != b'/'
        || bytes[7] != b'/'
        || bytes[10] != b' '
        || bytes[13] != b':'
        || bytes[16] != b':'
    {
        return None;
    }
    let year = prefix[0..4].parse::<u16>().ok()?;
    let month = prefix[5..7].parse::<u8>().ok()?;
    let day = prefix[8..10].parse::<u8>().ok()?;
    let hour = prefix[11..13].parse::<u8>().ok()?;
    let minute = prefix[14..16].parse::<u8>().ok()?;
    let second = prefix[17..19].parse::<u8>().ok()?;
    if !(1..=12).contains(&month)
        || !(1..=31).contains(&day)
        || hour > 23
        || minute > 59
        || second > 59
    {
        return None;
    }
    Some((year, month, day, hour, minute, second))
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

#[derive(Debug, PartialEq, Eq)]
enum PumpOutcome {
    Missing { reset: bool },
    Ready { reset: bool, events: Vec<LogEvent> },
}

#[derive(Default)]
struct Tail {
    identity: Option<FileId>,
    offset: u64,
    anchor: Vec<u8>,
    line: Vec<u8>,
    skip_line: bool,
    last_zone: Option<String>,
    watermark: Option<LogStamp>,
    seen_at_watermark: Vec<String>,
    last_status: Option<(&'static str, String)>,
    retry_active: bool,
}

impl Tail {
    fn seed_line(&mut self, trimmed: &str) {
        let Some(ts) = parse_stamp(trimmed) else {
            return;
        };
        let track_event = parse_line(trimmed, 0).is_some();
        match self.watermark {
            Some(wm) if ts < wm => {}
            Some(wm) if ts == wm => {
                if track_event
                    && self.seen_at_watermark.len() < 512
                    && !self.seen_at_watermark.iter().any(|seen| seen == trimmed)
                {
                    self.seen_at_watermark.push(trimmed.to_owned());
                }
            }
            _ => {
                self.watermark = Some(ts);
                self.seen_at_watermark.clear();
                if track_event {
                    self.seen_at_watermark.push(trimmed.to_owned());
                }
            }
        }
    }

    fn accept_stamp(&mut self, trimmed: &str) -> bool {
        let Some(ts) = parse_stamp(trimmed) else {
            return true;
        };
        match self.watermark {
            Some(wm) if ts < wm => false,
            Some(wm) if ts == wm => {
                if self.seen_at_watermark.iter().any(|seen| seen == trimmed) {
                    false
                } else {
                    if self.seen_at_watermark.len() < 512 {
                        self.seen_at_watermark.push(trimmed.to_owned());
                    }
                    true
                }
            }
            _ => {
                self.watermark = Some(ts);
                self.seen_at_watermark.clear();
                self.seen_at_watermark.push(trimmed.to_owned());
                true
            }
        }
    }

    fn reset_stream(&mut self) {
        let watermark = self.watermark;
        let seen_at_watermark = std::mem::take(&mut self.seen_at_watermark);
        let last_status = self.last_status.take();
        let retry_active = self.retry_active;
        *self = Self::default();
        self.watermark = watermark;
        self.seen_at_watermark = seen_at_watermark;
        self.last_status = last_status;
        self.retry_active = retry_active;
    }

    fn attach(file: &mut File) -> std::io::Result<Self> {
        let offset = file.metadata()?.len();
        let anchor = read_anchor(file, offset)?;
        let skip_line = anchor.last().is_some_and(|last| *last != b'\n');
        let mut tail = Self {
            identity: file_id(file),
            offset,
            anchor,
            skip_line,
            ..Self::default()
        };
        if offset > 0 {
            let window = offset.min(16 * 1024);
            let start = offset - window;
            let mut buf = vec![0; window as usize];
            file.seek(SeekFrom::Start(start))?;
            file.read_exact(&mut buf)?;
            let text = String::from_utf8_lossy(&buf);
            let lines_text = if start > 0 {
                text.split_once('\n').map(|(_, rest)| rest).unwrap_or("")
            } else {
                text.as_ref()
            };
            for line in lines_text.lines() {
                tail.seed_line(line.trim_end_matches('\r'));
            }
        }
        Ok(tail)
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
                    let raw_line = std::mem::take(&mut self.line);
                    if let Ok(line) = std::str::from_utf8(&raw_line) {
                        let trimmed = line.trim_end_matches(['\r', '\n']);
                        if let Some(event) = parse_line(trimmed, at) {
                            if self.accept_stamp(trimmed) {
                                if let LogEvent::Zone { name, .. } = &event {
                                    if self.last_zone.as_ref() != Some(name) {
                                        self.last_zone = Some(name.clone());
                                        events.push(event);
                                    }
                                } else {
                                    events.push(event);
                                }
                            }
                        } else if let Some(ts) = parse_stamp(trimmed) {
                            if self.watermark.is_none_or(|wm| ts > wm) {
                                self.watermark = Some(ts);
                                self.seen_at_watermark.clear();
                            }
                        }
                    }
                }
            }
            if complete {
                self.skip_line = false;
            }
        }
        events
    }

    fn pump_outcome(&mut self, path: &Path, at: u64) -> std::io::Result<PumpOutcome> {
        let mut file = match File::open(path) {
            Ok(file) => file,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                let reset = self.offset != 0 || self.last_zone.is_some();
                self.reset_stream();
                return Ok(PumpOutcome::Missing { reset });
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
            self.reset_stream();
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
            return Ok(PumpOutcome::Ready {
                reset,
                events: Vec::new(),
            });
        }
        file.seek(SeekFrom::Start(start))?;
        let mut incoming = Vec::new();
        (&mut file).take(MAX_READ).read_to_end(&mut incoming)?;
        let offset = start + incoming.len() as u64;
        let anchor = read_anchor(&mut file, offset)?;
        self.offset = offset;
        self.anchor = anchor;
        let events = self.consume(&incoming, at);
        Ok(PumpOutcome::Ready { reset, events })
    }

    #[cfg(test)]
    fn pump(&mut self, path: &Path, at: u64) -> std::io::Result<(bool, Vec<LogEvent>)> {
        match self.pump_outcome(path, at)? {
            PumpOutcome::Missing { reset } => Ok((reset, Vec::new())),
            PumpOutcome::Ready { reset, events } => Ok((reset, events)),
        }
    }
}

fn next_status(
    tail: &mut Tail,
    id: u64,
    status: &'static str,
    message: String,
) -> Option<LogStatus> {
    if tail
        .last_status
        .as_ref()
        .is_some_and(|(kind, text)| *kind == status && text == &message)
    {
        return None;
    }
    tail.last_status = Some((status, message.clone()));
    Some(LogStatus {
        id,
        status,
        message,
    })
}

fn process_tick(
    app: &AppHandle,
    log_path: &Path,
    id: u64,
    allow_retry: bool,
) -> std::io::Result<()> {
    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64;
    let state = app.state::<LogState>();
    let (batch, zone, status) = {
        let Ok(mut observation) = state.observation.lock() else {
            return Ok(());
        };
        if observation.id != id {
            return Ok(());
        }
        match observation.tail.pump_outcome(log_path, timestamp) {
            Ok(PumpOutcome::Missing { reset }) => {
                observation.tail.retry_active = false;
                let status = next_status(
                    &mut observation.tail,
                    id,
                    "waiting",
                    "Waiting for Client.txt to appear in this folder…".into(),
                );
                let zone = reset.then(|| {
                    observation.zone = observation.zone.next(None);
                    observation.zone.clone()
                });
                let batch = reset.then(|| Batch {
                    id,
                    reset: true,
                    events: Vec::new(),
                });
                (batch, zone, status)
            }
            Ok(PumpOutcome::Ready { reset, events }) => {
                observation.tail.retry_active = false;
                let status = next_status(
                    &mut observation.tail,
                    id,
                    "watching",
                    "Watching Client.txt".into(),
                );
                let name = events.iter().rev().find_map(|event| match event {
                    LogEvent::Zone { name, .. } => Some(name.clone()),
                    _ => None,
                });
                let zone = (reset || name.is_some()).then(|| {
                    observation.zone = observation.zone.next(name);
                    observation.zone.clone()
                });
                let batch = if reset || !events.is_empty() {
                    Some(Batch { id, reset, events })
                } else {
                    None
                };
                (batch, zone, status)
            }
            Err(error) => {
                if allow_retry {
                    let should_spawn = !observation.tail.retry_active;
                    observation.tail.retry_active = true;
                    let status = next_status(
                        &mut observation.tail,
                        id,
                        "retrying",
                        "Client.txt is busy; retrying…".into(),
                    );
                    drop(observation);
                    if let Some(status) = status {
                        let _ = app.emit_to("main", "log-status", status);
                    }
                    if should_spawn {
                        let retry_app = app.clone();
                        let retry_path = log_path.to_owned();
                        std::thread::spawn(move || {
                            for (index, delay_ms) in [250_u64, 500, 1000].into_iter().enumerate() {
                                std::thread::sleep(std::time::Duration::from_millis(delay_ms));
                                match process_tick(&retry_app, &retry_path, id, false) {
                                    Ok(()) => return,
                                    Err(err) if index == 2 => {
                                        let state = retry_app.state::<LogState>();
                                        let status = {
                                            let Ok(mut obs) = state.observation.lock() else {
                                                return;
                                            };
                                            if obs.id != id {
                                                return;
                                            }
                                            obs.tail.retry_active = false;
                                            next_status(
                                                &mut obs.tail,
                                                id,
                                                "error",
                                                format!("Client.txt could not be read ({err})."),
                                            )
                                        };
                                        if let Some(status) = status {
                                            let _ = retry_app.emit_to("main", "log-status", status);
                                        }
                                        return;
                                    }
                                    Err(_) => {}
                                }
                            }
                        });
                    }
                    return Ok(());
                }
                return Err(error);
            }
        }
    };
    if let Some(status) = status {
        let _ = app.emit_to("main", "log-status", status);
    }
    if let Some(batch) = batch {
        let _ = app.emit_to("main", "game-events", batch);
    }
    if let Some(zone) = zone.filter(|_| crate::overlay::has_request(app)) {
        let _ = app.emit_to("overlay", "overlay-zone", zone);
    }
    Ok(())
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
        let _ = app.emit_to(
            "main",
            "log-status",
            LogStatus {
                id: 0,
                status: "stopped",
                message: String::new(),
            },
        );
        let _ = app.emit_to("overlay", "overlay-zone", zone);
        return Ok(None);
    };
    if !crate::local_path(&path)
        || !path
            .file_name()
            .and_then(|name| name.to_str())
            .is_some_and(|name| name.eq_ignore_ascii_case("Client.txt"))
        || path.is_dir()
    {
        return Err("Choose Path of Exile 2’s Client.txt on a local drive.".into());
    }
    let parent = path
        .parent()
        .filter(|dir| dir.is_dir())
        .ok_or("The log folder does not exist.")?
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
            let _ = process_tick(&event_app, &log_path, id, true);
        })
        .map_err(|_| "Windows could not initialize the log watcher.")?;

    let (zone, initial_status) = {
        let mut observation = state
            .observation
            .lock()
            .map_err(|_| "The log watcher is unavailable.")?;
        watcher
            .watch(&parent, RecursiveMode::NonRecursive)
            .map_err(|_| "Windows could not watch this log folder.")?;
        // Register before taking the starting offset so an append cannot fall between them.
        let mut attach_result: Option<Result<(Tail, &'static str, String), String>> = None;
        for attempt in 0..3 {
            match File::open(&path) {
                Ok(mut file) => {
                    attach_result = Some(
                        Tail::attach(&mut file)
                            .map(|tail| (tail, "watching", "Watching Client.txt".to_owned()))
                            .map_err(|_| "Lumina could not open Client.txt.".to_owned()),
                    );
                    break;
                }
                Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                    attach_result = Some(Ok((
                        Tail::default(),
                        "waiting",
                        "Waiting for Client.txt to appear in this folder…".to_owned(),
                    )));
                    break;
                }
                Err(_) if attempt < 2 => {
                    std::thread::sleep(std::time::Duration::from_millis(120 * (attempt + 1)));
                }
                Err(_) => {
                    attach_result = Some(Err("Lumina could not open Client.txt.".to_owned()));
                    break;
                }
            }
        }
        let (mut tail, status_kind, status_msg) =
            attach_result.unwrap_or_else(|| Err("Lumina could not open Client.txt.".to_owned()))?;
        tail.last_status = Some((status_kind, status_msg.clone()));
        let zone = observation.zone.next(None);
        *observation = Observation {
            id,
            zone: zone.clone(),
            tail,
        };
        (
            zone,
            LogStatus {
                id,
                status: status_kind,
                message: status_msg,
            },
        )
    };
    *current = Some(watcher);
    let _ = app.emit_to("main", "log-status", initial_status);
    let _ = app.emit_to("overlay", "overlay-zone", zone);
    Ok(Some(id))
}

#[derive(Clone, Serialize, Debug, PartialEq, Eq)]
pub struct DetectedLog {
    pub path: String,
    pub label: String,
    pub modified: u64,
}

fn strip_verbatim(path: &Path) -> String {
    let raw = path.to_string_lossy();
    raw.strip_prefix(r"\\?\").unwrap_or(&raw).to_owned()
}

pub(crate) fn parse_steam_library_paths(vdf: &str) -> Vec<PathBuf> {
    let mut libraries = Vec::new();
    for line in vdf.lines() {
        let Some(rest) = line.trim().strip_prefix("\"path\"") else {
            continue;
        };
        let rest = rest.trim_start();
        let Some(tail) = rest.strip_prefix('"') else {
            continue;
        };
        let mut parsed = String::new();
        let mut escaped = false;
        let mut closed = false;
        for ch in tail.chars() {
            if escaped {
                match ch {
                    '\\' => parsed.push('\\'),
                    '"' => parsed.push('"'),
                    other => {
                        parsed.push('\\');
                        parsed.push(other);
                    }
                }
                escaped = false;
            } else if ch == '\\' {
                escaped = true;
            } else if ch == '"' {
                closed = true;
                break;
            } else {
                parsed.push(ch);
            }
        }
        if closed && !parsed.is_empty() {
            let path = PathBuf::from(parsed);
            if crate::local_path(&path) {
                libraries.push(path);
            }
        }
    }
    libraries
}

pub(crate) fn detect_logs_in_candidates(candidates: &[(PathBuf, String)]) -> Vec<DetectedLog> {
    let mut found = Vec::new();
    let mut seen: Vec<PathBuf> = Vec::new();
    for (candidate, label) in candidates {
        if !crate::local_path(candidate)
            || !candidate
                .file_name()
                .and_then(|name| name.to_str())
                .is_some_and(|name| name.eq_ignore_ascii_case("Client.txt"))
        {
            continue;
        }
        let Ok(meta) = fs::symlink_metadata(candidate) else {
            continue;
        };
        if !meta.is_file() || (meta.file_attributes() & 0x400 != 0) {
            continue;
        }
        let canon = fs::canonicalize(candidate).unwrap_or_else(|_| candidate.clone());
        if seen.iter().any(|existing| existing == &canon) {
            continue;
        }
        seen.push(canon.clone());
        let modified = meta
            .modified()
            .ok()
            .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
            .map(|dur| dur.as_millis() as u64)
            .unwrap_or_default();
        found.push(DetectedLog {
            path: strip_verbatim(&canon),
            label: label.clone(),
            modified,
        });
    }
    found.sort_by_key(|row| std::cmp::Reverse(row.modified));
    found
}

fn candidate_client_logs() -> Vec<(PathBuf, String)> {
    let mut candidates = Vec::new();
    let mut steam_roots = Vec::new();
    for env_key in ["ProgramFiles(x86)", "ProgramFiles"] {
        if let Some(base) = std::env::var_os(env_key).filter(|v| !v.is_empty()) {
            let root = PathBuf::from(&base);
            let steam = root.join("Steam");
            steam_roots.push(steam.clone());
            candidates.push((
                steam
                    .join("steamapps")
                    .join("common")
                    .join("Path of Exile 2")
                    .join("logs")
                    .join("Client.txt"),
                "Steam".to_owned(),
            ));
            candidates.push((
                root.join("Grinding Gear Games")
                    .join("Path of Exile 2")
                    .join("logs")
                    .join("Client.txt"),
                "Standalone".to_owned(),
            ));
            candidates.push((
                root.join("Epic Games")
                    .join("PathOfExile2")
                    .join("logs")
                    .join("Client.txt"),
                "Epic Games".to_owned(),
            ));
        }
    }
    if let Some(local) = std::env::var_os("LOCALAPPDATA").filter(|v| !v.is_empty()) {
        candidates.push((
            PathBuf::from(local)
                .join("Programs")
                .join("Grinding Gear Games")
                .join("Path of Exile 2")
                .join("logs")
                .join("Client.txt"),
            "Standalone".to_owned(),
        ));
    }
    for steam in steam_roots {
        let vdf_path = steam.join("steamapps").join("libraryfolders.vdf");
        if let Ok(vdf) = fs::read_to_string(vdf_path) {
            for lib in parse_steam_library_paths(&vdf) {
                candidates.push((
                    lib.join("steamapps")
                        .join("common")
                        .join("Path of Exile 2")
                        .join("logs")
                        .join("Client.txt"),
                    "Steam".to_owned(),
                ));
            }
        }
    }
    candidates
}

#[tauri::command]
pub async fn watch_log(webview: Webview, path: Option<String>) -> Result<Option<u64>, String> {
    if webview.label() != "main" || webview.window().label() != "main" {
        return Err("Configure the game log in the dashboard.".into());
    }
    let app = webview.app_handle().clone();
    tauri::async_runtime::spawn_blocking(move || start(&app, path))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn detect_client_log(webview: Webview) -> Result<Vec<DetectedLog>, String> {
    if webview.label() != "main" || webview.window().label() != "main" {
        return Err("Detect the game log in the dashboard.".into());
    }
    tauri::async_runtime::spawn_blocking(|| detect_logs_in_candidates(&candidate_client_logs()))
        .await
        .map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    #[test]
    fn accepts_only_exact_timestamped_reward_evidence() {
        let prefix = "2026/12/14 12:34:56 144 87bd [INFO Client 9] : ";
        assert_eq!(
            parse_line(
                &format!("{prefix}You have received 2 Passive Skill Points."),
                17
            ),
            Some(LogEvent::RewardSignal {
                signal: RewardSignal::PassivePoints,
                points: 2,
                at: 17
            })
        );
        assert_eq!(
            parse_line(
                &format!("{prefix}You have received 2 Weapon Set Passive Skill Points."),
                18
            ),
            Some(LogEvent::RewardSignal {
                signal: RewardSignal::WeaponSetPoints,
                points: 2,
                at: 18
            })
        );
        for text in [
            "#Spoof: You have received 2 Passive Skill Points.",
            "OtherCharacter has received 2 Passive Skill Points.",
            "You have received an Atlas Skill Point.",
            "You have received 2 Passive Skill Points",
            "You have received 1 Passive Skill Points.",
            "You have received 2 Passive Skill Points. Extra",
            "You have entered Clearfell.",
        ] {
            assert_eq!(parse_line(&format!("{prefix}{text}"), 17), None);
        }
        assert_eq!(
            parse_line(
                "[INFO Client 9] : You have received 2 Passive Skill Points.",
                17
            ),
            None
        );
    }

    #[test]
    fn timestamp_rejects_utf8_crossing_the_end_of_seconds() {
        assert!(super::parse_stamp("2026/12/07 12:34:5é [INFO Client 1]").is_none());
    }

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

    #[test]
    fn parses_steam_libraries_and_detects_valid_client_logs() {
        let vdf = r#"
"libraryfolders"
{
	"0"
	{
		"path"		"C:\\Program Files (x86)\\Steam"
	}
	"1"
	{
		"path"		"D:\\Games\\SteamLibrary"
	}
	"2"
	{
		"path"		"relative/not/local"
	}
}
"#;
        let libs = parse_steam_library_paths(vdf);
        assert_eq!(
            libs,
            vec![
                PathBuf::from(r"C:\Program Files (x86)\Steam"),
                PathBuf::from(r"D:\Games\SteamLibrary"),
            ]
        );

        let temp = tempfile::tempdir().unwrap();
        let log_a = temp.path().join("Client.txt");
        let other = temp.path().join("Other.txt");
        std::fs::write(&log_a, b"ok").unwrap();
        std::fs::write(&other, b"ignore").unwrap();

        let detected = detect_logs_in_candidates(&[
            (log_a.clone(), "Steam".into()),
            (log_a, "Steam duplicate".into()),
            (other, "Wrong filename".into()),
            (
                temp.path().join("Missing").join("Client.txt"),
                "Missing".into(),
            ),
        ]);
        assert_eq!(detected.len(), 1);
        assert_eq!(detected[0].label, "Steam");
        assert!(detected[0].path.ends_with("Client.txt"));
    }

    #[test]
    fn timestamp_watermark_skips_replayed_history_after_missing_or_rotation() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("Client.txt");
        fs::write(
            &path,
            concat!(
                "2026/12/05 12:00:00 100 [INFO Client 1] [SCENE] Set Source [Clearfell]\n",
                "2026/12/05 12:00:01 101 [INFO Client 1] : Hero is now level 10\n",
                "2026/12/05 12:00:01 102 [INFO Client 1] : Hero has been slain.\n",
            ),
        )
        .unwrap();

        let mut file = File::open(&path).unwrap();
        let mut tail = Tail::attach(&mut file).unwrap();
        drop(file);
        assert_eq!(tail.watermark, Some((2026, 12, 5, 12, 0, 1)));

        // File temporarily disappears, then is restored with old history plus 1 new zone at a later second.
        fs::remove_file(&path).unwrap();
        assert_eq!(
            tail.pump_outcome(&path, 1).unwrap(),
            PumpOutcome::Missing { reset: true }
        );

        fs::write(
            &path,
            concat!(
                "2026/12/05 12:00:00 100 [INFO Client 1] [SCENE] Set Source [Clearfell]\n",
                "2026/12/05 12:00:01 101 [INFO Client 1] : Hero is now level 10\n",
                "2026/12/05 12:00:01 102 [INFO Client 1] : Hero has been slain.\n",
                "2026/12/05 12:00:05 103 [INFO Client 1] [SCENE] Set Source [Hunting Grounds]\n",
            ),
        )
        .unwrap();
        assert_eq!(
            tail.pump_outcome(&path, 2).unwrap(),
            PumpOutcome::Ready {
                reset: false,
                events: vec![LogEvent::Zone {
                    name: "Hunting Grounds".into(),
                    at: 2,
                }],
            }
        );

        // Simulated rotation to a smaller fresh file keeping only one old line + one new level-up.
        fs::write(
            &path,
            concat!(
                "2026/12/05 12:00:05 103 [INFO Client 1] [SCENE] Set Source [Hunting Grounds]\n",
                "2026/12/05 12:00:09 104 [INFO Client 1] : Hero is now level 11\n",
            ),
        )
        .unwrap();
        assert_eq!(
            tail.pump_outcome(&path, 3).unwrap(),
            PumpOutcome::Ready {
                reset: true,
                events: vec![LogEvent::Level { level: 11, at: 3 }],
            }
        );
    }

    #[test]
    fn log_status_transitions_dedupe_repeated_messages() {
        let mut tail = Tail::default();
        assert!(next_status(&mut tail, 7, "waiting", "Waiting".into()).is_some());
        assert!(next_status(&mut tail, 7, "waiting", "Waiting".into()).is_none());
        assert!(next_status(&mut tail, 7, "watching", "Watching".into()).is_some());
        tail.reset_stream();
        assert!(next_status(&mut tail, 7, "watching", "Watching".into()).is_none());
    }

    #[test]
    fn full_audit_logs_regressions_class_levelup_bom_and_unknown_scene() {
        assert_eq!(
            parse_line(
                "2026/12/15 10:00:00 100 [INFO Client 1] : ColdBuild (Ranger) is now level 15",
                1
            ),
            Some(LogEvent::Level { level: 15, at: 1 })
        );
        assert_eq!(
            parse_line(
                "2026/12/15 10:00:00 100 [INFO Client 1] : ColdBuild (Witch Hunter) is now level 60",
                2
            ),
            Some(LogEvent::Level { level: 60, at: 2 })
        );
        assert_eq!(
            parse_line(
                "2026/12/15 10:00:00 100 [INFO Client 1] [SCENE] Set Source [(unknown)]",
                3
            ),
            None
        );
        assert_eq!(
            parse_stamp(
                "\u{FEFF}2026/12/15 10:00:00 100 [INFO Client 1] [SCENE] Set Source [Clearfell]"
            ),
            Some((2026, 12, 15, 10, 0, 0))
        );
    }
}
