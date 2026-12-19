use serde::Deserialize;
use std::{
    mem,
    os::windows::{
        ffi::OsStrExt,
        io::{AsRawHandle, FromRawHandle, OwnedHandle},
    },
    path::Path,
    ptr::{null, null_mut},
    sync::mpsc::sync_channel,
    thread,
    time::{Duration, Instant},
};
use windows_sys::Win32::{
    Foundation::{
        CloseHandle, GetLastError, SetLastError, HWND, INVALID_HANDLE_VALUE, LPARAM, WAIT_OBJECT_0,
        WAIT_TIMEOUT,
    },
    Graphics::{
        Dwm::{DwmFlush, DwmGetWindowAttribute, DWMWA_CLOAKED},
        Gdi::{CombineRgn, CreateRectRgn, DeleteObject, MapWindowPoints, SetWindowRgn, RGN_DIFF},
    },
    System::{
        Diagnostics::ToolHelp::{
            CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
            TH32CS_SNAPPROCESS,
        },
        Threading::{
            CreateProcessW, GetCurrentThreadId, OpenProcess, QueryFullProcessImageNameW,
            ResumeThread, TerminateProcess, WaitForSingleObject, CREATE_NO_WINDOW,
            CREATE_SUSPENDED, PROCESS_INFORMATION, PROCESS_QUERY_LIMITED_INFORMATION,
            STARTF_USEPOSITION, STARTF_USESHOWWINDOW, STARTUPINFOW,
        },
    },
    UI::{
        Accessibility::{SetWinEventHook, UnhookWinEvent, HWINEVENTHOOK},
        WindowsAndMessaging::*,
    },
};

#[derive(Clone, Copy, Deserialize)]
pub struct HostBounds {
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub struct Hosted {
    window: isize,
    parent: isize,
    pid: u32,
}

// The pinned bundle uses GLFW's native rendering class. SimpleGraphic also
// owns a separate startup console; a size threshold would select it first.
const RENDER_WINDOW_CLASS: [u16; 6] = [
    b'G' as u16,
    b'L' as u16,
    b'F' as u16,
    b'W' as u16,
    b'3' as u16,
    b'0' as u16,
];

struct Search {
    pid: u32,
    window: HWND,
}

pub fn is_render_window(window: isize) -> bool {
    let mut class = [0u16; 64];
    let count = unsafe { GetClassNameW(window as HWND, class.as_mut_ptr(), class.len() as i32) };
    count == RENDER_WINDOW_CLASS.len() as i32 && class[..count as usize] == RENDER_WINDOW_CLASS
}

unsafe extern "system" fn find_window(hwnd: HWND, data: LPARAM) -> i32 {
    let search = &mut *(data as *mut Search);
    let mut pid = 0;
    GetWindowThreadProcessId(hwnd, &mut pid);
    if pid != search.pid {
        return 1;
    }
    // Saved engine geometry may run a second ShowWindow after STARTUPINFO.
    // Never leave any top-level window of our startup process visible.
    if IsWindowVisible(hwnd) != 0 {
        ShowWindowAsync(hwnd, SW_HIDE);
    }
    let style = GetWindowLongPtrW(hwnd, GWL_STYLE);
    if !GetWindow(hwnd, GW_OWNER).is_null()
        || style & WS_CHILD as isize != 0
        || GetWindowLongPtrW(hwnd, GWL_EXSTYLE) & WS_EX_TOOLWINDOW as isize != 0
    {
        return 1;
    }
    if is_render_window(hwnd as isize) {
        let mut rect = mem::zeroed();
        if GetClientRect(hwnd, &mut rect) != 0 && rect.right > 0 && rect.bottom > 0 {
            search.window = hwnd;
            return 0;
        }
    }
    1
}

/// Read-only upgrade guard. Another app's differently installed PoB2 must not
/// block the bundled editor; do not signal, move or adopt any found process.
pub fn already_running(executable: &Path) -> Result<bool, String> {
    let target = executable
        .canonicalize()
        .map_err(|_| "Could not locate the bundled editor executable.")?;
    let name = target
        .file_name()
        .and_then(|name| name.to_str())
        .ok_or("Invalid bundled editor filename.")?;
    let target = target.to_string_lossy();
    unsafe {
        let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snapshot == INVALID_HANDLE_VALUE {
            return Err("Could not check for an already-open bundled editor.".into());
        }
        let snapshot = OwnedHandle::from_raw_handle(snapshot);
        let mut process = PROCESSENTRY32W {
            dwSize: mem::size_of::<PROCESSENTRY32W>() as u32,
            ..Default::default()
        };
        let mut has_entry = Process32FirstW(snapshot.as_raw_handle(), &mut process) != 0;
        let mut path = vec![0; 32768];
        while has_entry {
            let size = process
                .szExeFile
                .iter()
                .position(|ch| *ch == 0)
                .unwrap_or(process.szExeFile.len());
            if String::from_utf16_lossy(&process.szExeFile[..size]).eq_ignore_ascii_case(name) {
                let handle =
                    OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, process.th32ProcessID);
                if !handle.is_null() {
                    let handle = OwnedHandle::from_raw_handle(handle);
                    let mut size = path.len() as u32;
                    if QueryFullProcessImageNameW(
                        handle.as_raw_handle(),
                        0,
                        path.as_mut_ptr(),
                        &mut size,
                    ) != 0
                    {
                        let image = std::path::PathBuf::from(String::from_utf16_lossy(
                            &path[..size as usize],
                        ));
                        if let Ok(image) = image.canonicalize() {
                            if image.to_string_lossy().eq_ignore_ascii_case(&target) {
                                return Ok(true);
                            }
                        }
                    }
                }
            }
            has_entry = Process32NextW(snapshot.as_raw_handle(), &mut process) != 0;
        }
    }
    Ok(false)
}

