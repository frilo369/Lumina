use crate::windows_util::{known_folder, path_error, same_location, wide};
use std::{
    ffi::{c_void, OsString},
    fs, io,
    os::windows::ffi::OsStringExt,
    path::{Path, PathBuf},
    ptr::{null_mut, NonNull},
};
use windows_sys::{
    core::{GUID, HRESULT, PCWSTR, PWSTR},
    Win32::{
        Storage::FileSystem::WIN32_FIND_DATAW,
        System::Com::{
            CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_INPROC_SERVER,
            COINIT_APARTMENTTHREADED, STGM_READ,
        },
        UI::Shell::{FOLDERID_Desktop, FOLDERID_Programs, SLGP_RAWPATH},
    },
};

const CLSID_SHELL_LINK: GUID = GUID::from_u128(0x00021401_0000_0000_c000_000000000046);
const IID_SHELL_LINK_W: GUID = GUID::from_u128(0x000214f9_0000_0000_c000_000000000046);
const IID_PERSIST_FILE: GUID = GUID::from_u128(0x0000010b_0000_0000_c000_000000000046);

type This = *mut c_void;
type PutString = unsafe extern "system" fn(This, PCWSTR) -> HRESULT;

#[repr(C)]
struct UnknownVtable {
    query_interface: unsafe extern "system" fn(This, *const GUID, *mut This) -> HRESULT,
    add_ref: unsafe extern "system" fn(This) -> u32,
    release: unsafe extern "system" fn(This) -> u32,
}

// Slots follow the Windows SDK declarations for IShellLinkW and IPersistFile.
#[repr(C)]
struct LinkVtable {
    base: UnknownVtable,
    get_path: unsafe extern "system" fn(This, PWSTR, i32, *mut WIN32_FIND_DATAW, u32) -> HRESULT,
    get_id_list: usize,
    set_id_list: usize,
    get_description: usize,
    set_description: PutString,
    get_working_directory: usize,
    set_working_directory: PutString,
    get_arguments: usize,
    set_arguments: usize,
    get_hotkey: usize,
    set_hotkey: usize,
    get_show_cmd: usize,
    set_show_cmd: usize,
    get_icon_location: usize,
    set_icon_location: unsafe extern "system" fn(This, PCWSTR, i32) -> HRESULT,
    set_relative_path: usize,
    resolve: usize,
    set_path: PutString,
}

#[repr(C)]
struct PersistVtable {
    base: UnknownVtable,
    get_class_id: usize,
    is_dirty: usize,
    load: unsafe extern "system" fn(This, PCWSTR, u32) -> HRESULT,
    save: unsafe extern "system" fn(This, PCWSTR, i32) -> HRESULT,
}

fn check(result: HRESULT) -> Result<(), String> {
    if result < 0 {
        return Err(format!(
            "Windows shortcut operation failed (0x{:08X}).",
            result as u32
        ));
    }
    Ok(())
}

struct Apartment;

impl Apartment {
    fn enter() -> Result<Self, String> {
        check(unsafe { CoInitializeEx(std::ptr::null(), COINIT_APARTMENTTHREADED as u32) })?;
        Ok(Self)
    }
}

impl Drop for Apartment {
    fn drop(&mut self) {
        unsafe { CoUninitialize() };
    }
}

struct Com(NonNull<c_void>);

impl Com {
    fn new(raw: This) -> Result<Self, String> {
        NonNull::new(raw)
            .map(Self)
            .ok_or_else(|| "Windows returned an empty shortcut interface.".into())
    }

    fn link() -> Result<Self, String> {
        let mut raw = null_mut();
        check(unsafe {
            CoCreateInstance(
                &CLSID_SHELL_LINK,
                null_mut(),
                CLSCTX_INPROC_SERVER,
                &IID_SHELL_LINK_W,
                &mut raw,
            )
        })?;
        Self::new(raw)
    }

    fn persist(&self) -> Result<Self, String> {
        let mut raw = null_mut();
        check(unsafe {
            (self.vtable::<UnknownVtable>().query_interface)(
                self.0.as_ptr(),
                &IID_PERSIST_FILE,
                &mut raw,
            )
        })?;
        Self::new(raw)
    }

