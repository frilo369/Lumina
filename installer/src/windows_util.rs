use crate::archive::sanitize_rel_path;
use std::{
    env,
    ffi::{OsStr, OsString},
    fs::{self, Metadata, OpenOptions},
    io,
    os::windows::{
        ffi::{OsStrExt, OsStringExt},
        fs::{MetadataExt, OpenOptionsExt},
        process::CommandExt,
    },
    path::{Component, Path, PathBuf, Prefix},
    process::Command,
    ptr::null_mut,
    time::{Duration, Instant},
};
use windows_sys::{
    core::GUID,
    Win32::{
        Foundation::{CloseHandle, HANDLE, HWND, INVALID_HANDLE_VALUE, LPARAM, WAIT_OBJECT_0},
        Graphics::Dwm::DwmSetWindowAttribute,
        Storage::FileSystem::{
            GetDiskFreeSpaceExW, GetFileVersionInfoSizeW, GetFileVersionInfoW, VerQueryValueW,
            FILE_ADD_FILE, FILE_ADD_SUBDIRECTORY, FILE_ATTRIBUTE_REPARSE_POINT,
            FILE_FLAG_BACKUP_SEMANTICS, FILE_FLAG_OPEN_REPARSE_POINT, VS_FIXEDFILEINFO,
        },
        System::{
            Com::CoTaskMemFree,
            Diagnostics::ToolHelp::{
                CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
                TH32CS_SNAPPROCESS,
            },
            Threading::{
                OpenProcess, QueryFullProcessImageNameW, WaitForSingleObject, CREATE_NO_WINDOW,
                PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SYNCHRONIZE,
            },
        },
        UI::{
            Shell::{
                FOLDERID_LocalAppData, FOLDERID_Profile, FOLDERID_ProgramData,
                FOLDERID_ProgramFiles, FOLDERID_ProgramFilesX86, FOLDERID_RoamingAppData,
                FOLDERID_System, FOLDERID_Windows, SHGetKnownFolderPath, KF_FLAG_DONT_VERIFY,
            },
            WindowsAndMessaging::{
                EnumWindows, GetWindowThreadProcessId, MessageBoxW, PostMessageW, MB_ICONERROR,
                MB_OK, WM_CLOSE,
            },
        },
    },
};

pub fn wide(value: impl AsRef<OsStr>) -> Vec<u16> {
    value.as_ref().encode_wide().chain(Some(0)).collect()
}

pub fn polish_window(hwnd: HWND) {
    for (attribute, value) in [(20, 1_u32), (33, 2), (34, 0x0028_3D4F)] {
        unsafe { DwmSetWindowAttribute(hwnd, attribute, (&value as *const u32).cast(), 4) };
    }
}

pub fn show_error(message: &str) {
    unsafe {
        MessageBoxW(
            null_mut(),
            wide(message).as_ptr(),
            wide("Lumina Setup").as_ptr(),
            MB_OK | MB_ICONERROR,
        );
    }
}

pub fn known_folder(id: &GUID) -> Result<PathBuf, String> {
    let mut path = null_mut();
    let result =
        unsafe { SHGetKnownFolderPath(id, KF_FLAG_DONT_VERIFY as u32, null_mut(), &mut path) };
    if result < 0 || path.is_null() {
        return Err(format!(
            "Windows could not locate a user folder (0x{:08X}).",
            result as u32
        ));
    }
    let mut length = 0;
    unsafe {
        while *path.add(length) != 0 {
            length += 1;
        }
        let folder = OsString::from_wide(std::slice::from_raw_parts(path, length));
        CoTaskMemFree(path.cast());
        Ok(folder.into())
    }
}

pub fn local_app_data() -> Result<PathBuf, String> {
    known_folder(&FOLDERID_LocalAppData)
}

pub fn data_folders() -> Result<[PathBuf; 2], String> {
    Ok([
        known_folder(&FOLDERID_RoamingAppData)?.join("com.frilo.lumina"),
        local_app_data()?.join("com.frilo.lumina"),
    ])
}

pub fn path_error(path: &Path, error: impl std::fmt::Display) -> String {
    format!("{}: {error}", path.display())
}

