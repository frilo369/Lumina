use serde::Serialize;
use std::{cmp::Reverse, sync::Mutex, thread};
use tauri::{
    AppHandle, Emitter, Manager, Monitor, PhysicalPosition, PhysicalSize, WebviewWindow,
    WebviewWindowBuilder,
};
use windows_sys::Win32::{
    Foundation::{CloseHandle, HWND, POINT, RECT},
    Graphics::Gdi::ClientToScreen,
    System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, PROCESS_QUERY_LIMITED_INFORMATION,
    },
    UI::WindowsAndMessaging::{
        GetClientRect, GetForegroundWindow, GetWindowTextW, GetWindowThreadProcessId, SetWindowPos,
        SWP_HIDEWINDOW, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER, SWP_SHOWWINDOW,
    },
};

const LABEL: &str = "overlay";
pub const MAX_ITEM_BYTES: usize = 64 * 1024;

#[derive(Default)]
pub struct Overlay {
    state: Mutex<PanelState>,
}

#[derive(Default)]
struct PanelState {
    revision: u64,
    inspection: Option<Inspection>,
    owner: Option<isize>,
    reading: bool,
    creating: bool,
}

#[derive(Clone, Serialize)]
pub struct Inspection {
    id: u64,
    text: Option<String>,
    zone: crate::logs::ZoneUpdate,
}

impl PanelState {
    fn begin_capture(&mut self, owner: isize) -> Option<u64> {
        if self.reading || self.owner.is_some() || self.inspection.is_some() {
            return None;
        }
        self.reading = true;
        self.owner = Some(owner);
        Some(self.revision)
    }

    fn finish_capture(&mut self, revision: u64, owner: isize) -> bool {
        self.reading = false;
        self.revision == revision && self.owner == Some(owner)
    }

    fn dismiss(&mut self) -> bool {
        self.revision = self.revision.wrapping_add(1);
        self.owner = None;
        self.inspection.take().is_some()
    }
}

fn is_game_window(window: HWND) -> bool {
    if window.is_null() {
        return false;
    }
    let mut title = [0u16; 64];
    let size = unsafe { GetWindowTextW(window, title.as_mut_ptr(), title.len() as i32) };
    if size <= 0
        || !String::from_utf16_lossy(&title[..size as usize])
            .trim()
            .eq_ignore_ascii_case("Path of Exile 2")
    {
        return false;
    }
    // This asks Windows for executable identity. It never reads process memory.
    let mut pid = 0;
    let mut path = [0u16; 1024];
    let mut length = path.len() as u32;
    unsafe {
        GetWindowThreadProcessId(window, &mut pid);
        let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if process.is_null() {
            return false;
        }
        let read = QueryFullProcessImageNameW(process, 0, path.as_mut_ptr(), &mut length);
        CloseHandle(process);
        if read == 0 {
            return false;
        }
    }
    let path = String::from_utf16_lossy(&path[..length as usize]).to_ascii_lowercase();
    matches!(
        path.rsplit(['\\', '/']).next(),
        Some(
            "pathofexile.exe"
                | "pathofexilesteam.exe"
                | "pathofexile_x64.exe"
                | "pathofexile_x64steam.exe"
                | "pathofexileeg.com.exe"
                | "pathofexileepic.exe"
                | "pathofexile2.exe"
                | "pathofexile2steam.exe"
        )
    )
}