// Serialize the transition to WS_CHILD with already queued WinEvent callbacks.
static TRANSITION: std::sync::Mutex<()> = std::sync::Mutex::new(());

unsafe fn is_uncloaked(hwnd: HWND) -> bool {
    let mut flags = 0u32;
    DwmGetWindowAttribute(
        hwnd,
        DWMWA_CLOAKED as u32,
        (&mut flags as *mut u32).cast(),
        4,
    ) >= 0
        && flags == 0
}

// Out-of-context, no DLL or injection. This callback is delivered only for the
// explicitly subscribed child PID, on the worker message pump.
unsafe extern "system" fn guard_top_level(
    _hook: HWINEVENTHOOK,
    event: u32,
    hwnd: HWND,
    object: i32,
    child: i32,
    _thread: u32,
    _time: u32,
) {
    let _guard = TRANSITION.lock().unwrap_or_else(|e| e.into_inner());
    if !matches!(event, EVENT_OBJECT_CREATE | EVENT_OBJECT_SHOW)
        || hwnd.is_null()
        || object != OBJID_WINDOW
        || child != 0
        || GetWindowLongPtrW(hwnd, GWL_STYLE) & WS_CHILD as isize != 0
    {
        return;
    }
    // Keep STARTF_USESHOWWINDOW and the off-screen origin through startup.
    // DWM can retain an explicit cloak across SetParent even after clearing it.
    SetWindowPos(
        hwnd,
        HWND_TOP,
        -32000,
        -32000,
        0,
        0,
        SWP_ASYNCWINDOWPOS | SWP_NOACTIVATE | SWP_NOZORDER | SWP_NOSIZE | SWP_HIDEWINDOW,
    );
    if IsWindowVisible(hwnd) != 0 {
        ShowWindowAsync(hwnd, SW_HIDE);
    }
}

struct StartupGuard {
    thread_id: u32,
    thread: Option<thread::JoinHandle<()>>,
}