fn without_verbatim_prefix(path: &Path) -> PathBuf {
    let text = path.as_os_str().to_string_lossy();
    if let Some(unc) = text.strip_prefix(r"\\?\UNC\") {
        return PathBuf::from(format!(r"\\{unc}"));
    }
    if let Some(normal) = text.strip_prefix(r"\\?\") {
        return PathBuf::from(normal);
    }
    path.to_path_buf()
}

fn comparison_path(path: &Path) -> PathBuf {
    let actual = fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
    PathBuf::from(
        without_verbatim_prefix(&actual)
            .to_string_lossy()
            .replace('/', "\\")
            .to_uppercase(),
    )
}

pub fn same_location(left: &Path, right: &Path) -> bool {
    comparison_path(left) == comparison_path(right)
}

pub fn file_version(path: &Path) -> Option<String> {
    let path = wide(path);
    let size = unsafe { GetFileVersionInfoSizeW(path.as_ptr(), null_mut()) };
    if !(1..=1024 * 1024).contains(&size) {
        return None;
    }
    let mut data = vec![0_u32; (size as usize).div_ceil(4)];
    if unsafe { GetFileVersionInfoW(path.as_ptr(), 0, size, data.as_mut_ptr().cast()) } == 0 {
        return None;
    }
    let mut info = null_mut();
    let mut len = 0;
    if unsafe {
        VerQueryValueW(
            data.as_ptr().cast(),
            wide(r"\").as_ptr(),
            &mut info,
            &mut len,
        )
    } == 0
        || info.is_null()
        || (len as usize) < std::mem::size_of::<VS_FIXEDFILEINFO>()
    {
        return None;
    }
    let info = unsafe { info.cast::<VS_FIXEDFILEINFO>().read_unaligned() };
    if info.dwSignature != 0xfeef_04bd {
        return None;
    }
    let major = info.dwFileVersionMS >> 16;
    let minor = info.dwFileVersionMS & 0xffff;
    let patch = info.dwFileVersionLS >> 16;
    let revision = info.dwFileVersionLS & 0xffff;
    Some(if revision == 0 {
        format!("{major}.{minor}.{patch}")
    } else {
        format!("{major}.{minor}.{patch}.{revision}")
    })
}

fn safe_metadata(path: &Path) -> Result<Option<Metadata>, String> {
    match fs::symlink_metadata(path) {
        Ok(meta) if meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 => Err(path_error(
            path,
            "Windows links and junctions cannot be used here.",
        )),
        Ok(meta) => Ok(Some(meta)),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(path_error(path, error)),
    }
}

/// Check each path component before touching a managed file, including on uninstall.
pub fn inspect_child(root: &Path, rel: &Path) -> Result<Option<Metadata>, String> {
    let mut path = root.to_path_buf();
    let mut parts = rel.components().peekable();
    while let Some(part) = parts.next() {
        path.push(part);
        match safe_metadata(&path)? {
            Some(meta) if parts.peek().is_none() => return Ok(Some(meta)),
            Some(meta) if !meta.is_dir() => return Err(path_error(&path, "Expected a folder.")),
            None => return Ok(None),
            _ => {}
        }
    }
    Ok(None)
}

pub fn validate_target(path: &Path) -> Result<PathBuf, String> {
    let text = path
        .to_str()
        .ok_or("The install folder contains invalid Windows characters.")?;
    if text
        .get(2..3)
        .is_none_or(|separator| separator != "\\" && separator != "/")
        || !matches!(path.components().next(), Some(Component::Prefix(p)) if matches!(p.kind(), Prefix::Disk(_)))
        || !path.is_absolute()
    {
        return Err(
            "Choose a folder on a Windows drive, such as C:\\Users\\You\\Apps\\Lumina.".into(),
        );
    }
    let tail = text[3..].trim_end_matches(['/', '\\']).replace('\\', "/");
    if tail.is_empty() {
        return Err("Choose a folder inside the drive.".into());
    }
    sanitize_rel_path(&tail)
        .map_err(|_| "The install folder contains an invalid Windows path component.")?;
    let path = PathBuf::from(format!("{}\\{}", &text[..2], tail.replace('/', "\\")));
    let normalized = comparison_path(&path);
    for protected in [
        &FOLDERID_Windows,
        &FOLDERID_ProgramFiles,
        &FOLDERID_ProgramFilesX86,
        &FOLDERID_ProgramData,
    ] {
        if let Ok(folder) = known_folder(protected) {
            let folder = comparison_path(&folder);
            if normalized.starts_with(&folder) || folder.starts_with(&normalized) {
                return Err("Choose a folder outside Windows system folders.".into());
            }
        }
    }
    for protected in [
        &FOLDERID_Profile,
        &FOLDERID_LocalAppData,
        &FOLDERID_RoamingAppData,
    ] {
        if let Ok(folder) = known_folder(protected) {
            let folder = comparison_path(&folder);
            if folder.starts_with(&normalized) {
                return Err("Choose a dedicated Lumina folder inside your profile.".into());
            }
        }
    }
    for data in data_folders()
        .unwrap_or_default()
        .iter()
        .filter(|path| !path.as_os_str().is_empty())
    {
        if normalized.starts_with(comparison_path(data)) {
            return Err("Choose a folder outside Lumina’s saved data folder.".into());
        }
    }
    let ancestors: Vec<_> = path.ancestors().collect();
    for folder in ancestors.into_iter().rev() {
        if safe_metadata(folder)?.is_some_and(|meta| !meta.is_dir()) {
            return Err(path_error(folder, "Expected a folder."));
        }
    }
    Ok(path)
}

pub fn free_space(path: &Path) -> Result<u64, String> {
    let folder = path
        .ancestors()
        .find(|parent| parent.is_dir())
        .ok_or("The drive is unavailable.")?;
    OpenOptions::new()
        .read(true)
        .access_mode(FILE_ADD_FILE | FILE_ADD_SUBDIRECTORY)
        .custom_flags(FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT)
        .open(folder)
        .map_err(|err| path_error(folder, format!("The folder is not writable ({err}).")))?;
    let mut free = 0;
    let result =
        unsafe { GetDiskFreeSpaceExW(wide(folder).as_ptr(), &mut free, null_mut(), null_mut()) };
    if result == 0 {
        return Err(path_error(folder, io::Error::last_os_error()));
    }
    Ok(free)
}

struct Handle(HANDLE);

impl Drop for Handle {
    fn drop(&mut self) {
        unsafe { CloseHandle(self.0) };
    }
}

struct LuminaProcess {
    pid: u32,
    handle: Handle,
}

fn process_path(handle: HANDLE) -> Option<PathBuf> {
    let mut buf = vec![0; 32_768];
    let mut len = buf.len() as u32;
    let result = unsafe { QueryFullProcessImageNameW(handle, 0, buf.as_mut_ptr(), &mut len) };
    (result != 0).then(|| OsString::from_wide(&buf[..len as usize]).into())
}

fn running_lumina(target: &Path) -> Result<Vec<LuminaProcess>, String> {
    let mut processes = Vec::new();
    let target = comparison_path(target);
    let snapshot = unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) };
    if snapshot == INVALID_HANDLE_VALUE {
        return Err(format!(
            "Could not check running apps: {}",
            io::Error::last_os_error()
        ));
    }
    let snapshot = Handle(snapshot);
    let mut entry = PROCESSENTRY32W {
        dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
        ..Default::default()
    };
    let mut has_entry = unsafe { Process32FirstW(snapshot.0, &mut entry) };
    while has_entry != 0 {
        let len = entry
            .szExeFile
            .iter()
            .position(|unit| *unit == 0)
            .unwrap_or(entry.szExeFile.len());
        let pid = entry.th32ProcessID;
        if String::from_utf16_lossy(&entry.szExeFile[..len]).eq_ignore_ascii_case("lumina.exe") {
            let opened = unsafe {
                OpenProcess(
                    PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SYNCHRONIZE,
                    0,
                    pid,
                )
            };
            if !opened.is_null() {
                let handle = Handle(opened);
                if process_path(handle.0)
                    .is_some_and(|path| comparison_path(&path).starts_with(&target))
                {
                    processes.push(LuminaProcess { pid, handle });
                }
            }
        }
        has_entry = unsafe { Process32NextW(snapshot.0, &mut entry) };
    }
    Ok(processes)
}

