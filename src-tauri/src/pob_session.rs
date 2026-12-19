//! A long-lived PoB2 worker for the interactive planner.
//!
//! The worker is the same sandboxed engine as the one-shot `--pob-worker`, started with
//! `--pob-session`. It keeps one build loaded and answers one JSON request per line, so edits
//! recalculate without reloading PoB2's game data.

use crate::pob::{self, CREATE_NO_WINDOW, MAX_RESULT};
use mlua::Function;
use serde_json::{json, Value};
use std::{
    io::{self, BufRead, BufReader, Read, Write},
    os::windows::process::CommandExt,
    process::{Child, ChildStdin, Command, Stdio},
    sync::{
        mpsc::{self, Receiver, RecvTimeoutError},
        Mutex, OnceLock,
    },
    thread,
    time::{Duration, Instant},
};

/// Largest request line: a 2 MB build XML plus JSON framing and escapes.
const MAX_REQUEST: usize = 6 * 1024 * 1024;
const IDLE_LIMIT: Duration = Duration::from_secs(30 * 60);
/// Heap size above which the worker collects garbage between requests.
const GC_THRESHOLD: usize = 280 * 1024 * 1024;

/// Runs inside the worker process.
pub fn worker() {
    let lua = match pob::engine().and_then(|lua| {
        lua.load(include_str!("pob-items.lua"))
            .set_name("Lumina PoB2 items")
            .exec()?;
        lua.load(include_str!("pob-calcs.lua"))
            .set_name("Lumina PoB2 calculations")
            .exec()?;
        lua.load(include_str!("pob-session.lua"))
            .set_name("Lumina PoB2 session")
            .exec()?;
        Ok(lua)
    }) {
        Ok(lua) => lua,
        Err(error) => {
            if cfg!(debug_assertions) {
                eprintln!("{error}");
            }
            let _ = writeln!(io::stdout(), "{}", json!({"error": pob::public_error("")}));
            return;
        }
    };
    let run: Function = match lua.globals().get("lumina_session") {
        Ok(run) => run,
        Err(_) => return,
    };
    let stdin = io::stdin();
    let mut input = stdin.lock();
    let mut line = Vec::new();
    loop {
        line.clear();
        match (&mut input)
            .take(MAX_REQUEST as u64 + 1)
            .read_until(b'\n', &mut line)
        {
            Ok(0) | Err(_) => return,
            Ok(_) => {}
        }
        let reply = if line.len() > MAX_REQUEST {
            json!({"error": "The planner request is too large."}).to_string()
        } else {
            let call = |text: &str| {
                run.call::<String>(text.trim_end())
                    .map_err(|error| error.to_string())
            };
            match std::str::from_utf8(&line)
                .map_err(|error| error.to_string())
                .and_then(|text| match call(text) {
                    // LuaJIT has no emergency collection: garbage from a large ranking can
                    // reach the memory limit, so collect it and retry the request once.
                    Err(detail) if detail.contains("not enough memory") => {
                        let _ = lua.gc_collect();
                        call(text)
                    }
                    result => result,
                }) {
                Ok(text) => text,
                Err(detail) => {
                    if cfg!(debug_assertions) {
                        eprintln!("{detail}");
                    }
                    json!({"error": pob::public_error(&detail)}).to_string()
                }
            }
        };
        // Keep headroom for the next request: a loaded build uses about 175 MiB of the 440 MiB limit.
        if lua.used_memory() > GC_THRESHOLD {
            let _ = lua.gc_collect();
        }
        let mut out = io::stdout().lock();
        if writeln!(out, "{reply}").is_err() || out.flush().is_err() {
            return;
        }
    }
}

struct Worker {
    child: Child,
    stdin: ChildStdin,
    replies: Receiver<Result<Value, CallError>>,
    used: Instant,
}