fn foreground() -> isize {
    unsafe { GetForegroundWindow() as isize }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct Bounds {
    left: i32,
    top: i32,
    right: i32,
    bottom: i32,
}

impl Bounds {
    fn from_monitor(monitor: &Monitor) -> Self {
        let work = monitor.work_area();
        Self {
            left: work.position.x,
            top: work.position.y,
            right: work.position.x + work.size.width as i32,
            bottom: work.position.y + work.size.height as i32,
        }
    }

    fn contains(self, x: i32, y: i32) -> bool {
        x >= self.left && x < self.right && y >= self.top && y < self.bottom
    }

    fn intersect(self, rhs: Self) -> Option<Self> {
        let area = Self {
            left: self.left.max(rhs.left),
            top: self.top.max(rhs.top),
            right: self.right.min(rhs.right),
            bottom: self.bottom.min(rhs.bottom),
        };
        (area.left < area.right && area.top < area.bottom).then_some(area)
    }

    fn monitor_priority(self, owner: Option<Self>, (x, y): (i32, i32)) -> (u64, Reverse<i64>) {
        let overlap = owner
            .and_then(|owner| self.intersect(owner))
            .map_or(0, |bounds| {
                u64::from(bounds.left.abs_diff(bounds.right))
                    * u64::from(bounds.top.abs_diff(bounds.bottom))
            });
        let horizontal = x.abs_diff(x.clamp(self.left, self.right));
        let vertical = y.abs_diff(y.clamp(self.top, self.bottom));
        (
            overlap,
            Reverse(i64::from(horizontal) + i64::from(vertical)),
        )
    }
}

fn placement(
    area: Bounds,
    anchor: (i32, i32),
    size: (i32, i32),
    gap: i32,
) -> (PhysicalPosition<i32>, PhysicalSize<u32>) {
    let (x, y) = anchor;
    let width = size.0.min(area.right - area.left).max(1);
    let height = size.1.min(area.bottom - area.top).max(1);
    let side = if x + gap + width <= area.right {
        x + gap
    } else {
        x - gap - width
    };
    (
        PhysicalPosition::new(
            side.clamp(area.left, area.right - width),
            (y - gap).clamp(area.top, area.bottom - height),
        ),
        PhysicalSize::new(width as u32, height as u32),
    )
}

fn client_bounds(owner: isize) -> Option<Bounds> {
    let window = owner as HWND;
    let mut rect = RECT::default();
    let mut origin = POINT::default();
    if unsafe { GetClientRect(window, &mut rect) } == 0
        || unsafe { ClientToScreen(window, &mut origin) } == 0
        || rect.right <= 0
        || rect.bottom <= 0
    {
        return None;
    }
    Some(Bounds {
        left: origin.x,
        top: origin.y,
        right: origin.x + rect.right,
        bottom: origin.y + rect.bottom,
    })
}

fn show_panel(window: &WebviewWindow, owner: Option<isize>) -> Result<(), String> {
    let cursor = window
        .cursor_position()
        .map_err(|error| error.to_string())?;
    let owner_bounds = owner.and_then(client_bounds);
    let mut anchor = (cursor.x.round() as i32, cursor.y.round() as i32);
    if let Some(bounds) = owner_bounds {
        if !bounds.contains(anchor.0, anchor.1) {
            anchor = (
                bounds.left + (bounds.right - bounds.left) / 2,
                bounds.top + (bounds.bottom - bounds.top) / 2,
            );
        }
    }

    let monitor = window
        .monitor_from_point(f64::from(anchor.0), f64::from(anchor.1))
        .ok()
        .flatten()
        .or_else(|| {
            // A window can span displays whose combined center falls in a desktop gap.
            window
                .available_monitors()
                .ok()?
                .into_iter()
                .max_by_key(|monitor| {
                    Bounds::from_monitor(monitor).monitor_priority(owner_bounds, anchor)
                })
        })
        .or_else(|| window.current_monitor().ok().flatten())
        .or_else(|| window.primary_monitor().ok().flatten())
        .ok_or("No desktop display is available.")?;
    let work_area = Bounds::from_monitor(&monitor);
    let area = owner_bounds
        .and_then(|bounds| bounds.intersect(work_area))
        .unwrap_or(work_area);
    let config = window
        .app_handle()
        .config()
        .app
        .windows
        .iter()
        .find(|entry| entry.label == LABEL)
        .ok_or("Inspector window configuration is missing.")?;
    let scale = monitor.scale_factor();
    let dimensions = (
        (config.width * scale).round() as i32,
        (config.height * scale).round() as i32,
    );
    let (position, size) = placement(area, anchor, dimensions, (16.0 * scale).round() as i32);
    // Showing the WebView or its host with SW_SHOW can briefly take keyboard focus.
    // Keep the child visible inside its host and present only the host without activation.
    let hwnd = window.hwnd().map_err(|error| error.to_string())?;
    let shown = unsafe {
        SetWindowPos(
            hwnd.0,
            std::ptr::null_mut(),
            position.x,
            position.y,
            size.width as i32,
            size.height as i32,
            SWP_NOACTIVATE | SWP_NOZORDER | SWP_SHOWWINDOW,
        )
    };
    if shown == 0 {
        return Err(std::io::Error::last_os_error().to_string());
    }
    Ok(())
}

fn request(app: &AppHandle, text: Option<String>, owner: Option<isize>) -> Result<(), String> {
    let manager = app.state::<Overlay>();
    let mut state = manager
        .state
        .lock()
        .map_err(|_| "The inspector is unavailable.")?;
    state.revision = state.revision.wrapping_add(1);
    state.owner = owner;
    state.inspection = Some(Inspection {
        id: state.revision,
        text,
        zone: Default::default(),
    });
    if app.get_webview_window(LABEL).is_some() {
        drop(state);
        return app
            .emit_to(LABEL, "inspection-changed", ())
            .map_err(|error| error.to_string());
    }
    if state.creating {
        return Ok(());
    }
    state.creating = true;
    drop(state);
    let app = app.clone();
    thread::spawn(move || {
        // WebView2 window creation is asynchronous with respect to Windows' event loop.
        let result = app
            .config()
            .app
            .windows
            .iter()
            .find(|entry| entry.label == LABEL)
            .ok_or_else(|| "Inspector window configuration is missing.".to_owned())
            .and_then(|config| {
                WebviewWindowBuilder::from_config(&app, config)
                    .and_then(WebviewWindowBuilder::build)
                    .map_err(|error| error.to_string())
            });
        let ui = app.clone();
        let _ = app.run_on_main_thread(move || {
            if let Ok(mut state) = ui.state::<Overlay>().state.lock() {
                state.creating = false;
            }
            if let Err(error) = result {
                dismiss(&ui);
                let _ = ui.emit_to("main", "inspection-error", error);
            }
        });
    });
    Ok(())
}

pub fn hotkey(app: &AppHandle) {
    let manager = app.state::<Overlay>();
    if manager
        .state
        .lock()
        .is_ok_and(|state| state.inspection.is_some() || state.owner.is_some())
    {
        dismiss(app);
        return;
    }
    let owner = foreground();
    if !is_game_window(owner as HWND) {
        return;
    }
    let Some(revision) = manager
        .state
        .lock()
        .ok()
        .and_then(|mut state| state.begin_capture(owner))
    else {
        return;
    };
    if let Err(error) = crate::focus::start(app) {
        if let Ok(mut state) = manager.state.lock() {
            state.finish_capture(revision, owner);
        }
        dismiss(app);
        let _ = app.emit_to("main", "inspection-error", error);
        return;
    }
    let app = app.clone();
    thread::spawn(move || {
        let text = if foreground() == owner {
            arboard::Clipboard::new()
                .and_then(|mut clipboard| clipboard.get_text())
                .ok()
                .filter(|text| {
                    text.len() <= MAX_ITEM_BYTES && text.trim_start().starts_with("Item Class:")
                })
        } else {
            None
        };
        let ui = app.clone();
        if app
            .run_on_main_thread(move || {
                let current = ui
                    .state::<Overlay>()
                    .state
                    .lock()
                    .is_ok_and(|mut state| state.finish_capture(revision, owner));
                if current {
                    if foreground() != owner {
                        dismiss(&ui);
                    } else if let Err(error) = request(&ui, text, Some(owner)) {
                        dismiss(&ui);
                        let _ = ui.emit_to("main", "inspection-error", error);
                    }
                }
            })
            .is_err()
        {
            if let Ok(mut state) = app.state::<Overlay>().state.lock() {
                state.finish_capture(revision, owner);
            }
        }
    });
}

pub fn dismiss(app: &AppHandle) {
    let was_open = app
        .state::<Overlay>()
        .state
        .lock()
        .is_ok_and(|mut state| state.dismiss());
    crate::focus::stop();
    if was_open {
        if let Some(window) = app.get_webview_window(LABEL) {
            if let Ok(hwnd) = window.hwnd() {
                unsafe {
                    SetWindowPos(
                        hwnd.0,
                        std::ptr::null_mut(),
                        0,
                        0,
                        0,
                        0,
                        SWP_HIDEWINDOW | SWP_NOACTIVATE | SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER,
                    )
                };
            }
            let _ = app.emit_to(LABEL, "inspection-changed", ());
        }
    }
}

pub fn has_request(app: &AppHandle) -> bool {
    app.state::<Overlay>()
        .state
        .lock()
        .is_ok_and(|state| state.inspection.is_some())
}

pub fn foreground_changed(app: &AppHandle, foreground: isize) {
    let owner = app
        .state::<Overlay>()
        .state
        .lock()
        .ok()
        .and_then(|state| state.owner);
    if owner.is_some_and(|owner| owner != foreground) {
        dismiss(app);
    }
}

#[tauri::command]
pub fn preview_overlay(window: WebviewWindow, text: Option<String>) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Inspector preview is available from the dashboard.".into());
    }
    crate::focus::stop();
    let result = request(
        window.app_handle(),
        text.filter(|text| text.len() <= MAX_ITEM_BYTES),
        None,
    );
    if result.is_err() {
        dismiss(window.app_handle());
    }
    result
}

