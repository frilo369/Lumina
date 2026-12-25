use crate::{
    archive::{self, Footer, PayloadMeta},
    cli::{Args, Preview},
    manifest::{self, Manifest},
    shortcuts,
    windows_util::{self as win, path_error},
};
use serde::{Deserialize, Serialize};
use std::{
    fs::{self, File, OpenOptions},
    io,
    os::windows::fs::OpenOptionsExt,
    path::{Path, PathBuf},
    process::Command,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use windows_sys::Win32::Storage::FileSystem::{
    FILE_FLAG_DELETE_ON_CLOSE, FILE_FLAG_OPEN_REPARSE_POINT,
};
use winreg::{enums::HKEY_CURRENT_USER, transaction::Transaction, RegKey};

const APP_KEY: &str = r"Software\FrYiLo\Lumina";
const UNINSTALL_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Uninstall\com.frilo.lumina";
const LEGACY_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Uninstall\Lumina";
const LOCK: &str = ".lumina-setup.lock";
const UNINSTALLER: &str = "uninstall.exe";
const EXE: &str = "lumina.exe";
pub const VERSION: &str = env!("LUMINA_SETUP_VERSION");

#[derive(Clone)]
pub struct Setup {
    pub args: Args,
    pub exe: PathBuf,
    pub dir: PathBuf,
    pub package: Option<(Footer, PayloadMeta)>,
    pub uninstall: bool,
}

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Options {
    pub dir: PathBuf,
    pub start_menu: bool,
    pub desktop: bool,
    pub close_running: bool,
    pub remove_data: bool,
}

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Probe {
    pub free: Option<u64>,
    pub old_version: Option<String>,
    pub running: bool,
    pub error: Option<String>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Progress {
    pub stage: u8,
    pub percent: u8,
    pub files: u32,
    pub bytes: u64,
    pub path: String,
}

pub struct Completed {
    pub dir: PathBuf,
    pub delete_self: bool,
}

impl Setup {
    pub fn open(args: Args) -> Result<Self, String> {
        let exe = std::env::current_exe().map_err(|error| error.to_string())?;
        if let Some(preview) = args.preview {
            return Ok(Self {
                dir: args
                    .dir
                    .clone()
                    .unwrap_or_else(|| r"C:\Users\Player\AppData\Local\Lumina".into()),
                uninstall: preview == Preview::Uninstall,
                args,
                exe,
                package: None,
            });
        }
        let package = archive::read_package(&exe)?;
        let uninstall = args.uninstall || package.is_none();
        let installed_stub = uninstall
            && package.is_none()
            && exe
                .file_name()
                .is_some_and(|name| name.eq_ignore_ascii_case(UNINSTALLER));
        let dir = args
            .dir
            .clone()
            .or_else(|| {
                installed_stub
                    .then(|| exe.parent().map(Path::to_path_buf))
                    .flatten()
            })
            .or_else(|| (!args.no_registry).then(registered_install).flatten())
            .map_or_else(
                || win::local_app_data().map(|folder| folder.join("Lumina")),
                Ok,
            )?;
        Ok(Self {
            args,
            exe,
            dir,
            package,
            uninstall,
        })
    }

    pub fn needed(&self) -> u64 {
        self.package.as_ref().map_or(0, |(footer, meta)| {
            meta.uncompressed_bytes
                .saturating_add(footer.stub_size)
                .saturating_add(1024 * 1024)
        })
    }

    pub fn version(&self) -> &str {
        self.package
            .as_ref()
            .map_or(VERSION, |(_, meta)| &meta.version)
    }

    pub fn probe(&self, dir: &Path) -> Probe {
        let mut probe = Probe::default();
        let result = (|| {
            let dir = win::validate_target(dir)?;
            probe.old_version = self.previous_version(&dir)?;
            if self.uninstall && probe.old_version.is_none() {
                return Err(format!(
                    "No Lumina installation was found at {}.",
                    dir.display()
                ));
            }
            probe.running = win::has_running_lumina(&dir)?;
            if !self.uninstall {
                let free = win::free_space(&dir)?;
                probe.free = Some(free);
                if free < self.needed() {
                    return Err("There isn’t enough free space in this folder. Choose another drive or free up space.".into());
                }
            }
            Ok(())
        })();
        probe.error = result.err();
        probe
    }

    fn previous_version(&self, dir: &Path) -> Result<Option<String>, String> {
        if let Some(manifest) = read_manifest(dir)? {
            return Ok(Some(manifest.version));
        }
        if !win::inspect_child(dir, Path::new(EXE))?.is_some_and(|meta| meta.is_file()) {
            return Ok(None);
        }
        let version = (!self.args.no_registry)
            .then(|| registered_version(dir))
            .flatten();
        Ok(Some(
            version
                .or_else(|| win::file_version(&dir.join(EXE)))
                .unwrap_or_else(|| "Unknown version".into()),
        ))
    }

    pub fn defaults(&self) -> Options {
        Options {
            dir: self.dir.clone(),
            start_menu: !self.args.no_start_menu,
            desktop: !self.args.no_desktop,
            close_running: self.args.close_running,
            remove_data: self.args.remove_data,
        }
    }

    pub fn run_silent(&self) -> Result<(), String> {
        if self.args.preview.is_some() {
            return Ok(());
        }
        let completed = self.run(&self.defaults(), |_| {})?;
        self.finish(&completed, false)
    }

    pub fn run(&self, options: &Options, send: impl FnMut(Progress)) -> Result<Completed, String> {
        if self.args.preview.is_some() {
            return Ok(Completed {
                dir: options.dir.clone(),
                delete_self: false,
            });
        }
        if self.uninstall {
            run_uninstall(self, options, send)
        } else {
            run_install(self, options, send)
        }
    }

    pub fn finish(&self, completed: &Completed, launch: bool) -> Result<(), String> {
        if self.args.preview.is_some() {
            return Ok(());
        }
        if completed.delete_self {
            win::schedule_self_delete(&self.exe, &completed.dir)?;
        } else if launch && !self.uninstall {
            Command::new(completed.dir.join(EXE))
                .current_dir(&completed.dir)
                .spawn()
                .map_err(|err| format!("Could not launch Lumina: {err}"))?;
        }
        Ok(())
    }
}

struct Reporter<F> {
    send: F,
    last: Instant,
    files: u32,
    stage: u8,
}

impl<F: FnMut(Progress)> Reporter<F> {
    fn new(send: F) -> Self {
        Self {
            send,
            last: Instant::now(),
            files: 0,
            stage: u8::MAX,
        }
    }

    fn update(&mut self, stage: u8, percent: u8, files: u32, bytes: u64, path: &str) {
        if stage == self.stage
            && self.last.elapsed() < Duration::from_millis(40)
            && files.saturating_sub(self.files) < 25
            && percent != 100
        {
            return;
        }
        self.last = Instant::now();
        self.files = files;
        self.stage = stage;
        (self.send)(Progress {
            stage,
            percent,
            files,
            bytes,
            path: path.into(),
        });
    }
}

fn part(value: u64, total: u64, weight: u8) -> u8 {
    (value.saturating_mul(u64::from(weight)) / total.max(1)).min(u64::from(weight)) as u8
}

fn run_install(
    setup: &Setup,
    options: &Options,
    on_progress: impl FnMut(Progress),
) -> Result<Completed, String> {
    let (footer, meta) = setup
        .package
        .as_ref()
        .ok_or("This executable has no install package.")?;
    let dir = win::validate_target(&options.dir)?;
    if win::free_space(&dir)? < setup.needed() {
        return Err("There isn’t enough free disk space to install Lumina.".into());
    }
    let mut progress = Reporter::new(on_progress);
    progress.update(0, 0, 0, 0, "Checking the compressed package");
    archive::verify_payload_sha256(&setup.exe, footer, &meta.payload_sha256, |bytes| {
        progress.update(
            0,
            part(bytes, footer.payload_size, 15),
            0,
            bytes,
            "Checking the compressed package",
        );
    })?;
    let root_existed = dir.exists();
    fs::create_dir_all(&dir).map_err(|err| path_error(&dir, err))?;
    let result = (|| {
        let _lock = lock(&dir)?;
        win::close_lumina(&dir, options.close_running)?;
        let old = read_manifest(&dir)?;
        let mut staging = Staging::new(&dir)?;
        progress.update(1, 15, 0, 0, "Preparing Lumina files");
        let files =
            archive::extract_payload(&setup.exe, footer, meta, &staging.new_files, |file| {
                progress.update(
                    1,
                    15 + part(file.bytes, meta.uncompressed_bytes, 69),
                    file.files,
                    file.bytes,
                    file.path,
                );
            })?;
        if !files.iter().any(|path| path == EXE) {
            return Err("The package does not contain lumina.exe.".into());
        }
        progress.update(
            2,
            85,
            meta.file_count,
            meta.uncompressed_bytes,
            "Placing the offline catalog and resources",
        );
        archive::copy_stub(&setup.exe, footer, &staging.new_files.join(UNINSTALLER))?;
        let old_files = old
            .as_ref()
            .map_or(&[][..], |manifest| manifest.files.as_slice());
        let manifest = Manifest {
            version: meta.version.clone(),
            files,
        };
        manifest.write(&staging.new_files.join(manifest::NAME))?;
        let stale = manifest::stale_files(old_files, &manifest.files);
        let mut replace: Vec<_> = manifest.files.iter().map(String::as_str).collect();
        replace.extend([UNINSTALLER, manifest::NAME]);
        let work_count = (replace.len() + stale.len()) as u64;
        staging.apply(&replace, &stale, |moved, path| {
            progress.update(
                2,
                85 + part(moved as u64, work_count, 10),
                meta.file_count,
                meta.uncompressed_bytes,
                path,
            );
        })?;
        progress.update(
            3,
            96,
            meta.file_count,
            meta.uncompressed_bytes,
            "Creating Windows shortcuts and app entry",
        );
        let finalize = shortcuts::sync(&dir, options.start_menu, options.desktop, || {
            if !setup.args.no_registry {
                register(&dir, meta)?;
            }
            Ok::<_, String>(())
        });
        if let Err(error) = finalize {
            return Err(staging.rollback(error));
        }
        staging.commit();
        progress.update(
            3,
            100,
            meta.file_count,
            meta.uncompressed_bytes,
            "Lumina is ready",
        );
        Ok(Completed {
            dir: dir.clone(),
            delete_self: false,
        })
    })();
    if result.is_err() && !root_existed {
        let _ = fs::remove_dir(&dir);
    }
    result
}

fn run_uninstall(
    setup: &Setup,
    options: &Options,
    on_progress: impl FnMut(Progress),
) -> Result<Completed, String> {
    let dir = win::validate_target(&options.dir)?;
    let _lock = lock(&dir)?;
    let manifest = read_manifest(&dir)?.ok_or_else(|| {
        format!("No Lumina setup manifest was found at {}. Use the original uninstaller for an older NSIS installation.", dir.display())
    })?;
    let delete_self = setup
        .exe
        .parent()
        .is_some_and(|parent| win::same_location(parent, &dir))
        && setup
            .exe
            .file_name()
            .is_some_and(|name| name.eq_ignore_ascii_case(UNINSTALLER));
    win::close_lumina(&dir, true)?;
    let mut progress = Reporter::new(on_progress);
    let mut staging = Staging::new(&dir)?;
    progress.update(0, 8, 0, 0, "Removing installed Lumina files");
    let mut files: Vec<_> = manifest.files.iter().map(String::as_str).collect();
    files.push(manifest::NAME);
    if !delete_self {
        files.push(UNINSTALLER);
    }
    let file_count = manifest.files.len() as u32;
    staging.apply(&[], &files, |moved, path| {
        progress.update(
            0,
            8 + part(moved as u64, files.len() as u64, 60),
            (moved as u32).min(file_count),
            0,
            path,
        );
    })?;
    progress.update(
        1,
        72,
        manifest.files.len() as u32,
        0,
        "Removing Windows shortcuts and app entry",
    );
    let cleanup = shortcuts::sync(&dir, false, false, || {
        if !setup.args.no_registry {
            clear_registry(&dir)?;
        }
        Ok::<_, String>(())
    });
    if let Err(error) = cleanup {
        return Err(staging.rollback(error));
    }
    staging.commit();
    let mut finish_message = "Lumina removed".to_owned();
    if options.remove_data {
        if let Err(err) = win::remove_user_data() {
            finish_message =
                format!("Lumina removed. Saved user data could not be completely deleted: {err}");
        }
    }
    drop(_lock);
    if !delete_self {
        let _ = fs::remove_dir(&dir);
    }
    progress.update(1, 100, manifest.files.len() as u32, 0, &finish_message);
    Ok(Completed { dir, delete_self })
}

fn lock(dir: &Path) -> Result<File, String> {
    win::inspect_child(dir, Path::new(LOCK))?;
    OpenOptions::new().read(true).write(true).create(true).truncate(false)
        .share_mode(0).custom_flags(FILE_FLAG_DELETE_ON_CLOSE | FILE_FLAG_OPEN_REPARSE_POINT)
        .open(dir.join(LOCK))
        .map_err(|err| path_error(dir, format!("Could not lock this install folder. Close any other Lumina setup and retry ({err}).")))
}

fn read_manifest(dir: &Path) -> Result<Option<Manifest>, String> {
    win::inspect_child(dir, Path::new(manifest::NAME))?;
    Manifest::read(&dir.join(manifest::NAME))
}

fn prune(root: &Path, file: &Path) {
    if let Some(parent) = file.parent() {
        for dir in parent
            .ancestors()
            .take_while(|path| *path != root && path.starts_with(root))
        {
            if fs::remove_dir(dir).is_err() {
                break;
            }
        }
    }
}

struct Staging {
    root: PathBuf,
    work: PathBuf,
    new_files: PathBuf,
    backups: PathBuf,
    saved: Vec<PathBuf>,
    placed: Vec<PathBuf>,
    preserve: bool,
}

impl Staging {
    fn new(dir: &Path) -> Result<Self, String> {
        let timestamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos();
        let work = dir.join(format!(".lumina-setup-{}-{timestamp}", std::process::id()));
        fs::create_dir(&work).map_err(|err| path_error(&work, err))?;
        Ok(Self {
            root: dir.to_path_buf(),
            new_files: work.join("new"),
            backups: work.join("previous"),
            work,
            saved: Vec::new(),
            placed: Vec::new(),
            preserve: false,
        })
    }

    fn apply(
        &mut self,
        replace: &[&str],
        remove: &[&str],
        mut on_move: impl FnMut(usize, &str),
    ) -> Result<(), String> {
        let result = (|| {
            for (index, path) in remove.iter().enumerate() {
                let rel = archive::sanitize_rel_path(path)?;
                self.back_up(&rel)?;
                prune(&self.root, &self.root.join(rel));
                on_move(index + 1, path);
            }
            for file in replace {
                let rel = archive::sanitize_rel_path(file)?;
                self.back_up(&rel)?;
            }
            for (index, path) in replace.iter().enumerate() {
                let rel = archive::sanitize_rel_path(path)?;
                move_file(&self.new_files.join(&rel), &self.root.join(&rel))?;
                self.placed.push(rel);
                on_move(remove.len() + index + 1, path);
            }
            Ok(())
        })();
        result.map_err(|error| self.rollback(error))
    }

    fn back_up(&mut self, rel: &Path) -> Result<(), String> {
        let Some(meta) = win::inspect_child(&self.root, rel)? else {
            return Ok(());
        };
        let path = self.root.join(rel);
        if !meta.is_file() {
            return Err(path_error(&path, "Expected an installed file."));
        }
        move_file(&path, &self.backups.join(rel))?;
        self.saved.push(rel.to_path_buf());
        Ok(())
    }

    fn rollback(&mut self, error: String) -> String {
        let mut recovered = true;
        for rel in self.placed.drain(..).rev() {
            let file = self.root.join(rel);
            recovered &= fs::remove_file(&file).is_ok();
            prune(&self.root, &file);
        }
        for rel in self.saved.drain(..).rev() {
            recovered &= move_file(&self.backups.join(&rel), &self.root.join(&rel)).is_ok();
        }
        if recovered {
            error
        } else {
            self.preserve = true;
            format!(
                "{error}\nSome files could not be restored. The backup is in {}.",
                self.work.display()
            )
        }
    }

    fn commit(self) {
        // Dropping the staging area discards the backups after the new files are in place.
    }
}

impl Drop for Staging {
    fn drop(&mut self) {
        if !self.preserve {
            let _ = fs::remove_dir_all(&self.work);
        }
    }
}

fn move_file(from: &Path, to: &Path) -> Result<(), String> {
    let parent = to.parent().expect("managed file has a parent");
    fs::create_dir_all(parent).map_err(|err| path_error(parent, err))?;
    fs::rename(from, to).map_err(|err| path_error(from, err))
}

fn registry_location(key: &RegKey, value: &str) -> Option<PathBuf> {
    let location: String = key.get_value(value).ok()?;
    let location = location.trim().trim_matches('"');
    (!location.is_empty()).then(|| location.into())
}

fn registry_entries() -> [(&'static str, &'static str, &'static str); 3] {
    [
        (APP_KEY, "InstallDir", "Version"),
        (UNINSTALL_KEY, "InstallLocation", "DisplayVersion"),
        (LEGACY_KEY, "InstallLocation", "DisplayVersion"),
    ]
}

fn registered_install() -> Option<PathBuf> {
    let user = RegKey::predef(HKEY_CURRENT_USER);
    registry_entries()
        .into_iter()
        .find_map(|(name, location, _)| {
            let key = user.open_subkey(name).ok()?;
            let dir = registry_location(&key, location)?;
            (dir.join(EXE).is_file() || dir.join(manifest::NAME).is_file()).then_some(dir)
        })
}

fn registered_version(dir: &Path) -> Option<String> {
    let user = RegKey::predef(HKEY_CURRENT_USER);
    registry_entries()
        .into_iter()
        .find_map(|(name, location, version)| {
            let key = user.open_subkey(name).ok()?;
            let installed = registry_location(&key, location)?;
            win::same_location(dir, &installed)
                .then(|| key.get_value(version).ok())
                .flatten()
        })
}

fn registry_update(change: impl FnOnce(&Transaction) -> io::Result<()>) -> io::Result<()> {
    let transaction = Transaction::new()?;
    change(&transaction)?;
    transaction.commit()
}

fn register(dir: &Path, meta: &PayloadMeta) -> Result<(), String> {
    let user = RegKey::predef(HKEY_CURRENT_USER);
    let directory = dir.to_string_lossy().into_owned();
    let icon = format!("\"{}\",0", dir.join(EXE).display());
    let uninstaller = format!("\"{}\" --uninstall", dir.join(UNINSTALLER).display());
    let quiet = format!("{uninstaller} --silent");
    let estimated = (meta.uncompressed_bytes.div_ceil(1024)).min(u64::from(u32::MAX)) as u32;
    let written = registry_update(|transaction| {
        let (key, _) = user.create_subkey_transacted(UNINSTALL_KEY, transaction)?;
        for (name, value) in [
            ("DisplayName", &meta.product_name),
            ("DisplayVersion", &meta.version),
            ("Publisher", &meta.publisher),
            ("DisplayIcon", &icon),
            ("InstallLocation", &directory),
            ("UninstallString", &uninstaller),
            ("QuietUninstallString", &quiet),
        ] {
            key.set_value(name, value)?;
        }
        for (name, value) in [
            ("EstimatedSize", estimated),
            ("NoModify", 1),
            ("NoRepair", 1),
        ] {
            key.set_value(name, &value)?;
        }
        let (key, _) = user.create_subkey_transacted(APP_KEY, transaction)?;
        key.set_value("InstallDir", &directory)?;
        key.set_value("Version", &meta.version)?;
        delete_registry_entry(&user, LEGACY_KEY, "InstallLocation", dir, transaction)
    });
    written.map_err(|err| format!("Could not register Lumina in Windows: {err}"))
}

fn delete_registry_entry(
    user: &RegKey,
    name: &str,
    location: &str,
    dir: &Path,
    transaction: &Transaction,
) -> io::Result<()> {
    let key = match user.open_subkey_transacted(name, transaction) {
        Ok(key) => key,
        Err(err) if err.kind() == io::ErrorKind::NotFound => return Ok(()),
        Err(err) => return Err(err),
    };
    if registry_location(&key, location)
        .is_some_and(|registered| win::same_location(&registered, dir))
    {
        drop(key);
        user.delete_subkey_transacted(name, transaction)?;
    }
    Ok(())
}

fn clear_registry(dir: &Path) -> Result<(), String> {
    let user = RegKey::predef(HKEY_CURRENT_USER);
    registry_update(|transaction| {
        for (key, location, _) in registry_entries() {
            delete_registry_entry(&user, key, location, dir, transaction)?;
        }
        Ok(())
    })
    .map_err(|err| format!("Could not remove Lumina’s Windows app entry: {err}"))
}

#[cfg(test)]
#[test]
fn registry_failure_keeps_previous_version_and_location() -> io::Result<()> {
    let user = RegKey::predef(HKEY_CURRENT_USER);
    let name = format!(
        r"Software\LuminaSetupTest-{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    );
    let dir = std::env::temp_dir();
    registry_update(|tx| {
        let (key, _) = user.create_subkey_transacted(&name, tx)?;
        key.set_value("Version", &"previous")?;
        key.set_value("InstallDir", &dir.to_string_lossy().into_owned())
    })?;
    let failed = registry_update(|tx| {
        let (key, _) = user.create_subkey_transacted(&name, tx)?;
        key.set_value("Version", &"new")?;
        drop(key);
        delete_registry_entry(&user, &name, "InstallDir", &dir, tx)?;
        Err(io::Error::other("simulated failure"))
    });
    let version = user.open_subkey(&name)?.get_value::<String, _>("Version");
    registry_update(|tx| delete_registry_entry(&user, &name, "InstallDir", &dir, tx))?;
    assert_eq!(failed.unwrap_err().to_string(), "simulated failure");
    assert_eq!(version?, "previous");
    assert_eq!(
        user.open_subkey(&name).unwrap_err().kind(),
        io::ErrorKind::NotFound
    );
    Ok(())
}