#[derive(Debug, PartialEq)]
enum CallError {
    Protocol(&'static str),
    Request(String),
}

impl From<CallError> for String {
    fn from(error: CallError) -> Self {
        match error {
            CallError::Protocol(message) => message.to_owned(),
            CallError::Request(message) => message,
        }
    }
}

fn read_reply(reader: &mut impl BufRead) -> Result<Value, CallError> {
    let mut line = Vec::new();
    reader
        .take(MAX_RESULT as u64 + 1)
        .read_until(b'\n', &mut line)
        .map_err(|_| CallError::Protocol("The PoB2 worker stopped unexpectedly."))?;
    if line.len() > MAX_RESULT {
        return Err(CallError::Protocol(
            "The build exceeds the PoB2 output limit.",
        ));
    }
    if line.is_empty() {
        return Err(CallError::Protocol("The PoB2 worker stopped unexpectedly."));
    }
    let invalid = || CallError::Protocol("PoB2 did not return a calculation.");
    if line.last() != Some(&b'\n') {
        return Err(invalid());
    }
    let value: Value = serde_json::from_slice(&line).map_err(|_| invalid())?;
    let reply = value.as_object().ok_or_else(invalid)?;
    if let Some(error) = reply.get("error") {
        return Err(CallError::Request(
            error.as_str().ok_or_else(invalid)?.to_owned(),
        ));
    }
    Ok(value)
}

impl Worker {
    fn start() -> Result<Self, String> {
        let executable =
            std::env::current_exe().map_err(|_| "Could not locate the PoB2 worker.")?;
        let mut child = Command::new(executable)
            .arg("--pob-session")
            .creation_flags(CREATE_NO_WINDOW)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(if cfg!(debug_assertions) {
                Stdio::inherit()
            } else {
                Stdio::null()
            })
            .spawn()
            .map_err(|_| "Could not launch the local PoB2 worker.")?;
        let stdin = child.stdin.take().expect("piped input");
        let stdout = child.stdout.take().expect("piped output");
        let (sender, replies) = mpsc::channel();
        thread::spawn(move || {
            let mut reader = BufReader::new(stdout);
            loop {
                let result = read_reply(&mut reader);
                let done = matches!(result, Err(CallError::Protocol(_)));
                if sender.send(result).is_err() || done {
                    return;
                }
            }
        });
        Ok(Self {
            child,
            stdin,
            replies,
            used: Instant::now(),
        })
    }

    fn call(&mut self, request: &Value, timeout: Duration) -> Result<Value, CallError> {
        let mut bytes = serde_json::to_vec(request)
            .map_err(|_| CallError::Request("Could not encode the request.".into()))?;
        if bytes.len() >= MAX_REQUEST {
            return Err(CallError::Request(
                "The planner request is too large.".into(),
            ));
        }
        bytes.push(b'\n');
        self.used = Instant::now();
        self.stdin
            .write_all(&bytes)
            .and_then(|_| self.stdin.flush())
            .map_err(|_| CallError::Protocol("The PoB2 worker stopped unexpectedly."))?;
        match self.replies.recv_timeout(timeout) {
            Ok(reply) => reply,
            Err(RecvTimeoutError::Disconnected) => {
                Err(CallError::Protocol("The PoB2 worker stopped unexpectedly."))
            }
            Err(RecvTimeoutError::Timeout) => Err(CallError::Protocol(
                "PoB2 took too long to calculate this build.",
            )),
        }
    }
}

impl Drop for Worker {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

/// The open planner build, kept so a crashed or idle worker can be restored.
#[derive(Clone)]
pub struct Loaded {
    pub id: String,
    pub draft: String,
    pub base: String,
}

#[derive(Default)]
struct Session {
    worker: Option<Worker>,
    loaded: Option<Loaded>,
    /// Set when the worker had to be restarted, so undo history was lost.
    restarted: bool,
}

fn session() -> &'static Mutex<Session> {
    static SESSION: OnceLock<Mutex<Session>> = OnceLock::new();
    SESSION.get_or_init(|| {
        thread::spawn(|| loop {
            thread::sleep(Duration::from_secs(60));
            if let Ok(mut state) = session().lock() {
                if state
                    .worker
                    .as_ref()
                    .is_some_and(|worker| worker.used.elapsed() > IDLE_LIMIT)
                {
                    state.worker = None;
                }
            }
        });
        Mutex::new(Session::default())
    })
}

fn timeout_for(cmd: &str) -> Duration {
    match cmd {
        "open" | "node_power" | "gem_power" | "rank_anoints" | "geometry" => {
            Duration::from_secs(60)
        }
        _ => Duration::from_secs(22),
    }
}

impl Session {
    fn ensure(&mut self) -> Result<&mut Worker, String> {
        if self.worker.is_none() {
            let mut worker = Worker::start()?;
            if let Some(loaded) = &self.loaded {
                worker.call(
                    &json!({"cmd": "open", "xml": loaded.draft, "base": loaded.base}),
                    timeout_for("open"),
                )?;
                self.restarted = true;
            }
            self.worker = Some(worker);
        }
        Ok(self.worker.as_mut().expect("worker started"))
    }