#[tauri::command]
pub fn read_inspection(window: WebviewWindow) -> Result<Option<Inspection>, String> {
    if window.label() != LABEL {
        return Err("This request belongs to the inspector.".into());
    }
    let mut inspection = window
        .state::<Overlay>()
        .state
        .lock()
        .map_err(|_| "The inspector is unavailable.")?
        .inspection
        .clone();
    if let Some(inspection) = &mut inspection {
        inspection.zone = crate::logs::current_zone(window.app_handle());
    }
    Ok(inspection)
}

#[tauri::command]
pub fn show_inspection(window: WebviewWindow, id: u64) -> Result<(), String> {
    if window.label() != LABEL {
        return Err("This request belongs to the inspector.".into());
    }
    let manager = window.state::<Overlay>();
    let state = manager
        .state
        .lock()
        .map_err(|_| "The inspector is unavailable.")?;
    if state
        .inspection
        .as_ref()
        .is_none_or(|inspection| inspection.id != id)
    {
        return Ok(());
    }
    let owner = state.owner;
    drop(state);
    if owner.is_some_and(|owner| owner != foreground()) {
        dismiss(window.app_handle());
        return Ok(());
    }
    if let Err(error) = show_panel(&window, owner) {
        dismiss(window.app_handle());
        return Err(error);
    }
    Ok(())
}