impl StartupGuard {
    fn new(pid: u32) -> Result<Self, String> {
        let (sender, receiver) = sync_channel(1);
        let thread = thread::spawn(move || unsafe {
            let mut msg: MSG = mem::zeroed();
            // Establish the worker's thread message queue before publication.
            PeekMessageW(&mut msg, null_mut(), 0, 0, PM_NOREMOVE);
            let hook = SetWinEventHook(
                EVENT_OBJECT_CREATE,
                EVENT_OBJECT_SHOW,
                null_mut(),
                Some(guard_top_level),
                pid,
                0,
                WINEVENT_OUTOFCONTEXT,
            );
            if hook.is_null() {
                let _ = sender.send(None);
                return;
            }
            if sender.send(Some(GetCurrentThreadId())).is_ok() {
                while GetMessageW(&mut msg, null_mut(), 0, 0) > 0 {
                    TranslateMessage(&msg);
                    DispatchMessageW(&msg);
                }
            }
            UnhookWinEvent(hook);
        });
        match receiver.recv_timeout(Duration::from_secs(3)) {
            Ok(Some(thread_id)) => Ok(Self {
                thread_id,
                thread: Some(thread),
            }),
            _ => Err("Could not safely contain the bundled editor during startup.".into()),
        }
    }
}

impl Drop for StartupGuard {
    fn drop(&mut self) {
        unsafe {
            PostThreadMessageW(self.thread_id, WM_QUIT, 0, 0);
        }
        if let Some(thread) = self.thread.take() {
            let _ = thread.join();
        }
    }
}

pub struct HiddenProcess {
    handle: OwnedHandle,
    pid: u32,
    startup_guard: Option<StartupGuard>,
}

impl HiddenProcess {
    pub fn spawn(executable: &Path, cwd: &Path) -> Result<Self, String> {
        let wide = |path: &Path| {
            path.as_os_str()
                .encode_wide()
                .chain(Some(0))
                .collect::<Vec<_>>()
        };
        let startup = STARTUPINFOW {
            cb: mem::size_of::<STARTUPINFOW>() as u32,
            dwFlags: STARTF_USESHOWWINDOW | STARTF_USEPOSITION,
            dwX: 100000,
            dwY: 100000,
            wShowWindow: SW_HIDE as u16,
            ..Default::default()
        };
        let mut process = PROCESS_INFORMATION::default();
        unsafe {
            if CreateProcessW(
                wide(executable).as_ptr(),
                null_mut(),
                null(),
                null(),
                0,
                CREATE_NO_WINDOW | CREATE_SUSPENDED,
                null(),
                wide(cwd).as_ptr(),
                &startup,
                &mut process,
            ) == 0
            {
                return Err(format!(
                    "Windows could not start the bundled PoB2 editor: {}",
                    std::io::Error::last_os_error()
                ));
            }
            let handle = OwnedHandle::from_raw_handle(process.hProcess);
            let startup_guard = StartupGuard::new(process.dwProcessId);
            if startup_guard.is_err() || ResumeThread(process.hThread) == u32::MAX {
                // Only our newly created and still-suspended process. It has
                // not executed or opened any build; never touch older editors.
                TerminateProcess(handle.as_raw_handle(), 1);
                CloseHandle(process.hThread);
                return Err(startup_guard
                    .err()
                    .unwrap_or_else(|| "Could not resume the bundled editor.".into()));
            }
            CloseHandle(process.hThread);
            Ok(Self {
                handle,
                pid: process.dwProcessId,
                startup_guard: Some(startup_guard.unwrap()),
            })
        }
    }

    #[cfg(test)]
    pub fn dispose_test_process(&self) {
        if !self.exited().unwrap_or(true) {
            unsafe {
                windows_sys::Win32::System::Threading::TerminateProcess(
                    self.handle.as_raw_handle(),
                    0,
                );
                WaitForSingleObject(self.handle.as_raw_handle(), 2000);
            }
        }
    }

    pub fn exit_handle(&self) -> Result<OwnedHandle, String> {
        self.handle.try_clone().map_err(|e| e.to_string())
    }

    pub fn complete_startup(&mut self) {
        self.startup_guard.take();
    }

    pub fn id(&self) -> u32 {
        self.pid
    }

    pub fn exited(&self) -> Result<bool, String> {
        match unsafe { WaitForSingleObject(self.handle.as_raw_handle(), 0) } {
            WAIT_OBJECT_0 => Ok(true),
            WAIT_TIMEOUT => Ok(false),
            _ => Err("Could not check the bundled PoB2 process.".into()),
        }
    }
}

pub fn wait_for_exit(handle: OwnedHandle, timeout_ms: u32) -> Result<bool, String> {
    match unsafe { WaitForSingleObject(handle.as_raw_handle(), timeout_ms) } {
        WAIT_OBJECT_0 => Ok(true),
        WAIT_TIMEOUT => Ok(false),
        _ => Err("Could not confirm that Path of Building exited.".into()),
    }
}