    fn call(&mut self, request: &Value) -> Result<Value, String> {
        let cmd = request
            .get("cmd")
            .and_then(Value::as_str)
            .unwrap_or_default();
        let timeout = timeout_for(cmd);
        let result = self.ensure()?.call(request, timeout);
        if matches!(result, Err(CallError::Protocol(_))) {
            // The stream is unusable. The next call reopens the last known draft.
            self.worker = None;
        }
        result.map_err(String::from)
    }
}

/// Sends one request to the planner worker. When both locks are needed, take the library first.
pub fn request(request: Value) -> Result<Value, String> {
    let mut state = session()
        .lock()
        .map_err(|_| "The planner engine is unavailable.")?;
    state.call(&request)
}

/// Opens a build in the worker and remembers it for recovery.
pub fn open(loaded: Loaded, creation: Option<Value>) -> Result<Value, String> {
    let mut state = session()
        .lock()
        .map_err(|_| "The planner engine is unavailable.")?;
    let request = match creation {
        Some(creation) => json!({"cmd": "open", "creation": creation}),
        None => json!({"cmd": "open", "xml": loaded.draft, "base": loaded.base}),
    };
    let previous = state.loaded.take();
    match state.call(&request) {
        Ok(result) => {
            state.loaded = Some(loaded);
            state.restarted = false;
            Ok(result)
        }
        Err(err) => {
            state.worker = None;
            state.loaded = previous;
            Err(err)
        }
    }
}

/// Runs a read-only query against the open build without clearing `restarted`.
pub fn query(id: &str, request: Value) -> Result<Value, String> {
    let mut state = session()
        .lock()
        .map_err(|_| "The planner engine is unavailable.")?;
    if state.loaded.as_ref().is_none_or(|loaded| loaded.id != id) {
        return Err("Open this build in the planner first.".into());
    }
    state.call(&request)
}

/// Runs a request against the open build and records the worker's new draft XML.
pub fn edit(id: &str, request: Value) -> Result<(Value, bool), String> {
    let mut state = session()
        .lock()
        .map_err(|_| "The planner engine is unavailable.")?;
    if state.loaded.as_ref().is_none_or(|loaded| loaded.id != id) {
        return Err("Open this build in the planner first.".into());
    }
    let mut result = state.call(&request)?;
    let clean = result.get("clean").and_then(Value::as_bool) == Some(true);
    if let Some(xml) = result
        .as_object_mut()
        .and_then(|data| data.remove("xml"))
        .and_then(|xml| xml.as_str().map(str::to_owned))
    {
        if let Some(loaded) = state.loaded.as_mut() {
            // Back at the saved build (for example after undoing every edit): no draft.
            loaded.draft = if clean { loaded.base.clone() } else { xml };
        }
    }
    let restarted = std::mem::take(&mut state.restarted);
    Ok((result, restarted))
}

/// The open build, if any.
pub fn loaded() -> Option<Loaded> {
    session().lock().ok().and_then(|state| state.loaded.clone())
}

/// Updates the recovery copy after the library saves or reverts the open build.
pub fn set_loaded(loaded: Option<Loaded>) {
    if let Ok(mut state) = session().lock() {
        state.loaded = loaded;
    }
}

/// Restores the recovery copy and drops any half-mutated worker so the next call recovers cleanly.
pub fn restore_loaded(loaded: Option<Loaded>) {
    if let Ok(mut state) = session().lock() {
        state.worker = None;
        state.loaded = loaded;
    }
}

/// Stops the worker, for example when Lumina quits.
pub fn shutdown() {
    if let Ok(mut state) = session().lock() {
        state.worker = None;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn oversized_reply_leaves_unread_bytes_and_marks_the_stream_unusable() {
        let mut bytes = vec![b' '; MAX_RESULT + 8];
        bytes.extend_from_slice(b"{}\n{}\n");
        let mut reader = bytes.as_slice();
        assert_eq!(
            read_reply(&mut reader),
            Err(CallError::Protocol(
                "The build exceeds the PoB2 output limit."
            ))
        );
        assert_eq!(reader, b"       {}\n{}\n");
    }

    #[test]
    fn malformed_replies_are_fatal_but_a_worker_refusal_keeps_framing() {
        for mut reply in [
            b"{}".as_slice(),
            b"bad json\n",
            b"null\n",
            b"{\"error\":42}\n",
        ] {
            assert!(matches!(
                read_reply(&mut reply),
                Err(CallError::Protocol(_))
            ));
        }
        let mut replies = b"{\"error\":\"Scenario: reason\"}\n{\"ok\":true}\n".as_slice();
        assert_eq!(
            read_reply(&mut replies),
            Err(CallError::Request("Scenario: reason".into()))
        );
        assert_eq!(read_reply(&mut replies), Ok(json!({"ok": true})));
    }
}
