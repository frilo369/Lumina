use serde::Serialize;
use std::{
    cmp::Reverse,
    sync::{
        atomic::{AtomicBool, AtomicIsize, Ordering},
        Mutex,
    },
    thread,
    time::{Duration, Instant},
};
use tauri::{
    AppHandle, Emitter, Manager, Monitor, PhysicalPosition, PhysicalSize, Webview,
    WebviewWindowBuilder, Window,
};
use windows_sys::Win32::{
    Foundation::{CloseHandle, HWND, POINT, RECT},
    Graphics::Gdi::ClientToScreen,
    System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, PROCESS_QUERY_LIMITED_INFORMATION,
    },
    UI::WindowsAndMessaging::{
        CallWindowProcW, DefWindowProcW, GetAncestor, GetClassNameW, GetClientRect,
        GetForegroundWindow, GetWindow, GetWindowLongPtrW, GetWindowTextW,
        GetWindowThreadProcessId, IsIconic, IsWindow, SetForegroundWindow, SetWindowLongPtrW,
        SetWindowPos, GA_ROOT, GA_ROOTOWNER, GWLP_WNDPROC, GWL_EXSTYLE, GWL_STYLE, GW_OWNER,
        HWND_TOPMOST, MA_NOACTIVATE, SWP_FRAMECHANGED, SWP_HIDEWINDOW, SWP_NOACTIVATE, SWP_NOMOVE,
        SWP_NOSIZE, SWP_NOZORDER, SWP_SHOWWINDOW, WM_MOUSEACTIVATE, WM_NCDESTROY, WNDPROC,
        WS_EX_APPWINDOW, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_POPUP,
    },
};

const LABEL: &str = "overlay";
pub const OVERLAY_ZOOM: f64 = 1.3;
const LOGICAL_WIDTH: f64 = 1280.0 * OVERLAY_ZOOM;
const LOGICAL_HEIGHT: f64 = 840.0 * OVERLAY_ZOOM;
pub const MAX_ITEM_BYTES: usize = 64 * 1024;

static OVERLAY_ALLOW_ACTIVATE: AtomicBool = AtomicBool::new(false);
static ORIGINAL_OVERLAY_WNDPROC: AtomicIsize = AtomicIsize::new(0);
static SUBCLASSED_OVERLAY_HWND: AtomicIsize = AtomicIsize::new(0);

mod mouse;
mod number_keys;

#[tauri::command]
pub fn edit_overlay_number(
    webview: Webview,
    capture: u64,
    token: u32,
    enabled: bool,
) -> Result<(), String> {
    if webview.label() != LABEL || webview.window().label() != LABEL {
        return Err("This request belongs to the inspector.".into());
    }
    let host = webview.window();
    host.clone()
        .run_on_main_thread(move || {
            if !enabled {
                number_keys::stop(Some(token));
                return;
            }
            number_keys::stop(None);
            let owner = host.state::<Overlay>().state.lock().ok().and_then(|state| {
                (state.inspection.as_ref()?.id == capture).then_some(state.owner)
            });
            match owner {
                Some(Some(game)) if foreground() == game && is_game_window(game as HWND) => {
                    if number_keys::start(&host, game, token) {
                        return;
                    }
                }
                Some(None) => {
                    // Desktop preview has no game owner and can use ordinary WebView input.
                    let _ = host.emit_to(LABEL, "overlay-number-key", (token, "desktop"));
                    return;
                }
                _ => {}
            }
            let _ = host.emit_to(LABEL, "overlay-number-key", (token, "unavailable"));
        })
        .map_err(|e| e.to_string())
}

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
    overlay_focused: bool,
    focus_guard_until: Option<Instant>,
    pinned: bool,
    offset: (i32, i32),
    offset_scale: Option<f64>,
    placed_offset: Option<((i32, i32), f64)>,
    active_tab: Option<&'static str>,
    pending_tab: Option<&'static str>,
}

#[derive(Debug, PartialEq, Eq)]
enum ForegroundChange {
    None,
    Dismiss,
    RestoreNoActivate,
    ReturnUnrequestedFocus(isize),
}

#[derive(Clone, Serialize)]
pub struct Inspection {
    id: u64,
    text: Option<String>,
    zone: crate::logs::ZoneUpdate,
    #[serde(skip_serializing_if = "Option::is_none")]
    tab: Option<&'static str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    currency_url: Option<String>,
}

pub fn validate_tab(tab: &str) -> Result<&'static str, String> {
    match tab.trim() {
        "item" => Ok("item"),
        "currency" => Ok("currency"),
        "field" => Ok("field"),
        _ => Err("Choose a valid overlay tab: item, currency, field, or build.".into()),
    }
}

impl PanelState {
    fn record_placement(&mut self, offset: (i32, i32), scale: f64) {
        // A smaller viewport may leave no room to move. That constraint is not
        // a new preference; restore the chosen offset when space returns.
        self.placed_offset = Some((offset, scale));
    }

    fn drag_from_placement(&mut self, dx: i32, dy: i32) {
        if dx == 0 && dy == 0 {
            return;
        }
        let (offset, scale) = self
            .placed_offset
            .map(|(offset, scale)| (offset, Some(scale)))
            .unwrap_or((self.offset, self.offset_scale));
        self.offset = (offset.0.saturating_add(dx), offset.1.saturating_add(dy));
        self.offset_scale = scale;
    }

    fn begin_capture(&mut self, owner: isize) -> Option<u64> {
        if self.reading || self.owner.is_some() || self.inspection.is_some() {
            return None;
        }
        self.revision = self.revision.wrapping_add(1);
        self.reading = true;
        self.owner = Some(owner);
        self.overlay_focused = false;
        self.focus_guard_until = None;
        self.pinned = false;
        self.active_tab = None;
        self.pending_tab = None;
        Some(self.revision)
    }

    fn begin_recapture(&mut self, owner: isize) -> Option<u64> {
        if !self.pinned || self.reading || self.inspection.is_none() {
            return None;
        }
        self.revision = self.revision.wrapping_add(1);
        self.reading = true;
        self.owner = Some(owner);
        self.overlay_focused = false;
        self.focus_guard_until = None;
        Some(self.revision)
    }

    fn is_current_capture(&self, revision: u64, owner: isize) -> bool {
        self.reading && self.revision == revision && self.owner == Some(owner)
    }

    fn finish_capture(&mut self, revision: u64, owner: isize) -> bool {
        if !self.is_current_capture(revision, owner) {
            return false;
        }
        self.reading = false;
        true
    }

    fn handle_foreground_change(
        &mut self,
        foreground: isize,
        overlay: Option<isize>,
    ) -> ForegroundChange {
        self.handle_foreground_change_at(foreground, overlay, Instant::now())
    }

    fn handle_foreground_change_at(
        &mut self,
        foreground: isize,
        overlay: Option<isize>,
        now: Instant,
    ) -> ForegroundChange {
        let Some(owner) = self.owner else {
            return ForegroundChange::None;
        };
        if foreground == 0 {
            return ForegroundChange::None;
        }
        let guarded = self.focus_guard_until.is_some_and(|until| now < until);
        if overlay.is_some_and(|hwnd| hwnd != 0 && hwnd == foreground) {
            // Activation is intentional only after a field requested focus.
            // A cold WebView may activate briefly before the first show.
            if !self.overlay_focused {
                return ForegroundChange::ReturnUnrequestedFocus(owner);
            }
            self.focus_guard_until = None;
            return ForegroundChange::None;
        }
        if guarded && foreground == owner {
            return ForegroundChange::None;
        }
        if foreground != owner {
            return ForegroundChange::Dismiss;
        }
        match (self.pinned, self.overlay_focused) {
            (true, true) => {
                self.overlay_focused = false;
                ForegroundChange::RestoreNoActivate
            }
            (false, true) => ForegroundChange::Dismiss,
            (_, false) => ForegroundChange::None,
        }
    }

    fn focus_for_input(&mut self) -> bool {
        self.focus_for_input_at(Instant::now())
    }

    fn focus_for_input_at(&mut self, now: Instant) -> bool {
        if self.inspection.is_none() {
            return false;
        }
        self.overlay_focused = true;
        self.focus_guard_until = Some(now + Duration::from_millis(300));
        true
    }

    fn cancel_focus_acquisition(&mut self) {
        OVERLAY_ALLOW_ACTIVATE.store(false, Ordering::Release);
        self.overlay_focused = false;
        self.focus_guard_until = None;
    }

    fn release_input_focus(&mut self) -> Option<isize> {
        self.release_input_focus_at(Instant::now())
    }

    fn release_input_focus_at(&mut self, now: Instant) -> Option<isize> {
        self.overlay_focused = false;
        self.focus_guard_until = Some(now + Duration::from_millis(300));
        self.owner
    }