pub fn close_startup_window(pid: u32) {
    let mut search = Search {
        pid,
        window: null_mut(),
    };
    unsafe {
        EnumWindows(Some(find_window), &mut search as *mut Search as LPARAM);
        if !search.window.is_null() {
            PostMessageW(search.window, WM_CLOSE, 0, 0);
        }
    }
}

pub fn wait_for_window(
    pid: u32,
    mut exited: impl FnMut() -> Result<bool, String>,
) -> Result<isize, String> {
    let deadline = Instant::now() + Duration::from_secs(20);
    loop {
        if exited()? {
            return Err(
                "The bundled PoB2 process closed before its editor window appeared.".into(),
            );
        }
        let mut search = Search {
            pid,
            window: null_mut(),
        };
        unsafe {
            EnumWindows(Some(find_window), &mut search as *mut Search as LPARAM);
        }
        if !search.window.is_null() {
            return Ok(search.window as isize);
        }
        if Instant::now() >= deadline {
            return Err("Could not find the bundled PoB2 window. Try again.".into());
        }
        thread::sleep(Duration::from_millis(20));
    }
}

unsafe fn style(hwnd: HWND, index: i32, value: isize) -> bool {
    SetLastError(0);
    SetWindowLongPtrW(hwnd, index, value) != 0 || GetLastError() == 0
}

unsafe fn reparent(window: HWND, parent: HWND) -> bool {
    SetLastError(0);
    !SetParent(window, parent).is_null() || GetLastError() == 0
}

impl Hosted {
    pub fn attach(
        window: isize,
        parent: isize,
        pid: u32,
        bounds: Option<HostBounds>,
    ) -> Result<Self, String> {
        let hwnd = window as HWND;
        let parent_hwnd = parent as HWND;
        let mut placement: WINDOWPLACEMENT = unsafe { mem::zeroed() };
        placement.length = mem::size_of::<WINDOWPLACEMENT>() as u32;
        let mut owner_pid = 0;
        unsafe {
            GetWindowThreadProcessId(hwnd, &mut owner_pid);
            if owner_pid != pid
                || !is_render_window(window)
                || IsWindow(parent_hwnd) == 0
                || GetWindowPlacement(hwnd, &mut placement) == 0
            {
                return Err("The bundled PoB2 window is no longer available.".into());
            }
            // Drain queued startup hides before showing the docked child.
            ShowWindow(hwnd, SW_HIDE);
            let transition = TRANSITION.lock().unwrap_or_else(|e| e.into_inner());
            if IsWindowVisible(hwnd) != 0 {
                return Err("Could not hide the editor for docking.".into());
            }
            let original_style = GetWindowLongPtrW(hwnd, GWL_STYLE);
            let original_extended_style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
            let host = Self {
                window,
                parent,
                pid,
            };
            let child_style = (original_style
                & !((WS_CAPTION
                    | WS_THICKFRAME
                    | WS_SYSMENU
                    | WS_MINIMIZEBOX
                    | WS_MAXIMIZEBOX
                    | WS_MINIMIZE
                    | WS_MAXIMIZE
                    | WS_VISIBLE
                    | WS_POPUP) as isize))
                | (WS_CHILD | WS_CLIPSIBLINGS) as isize;
            if !reparent(hwnd, parent_hwnd)
                || !style(hwnd, GWL_STYLE, child_style)
                || !style(
                    hwnd,
                    GWL_EXSTYLE,
                    original_extended_style
                        & !((WS_EX_APPWINDOW | WS_EX_WINDOWEDGE | WS_EX_CLIENTEDGE) as isize),
                )
                || GetParent(hwnd) != parent_hwnd
                || GetWindowLongPtrW(hwnd, GWL_STYLE) & WS_CHILD as isize == 0
            {
                host.request_close()?;
                return Err("Windows could not place the bundled PoB2 editor in this tab.".into());
            }
            drop(transition);
            if let Err(error) = host.place(bounds) {
                host.request_close()?;
                return Err(error);
            }
            Ok(host)
        }
    }