pub fn has_running_lumina(target: &Path) -> Result<bool, String> {
    Ok(!running_lumina(target)?.is_empty())
}

unsafe extern "system" fn close_window(hwnd: HWND, context: LPARAM) -> i32 {
    let processes = unsafe { &*(context as *const Vec<LuminaProcess>) };
    let mut pid = 0;
    unsafe { GetWindowThreadProcessId(hwnd, &mut pid) };
    if processes
        .iter()
        .any(|p| p.pid == pid && unsafe { WaitForSingleObject(p.handle.0, 0) } != WAIT_OBJECT_0)
    {
        unsafe { PostMessageW(hwnd, WM_CLOSE, 0, 0) };
    }
    1
}

pub fn close_lumina(target: &Path, allowed: bool) -> Result<(), String> {
    let processes = running_lumina(target)?;
    if processes.is_empty() {
        return Ok(());
    }
    if !allowed {
        return Err(
            "Lumina is running in this folder. Close it or allow setup to close it.".into(),
        );
    }
    unsafe {
        EnumWindows(
            Some(close_window),
            (&processes as *const Vec<LuminaProcess>) as LPARAM,
        )
    };
    // Older versions can hide on WM_CLOSE and newer versions can be
    // waiting for a build save. Neither is permission to force-terminate.
    let deadline = Instant::now() + Duration::from_secs(10);
    for process in &processes {
        let ms = deadline
            .saturating_duration_since(Instant::now())
            .as_millis() as u32;
        if unsafe { WaitForSingleObject(process.handle.0, ms) } != WAIT_OBJECT_0 {
            return Err(
                "Save any open build, choose Quit Lumina in the Windows tray, then retry setup."
                    .into(),
            );
        }
    }
    Ok(())
}

