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
        GetAncestor, GetClientRect, GetForegroundWindow, GetWindowLongPtrW, GetWindowTextW,
        GetWindowThreadProcessId, SetForegroundWindow, SetWindowLongPtrW, SetWindowPos, GA_ROOT,
        GWL_EXSTYLE, HWND_TOPMOST, SWP_FRAMECHANGED, SWP_HIDEWINDOW, SWP_NOACTIVATE, SWP_NOMOVE,
        SWP_NOSIZE, SWP_NOZORDER, SWP_SHOWWINDOW, WS_EX_APPWINDOW, WS_EX_NOACTIVATE,
        WS_EX_TOOLWINDOW,
    },
};

const LABEL: &str = "overlay";
pub const MAX_ITEM_BYTES: usize = 64 * 1024;

#[derive(Default)]
pub struct Overlay {
    state: Mutex<PanelState>,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum OverlaySize {
    #[default]
    Small,
    Medium,
    Large,
}

impl OverlaySize {
    pub fn parse(raw: &str) -> Result<Self, String> {
        match raw.trim().to_ascii_lowercase().as_str() {
            "small" => Ok(Self::Small),
            "medium" => Ok(Self::Medium),
            "large" => Ok(Self::Large),
            _ => Err("Choose small, medium, or large for the overlay size.".into()),
        }
    }

    pub fn dimensions(self) -> (f64, f64) {
        match self {
            Self::Small => (960.0, 640.0),
            Self::Medium => (1120.0, 740.0),
            Self::Large => (1280.0, 840.0),
        }
    }
}

#[derive(Default)]
struct PanelState {
    revision: u64,
    inspection: Option<Inspection>,
    owner: Option<isize>,
    reading: bool,
    creating: bool,
    overlay_focused: bool,
    active_tab: Option<&'static str>,
    pending_tab: Option<&'static str>,
    size: OverlaySize,
}

#[derive(Clone, Serialize)]
pub struct Inspection {
    id: u64,
    text: Option<String>,
    zone: crate::logs::ZoneUpdate,
    #[serde(skip_serializing_if = "Option::is_none")]
    tab: Option<&'static str>,
}

pub fn validate_tab(tab: &str) -> Result<&'static str, String> {
    match tab.trim() {
        "item" => Ok("item"),
        "currency" => Ok("currency"),
        "field" => Ok("field"),
        "build" => Ok("build"),
        _ => Err("Choose a valid overlay tab: item, currency, field, or build.".into()),
    }
}

impl PanelState {
    fn begin_capture(&mut self, owner: isize) -> Option<u64> {
        if self.reading || self.owner.is_some() || self.inspection.is_some() {
            return None;
        }
        self.reading = true;
        self.owner = Some(owner);
        self.overlay_focused = false;
        self.active_tab = None;
        self.pending_tab = None;
        Some(self.revision)
    }

    fn finish_capture(&mut self, revision: u64, owner: isize) -> bool {
        self.reading = false;
        self.revision == revision && self.owner == Some(owner)
    }

    fn handle_foreground_change(&mut self, foreground: isize, overlay: Option<isize>) -> bool {
        let Some(owner) = self.owner else {
            return false;
        };
        if overlay.is_some_and(|hwnd| hwnd != 0 && hwnd == foreground) {
            self.overlay_focused = true;
            return false;
        }
        if foreground == owner {
            return self.overlay_focused;
        }
        true
    }

    fn focus_for_input(&mut self) -> bool {
        if self.inspection.is_none() {
            return false;
        }
        self.overlay_focused = true;
        true
    }

    fn dismiss(&mut self) -> (bool, Option<isize>) {
        let restore_owner = if self.overlay_focused {
            self.owner
        } else {
            None
        };
        self.revision = self.revision.wrapping_add(1);
        self.owner = None;
        self.overlay_focused = false;
        self.active_tab = None;
        self.pending_tab = None;
        (self.inspection.take().is_some(), restore_owner)
    }
}