    pub fn alive(&self) -> bool {
        let mut pid = 0;
        unsafe {
            GetWindowThreadProcessId(self.window as HWND, &mut pid);
        }
        pid == self.pid
    }

    // WebView2 can composite over a visible HWND even when that HWND is
    // first in sibling order. Exclude exactly the planner rectangle from WRY,
    // restoring the whole webview when parking or reporting a failure.
    fn clip_webview(&self, area: Option<(i32, i32, i32, i32)>) -> Result<(), String> {
        unsafe {
            let parent = self.parent as HWND;
            let class = windows_sys::w!("WRY_WEBVIEW");
            let web = FindWindowExW(parent, null_mut(), class, null());
            if web.is_null() {
                #[cfg(test)]
                return Ok(()); // synthetic STATIC parent in the native host test
                #[cfg(not(test))]
                return Err("Could not locate Lumina's dashboard surface.".into());
            }
            let Some((x, y, width, height)) = area else {
                if SetWindowRgn(web, null_mut(), 1) == 0 {
                    return Err("Could not restore the dashboard surface.".into());
                }
                return Ok(());
            };
            let mut client = mem::zeroed();
            if GetClientRect(web, &mut client) == 0 {
                return Err("Could not measure Lumina's dashboard.".into());
            }
            let mut origin = windows_sys::Win32::Foundation::POINT { x, y };
            MapWindowPoints(parent, web, &mut origin, 1);
            let whole = CreateRectRgn(0, 0, client.right, client.bottom);
            let hole = CreateRectRgn(origin.x, origin.y, origin.x + width, origin.y + height);
            let ready = !whole.is_null()
                && !hole.is_null()
                && CombineRgn(whole, whole, hole, RGN_DIFF) != 0;
            if !hole.is_null() {
                DeleteObject(hole);
            }
            // Windows takes ownership only on success.
            if !ready || SetWindowRgn(web, whole, 1) == 0 {
                if !whole.is_null() {
                    DeleteObject(whole);
                }
                return Err("Windows could not expose the editor surface.".into());
            }
            Ok(())
        }
    }

    pub fn place(&self, bounds: Option<HostBounds>) -> Result<(), String> {
        if bounds.is_none() || !self.alive() {
            self.clip_webview(None)?;
        }
        if !self.alive() {
            return Err("The bundled PoB2 window was closed.".into());
        }
        let hwnd = self.window as HWND;
        if unsafe { GetParent(hwnd) } != self.parent as HWND
            || unsafe { GetWindowLongPtrW(hwnd, GWL_STYLE) } & WS_CHILD as isize == 0
        {
            unsafe {
                ShowWindowAsync(hwnd, SW_HIDE);
            }
            return Err(
                "The bundled PoB2 window did not stay docked; no separate window was opened."
                    .into(),
            );
        }
        let mut client = unsafe { mem::zeroed() };
        if unsafe { GetClientRect(self.parent as HWND, &mut client) } == 0 {
            return Err("Lumina's window is no longer available.".into());
        }
        let result = if let Some(bounds) = bounds.filter(|b| b.width > 0 && b.height > 0) {
            let x = bounds.x.clamp(0, client.right.max(0));
            let y = bounds.y.clamp(0, client.bottom.max(0));
            let width = bounds
                .x
                .saturating_add(bounds.width)
                .clamp(x, client.right.max(x))
                - x;
            let height = bounds
                .y
                .saturating_add(bounds.height)
                .clamp(y, client.bottom.max(y))
                - y;
            if width > 0 && height > 0 {
                let placed = unsafe {
                    SetWindowPos(
                        hwnd,
                        HWND_TOP,
                        x,
                        y,
                        width,
                        height,
                        SWP_NOACTIVATE | SWP_SHOWWINDOW,
                    )
                };
                if placed != 0 {
                    // Keep the dashboard intact through the compositor handoff.
                    unsafe {
                        DwmFlush();
                    }
                    self.clip_webview(Some((x, y, width, height)))?;
                }
                placed
            } else {
                self.place(None)?;
                return Err("The editor has no visible space in Lumina.".into());
            }
        } else {
            unsafe {
                SetWindowPos(
                    hwnd,
                    HWND_TOP,
                    0,
                    0,
                    0,
                    0,
                    SWP_ASYNCWINDOWPOS
                        | SWP_NOACTIVATE
                        | SWP_NOZORDER
                        | SWP_NOMOVE
                        | SWP_NOSIZE
                        | SWP_HIDEWINDOW,
                )
            }
        };
        if result == 0 {
            let _ = self.clip_webview(None);
            return Err("Windows could not update the bundled PoB2 editor bounds.".into());
        }
        Ok(())
    }