pub fn schedule_self_delete(exe: &Path, target: &Path) -> Result<(), String> {
    if !exe
        .parent()
        .is_some_and(|parent| same_location(parent, target))
        || !exe
            .file_name()
            .is_some_and(|name| name.eq_ignore_ascii_case("uninstall.exe"))
    {
        return Ok(());
    }
    let system = known_folder(&FOLDERID_System)?;
    let ping = system.join("ping.exe");
    // Raw cmd syntax is fixed. User-controlled paths are expanded once inside quotes with
    // delayed expansion disabled, so spaces, percent signs and metacharacters stay literal.
    Command::new(system.join("cmd.exe"))
        .current_dir(&system)
        .args(["/D", "/V:OFF", "/C"])
        .raw_arg(r#"for /L %i in (1,1,6) do @if exist "%LUMINA_SETUP_SELF%" ("%LUMINA_SETUP_PING%" 127.0.0.1 -n 2 >nul & del /f /q "%LUMINA_SETUP_SELF%" >nul 2>&1) & rmdir "%LUMINA_SETUP_TARGET%" >nul 2>&1"#)
        .env("LUMINA_SETUP_SELF", exe)
        .env("LUMINA_SETUP_TARGET", target)
        .env("LUMINA_SETUP_PING", ping)
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map(|_| ())
        .map_err(|err| format!("Could not schedule uninstaller cleanup: {err}"))
}

pub fn remove_user_data() -> Result<(), String> {
    for folder in data_folders()? {
        if let Some(meta) = safe_metadata(&folder)? {
            if !meta.is_dir() {
                return Err(path_error(&folder, "Expected Lumina’s data folder."));
            }
            fs::remove_dir_all(&folder).map_err(|err| path_error(&folder, err))?;
        }
    }
    Ok(())
}

pub fn temp_root() -> PathBuf {
    env::temp_dir()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[allow(clippy::permissions_set_readonly_false)]
    fn free_space_allows_directories_with_windows_readonly_attribute() {
        let dir = env::temp_dir().join(format!(
            "lumina-ro-dir-test-{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&dir).unwrap();
        let mut perms = fs::metadata(&dir).unwrap().permissions();
        perms.set_readonly(true);
        fs::set_permissions(&dir, perms).unwrap();
        let res = free_space(&dir.join("Lumina"));
        let mut perms = fs::metadata(&dir).unwrap().permissions();
        perms.set_readonly(false);
        let _ = fs::set_permissions(&dir, perms);
        let _ = fs::remove_dir_all(&dir);
        assert!(
            res.is_ok(),
            "expected writable folder with readonly attr to pass: {res:?}"
        );
    }
}