fn is_game_window(window: HWND) -> bool {
    if window.is_null() {
        return false;
    }
    let mut title = [0u16; 64];
    let size = unsafe { GetWindowTextW(window, title.as_mut_ptr(), title.len() as i32) };
    if size <= 0 {
        return false;
    }
    let heading = String::from_utf16_lossy(&title[..size as usize]);
    let heading = heading.trim();
    let mut pid = 0;
    unsafe {
        GetWindowThreadProcessId(window, &mut pid);
    }
    if heading == "Lumina Smoke Test Window"
        && std::env::var("LUMINA_TEST_OWNER_PID")
            .ok()
            .and_then(|value| value.parse::<u32>().ok())
            .is_some_and(|expected| expected != 0 && expected == pid)
    {
        return true;
    }
    if !heading.eq_ignore_ascii_case("Path of Exile 2") {
        return false;
    }
    // This asks Windows for executable identity. It never reads process memory.
    let mut path = [0u16; 1024];
    let mut length = path.len() as u32;
    unsafe {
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
                | "pathofexileegs.exe"
                | "pathofexile_x64egs.exe"
                | "pathofexileepic.exe"
                | "pathofexile2.exe"
                | "pathofexile2_x64.exe"
                | "pathofexile2steam.exe"
                | "pathofexile2_x64steam.exe"
        )
    )
}

fn foreground() -> isize {
    unsafe { GetForegroundWindow() as isize }
}

fn is_same_top_level(candidate: isize, target: isize) -> bool {
    if candidate == 0 || target == 0 {
        return false;
    }
    if candidate == target {
        return true;
    }
    let root = unsafe { GetAncestor(candidate as HWND, GA_ROOT) } as isize;
    root == target
}

fn desired_overlay_ex_style(current: isize) -> isize {
    let required = (WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW) as isize;
    (current | required) & !(WS_EX_APPWINDOW as isize)
}