    fn dismiss(&mut self) -> (bool, Option<isize>) {
        let restore_owner = if self.overlay_focused {
            self.owner
        } else {
            None
        };
        self.revision = self.revision.wrapping_add(1);
        // A dismissed request cannot block a new explicit capture while its
        // clipboard worker unwinds. Only a current generation can finish.
        self.reading = false;
        self.owner = None;
        self.overlay_focused = false;
        self.focus_guard_until = None;
        self.pinned = false;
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

fn process_image_filename(pid: u32) -> Option<String> {
    if pid == 0 {
        return None;
    }
    let mut path = [0u16; 1024];
    let mut length = path.len() as u32;
    let read = unsafe {
        let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if process.is_null() {
            return None;
        }
        let read = QueryFullProcessImageNameW(process, 0, path.as_mut_ptr(), &mut length);
        CloseHandle(process);
        read
    };
    if read == 0 {
        return None;
    }
    let full = String::from_utf16_lossy(&path[..length as usize]).to_ascii_lowercase();
    full.rsplit(['\\', '/']).next().map(str::to_owned)
}

fn is_overlay_related_window(candidate: isize, overlay: isize, main_hwnd: Option<isize>) -> bool {
    if is_same_top_level(candidate, overlay) {
        return true;
    }
    if candidate == 0 || overlay == 0 {
        return false;
    }
    let hwnd = candidate as HWND;
    let root_owner = unsafe { GetAncestor(hwnd, GA_ROOTOWNER) } as isize;
    if root_owner == overlay {
        return true;
    }
    let direct_owner = unsafe { GetWindow(hwnd, GW_OWNER) } as isize;
    if direct_owner == overlay {
        return true;
    }
    if main_hwnd == Some(candidate) {
        return false;
    }
    let style = unsafe { GetWindowLongPtrW(hwnd, GWL_STYLE) };
    if (style & (WS_POPUP as isize)) == 0 {
        return false;
    }
    let mut pid = 0;
    unsafe {
        GetWindowThreadProcessId(hwnd, &mut pid);
    }
    if pid != 0 && pid == std::process::id() {
        return true;
    }
    let mut class = [0u16; 64];
    let class_len = unsafe { GetClassNameW(hwnd, class.as_mut_ptr(), class.len() as i32) };
    if class_len <= 0 {
        return false;
    }
    let class_name = String::from_utf16_lossy(&class[..class_len as usize]);
    class_name.starts_with("Chrome_WidgetWin_")
        && process_image_filename(pid).is_some_and(|name| name == "msedgewebview2.exe")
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

fn unregister_focus_escape(hwnd: HWND) {
    unsafe {
        windows_sys::Win32::UI::Input::KeyboardAndMouse::UnregisterHotKey(
            hwnd,
            FOCUS_ESCAPE_HOTKEY_ID as i32,
        );
    }
}

unsafe extern "system" fn overlay_wnd_proc(
    hwnd: HWND,
    msg: u32,
    wparam: usize,
    lparam: isize,
) -> isize {
    if number_keys::message(hwnd, msg, wparam, lparam) {
        return 0;
    }
    if msg == windows_sys::Win32::UI::WindowsAndMessaging::WM_HOTKEY
        && wparam == FOCUS_ESCAPE_HOTKEY_ID
    {
        unregister_focus_escape(hwnd);
        if let Some(app) = OVERLAY_APP.get() {
            let ui = app.clone();
            let _ = app.run_on_main_thread(move || {
                if ui.emit_to(LABEL, "overlay-focus-escaped", ()).is_err() {
                    if let Some(wv) = ui.get_webview(LABEL) {
                        let _ = release_overlay_input(wv);
                    }
                }
            });
        }
        return 0;
    }
    if msg == windows_sys::Win32::UI::WindowsAndMessaging::WM_ACTIVATE && (wparam & 0xFFFF) == 0 {
        let main_hwnd = OVERLAY_APP
            .get()
            .and_then(|app| app.get_window("main"))
            .and_then(|win| win.hwnd().ok())
            .map(|win_hwnd| win_hwnd.0 as isize);
        if !is_overlay_related_window(lparam, hwnd as isize, main_hwnd) {
            unregister_focus_escape(hwnd);
        }
    }
    if msg == WM_MOUSEACTIVATE && !OVERLAY_ALLOW_ACTIVATE.load(Ordering::Acquire) {
        // WebView2 children ask the host to activate. Keep delivering the click to the child.
        return MA_NOACTIVATE as isize;
    }
    let original = ORIGINAL_OVERLAY_WNDPROC.load(Ordering::Acquire);
    if msg == WM_NCDESTROY
        && SUBCLASSED_OVERLAY_HWND
            .compare_exchange(hwnd as isize, 0, Ordering::AcqRel, Ordering::Acquire)
            .is_ok()
    {
        mouse::stop();
        unregister_focus_escape(hwnd);
        OVERLAY_ALLOW_ACTIVATE.store(false, Ordering::Release);
        ORIGINAL_OVERLAY_WNDPROC.store(0, Ordering::Release);
    }
    unsafe {
        if original == 0 {
            return DefWindowProcW(hwnd, msg, wparam, lparam);
        }
        // User32 may return a special internal value here, which CallWindowProcW handles.
        let original = std::mem::transmute::<isize, WNDPROC>(original);
        CallWindowProcW(original, hwnd, msg, wparam, lparam)
    }
}

// The overlay has one host HWND and both callers install on the window's UI thread.
fn install_overlay_subclass(hwnd: HWND) -> Result<(), String> {
    if SUBCLASSED_OVERLAY_HWND.load(Ordering::Acquire) == hwnd as isize {
        return Ok(());
    }
    let original =
        unsafe { SetWindowLongPtrW(hwnd, GWLP_WNDPROC, overlay_wnd_proc as *const () as isize) };
    if original == 0 {
        return Err(std::io::Error::last_os_error().to_string());
    }
    ORIGINAL_OVERLAY_WNDPROC.store(original, Ordering::Release);
    SUBCLASSED_OVERLAY_HWND.store(hwnd as isize, Ordering::Release);
    Ok(())
}

// The HUD is shown via SetWindowPos. Tao still considers it hidden, so
// set_focusable() rewrites WS_VISIBLE and hides the HUD during text edits.
fn restore_no_activate(hwnd: HWND) {
    unregister_focus_escape(hwnd);
    ensure_overlay_styles(hwnd);
    unsafe {
        SetWindowPos(
            hwnd,
            std::ptr::null_mut(),
            0,
            0,
            0,
            0,
            SWP_FRAMECHANGED | SWP_NOACTIVATE | SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER,
        );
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

fn scaled_dimensions(scale: f64) -> (i32, i32) {
    (
        (LOGICAL_WIDTH * scale).round() as i32,
        (LOGICAL_HEIGHT * scale).round() as i32,
    )
}

fn rebase_offset(offset: (i32, i32), saved_scale: Option<f64>, scale: f64) -> (i32, i32) {
    let Some(saved) = saved_scale.filter(|saved| saved.is_finite() && *saved > 0.0) else {
        return offset;
    };
    if !scale.is_finite() || scale <= 0.0 || saved == scale {
        return offset;
    }
    // Drag IPC sends physical pixels for the current display. Convert the
    // saved displacement through logical pixels before placing on a new DPI.
    let ratio = scale / saved;
    (
        (f64::from(offset.0) * ratio).round() as i32,
        (f64::from(offset.1) * ratio).round() as i32,
    )
}

fn placement_with_offset(
    area: Bounds,
    size: (i32, i32),
    offset: (i32, i32),
) -> (PhysicalPosition<i32>, PhysicalSize<u32>, (i32, i32)) {
    let available_w = (area.right - area.left).max(1);
    let available_h = (area.bottom - area.top).max(1);
    let width = size.0.min(available_w).max(1);
    let height = size.1.min(available_h).max(1);
    let center_x = area.left + (available_w - width) / 2;
    let center_y = area.top + (available_h - height) / 2;
    let x = center_x
        .saturating_add(offset.0)
        .clamp(area.left, area.right - width);
    let y = center_y
        .saturating_add(offset.1)
        .clamp(area.top, area.bottom - height);
    (
        PhysicalPosition::new(x, y),
        PhysicalSize::new(width as u32, height as u32),
        (x - center_x, y - center_y),
    )
}

#[cfg_attr(not(test), allow(dead_code))]
fn placement(area: Bounds, size: (i32, i32)) -> (PhysicalPosition<i32>, PhysicalSize<u32>) {
    let (position, dims, _) = placement_with_offset(area, size, (0, 0));
    (position, dims)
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

fn show_panel(window: &Window, owner: Option<isize>) -> Result<(), String> {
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
    let scale = monitor.scale_factor();
    let (offset, keep_focusable) =
        window
            .state::<Overlay>()
            .state
            .lock()
            .map_or(((0, 0), false), |state| {
                (
                    rebase_offset(state.offset, state.offset_scale, scale),
                    state.overlay_focused,
                )
            });
    let dimensions = scaled_dimensions(scale);
    let (position, size, clamped_offset) = placement_with_offset(area, dimensions, offset);
    // Showing the WebView or its host with SW_SHOW can briefly take keyboard focus.
    // Enforce non-activating tool-window styles and re-assert HWND_TOPMOST on every show so the
    // overlay stays cleanly above DX12 borderless/fullscreen-optimized gameplay without stealing focus.
    let mut style_changed = false;
    let hwnd = window.hwnd().map_err(|error| error.to_string())?;
    if !keep_focusable {
        unregister_focus_escape(hwnd.0);
    }
    install_overlay_subclass(hwnd.0)?;
    if !keep_focusable {
        OVERLAY_ALLOW_ACTIVATE.store(false, Ordering::Release);
        style_changed = ensure_overlay_styles(hwnd.0);
    }
    let mut flags = SWP_NOACTIVATE | SWP_SHOWWINDOW;
    if style_changed {
        flags |= SWP_FRAMECHANGED;
    }
    if let Some(wv) = window.app_handle().get_webview(LABEL) {
        let _ = wv.set_zoom(OVERLAY_ZOOM);
    }
    if let Some(game) = owner {
        mouse::start(hwnd.0, game)?;
    } else {
        mouse::stop();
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
    if let Ok(mut state) = window.state::<Overlay>().state.lock() {
        state.record_placement(clamped_offset, scale);
    }
    Ok(())
}

fn request(app: &AppHandle, text: Option<String>, owner: Option<isize>) -> Result<(), String> {
    request_inner(app, text, owner, None, false)
}

fn request_with_tab(
    app: &AppHandle,
    text: Option<String>,
    owner: Option<isize>,
    tab: Option<&'static str>,
) -> Result<(), String> {
    request_inner(app, text, owner, tab, false)
}

fn request_inner(
    app: &AppHandle,
    text: Option<String>,
    owner: Option<isize>,
    tab: Option<&'static str>,
    preserve_pin: bool,
) -> Result<(), String> {
    request_inner_with_currency(app, text, owner, tab, preserve_pin, None)
}

fn request_inner_with_currency(
    app: &AppHandle,
    text: Option<String>,
    owner: Option<isize>,
    tab: Option<&'static str>,
    preserve_pin: bool,
    currency_url: Option<String>,
) -> Result<(), String> {
    let manager = app.state::<Overlay>();
    let mut state = manager
        .state
        .lock()
        .map_err(|_| "The inspector is unavailable.")?;
    state.revision = state.revision.wrapping_add(1);
    state.reading = false;
    state.owner = owner;
    state.overlay_focused = false;
    state.focus_guard_until = None;
    state.pinned = preserve_pin && state.pinned;
    state.active_tab = tab;
    state.pending_tab = tab;
    state.inspection = Some(Inspection {
        id: state.revision,
        text,
        zone: Default::default(),
        tab,
        currency_url,
    });
    if app.get_window(LABEL).is_some() {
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
                    .and_then(|builder| {
                        builder
                            .visible(false)
                            .focused(false)
                            .focusable(false)
                            .build()
                    })
                    .map_err(|error| error.to_string())
            });
        let ui = app.clone();
        let _ = app.run_on_main_thread(move || {
            let result = result.and_then(|window| {
                if let Some(wv) = window.app_handle().get_webview(LABEL) {
                    let _ = wv.set_zoom(OVERLAY_ZOOM);
                    #[cfg(target_os = "windows")]
                    let _ = wv.with_webview(|platform| unsafe {
                        if let Ok(settings) = platform
                            .controller()
                            .CoreWebView2()
                            .and_then(|core| core.Settings())
                        {
                            let _ = settings.SetAreDefaultContextMenusEnabled(false);
                        }
                    });
                }
                let _ = OVERLAY_APP.set(ui.clone());
                let hwnd = window.hwnd().map_err(|error| error.to_string())?;
                unsafe {
                    windows_sys::Win32::UI::Input::KeyboardAndMouse::UnregisterHotKey(
                        hwnd.0,
                        FOCUS_ESCAPE_HOTKEY_ID as i32,
                    );
                }
                install_overlay_subclass(hwnd.0)?;
                if !OVERLAY_ALLOW_ACTIVATE.load(Ordering::Acquire) {
                    restore_no_activate(hwnd.0);
                }
                Ok(())
            });
            if let Ok(mut state) = ui.state::<Overlay>().state.lock() {
                state.creating = false;
            }
            if let Err(error) = result {
                if has_request(&ui) {
                    dismiss(&ui);
                    let _ = ui.emit_to("main", "inspection-error", error);
                }
            }
        });
    });
    Ok(())
}

pub fn hotkey(app: &AppHandle) {
    use windows_sys::Win32::System::DataExchange::GetClipboardSequenceNumber;
    let manager = app.state::<Overlay>();
    let owner = foreground();
    let seq = unsafe { GetClipboardSequenceNumber() };
    let (revision, is_recapture) = {
        let Ok(mut state) = manager.state.lock() else {
            return;
        };
        if state.inspection.is_some() && state.pinned {
            if !is_game_window(owner as HWND) {
                drop(state);
                dismiss(app);
                return;
            }
            let Some(rev) = state.begin_recapture(owner) else {
                return;
            };
            (rev, true)
        } else if state.inspection.is_some() || state.owner.is_some() {
            if seq != 0
                && !state.pinned
                && LAST_AUTO_OPEN_SEQ
                    .lock()
                    .ok()
                    .and_then(|slot| *slot)
                    .is_some_and(|(auto_seq, at)| {
                        auto_seq == seq && at.elapsed() < std::time::Duration::from_millis(800)
                    })
            {
                return;
            }
            drop(state);
            dismiss(app);
            return;
        } else {
            if !is_game_window(owner as HWND) {
                return;
            }
            let Some(rev) = state.begin_capture(owner) else {
                return;
            };
            (rev, false)
        }
    };
    if seq != 0 {
        LAST_HANDLED_CLIPBOARD_SEQ.store(seq, Ordering::Release);
    }
    if !is_recapture {
        if let Err(error) = crate::focus::start(app) {
            if let Ok(mut state) = manager.state.lock() {
                state.finish_capture(revision, owner);
            }
            dismiss(app);
            let _ = app.emit_to("main", "inspection-error", error);
            return;
        }
    }
    let app = app.clone();
    thread::spawn(move || {
        let active = app
            .state::<Overlay>()
            .state
            .lock()
            .is_ok_and(|state| state.is_current_capture(revision, owner));
        let mut raw_clip = None;
        if active && foreground() == owner {
            for retry in 0..3 {
                match arboard::Clipboard::new().and_then(|mut clipboard| clipboard.get_text()) {
                    Ok(value) => {
                        raw_clip = Some(value);
                        break;
                    }
                    Err(_) if retry < 2 => {
                        std::thread::sleep(std::time::Duration::from_millis(15));
                    }
                    Err(_) => break,
                }
            }
        }
        let text = raw_clip.filter(|text| {
            text.len() <= MAX_ITEM_BYTES
                && (text.trim_start().starts_with("Item Class:") || classless_gem_copy(text))
        });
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
                    } else if let Err(error) = request_inner(
                        &ui,
                        text,
                        Some(owner),
                        if is_recapture { Some("item") } else { None },
                        is_recapture,
                    ) {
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

// Outside the per-edit number shortcut range (0x4000..0x8000).
const FOCUS_ESCAPE_HOTKEY_ID: usize = 0x3F00;
static OVERLAY_APP: std::sync::OnceLock<AppHandle> = std::sync::OnceLock::new();
static LAST_HANDLED_CLIPBOARD_SEQ: std::sync::atomic::AtomicU32 =
    std::sync::atomic::AtomicU32::new(0);
static LAST_AUTO_OPEN_SEQ: std::sync::Mutex<Option<(u32, std::time::Instant)>> =
    std::sync::Mutex::new(None);
static CURRENCY_COPY_GENERATION: std::sync::atomic::AtomicU64 =
    std::sync::atomic::AtomicU64::new(0);

struct CurrencyCopyTicket {
    sequence: u32,
    hwnd: isize,
    generation: u64,
    issued: std::time::Instant,
    // A currency token is only usable by the Economy panel, and an item
    // token carries the precise clipboard copy to the non-activating overlay.
    for_item: bool,
    raw: String,
}

impl CurrencyCopyTicket {
    fn matches(
        &self,
        sequence: u32,
        current: u32,
        hwnd: isize,
        generation: u64,
        now: std::time::Instant,
    ) -> bool {
        sequence != 0
            && sequence == self.sequence
            && current == sequence
            && hwnd == self.hwnd
            && generation == self.generation
            && now.saturating_duration_since(self.issued) <= std::time::Duration::from_secs(2)
    }
}

static CURRENCY_COPY_TICKET: std::sync::Mutex<Option<CurrencyCopyTicket>> =
    std::sync::Mutex::new(None);

#[derive(Clone, Serialize)]
struct GameCurrencyCopy {
    raw: String,
    sequence: u32,
}

fn game_copy_ticket_is_current(ticket: &CurrencyCopyTicket, sequence: u32) -> bool {
    use windows_sys::Win32::System::DataExchange::GetClipboardSequenceNumber;
    ticket.matches(
        sequence,
        unsafe { GetClipboardSequenceNumber() },
        foreground(),
        CURRENCY_COPY_GENERATION.load(Ordering::Acquire),
        std::time::Instant::now(),
    )
}

fn take_game_copy_ticket(sequence: u32, for_item: bool) -> Option<CurrencyCopyTicket> {
    let mut ticket = CURRENCY_COPY_TICKET.lock().ok()?;
    if !ticket.as_ref().is_some_and(|sent| {
        sent.for_item == for_item && game_copy_ticket_is_current(sent, sequence)
    }) {
        return None;
    }
    ticket.take()
}

pub(crate) fn consume_currency_copy_ticket(sequence: u32) -> bool {
    take_game_copy_ticket(sequence, false).is_some()
}

#[tauri::command]
pub fn open_copied_currency_overlay(
    webview: Webview,
    sequence: u32,
    currency_url: String,
) -> Result<bool, String> {
    if webview.label() != "main" || webview.window().label() != "main" {
        return Err("This request belongs to the main workspace.".into());
    }
    let valid_url = crate::economy_panel::economy_currency_target(&currency_url)
        .ok_or("Invalid PoE Ninja item page.")?;
    let Some(ticket) = take_game_copy_ticket(sequence, false) else {
        return Ok(false);
    };
    let app = webview.app_handle();
    let manager = app.state::<Overlay>();
    let (reading, preserve_pin) = manager
        .state
        .lock()
        .map(|state| {
            (
                state.reading,
                state.pinned && state.owner == Some(ticket.hwnd),
            )
        })
        .map_err(|_| "The inspector is unavailable.")?;
    if reading || foreground() != ticket.hwnd {
        return Ok(false);
    }
    crate::focus::start(app)?;
    if !game_copy_ticket_is_current(&ticket, sequence) {
        if !has_request(app) {
            crate::focus::stop();
        }
        return Ok(false);
    }
    if let Err(err) = request_inner_with_currency(
        app,
        Some(ticket.raw),
        Some(ticket.hwnd),
        Some("currency"),
        preserve_pin,
        Some(valid_url.to_string()),
    ) {
        if !has_request(app) {
            crate::focus::stop();
        }
        return Err(err);
    }
    if let Ok(mut slot) = LAST_AUTO_OPEN_SEQ.lock() {
        *slot = Some((sequence, std::time::Instant::now()));
    }
    Ok(true)
}

#[tauri::command]
pub fn open_copied_price_check(webview: Webview, sequence: u32) -> Result<(), String> {
    if webview.label() != "main" || webview.window().label() != "main" {
        return Err("This request belongs to the main workspace.".into());
    }
    let Some(ticket) = take_game_copy_ticket(sequence, true) else {
        return Ok(());
    };
    let app = webview.app_handle();
    let manager = app.state::<Overlay>();
    let (reading, preserve_pin) = manager
        .state
        .lock()
        .map(|state| {
            (
                state.reading,
                state.pinned && state.owner == Some(ticket.hwnd),
            )
        })
        .map_err(|_| "The inspector is unavailable.")?;
    if reading || foreground() != ticket.hwnd {
        return Ok(());
    }
    crate::focus::start(app)?;
    if !game_copy_ticket_is_current(&ticket, sequence) {
        if !has_request(app) {
            crate::focus::stop();
        }
        return Ok(());
    }
    if let Err(err) = request_inner(
        app,
        Some(ticket.raw),
        Some(ticket.hwnd),
        Some("item"),
        preserve_pin,
    ) {
        if !has_request(app) {
            crate::focus::stop();
        }
        return Err(err);
    }
    if let Ok(mut slot) = LAST_AUTO_OPEN_SEQ.lock() {
        *slot = Some((sequence, std::time::Instant::now()));
    }
    Ok(())
}

#[test]
fn currency_navigation_ticket_rejects_stale_or_replaced_clipboard() {
    let now = std::time::Instant::now();
    let ticket = CurrencyCopyTicket {
        sequence: 8,
        hwnd: 99,
        generation: 3,
        issued: now,
        for_item: false,
        raw: "Item Class: Stackable Currency\nRarity: Currency\nDivine Orb".into(),
    };
    assert!(ticket.matches(8, 8, 99, 3, now));
    assert!(!ticket.matches(8, 9, 99, 3, now));
    assert!(!ticket.matches(8, 8, 11, 3, now));
    assert!(!ticket.matches(8, 8, 99, 4, now));
    assert!(!ticket.matches(8, 8, 99, 3, now + std::time::Duration::from_secs(3)));
}

#[test]
fn currency_copy_ticket_preserves_raw_text_and_role() {
    let now = std::time::Instant::now();
    let raw =
        "Item Class: Stackable Currency\nRarity: Currency\nDivine Orb\n--------\nStack Size: 5/10";
    let currency_ticket = CurrencyCopyTicket {
        sequence: 12,
        hwnd: 42,
        generation: 1,
        issued: now,
        for_item: false,
        raw: raw.into(),
    };
    assert!(!currency_ticket.for_item);
    assert_eq!(currency_ticket.raw, raw);
    assert!(currency_ticket.matches(12, 12, 42, 1, now));
}

fn copied_currency_shape(text: &str) -> bool {
    let mut lines = text.lines();
    text.len() <= 4096
        && lines.next() == Some("Item Class: Stackable Currency")
        && lines.next() == Some("Rarity: Currency")
        && lines
            .next()
            .is_some_and(|name| !name.trim().is_empty() && name.len() <= 160)
}

fn classless_gem_copy(text: &str) -> bool {
    let mut lines = text.trim_start().lines();
    lines.next() == Some("Rarity: Gem")
        && lines
            .next()
            .is_some_and(|name| !name.trim().is_empty() && name.len() <= 300 && !name.contains(':'))
        && lines.next() == Some("--------")
        && lines.next().is_some_and(|line| !line.trim().is_empty())
}

fn copied_price_item_shape(text: &str) -> bool {
    if text.len() <= MAX_ITEM_BYTES && classless_gem_copy(text) {
        return true;
    }
    let mut lines = text.lines();
    text.len() <= MAX_ITEM_BYTES
        && lines
            .next()
            .and_then(|line| line.strip_prefix("Item Class: "))
            .is_some_and(|class| !class.trim().is_empty() && class != "Stackable Currency")
        && matches!(
            lines.next(),
            Some(
                "Rarity: Normal"
                    | "Rarity: Magic"
                    | "Rarity: Rare"
                    | "Rarity: Unique"
                    | "Rarity: Gem"
                    | "Rarity: Currency"
            )
        )
        && lines
            .next()
            .is_some_and(|name| !name.trim().is_empty() && name.len() <= 300)
}

#[test]
fn copied_price_items_are_distinct_from_currency_and_chat_text() {
    assert!(copied_price_item_shape(
        "Rarity: Gem\r\nMirage Archer\r\n--------\r\nLevel: 19"
    ));
    assert!(!copied_price_item_shape("Rarity: Gem\nMirage Archer"));
    assert!(!copied_price_item_shape(
        "Rarity: Gem\n\n--------\nLevel: 19"
    ));
    assert!(copied_price_item_shape(
        "Item Class: Rings\nRarity: Rare\nAsh Grasp\nRuby Ring"
    ));
    assert!(copied_price_item_shape(
        "Item Class: Skill Gems\nRarity: Gem\nIce Shot"
    ));
    assert!(copied_price_item_shape(
        "Item Class: Trial Coins\nRarity: Currency\nDjinn Barya\n--------\nArea Level: 80"
    ));
    assert!(copied_price_item_shape(
        "Item Class: Inscribed Ultimatum\nRarity: Currency\nInscribed Ultimatum\n--------\nArea Level: 75"
    ));
    assert!(copied_price_item_shape(
        "Item Class: Expedition Logbooks\nRarity: Currency\nExpedition Logbook\n--------\nArea Level: 81"
    ));
    assert!(copied_price_item_shape(
        "Item Class: Omen\nRarity: Currency\nOmen of Whittling"
    ));
    assert!(!copied_price_item_shape(
        "Item Class: Stackable Currency\nRarity: Currency\nDivine Orb"
    ));
    assert!(!copied_price_item_shape(
        "Item Class: Quest Items\nRarity: Quest\nQuest Item"
    ));
    assert!(!copied_price_item_shape("Item Class: Rings\nRarity: Rare"));
    assert!(!copied_price_item_shape("ordinary text"));
}

#[test]
fn currency_copy_prefilter_requires_a_complete_currency_header() {
    assert!(copied_currency_shape(
        "Item Class: Stackable Currency\r\nRarity: Currency\r\nDivine Orb\r\n--------"
    ));
    assert!(!copied_currency_shape("Divine Orb"));
    assert!(!copied_currency_shape(
        "Item Class: Rings\nRarity: Rare\nDivine Orb"
    ));
    assert!(!copied_currency_shape(
        "Item Class: Stackable Currency\nRarity: Currency\n "
    ));
}

fn decode_game_clipboard_text(units: &[u16]) -> Option<String> {
    let end = units
        .iter()
        .take(MAX_ITEM_BYTES + 1)
        .position(|unit| *unit == 0)?;
    if end == 0 {
        return None;
    }
    String::from_utf16(&units[..end])
        .ok()
        .filter(|value| value.len() <= MAX_ITEM_BYTES)
}

fn read_game_clipboard(hwnd: isize, sequence: u32, generation: u64) -> Result<Option<String>, ()> {
    use windows_sys::Win32::System::{
        DataExchange::{
            CloseClipboard, GetClipboardData, GetClipboardOwner, GetClipboardSequenceNumber,
            OpenClipboard,
        },
        Memory::{GlobalLock, GlobalSize, GlobalUnlock},
        Ole::CF_UNICODETEXT,
    };
    struct ClipboardGuard;
    impl Drop for ClipboardGuard {
        fn drop(&mut self) {
            unsafe {
                CloseClipboard();
            }
        }
    }
    // Holding the clipboard open ties the ownership check to the exact bytes
    // read. Never inspect unrelated text merely to discover its owner later.
    if foreground() != hwnd || CURRENCY_COPY_GENERATION.load(Ordering::Acquire) != generation {
        return Ok(None);
    }
    if unsafe { OpenClipboard(std::ptr::null_mut()) } == 0 {
        return Err(());
    }
    let _guard = ClipboardGuard;
    if unsafe { GetClipboardSequenceNumber() } != sequence
        || foreground() != hwnd
        || CURRENCY_COPY_GENERATION.load(Ordering::Acquire) != generation
    {
        return Ok(None);
    }
    let owner = unsafe { GetClipboardOwner() };
    if owner.is_null() {
        return Ok(None);
    }
    let mut game_pid = 0;
    let mut clipboard_pid = 0;
    unsafe {
        GetWindowThreadProcessId(hwnd as HWND, &mut game_pid);
        GetWindowThreadProcessId(owner, &mut clipboard_pid);
    }
    if game_pid == 0 || game_pid != clipboard_pid {
        return Ok(None);
    }
    let handle = unsafe { GetClipboardData(CF_UNICODETEXT.into()) };
    if handle.is_null() {
        return Ok(None);
    }
    let bytes = unsafe { GlobalSize(handle) };
    let count = (bytes / std::mem::size_of::<u16>()).min(MAX_ITEM_BYTES + 1);
    if count == 0 {
        return Ok(None);
    }
    let contents = unsafe { GlobalLock(handle) }.cast::<u16>();
    if contents.is_null() {
        return Ok(None);
    }
    // The OS owns the handle. Copy bounded text before releasing either lock.
    let raw = decode_game_clipboard_text(unsafe { std::slice::from_raw_parts(contents, count) });
    unsafe {
        GlobalUnlock(handle);
    }
    Ok(raw)
}

#[test]
fn game_clipboard_text_is_bounded_terminated_and_valid_unicode() {
    assert_eq!(
        decode_game_clipboard_text(&[65, 0, 66]).as_deref(),
        Some("A")
    );
    assert!(decode_game_clipboard_text(&[65, 66]).is_none());
    assert!(decode_game_clipboard_text(&[0xd800, 0]).is_none());
    let mut oversized = vec![65; MAX_ITEM_BYTES + 1];
    oversized.push(0);
    assert!(decode_game_clipboard_text(&oversized).is_none());
}

#[tauri::command]
pub fn set_currency_copy_watch(
    webview: Webview,
    enabled: bool,
    price_check: bool,
) -> Result<(), String> {
    use windows_sys::Win32::System::DataExchange::GetClipboardSequenceNumber;
    if webview.label() != "main" || webview.window().label() != "main" {
        return Err("This setting belongs to the main workspace.".into());
    }
    let generation = CURRENCY_COPY_GENERATION.fetch_add(1, Ordering::AcqRel) + 1;
    if let Ok(mut ticket) = CURRENCY_COPY_TICKET.lock() {
        ticket.take();
    }
    if !enabled && !price_check {
        return Ok(());
    }
    let app = webview.app_handle().clone();
    let initial = unsafe { GetClipboardSequenceNumber() };
    std::thread::spawn(move || {
        let mut seen = initial;
        while CURRENCY_COPY_GENERATION.load(Ordering::Acquire) == generation {
            std::thread::sleep(std::time::Duration::from_millis(90));
            let sequence = unsafe { GetClipboardSequenceNumber() };
            if sequence == 0
                || sequence == seen
                || sequence == LAST_HANDLED_CLIPBOARD_SEQ.load(Ordering::Acquire)
            {
                continue;
            }
            let hwnd = foreground();
            if !is_game_window(hwnd as HWND) {
                seen = sequence;
                continue;
            }
            let manager = app.state::<Overlay>();
            let mut raw = None;
            let mut read_completed = false;
            for retry in 0..3 {
                if !manager.state.lock().is_ok_and(|state| !state.reading) {
                    break;
                }
                match read_game_clipboard(hwnd, sequence, generation) {
                    Ok(result) => {
                        raw = result;
                        read_completed = true;
                        break;
                    }
                    Err(()) if retry < 2 => {
                        std::thread::sleep(std::time::Duration::from_millis(15))
                    }
                    Err(()) => break,
                }
            }
            if !read_completed {
                continue;
            }
            seen = sequence;
            let Some(raw) = raw else {
                continue;
            };
            let currency = enabled && copied_currency_shape(&raw);
            let item = price_check && copied_price_item_shape(&raw);
            if (!currency && !item)
                || unsafe { GetClipboardSequenceNumber() } != sequence
                || foreground() != hwnd
                || CURRENCY_COPY_GENERATION.load(Ordering::Acquire) != generation
            {
                continue;
            }
            if !manager.state.lock().is_ok_and(|state| !state.reading) {
                continue;
            }
            let Ok(mut ticket) = CURRENCY_COPY_TICKET.lock() else {
                continue;
            };
            if CURRENCY_COPY_GENERATION.load(Ordering::Acquire) != generation {
                continue;
            }
            *ticket = Some(CurrencyCopyTicket {
                sequence,
                hwnd,
                generation,
                issued: std::time::Instant::now(),
                for_item: item,
                raw: raw.clone(),
            });
            drop(ticket);
            let event = if item {
                "game-price-item-copied"
            } else {
                "game-currency-copied"
            };
            let _ = app.emit_to("main", event, GameCurrencyCopy { raw, sequence });
        }
    });
    Ok(())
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
            if app.get_window(LABEL).is_none() {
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
        if let Some(window) = app.get_window(LABEL) {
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
    dismiss_impl(app, true);
}

pub fn dismiss_without_focus_restore(app: &AppHandle) {
    dismiss_impl(app, false);
}

fn dismiss_impl(app: &AppHandle, restore_owner_focus: bool) {
    let _ = app.run_on_main_thread(|| {
        number_keys::stop(None);
        mouse::stop();
    });
    OVERLAY_ALLOW_ACTIVATE.store(false, Ordering::Release);
    let (was_open, restore_owner) = app
        .state::<Overlay>()
        .state
        .lock()
        .map_or((false, None), |mut state| state.dismiss());
    crate::focus::stop();
    if was_open {
        let _ = crate::economy_panel::hide_overlay_panel(app);
        if let Some(window) = app.get_window(LABEL) {
            let main_hwnd = app
                .get_window("main")
                .and_then(|win| win.hwnd().ok())
                .map(|hwnd| hwnd.0 as isize);
            let mut overlay_was_fg = false;
            if let Ok(hwnd) = window.hwnd() {
                let fg = foreground();
                overlay_was_fg = is_overlay_related_window(fg, hwnd.0 as isize, main_hwnd);
                unregister_focus_escape(hwnd.0);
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
            if restore_owner_focus && overlay_was_fg {
                if let Some(owner) = restore_owner.filter(|hwnd| *hwnd != 0) {
                    let owner = owner as HWND;
                    if unsafe { IsWindow(owner) != 0 && IsIconic(owner) == 0 } {
                        unsafe {
                            SetForegroundWindow(owner);
                        }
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

fn current_foreground_event(event: isize, current: isize) -> Option<isize> {
    // These WinEvent notifications are queued. An older ALT+TAB or input
    // focus bounce must not dismiss the current inspection on delivery.
    (event != 0 && event == current).then_some(event)
}

pub fn foreground_changed(app: &AppHandle, event: isize) {
    let Some(foreground) = current_foreground_event(event, foreground()) else {
        return;
    };
    let _ = app.run_on_main_thread(number_keys::check_owner);
    let window = app.get_window(LABEL);
    let hwnd = window.as_ref().and_then(|window| window.hwnd().ok());
    let overlay = hwnd.as_ref().map(|hwnd| hwnd.0 as isize);
    let main_hwnd = app
        .get_window("main")
        .and_then(|win| win.hwnd().ok())
        .map(|hwnd| hwnd.0 as isize);
    let normalized = match overlay {
        Some(target) if is_overlay_related_window(foreground, target, main_hwnd) => target,
        _ => foreground,
    };
    let change = app
        .state::<Overlay>()
        .state
        .lock()
        .map_or(ForegroundChange::None, |mut state| {
            state.handle_foreground_change(normalized, overlay)
        });
    match change {
        ForegroundChange::Dismiss => dismiss(app),
        ForegroundChange::RestoreNoActivate => {
            OVERLAY_ALLOW_ACTIVATE.store(false, Ordering::Release);
            if let Some(hwnd) = hwnd {
                restore_no_activate(hwnd.0);
            }
        }
        ForegroundChange::ReturnUnrequestedFocus(owner) => {
            if let Some(hwnd) = hwnd {
                return_unrequested_focus(hwnd.0, owner);
            }
        }
        ForegroundChange::None => {}
    }
}

fn return_unrequested_focus(hwnd: HWND, owner: isize) {
    if OVERLAY_ALLOW_ACTIVATE.load(Ordering::Acquire) {
        return;
    }
    let fg = foreground();
    // Do not reclaim focus from another application, including an unrelated
    // WebView2 popup. Also don't restore a game the user already minimized.
    if fg == 0
        || !is_same_top_level(fg, hwnd as isize)
            && unsafe { GetAncestor(fg as HWND, GA_ROOTOWNER) } != hwnd
    {
        return;
    }
    restore_no_activate(hwnd);
    if !OVERLAY_ALLOW_ACTIVATE.load(Ordering::Acquire)
        && foreground() == fg
        && unsafe { IsWindow(owner as HWND) != 0 && IsIconic(owner as HWND) == 0 }
    {
        unsafe {
            SetForegroundWindow(owner as HWND);
        }
    }
}

#[tauri::command]
pub fn open_overlay_tab(webview: Webview, tab: String) -> Result<(), String> {
    if !matches!(webview.label(), "main" | LABEL) || webview.window().label() != webview.label() {
        return Err("Open the overlay from Lumina.".into());
    }
    let valid_tab = validate_tab(&tab)?;
    let app = webview.app_handle();
    if webview.label() == LABEL {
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
        if state.inspection.is_some() && state.owner.is_none() && app.get_window(LABEL).is_some() {
            state.active_tab = Some(valid_tab);
            state.pending_tab = None;
            true
        } else {
            false
        }
    });
    if already_desktop_open {
        if let Some(overlay) = app.get_window(LABEL) {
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
pub fn preview_overlay(webview: Webview, text: Option<String>) -> Result<(), String> {
    if webview.label() != "main" || webview.window().label() != "main" {
        return Err("Inspector preview is available from the dashboard.".into());
    }
    crate::focus::stop();
    let result = request(
        webview.app_handle(),
        text.filter(|text| text.len() <= MAX_ITEM_BYTES),
        None,
    );
    if result.is_err() {
        dismiss(webview.app_handle());
    }
    result
}

#[tauri::command]
pub fn read_inspection(webview: Webview) -> Result<Option<Inspection>, String> {
    if webview.label() != LABEL || webview.window().label() != LABEL {
        return Err("This request belongs to the inspector.".into());
    }
    let mut inspection = webview
        .state::<Overlay>()
        .state
        .lock()
        .map_err(|_| "The inspector is unavailable.")?
        .inspection
        .clone();
    if let Some(inspection) = &mut inspection {
        inspection.zone = crate::logs::current_zone(webview.app_handle());
    }
    Ok(inspection)
}

#[tauri::command]
pub fn show_inspection(webview: Webview, id: u64) -> Result<(), String> {
    if webview.label() != LABEL || webview.window().label() != LABEL {
        return Err("This request belongs to the inspector.".into());
    }
    let window = webview.window();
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
    let main_hwnd = window
        .app_handle()
        .get_window("main")
        .and_then(|win| win.hwnd().ok())
        .map(|hwnd| hwnd.0 as isize);
    let fg = foreground();
    let fg_is_overlay =
        overlay_hwnd.is_some_and(|target| is_overlay_related_window(fg, target, main_hwnd));
    if fg != 0 && owner.is_some_and(|owner| owner != fg && !fg_is_overlay) {
        dismiss(window.app_handle());
        return Ok(());
    }
    if let Err(error) = show_panel(&window, owner) {
        dismiss(window.app_handle());
        return Err(error);
    }
    if let (Some(owner), Ok(hwnd)) = (owner, window.hwnd()) {
        return_unrequested_focus(hwnd.0, owner);
    }
    if let Some(tab) = pending_tab {
        let _ = window.app_handle().emit_to(LABEL, "overlay-open-tab", tab);
    }
    Ok(())
}

#[tauri::command]
pub fn focus_overlay_input(webview: Webview) -> Result<(), String> {
    if webview.label() != LABEL || webview.window().label() != LABEL {
        return Err("This request belongs to the inspector.".into());
    }
    let window = webview.window();
    let hwnd = window.hwnd().map_err(|error| error.to_string())?;
    unregister_focus_escape(hwnd.0);
    let (should_focus, has_owner) = window
        .state::<Overlay>()
        .state
        .lock()
        .map_err(|_| "The inspector is unavailable.")
        .map(|mut state| (state.focus_for_input(), state.owner.is_some()))?;
    if !should_focus {
        return Err("The inspector is no longer open.".into());
    }
    OVERLAY_ALLOW_ACTIVATE.store(true, Ordering::Release);
    let activated = unsafe {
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
        SetForegroundWindow(hwnd.0) != 0
    };
    // WebView2 takes focus from the host's WM_SETFOCUS. Tao's fallback can synthesize Alt.
    let fg = foreground();
    let main_hwnd = window
        .app_handle()
        .get_window("main")
        .and_then(|win| win.hwnd().ok())
        .map(|win_hwnd| win_hwnd.0 as isize);
    if (fg != 0 || !activated) && !is_overlay_related_window(fg, hwnd.0 as isize, main_hwnd) {
        if let Ok(mut state) = window.state::<Overlay>().state.lock() {
            state.cancel_focus_acquisition();
        }
        restore_no_activate(hwnd.0);
        return Err("Windows did not grant keyboard focus to the inspector.".into());
    }
    if has_owner {
        unsafe {
            let _ = windows_sys::Win32::UI::Input::KeyboardAndMouse::RegisterHotKey(
                hwnd.0,
                FOCUS_ESCAPE_HOTKEY_ID as i32,
                0,
                windows_sys::Win32::UI::Input::KeyboardAndMouse::VK_ESCAPE.into(),
            );
        }
    }
    Ok(())
}

#[tauri::command]
pub fn release_overlay_input(webview: Webview) -> Result<(), String> {
    if webview.label() != LABEL || webview.window().label() != LABEL {
        return Err("This request belongs to the inspector.".into());
    }
    let window = webview.window();
    OVERLAY_ALLOW_ACTIVATE.store(false, Ordering::Release);
    let hwnd = window.hwnd().map_err(|error| error.to_string())?;
    unregister_focus_escape(hwnd.0);
    let main_hwnd = window
        .app_handle()
        .get_window("main")
        .and_then(|win| win.hwnd().ok())
        .map(|win_hwnd| win_hwnd.0 as isize);
    let owner = window
        .state::<Overlay>()
        .state
        .lock()
        .map_err(|_| "The inspector is unavailable.")?
        .release_input_focus();
    restore_no_activate(hwnd.0);
    if let Some(owner) = owner.filter(|owner| *owner != 0) {
        let owner = owner as HWND;
        if is_overlay_related_window(foreground(), hwnd.0 as isize, main_hwnd)
            && unsafe { IsWindow(owner) != 0 && IsIconic(owner) == 0 }
        {
            unsafe { SetForegroundWindow(owner) };
        }
    }
    Ok(())
}

#[tauri::command]
pub fn set_overlay_pinned(webview: Webview, pinned: bool) -> Result<bool, String> {
    if webview.label() != LABEL || webview.window().label() != LABEL {
        return Err("This request belongs to the inspector.".into());
    }
    let manager = webview.state::<Overlay>();
    let mut state = manager
        .state
        .lock()
        .map_err(|_| "The inspector is unavailable.")?;
    if state.inspection.is_none() {
        state.pinned = false;
        return Ok(false);
    }
    state.pinned = pinned;
    Ok(state.pinned)
}

#[tauri::command]
pub fn move_overlay_by(webview: Webview, dx: i32, dy: i32) -> Result<bool, String> {
    if webview.label() != LABEL || webview.window().label() != LABEL {
        return Err("This request belongs to the inspector.".into());
    }
    let window = webview.window();
    let app = window.app_handle();
    let manager = app.state::<Overlay>();
    let owner = {
        let mut state = manager
            .state
            .lock()
            .map_err(|_| "The inspector is unavailable.")?;
        if state.inspection.is_none() {
            return Ok(state.offset != (0, 0));
        }
        state.drag_from_placement(dx, dy);
        state.owner
    };
    show_panel(&window, owner)?;
    let moved = manager
        .state
        .lock()
        .is_ok_and(|state| state.offset != (0, 0));
    Ok(moved)
}

#[tauri::command]
pub fn reset_overlay_position(webview: Webview) -> Result<(), String> {
    if webview.label() != LABEL || webview.window().label() != LABEL {
        return Err("This request belongs to the inspector.".into());
    }
    let window = webview.window();
    let app = window.app_handle();
    let manager = app.state::<Overlay>();
    let (is_open, owner) = {
        let mut state = manager
            .state
            .lock()
            .map_err(|_| "The inspector is unavailable.")?;
        state.offset = (0, 0);
        state.offset_scale = None;
        state.placed_offset = None;
        (state.inspection.is_some(), state.owner)
    };
    if is_open {
        show_panel(&window, owner)?;
    }
    Ok(())
}

#[tauri::command]
pub fn dismiss_overlay(webview: Webview) {
    if webview.label() == LABEL && webview.window().label() == LABEL {
        dismiss(webview.app_handle());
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
        let next = state.begin_capture(42).unwrap();
        assert_ne!(first, next);
        assert!(!state.finish_capture(first, 42));
        assert!(!state.finish_capture(next, 99));
        assert!(state.is_current_capture(next, 42));
        assert!(state.begin_capture(42).is_none());
        assert!(state.finish_capture(next, 42));
        assert!(!state.finish_capture(next, 42));
    }

    #[test]
    fn discards_queued_foreground_events_that_do_not_match_current_window() {
        assert_eq!(current_foreground_event(42, 42), Some(42));
        assert_eq!(current_foreground_event(17, 42), None);
        assert_eq!(current_foreground_event(42, 0), None);
        assert_eq!(current_foreground_event(0, 0), None);
    }

    #[test]
    fn hidden_win32_host_delivers_mouse_click_without_activating() {
        use windows_sys::Win32::UI::WindowsAndMessaging::{
            CreateWindowExW, DestroyWindow, IsWindowVisible, SendMessageW,
        };
        let class = "STATIC\0".encode_utf16().collect::<Vec<_>>();
        let hwnd = unsafe {
            CreateWindowExW(
                0,
                class.as_ptr(),
                std::ptr::null(),
                WS_POPUP,
                0,
                0,
                40,
                40,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                std::ptr::null(),
            )
        };
        assert!(!hwnd.is_null());
        struct TestWindow(HWND);
        impl Drop for TestWindow {
            fn drop(&mut self) {
                unsafe {
                    DestroyWindow(self.0);
                }
            }
        }
        let _guard = TestWindow(hwnd);
        install_overlay_subclass(hwnd).unwrap();
        ensure_overlay_styles(hwnd);
        let style = unsafe { GetWindowLongPtrW(hwnd, GWL_EXSTYLE) };
        assert_ne!(style & WS_EX_NOACTIVATE as isize, 0);
        assert_ne!(style & WS_EX_TOOLWINDOW as isize, 0);
        assert_eq!(
            unsafe { SendMessageW(hwnd, WM_MOUSEACTIVATE, hwnd as usize, 0) },
            MA_NOACTIVATE as isize
        );
        assert_eq!(unsafe { IsWindowVisible(hwnd) }, 0);
    }

    #[test]
    fn logical_dimensions_are_scaled_by_overlay_zoom() {
        assert_eq!(LOGICAL_WIDTH, 1664.0);
        assert_eq!(LOGICAL_HEIGHT, 1092.0);
    }

    #[test]
    fn centers_panel_on_negative_coordinate_monitors() {
        let area = Bounds {
            left: -2000,
            top: -20,
            right: 0,
            bottom: 1200,
        };
        let (position, size) = placement(area, scaled_dimensions(1.0));
        assert_eq!(position, PhysicalPosition::new(-1832, 44));
        assert_eq!(size, PhysicalSize::new(1664, 1092));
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
        let (position, size) = placement(display.intersect(game).unwrap(), scaled_dimensions(1.0));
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
            (1.0, 1664, 1092),
            (1.25, 2080, 1365),
            (1.5, 2496, 1638),
            (2.0, 3328, 2184),
        ] {
            let secondary = Bounds {
                left: 1920,
                top: 0,
                right: 1920 + 3600,
                bottom: 2300,
            };
            let (pos, size) = placement(secondary, scaled_dimensions(scale));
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
        assert!(validate_tab("build").is_err());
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
        assert_eq!(
            state.handle_foreground_change(game, Some(overlay)),
            ForegroundChange::None
        );
        assert!(!state.overlay_focused);

        // A cold start that activates the overlay is not an input request.
        assert_eq!(
            state.handle_foreground_change(overlay, Some(overlay)),
            ForegroundChange::ReturnUnrequestedFocus(game)
        );
        assert!(!state.overlay_focused);
        assert_eq!(
            state.handle_foreground_change(game, Some(overlay)),
            ForegroundChange::None
        );
        // Clicking into a search input explicitly enables overlay focus.
        state.inspection = Some(Inspection {
            id: rev,
            text: None,
            zone: Default::default(),
            tab: None,
            currency_url: None,
        });
        assert!(state.focus_for_input());
        assert_eq!(
            state.handle_foreground_change(overlay, Some(overlay)),
            ForegroundChange::None
        );
        assert!(state.overlay_focused);

        // Duplicate overlay foreground events keep it open.
        assert_eq!(
            state.handle_foreground_change(overlay, Some(overlay)),
            ForegroundChange::None
        );

        // Clicking back into the game after searching dismisses cleanly.
        assert_eq!(
            state.handle_foreground_change(game, Some(overlay)),
            ForegroundChange::Dismiss
        );

        // Third-party window always dismisses whether overlay was focused or not.
        state.dismiss();
        let rev2 = state.begin_capture(game).unwrap();
        assert!(state.finish_capture(rev2, game));
        assert_eq!(
            state.handle_foreground_change(third_party, Some(overlay)),
            ForegroundChange::Dismiss
        );

        state.dismiss();
        let rev3 = state.begin_capture(game).unwrap();
        assert!(state.finish_capture(rev3, game));
        state.inspection = Some(Inspection {
            id: rev3,
            text: None,
            zone: Default::default(),
            tab: None,
            currency_url: None,
        });
        assert!(state.focus_for_input());
        assert_eq!(
            state.handle_foreground_change(overlay, Some(overlay)),
            ForegroundChange::None
        );
        assert_eq!(
            state.handle_foreground_change(third_party, Some(overlay)),
            ForegroundChange::Dismiss
        );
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
            currency_url: None,
        });
        assert!(state.focus_for_input());
        assert!(state.overlay_focused);
        assert_eq!(state.dismiss(), (true, Some(1001)));
    }

    #[test]
    fn release_input_focus_returns_to_owner_without_dismissing_overlay() {
        let game = 1001;
        let overlay = Some(2002);
        let now = Instant::now();
        let mut state = PanelState {
            owner: Some(game),
            inspection: Some(Inspection {
                id: 1,
                text: None,
                zone: Default::default(),
                tab: Some("currency"),
                currency_url: None,
            }),
            ..PanelState::default()
        };
        assert!(state.focus_for_input_at(now));
        assert_eq!(state.release_input_focus_at(now), Some(game));
        assert_eq!(
            state.focus_guard_until,
            Some(now + Duration::from_millis(300))
        );
        assert_eq!(
            state.handle_foreground_change_at(2002, overlay, now + Duration::from_millis(10)),
            ForegroundChange::ReturnUnrequestedFocus(game)
        );
        assert!(!state.overlay_focused);
        assert_eq!(
            state.handle_foreground_change_at(game, overlay, now + Duration::from_millis(20)),
            ForegroundChange::None
        );
        assert_eq!(
            state.handle_foreground_change_at(3003, overlay, now + Duration::from_millis(30)),
            ForegroundChange::Dismiss
        );
        assert_eq!(
            state.handle_foreground_change_at(game, overlay, now + Duration::from_millis(301)),
            ForegroundChange::None
        );
        assert_eq!(
            state.inspection.as_ref().map(|inspection| inspection.id),
            Some(1)
        );
    }

    #[test]
    fn transient_null_foreground_does_not_dismiss_overlay() {
        let game = 1001;
        let overlay = Some(2002);
        let now = Instant::now();
        let mut state = PanelState {
            owner: Some(game),
            ..PanelState::default()
        };
        assert_eq!(
            state.handle_foreground_change_at(0, overlay, now),
            ForegroundChange::None
        );
        assert_eq!(
            state.handle_foreground_change_at(game, overlay, now),
            ForegroundChange::None
        );
        assert_eq!(
            state.handle_foreground_change_at(3003, overlay, now),
            ForegroundChange::Dismiss
        );

        state.inspection = Some(Inspection {
            id: 1,
            text: None,
            zone: Default::default(),
            tab: None,
            currency_url: None,
        });
        assert!(state.focus_for_input_at(now));
        state.handle_foreground_change_at(2002, overlay, now);
        assert_eq!(
            state.handle_foreground_change_at(0, overlay, now),
            ForegroundChange::None
        );
        assert!(state.overlay_focused);
    }

    #[test]
    fn clamps_large_overlay_to_small_work_areas_at_each_monitor_dpi() {
        let small_display = Bounds {
            left: 0,
            top: 0,
            right: 1366,
            bottom: 728,
        };
        assert_eq!(
            placement(small_display, scaled_dimensions(1.0)),
            (PhysicalPosition::new(0, 0), PhysicalSize::new(1366, 728))
        );
        let high_dpi = Bounds {
            left: -1920,
            top: 0,
            right: 0,
            bottom: 1020,
        };
        assert_eq!(
            placement(high_dpi, scaled_dimensions(1.5)),
            (
                PhysicalPosition::new(-1920, 0),
                PhysicalSize::new(1920, 1020)
            )
        );
    }

    #[test]
    fn pinned_overlay_stays_open_when_returning_to_game_and_dismisses_on_third_party() {
        let mut state = PanelState::default();
        let game = 1001_isize;
        let overlay = 2002_isize;
        let third_party = 3003_isize;

        let rev = state.begin_capture(game).unwrap();
        assert!(state.finish_capture(rev, game));
        state.inspection = Some(Inspection {
            id: 1,
            text: Some("Item Class: Boots".into()),
            zone: Default::default(),
            tab: None,
            currency_url: None,
        });
        state.pinned = true;
        assert!(state.focus_for_input());

        assert_eq!(
            state.handle_foreground_change(overlay, Some(overlay)),
            ForegroundChange::None
        );
        assert!(state.overlay_focused);
        assert_eq!(
            state.handle_foreground_change(game, Some(overlay)),
            ForegroundChange::RestoreNoActivate
        );
        assert!(!state.overlay_focused);
        assert!(state.inspection.is_some() && state.pinned);
        assert_eq!(
            state.handle_foreground_change(game, Some(overlay)),
            ForegroundChange::None
        );
        assert_eq!(
            state.handle_foreground_change(third_party, Some(overlay)),
            ForegroundChange::Dismiss
        );
        let (was_open, restore_owner) = state.dismiss();
        assert!(was_open);
        assert_eq!(restore_owner, None);
        assert!(!state.pinned);
    }

    #[test]
    fn pinned_overlay_allows_in_place_recapture() {
        let mut state = PanelState::default();
        let game = 1001_isize;
        assert!(state.begin_recapture(game).is_none());

        state.inspection = Some(Inspection {
            id: 1,
            text: None,
            zone: Default::default(),
            tab: None,
            currency_url: None,
        });
        assert!(state.begin_recapture(game).is_none());

        state.pinned = true;
        let rev = state.begin_recapture(game).unwrap();
        assert!(state.finish_capture(rev, game));
        assert!(state.pinned);
    }

    #[test]
    fn focus_guard_ignores_owner_bounce_during_acquisition_window() {
        let mut state = PanelState::default();
        let game = 1001_isize;
        let overlay = 2002_isize;
        let t0 = Instant::now();

        let rev = state.begin_capture(game).unwrap();
        assert!(state.finish_capture(rev, game));
        state.inspection = Some(Inspection {
            id: 1,
            text: Some("Item Class: Boots".into()),
            zone: Default::default(),
            tab: Some("item"),
            currency_url: None,
        });

        assert!(state.focus_for_input_at(t0));
        assert_eq!(
            state.handle_foreground_change_at(game, Some(overlay), t0 + Duration::from_millis(50)),
            ForegroundChange::None
        );
        assert_eq!(
            state.handle_foreground_change_at(0, Some(overlay), t0 + Duration::from_millis(120)),
            ForegroundChange::None
        );
        // Once acquisition finishes (overlay becomes foreground) and user later clicks back to game, it dismisses.
        assert_eq!(
            state.handle_foreground_change_at(
                overlay,
                Some(overlay),
                t0 + Duration::from_millis(150)
            ),
            ForegroundChange::None
        );
        assert_eq!(
            state.handle_foreground_change_at(game, Some(overlay), t0 + Duration::from_millis(180)),
            ForegroundChange::Dismiss
        );
    }

    #[test]
    fn cancel_focus_acquisition_prevents_dismiss_on_owner_event() {
        let mut state = PanelState::default();
        let game = 1001_isize;
        let overlay = 2002_isize;
        let t0 = Instant::now();

        let rev = state.begin_capture(game).unwrap();
        assert!(state.finish_capture(rev, game));
        state.inspection = Some(Inspection {
            id: 1,
            text: None,
            zone: Default::default(),
            tab: Some("item"),
            currency_url: None,
        });

        assert!(state.focus_for_input_at(t0));
        state.cancel_focus_acquisition();
        assert!(!state.overlay_focused);
        assert_eq!(
            state.handle_foreground_change_at(game, Some(overlay), t0 + Duration::from_millis(400)),
            ForegroundChange::None
        );
    }

    #[test]
    fn placement_with_offset_clamps_inside_work_area() {
        let area = Bounds {
            left: 0,
            top: 0,
            right: 1920,
            bottom: 1040,
        };
        let (pos, dims, clamped) =
            placement_with_offset(area, scaled_dimensions(1.0), (2000, -1000));
        assert_eq!(dims, PhysicalSize::new(1664, 1040));
        assert_eq!(pos, PhysicalPosition::new(256, 0));
        assert_eq!(clamped, (128, 0));
    }

    #[test]
    fn temporary_screen_clamping_preserves_preference_but_drag_starts_where_overlay_is() {
        let mut state = PanelState {
            offset: (240, -80),
            offset_scale: Some(1.25),
            ..Default::default()
        };
        state.record_placement((0, 0), 1.0);
        state.drag_from_placement(0, 0);
        assert_eq!(state.offset, (240, -80));
        assert_eq!(
            rebase_offset(state.offset, state.offset_scale, 1.5),
            (288, -96)
        );

        state.record_placement((32, 0), 1.5);
        state.drag_from_placement(-12, 0);
        assert_eq!(state.offset, (20, 0));
        assert_eq!(state.offset_scale, Some(1.5));
    }

    #[test]
    fn reopening_after_monitor_change_recovers_a_saved_offset() {
        let original = Bounds {
            left: 0,
            top: 0,
            right: 3000,
            bottom: 1800,
        };
        let (_, _, saved_offset) =
            placement_with_offset(original, scaled_dimensions(1.25), (400, -160));
        assert_eq!(saved_offset, (400, -160));

        let same_size_new_monitor = Bounds {
            left: -3000,
            top: -1800,
            right: 0,
            bottom: 0,
        };
        let at_150 = rebase_offset(saved_offset, Some(1.25), 1.5);
        assert_eq!(at_150, (480, -192));
        assert_eq!(rebase_offset(at_150, Some(1.5), 1.25), saved_offset);
        assert_eq!(
            placement_with_offset(same_size_new_monitor, scaled_dimensions(1.5), at_150).2,
            (252, -81)
        );

        let smaller = Bounds {
            left: -1366,
            top: 40,
            right: 0,
            bottom: 768,
        };
        let (position, size, clamped) = placement_with_offset(
            smaller,
            scaled_dimensions(1.0),
            rebase_offset(saved_offset, Some(1.25), 1.0),
        );
        assert_eq!(position, PhysicalPosition::new(-1366, 40));
        assert_eq!(size, PhysicalSize::new(1366, 728));
        assert_eq!(clamped, (0, 0));
        assert_eq!(
            placement_with_offset(smaller, scaled_dimensions(1.0), clamped),
            (position, size, clamped)
        );
    }
}