    /// Prime the new GL surface at its final size while WRY still covers it.
    /// A cold resize discards the initial frame; a warm return reuses it.
    pub fn stage(&self, bounds: HostBounds) -> Result<(), String> {
        let hwnd = self.window as HWND;
        let parent = self.parent as HWND;
        unsafe {
            if !self.alive() || GetParent(hwnd) != parent {
                return Err("Could not prepare the editor surface.".into());
            }
            let mut client = mem::zeroed();
            if GetClientRect(parent, &mut client) == 0 {
                return Err("Lumina's window is no longer available.".into());
            }
            if bounds.width <= 0 || bounds.height <= 0 {
                return Err("The editor has no visible space in Lumina.".into());
            }
            let x = bounds.x.clamp(0, client.right.max(0));
            let y = bounds.y.clamp(0, client.bottom.max(0));
            let width = bounds
                .x
                .saturating_add(bounds.width)
                .clamp(x, client.right.max(x))
                - x;
            let height = bounds
                .y
                .saturating_add(bounds.height)
                .clamp(y, client.bottom.max(y))
                - y;
            if width <= 0 || height <= 0 {
                return Err("The editor has no visible space in Lumina.".into());
            }
            if SetWindowPos(
                hwnd,
                HWND_BOTTOM,
                x,
                y,
                width,
                height,
                SWP_NOACTIVATE | SWP_SHOWWINDOW | SWP_FRAMECHANGED,
            ) == 0
            {
                return Err("Could not prepare the editor surface.".into());
            }
        }
        Ok(())
    }

    #[cfg(test)]
    pub fn verify_display(&self) -> Result<(), String> {
        self.verify_display_while(|| true)
    }

    pub fn verify_display_while(
        &self,
        mut keep_waiting: impl FnMut() -> bool,
    ) -> Result<(), String> {
        let deadline = Instant::now() + Duration::from_secs(15);
        let hwnd = self.window as HWND;
        let parent = self.parent as HWND;
        while self.alive() {
            if !keep_waiting() {
                return Ok(());
            }
            unsafe {
                if IsIconic(parent) != 0 {
                    return Ok(());
                }
                let mut rect = mem::zeroed();
                if IsWindowVisible(hwnd) != 0
                    && is_uncloaked(hwnd)
                    && GetParent(hwnd) == parent
                    && GetClientRect(hwnd, &mut rect) != 0
                    && rect.right > 0
                    && rect.bottom > 0
                {
                    let mut center = windows_sys::Win32::Foundation::POINT {
                        x: rect.right / 2,
                        y: rect.bottom / 2,
                    };
                    MapWindowPoints(hwnd, parent, &mut center, 1);
                    if ChildWindowFromPointEx(parent, center, CWP_SKIPINVISIBLE) == hwnd
                        && SendMessageTimeoutW(
                            hwnd,
                            WM_NULL,
                            0,
                            0,
                            SMTO_ABORTIFHUNG | SMTO_BLOCK,
                            200,
                            null_mut(),
                        ) != 0
                    {
                        return Ok(());
                    }
                }
            }
            if !keep_waiting() {
                return Ok(());
            }
            if Instant::now() >= deadline {
                break;
            }
            thread::sleep(Duration::from_millis(40));
        }
        let _ = self.place(None);
        Err(
            "Windows could not display the bundled editor in Build Planner. Retry to reconnect."
                .into(),
        )
    }

    pub fn request_close(&self) -> Result<(), String> {
        if self.alive() && unsafe { PostMessageW(self.window as HWND, WM_CLOSE, 0, 0) } == 0 {
            return Err("Could not ask the bundled PoB2 editor to close.".into());
        }
        Ok(())
    }
}
