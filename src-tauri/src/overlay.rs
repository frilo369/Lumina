use serde::Serialize;
use std::{
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
    thread,
};
use tauri::{
    AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewWindow,
    WebviewWindowBuilder,
};
use windows_sys::Win32::{
    Foundation::{CloseHandle, HWND, POINT, RECT},
    Graphics::Gdi::ClientToScreen,
    System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, PROCESS_QUERY_LIMITED_INFORMATION,
    },
    UI::WindowsAndMessaging::{
        GetClientRect, GetForegroundWindow, GetWindowTextW, GetWindowThreadProcessId,
    },
};

const LABEL: &str = "overlay";
pub const MAX_ITEM_BYTES: usize = 64 * 1024;

#[derive(Default)]
pub struct Overlay {
    state: Mutex<PanelState>,
    reading: AtomicBool,
}

#[derive(Default)]
struct PanelState {
    revision: u64,
    request: Option<Request>,
    creating: bool,
}

#[derive(Clone, Serialize)]
pub struct Inspection {
    id: u64,
    text: Option<String>,
    zone: Option<String>,
}

struct Request {
    inspection: Inspection,
    owner: Option<isize>,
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

fn place(window: &WebviewWindow, owner: Option<isize>) -> Result<(), String> {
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
        .or_else(|_| window.current_monitor())
        .map_err(|error| error.to_string())?
        .or_else(|| window.primary_monitor().ok().flatten())
        .ok_or("No desktop display is available.")?;
    let work = monitor.work_area();
    let work_area = Bounds {
        left: work.position.x,
        top: work.position.y,
        right: work.position.x + work.size.width as i32,
        bottom: work.position.y + work.size.height as i32,
    };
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
    window
        .set_position(position)
        .map_err(|error| error.to_string())?;
    window.set_size(size).map_err(|error| error.to_string())
}

fn request(app: &AppHandle, text: Option<String>, owner: Option<isize>) -> Result<(), String> {
    let manager = app.state::<Overlay>();
    let mut state = manager
        .state
        .lock()
        .map_err(|_| "The inspector is unavailable.")?;
    state.revision = state.revision.wrapping_add(1);
    state.request = Some(Request {
        inspection: Inspection {
            id: state.revision,
            text,
            zone: None,
        },
        owner,
    });
    if app.get_webview_window(LABEL).is_some() {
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
        let manager = app.state::<Overlay>();
        if let Ok(mut state) = manager.state.lock() {
            state.creating = false;
            if let Err(error) = result {
                state.request = None;
                let _ = app.emit_to("main", "inspection-error", error);
            }
        };
    });
    Ok(())
}

pub fn hotkey(app: &AppHandle) {
    let manager = app.state::<Overlay>();
    if manager
        .state
        .lock()
        .is_ok_and(|state| state.request.is_some())
    {
        dismiss(app);
        return;
    }
    let owner = foreground();
    if !is_game_window(owner as HWND) || manager.reading.swap(true, Ordering::AcqRel) {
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
                ui.state::<Overlay>()
                    .reading
                    .store(false, Ordering::Release);
                if foreground() == owner
                    && ui
                        .state::<Overlay>()
                        .state
                        .lock()
                        .is_ok_and(|state| state.request.is_none())
                {
                    let _ = request(&ui, text, Some(owner));
                }
            })
            .is_err()
        {
            app.state::<Overlay>()
                .reading
                .store(false, Ordering::Release);
        }
    });
}

pub fn dismiss(app: &AppHandle) {
    if let Ok(mut state) = app.state::<Overlay>().state.lock() {
        state.request = None;
    }
    if let Some(window) = app.get_webview_window(LABEL) {
        let _ = window.as_ref().hide();
        let _ = window.hide();
        let _ = app.emit_to(LABEL, "inspection-changed", ());
    }
}

pub fn has_request(app: &AppHandle) -> bool {
    app.state::<Overlay>()
        .state
        .lock()
        .is_ok_and(|state| state.request.is_some())
}

pub fn foreground_changed(app: &AppHandle) {
    let owner = app
        .state::<Overlay>()
        .state
        .lock()
        .ok()
        .and_then(|state| state.request.as_ref().and_then(|request| request.owner));
    if owner.is_some_and(|owner| owner != foreground()) {
        dismiss(app);
    }
}

#[tauri::command]
pub fn preview_overlay(window: WebviewWindow, text: Option<String>) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Inspector preview is available from the dashboard.".into());
    }
    request(
        window.app_handle(),
        text.filter(|text| text.len() <= MAX_ITEM_BYTES),
        None,
    )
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
        .request
        .as_ref()
        .map(|request| request.inspection.clone());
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
    let Some(request) = state
        .request
        .as_ref()
        .filter(|request| request.inspection.id == id)
    else {
        return Ok(());
    };
    let owner = request.owner;
    drop(state);
    if owner.is_some_and(|owner| owner != foreground()) {
        dismiss(window.app_handle());
        return Ok(());
    }
    if let Err(error) = place(&window, owner).and_then(|_| {
        window
            .as_ref()
            .show()
            .and_then(|_| window.show())
            .map_err(|error| error.to_string())
    }) {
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
}