    // The calling site must choose the interface established by CoCreateInstance or
    // QueryInterface. Every COM interface starts with the three IUnknown slots.
    unsafe fn vtable<T>(&self) -> &T {
        unsafe { &**self.0.cast::<*const T>().as_ptr() }
    }
}

impl Drop for Com {
    fn drop(&mut self) {
        unsafe { (self.vtable::<UnknownVtable>().release)(self.0.as_ptr()) };
    }
}

fn read_target(path: &Path) -> Result<Option<PathBuf>, String> {
    let link = Com::link()?;
    let persist = link.persist()?;
    let mut target = vec![0; 32_768];
    unsafe {
        check((persist.vtable::<PersistVtable>().load)(
            persist.0.as_ptr(),
            wide(path).as_ptr(),
            STGM_READ,
        ))?;
        check((link.vtable::<LinkVtable>().get_path)(
            link.0.as_ptr(),
            target.as_mut_ptr(),
            target.len() as i32,
            null_mut(),
            SLGP_RAWPATH as u32,
        ))?;
    }
    let len = target
        .iter()
        .position(|unit| *unit == 0)
        .unwrap_or(target.len());
    Ok((len != 0).then(|| PathBuf::from(OsString::from_wide(&target[..len]))))
}

fn write(path: &Path, target: &Path) -> Result<(), String> {
    let link = Com::link()?;
    let persist = link.persist()?;
    let exe = wide(target);
    let dir = wide(
        target
            .parent()
            .expect("installed executable has a directory"),
    );
    let description = wide("Lumina | Path of Exile 2 Companion");
    unsafe {
        let methods = link.vtable::<LinkVtable>();
        let this = link.0.as_ptr();
        check((methods.set_path)(this, exe.as_ptr()))?;
        check((methods.set_working_directory)(this, dir.as_ptr()))?;
        check((methods.set_description)(this, description.as_ptr()))?;
        check((methods.set_icon_location)(this, exe.as_ptr(), 0))?;
        check((persist.vtable::<PersistVtable>().save)(
            persist.0.as_ptr(),
            wide(path).as_ptr(),
            1,
        ))
    }
}

/// A disabled install option also removes its matching shortcut from a previous install.
pub fn sync(dir: &Path, start_menu: bool, desktop: bool) -> Result<(), String> {
    let _apartment = Apartment::enter()?;
    let target = dir.join("lumina.exe");
    for (folder, enabled) in [
        (&FOLDERID_Programs, start_menu),
        (&FOLDERID_Desktop, desktop),
    ] {
        let folder = known_folder(folder)?;
        let path = folder.join("Lumina.lnk");
        match fs::symlink_metadata(&path) {
            Ok(meta) => {
                let matches = !meta.is_symlink()
                    && meta.is_file()
                    && read_target(&path)
                        .ok()
                        .flatten()
                        .is_some_and(|old| same_location(&old, &target));
                if matches && !enabled {
                    fs::remove_file(&path).map_err(|err| path_error(&path, err))?;
                }
                if !matches && enabled {
                    return Err(path_error(
                        &path,
                        "A shortcut with this name already points somewhere else.",
                    ));
                }
                if matches && enabled {
                    write(&path, &target).map_err(|err| path_error(&path, err))?;
                }
            }
            Err(err) if err.kind() == io::ErrorKind::NotFound => {
                if enabled {
                    fs::create_dir_all(&folder).map_err(|err| path_error(&folder, err))?;
                    write(&path, &target).map_err(|err| path_error(&path, err))?;
                }
            }
            Err(err) => return Err(path_error(&path, err)),
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips_a_windows_shortcut_without_using_the_desktop() {
        let dir = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("target")
            .join(format!("shortcut-test-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let target = dir.join("lumina.exe");
        let path = dir.join("Lumina.lnk");
        let result = (|| {
            let _apartment = Apartment::enter()?;
            fs::write(&target, b"MZ").map_err(|err| err.to_string())?;
            write(&path, &target)?;
            read_target(&path)
        })();
        fs::remove_dir_all(dir).unwrap();
        assert!(same_location(&target, &result.unwrap().unwrap()));
    }
}