fn ensure_overlay_styles(hwnd: HWND) -> bool {
    let current = unsafe { GetWindowLongPtrW(hwnd, GWL_EXSTYLE) };
    let desired = desired_overlay_ex_style(current);
    if desired != current {
        unsafe {
            SetWindowLongPtrW(hwnd, GWL_EXSTYLE, desired);
        }
        true
    } else {
        false
    }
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

fn placement(area: Bounds, size: (i32, i32)) -> (PhysicalPosition<i32>, PhysicalSize<u32>) {
    let available_w = (area.right - area.left).max(1);
    let available_h = (area.bottom - area.top).max(1);
    let width = size.0.min(available_w).max(1);
    let height = size.1.min(available_h).max(1);
    let x = area.left + (available_w - width) / 2;
    let y = area.top + (available_h - height) / 2;
    (
        PhysicalPosition::new(x, y),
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
    let owner_bounds = owner.and_then(client_bounds);
    let anchor = owner_bounds
        .map(|bounds| {
            (
                bounds.left + (bounds.right - bounds.left) / 2,
                bounds.top + (bounds.bottom - bounds.top) / 2,
            )
        })
        .or_else(|| {
            window
                .cursor_position()
                .ok()
                .map(|cursor| (cursor.x.round() as i32, cursor.y.round() as i32))
        })
        .or_else(|| {
            window.primary_monitor().ok().flatten().map(|monitor| {
                let area = Bounds::from_monitor(&monitor);
                (
                    area.left + (area.right - area.left) / 2,
                    area.top + (area.bottom - area.top) / 2,
                )
            })
        })
        .unwrap_or((0, 0));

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
    let panel_size = window
        .state::<Overlay>()
        .state
        .lock()
        .map_or(OverlaySize::Small, |state| state.size);
    let (logical_w, logical_h) = panel_size.dimensions();
    let scale = monitor.scale_factor();
    let dimensions = (
        (logical_w * scale).round() as i32,
        (logical_h * scale).round() as i32,
    );
    let (position, size) = placement(area, dimensions);
    // Showing the WebView or its host with SW_SHOW can briefly take keyboard focus.
    // Enforce non-activating tool-window styles and re-assert HWND_TOPMOST on every show so the
    // overlay stays cleanly above DX12 borderless/fullscreen-optimized gameplay without stealing focus.
    let _ = window.set_focusable(false);
    let hwnd = window.hwnd().map_err(|error| error.to_string())?;
    let style_changed = ensure_overlay_styles(hwnd.0);
    let mut flags = SWP_NOACTIVATE | SWP_SHOWWINDOW;
    if style_changed {
        flags |= SWP_FRAMECHANGED;
    }
    let shown = unsafe {
        SetWindowPos(
            hwnd.0,
            HWND_TOPMOST,
            position.x,
            position.y,
            size.width as i32,
            size.height as i32,
            flags,
        )
    };
    if shown == 0 {
        return Err(std::io::Error::last_os_error().to_string());
    }
    Ok(())
}

fn request(app: &AppHandle, text: Option<String>, owner: Option<isize>) -> Result<(), String> {
    request_with_tab(app, text, owner, None)
}

fn request_with_tab(
    app: &AppHandle,
    text: Option<String>,
    owner: Option<isize>,
    tab: Option<&'static str>,
) -> Result<(), String> {
    let manager = app.state::<Overlay>();
    let mut state = manager
        .state
        .lock()
        .map_err(|_| "The inspector is unavailable.")?;
    state.revision = state.revision.wrapping_add(1);
    state.owner = owner;
    state.overlay_focused = false;
    state.active_tab = tab;
    state.pending_tab = tab;
    state.inspection = Some(Inspection {
        id: state.revision,
        text,
        zone: Default::default(),
        tab,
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

pub fn economy_hotkey(app: &AppHandle) {
    let manager = app.state::<Overlay>();
    let existing = manager.state.lock().ok().and_then(|mut state| {
        if state.reading {
            return Some((true, None));
        }
        if state.inspection.is_some() {
            if state.active_tab == Some("currency") {
                return Some((true, None));
            }
            state.active_tab = Some("currency");
            if app.get_webview_window(LABEL).is_none() {
                state.pending_tab = Some("currency");
            }
            return Some((false, state.owner));
        }
        if state.owner.is_some() {
            return Some((true, None));
        }
        None
    });
    if let Some((should_dismiss, owner)) = existing {
        if should_dismiss {
            dismiss(app);
            return;
        }
        if let Some(window) = app.get_webview_window(LABEL) {
            if let Err(error) = show_panel(&window, owner) {
                dismiss(app);
                let _ = app.emit_to("main", "inspection-error", error);
                return;
            }
            let _ = app.emit_to(LABEL, "overlay-open-tab", "currency");
        }
        return;
    }

    let owner = foreground();
    if !is_game_window(owner as HWND) {
        return;
    }
    if let Err(error) = crate::focus::start(app) {
        dismiss(app);
        let _ = app.emit_to("main", "inspection-error", error);
        return;
    }
    if let Err(error) = request_with_tab(app, None, Some(owner), Some("currency")) {
        dismiss(app);
        let _ = app.emit_to("main", "inspection-error", error);
    }
}

pub fn dismiss(app: &AppHandle) {
    let (was_open, restore_owner) = app
        .state::<Overlay>()
        .state
        .lock()
        .map_or((false, None), |mut state| state.dismiss());
    crate::focus::stop();
    if was_open {
        if let Some(window) = app.get_webview_window(LABEL) {
            let mut overlay_was_fg = false;
            if let Ok(hwnd) = window.hwnd() {
                let fg = foreground();
                overlay_was_fg = is_same_top_level(fg, hwnd.0 as isize);
                let _ = window.set_focusable(false);
                ensure_overlay_styles(hwnd.0);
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
            if overlay_was_fg {
                if let Some(owner) = restore_owner.filter(|hwnd| *hwnd != 0) {
                    unsafe {
                        SetForegroundWindow(owner as HWND);
                    }
                }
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
    let overlay_hwnd = app
        .get_webview_window(LABEL)
        .and_then(|window| window.hwnd().ok())
        .map(|hwnd| hwnd.0 as isize);
    let normalized = match overlay_hwnd {
        Some(target) if is_same_top_level(foreground, target) => target,
        _ => foreground,
    };
    let should_dismiss = app
        .state::<Overlay>()
        .state
        .lock()
        .is_ok_and(|mut state| state.handle_foreground_change(normalized, overlay_hwnd));
    if should_dismiss {
        dismiss(app);
    }
}

#[tauri::command]
pub fn open_overlay_tab(window: WebviewWindow, tab: String) -> Result<(), String> {
    if !matches!(window.label(), "main" | LABEL) {
        return Err("Open the overlay from Lumina.".into());
    }
    let valid_tab = validate_tab(&tab)?;
    let app = window.app_handle();
    if window.label() == LABEL {
        // The inspector already switched tabs itself; record it so the economy hotkey toggles correctly.
        if let Ok(mut state) = app.state::<Overlay>().state.lock() {
            if state.inspection.is_some() {
                state.active_tab = Some(valid_tab);
                state.pending_tab = None;
            }
        }
        return Ok(());
    }

    crate::focus::stop();
    let already_desktop_open = app.state::<Overlay>().state.lock().is_ok_and(|mut state| {
        if state.inspection.is_some()
            && state.owner.is_none()
            && app.get_webview_window(LABEL).is_some()
        {
            state.active_tab = Some(valid_tab);
            state.pending_tab = None;
            true
        } else {
            false
        }
    });
    if already_desktop_open {
        if let Some(overlay) = app.get_webview_window(LABEL) {
            show_panel(&overlay, None)?;
        }
        return app
            .emit_to(LABEL, "overlay-open-tab", valid_tab)
            .map_err(|error| error.to_string());
    }
    let result = request_with_tab(app, None, None, Some(valid_tab));
    if result.is_err() {
        dismiss(app);
    }
    result
}

#[tauri::command]
pub fn set_overlay_size(window: WebviewWindow, size: String) -> Result<(), String> {
    if !matches!(window.label(), "main" | LABEL) {
        return Err("Configure overlay size from Lumina.".into());
    }
    let parsed = OverlaySize::parse(&size)?;
    let app = window.app_handle();
    let manager = app.state::<Overlay>();
    let (is_open, owner) = {
        let mut state = manager
            .state
            .lock()
            .map_err(|_| "The inspector is unavailable.")?;
        state.size = parsed;
        (state.inspection.is_some(), state.owner)
    };
    if is_open {
        if let Some(overlay) = app.get_webview_window(LABEL) {
            let _ = show_panel(&overlay, owner);
        }
    }
    Ok(())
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
    let (owner, pending_tab) = {
        let mut state = manager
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
        (state.owner, state.pending_tab.take())
    };
    let overlay_hwnd = window.hwnd().ok().map(|hwnd| hwnd.0 as isize);
    let fg = foreground();
    let fg_is_overlay = overlay_hwnd.is_some_and(|target| is_same_top_level(fg, target));
    if owner.is_some_and(|owner| owner != fg && !fg_is_overlay) {
        dismiss(window.app_handle());
        return Ok(());
    }
    if let Err(error) = show_panel(&window, owner) {
        dismiss(window.app_handle());
        return Err(error);
    }
    if let Some(tab) = pending_tab {
        let _ = window.app_handle().emit_to(LABEL, "overlay-open-tab", tab);
    }
    Ok(())
}

#[tauri::command]
pub fn focus_overlay_input(window: WebviewWindow) -> Result<(), String> {
    if window.label() != LABEL {
        return Err("This request belongs to the inspector.".into());
    }
    let should_focus = window
        .state::<Overlay>()
        .state
        .lock()
        .map_err(|_| "The inspector is unavailable.")?
        .focus_for_input();
    if !should_focus {
        return Ok(());
    }
    let hwnd = window.hwnd().map_err(|error| error.to_string())?;
    let _ = window.set_focusable(true);
    unsafe {
        let current = GetWindowLongPtrW(hwnd.0, GWL_EXSTYLE);
        let interactive = current & !(WS_EX_NOACTIVATE as isize);
        if interactive != current {
            SetWindowLongPtrW(hwnd.0, GWL_EXSTYLE, interactive);
            SetWindowPos(
                hwnd.0,
                std::ptr::null_mut(),
                0,
                0,
                0,
                0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED,
            );
        }
        SetForegroundWindow(hwnd.0);
    }
    let _ = window.set_focus();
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
        assert_eq!(state.dismiss(), (false, None));
        assert!(state.begin_capture(42).is_none());
        assert!(!state.finish_capture(first, 42));
        let next = state.begin_capture(42).unwrap();
        assert_ne!(first, next);
        assert!(state.finish_capture(next, 42));
    }

    #[test]
    fn centers_panel_on_negative_coordinate_monitors() {
        let area = Bounds {
            left: -1440,
            top: -20,
            right: 0,
            bottom: 980,
        };
        let (position, size) = placement(area, (960, 640));
        assert_eq!(position, PhysicalPosition::new(-1200, 160));
        assert_eq!(size, PhysicalSize::new(960, 640));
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
        let (position, size) = placement(display.intersect(game).unwrap(), (860, 600));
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

    #[test]
    fn scales_dimensions_across_dpi_factors_and_secondary_monitors() {
        for (scale, expected_w, expected_h) in [
            (1.0_f64, 960, 640),
            (1.25, 1200, 800),
            (1.5, 1440, 960),
            (2.0, 1920, 1280),
        ] {
            let secondary = Bounds {
                left: 1920,
                top: 0,
                right: 1920 + 2560,
                bottom: 1400,
            };
            let dims = (
                (960.0 * scale).round() as i32,
                (640.0 * scale).round() as i32,
            );
            let (pos, size) = placement(secondary, dims);
            assert_eq!(size, PhysicalSize::new(expected_w, expected_h));
            assert_eq!(
                pos.x,
                secondary.left + ((secondary.right - secondary.left) - expected_w as i32) / 2
            );
            assert_eq!(
                pos.y,
                secondary.top + ((secondary.bottom - secondary.top) - expected_h as i32) / 2
            );
        }
    }

    #[test]
    fn validates_overlay_tabs_strictly() {
        assert_eq!(validate_tab("item").unwrap(), "item");
        assert_eq!(validate_tab("currency").unwrap(), "currency");
        assert_eq!(validate_tab(" field ").unwrap(), "field");
        assert_eq!(validate_tab("build").unwrap(), "build");
        assert!(validate_tab("").is_err());
        assert!(validate_tab("settings").is_err());
        assert!(validate_tab("Currency").is_err());
    }

    #[test]
    fn foreground_change_supports_interactive_overlay_search_without_self_dismissing() {
        let mut state = PanelState::default();
        let game = 1001_isize;
        let overlay = 2002_isize;
        let third_party = 3003_isize;

        let rev = state.begin_capture(game).unwrap();
        assert!(state.finish_capture(rev, game));

        // Game staying foreground keeps overlay open.
        assert!(!state.handle_foreground_change(game, Some(overlay)));
        assert!(!state.overlay_focused);

        // Clicking into the overlay search input focuses the overlay without dismissing it.
        assert!(!state.handle_foreground_change(overlay, Some(overlay)));
        assert!(state.overlay_focused);

        // Duplicate overlay foreground events keep it open.
        assert!(!state.handle_foreground_change(overlay, Some(overlay)));

        // Clicking back into the game after searching dismisses cleanly.
        assert!(state.handle_foreground_change(game, Some(overlay)));

        // Third-party window always dismisses whether overlay was focused or not.
        state.dismiss();
        let rev2 = state.begin_capture(game).unwrap();
        assert!(state.finish_capture(rev2, game));
        assert!(state.handle_foreground_change(third_party, Some(overlay)));

        state.dismiss();
        let rev3 = state.begin_capture(game).unwrap();
        assert!(state.finish_capture(rev3, game));
        assert!(!state.handle_foreground_change(overlay, Some(overlay)));
        assert!(state.handle_foreground_change(third_party, Some(overlay)));
    }

    #[test]
    fn overlay_extended_style_sets_noactivate_and_toolwindow_without_appwindow() {
        let initial = WS_EX_APPWINDOW as isize;
        let updated = desired_overlay_ex_style(initial);
        assert_ne!(updated & (WS_EX_NOACTIVATE as isize), 0);
        assert_ne!(updated & (WS_EX_TOOLWINDOW as isize), 0);
        assert_eq!(updated & (WS_EX_APPWINDOW as isize), 0);
        assert_eq!(desired_overlay_ex_style(updated), updated);
    }

    #[test]
    fn focus_for_input_restores_game_owner_on_dismiss() {
        let mut state = PanelState::default();
        assert!(!state.focus_for_input());
        state.owner = Some(1001);
        state.inspection = Some(Inspection {
            id: 1,
            text: None,
            zone: Default::default(),
            tab: Some("currency"),
        });
        assert!(state.focus_for_input());
        assert!(state.overlay_focused);
        assert_eq!(state.dismiss(), (true, Some(1001)));
    }

    #[test]
    fn overlay_size_presets_parse_and_scale_dimensions() {
        assert_eq!(
            OverlaySize::parse("small").unwrap().dimensions(),
            (960.0, 640.0)
        );
        assert_eq!(
            OverlaySize::parse("medium").unwrap().dimensions(),
            (1120.0, 740.0)
        );
        assert_eq!(
            OverlaySize::parse("LARGE").unwrap().dimensions(),
            (1280.0, 840.0)
        );
        assert!(OverlaySize::parse("huge").is_err());
    }
}