#[tauri::command]
pub fn dismiss_overlay(window: WebviewWindow) {
    if window.label() == LABEL {
        dismiss(window.app_handle());
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dismiss_invalidates_in_flight_clipboard_reads() {
        let mut state = PanelState::default();
        let first = state.begin_capture(42).unwrap();
        assert!(!state.dismiss());
        assert!(state.begin_capture(42).is_none());
        assert!(!state.finish_capture(first, 42));
        let next = state.begin_capture(42).unwrap();
        assert_ne!(first, next);
        assert!(state.finish_capture(next, 42));
    }

    #[test]
    fn places_panel_left_of_cursor_on_negative_coordinates() {
        let area = Bounds {
            left: -1440,
            top: -20,
            right: 0,
            bottom: 980,
        };
        let (position, size) = placement(area, (-10, 970), (642, 720), 24);
        assert_eq!(position, PhysicalPosition::new(-676, 260));
        assert_eq!(size, PhysicalSize::new(642, 720));
    }

    #[test]
    fn keeps_panel_inside_small_game_client_and_display_intersection() {
        let display = Bounds {
            left: 0,
            top: 0,
            right: 1920,
            bottom: 1040,
        };
        let game = Bounds {
            left: 1600,
            top: 700,
            right: 2050,
            bottom: 1200,
        };
        let (position, size) = placement(
            display.intersect(game).unwrap(),
            (1790, 840),
            (428, 480),
            16,
        );
        assert_eq!(position, PhysicalPosition::new(1600, 700));
        assert_eq!(size, PhysicalSize::new(320, 340));
    }

    #[test]
    fn selects_the_display_with_game_overlap_when_anchor_is_in_a_gap() {
        let left = Bounds {
            left: -1920,
            top: 0,
            right: -640,
            bottom: 900,
        };
        let right = Bounds {
            left: 0,
            top: 0,
            right: 1920,
            bottom: 1040,
        };
        let game = Bounds {
            left: -1000,
            top: 30,
            right: 180,
            bottom: 700,
        };
        let anchor = (-410, 365);
        assert!(
            left.monitor_priority(Some(game), anchor) > right.monitor_priority(Some(game), anchor)
        );
        assert!(
            right.monitor_priority(None, (-100, 365)) > left.monitor_priority(None, (-100, 365))
        );
    }
}
