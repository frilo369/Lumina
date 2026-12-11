use flate2::read::ZlibDecoder;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::HashSet,
    fs::{self, File},
    io::{self, BufWriter, Read, Seek, SeekFrom, Write},
    path::{Path, PathBuf},
};

const FOOTER_MAGIC: &[u8; 8] = b"LMNASFX1";
const ARCHIVE_MAGIC: &[u8; 8] = b"LMNAAR01";
const FOOTER_SIZE: u64 = 64;
const MAX_META_SIZE: u64 = 2 * 1024 * 1024;
pub const MAX_FILES: u32 = 100_000;

#[derive(Clone, Debug)]
pub struct Footer {
    pub stub_size: u64,
    pub payload_offset: u64,
    pub payload_size: u64,
    pub meta_offset: u64,
    pub meta_size: u64,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct PayloadMeta {
    pub version: String,
    pub product_name: String,
    pub publisher: String,
    pub file_count: u32,
    pub uncompressed_bytes: u64,
    pub payload_sha256: String,
    pub notices: String,
}

pub fn read_package(path: &Path) -> Result<Option<(Footer, PayloadMeta)>, String> {
    let mut file = File::open(path).map_err(package_error)?;
    let size = file.metadata().map_err(package_error)?.len();
    if size < FOOTER_SIZE {
        return Ok(None);
    }
    file.seek(SeekFrom::End(-(FOOTER_SIZE as i64)))
        .map_err(package_error)?;
    let trailer = read_array::<64>(&mut file).map_err(package_error)?;
    if &trailer[..8] != FOOTER_MAGIC {
        return Ok(None);
    }
    let field = |offset| u64::from_le_bytes(trailer[offset..][..8].try_into().unwrap());
    let footer = Footer {
        stub_size: field(8),
        payload_offset: field(16),
        payload_size: field(24),
        meta_offset: field(32),
        meta_size: field(40),
    };
    if footer.stub_size == 0
        || footer.payload_offset != footer.stub_size
        || footer.payload_size == 0
        || footer.payload_offset.checked_add(footer.payload_size) != Some(footer.meta_offset)
        || !(1..=MAX_META_SIZE).contains(&footer.meta_size)
        || footer.meta_offset.checked_add(footer.meta_size) != Some(size - FOOTER_SIZE)
        || trailer[48..].iter().any(|byte| *byte != 0)
    {
        return Err("The Lumina setup footer is damaged.".into());
    }
    file.seek(SeekFrom::Start(footer.meta_offset))
        .map_err(package_error)?;
    let mut metadata = vec![0; footer.meta_size as usize];
    file.read_exact(&mut metadata).map_err(package_error)?;
    let meta: PayloadMeta = serde_json::from_slice(&metadata).map_err(package_error)?;
    if meta.product_name != "Lumina"
        || meta.publisher != "FrYiLo"
        || meta.version.is_empty()
        || meta.version.len() > 64
        || meta.version.chars().any(char::is_control)
        || !(1..=MAX_FILES).contains(&meta.file_count)
        || meta.uncompressed_bytes == 0
        || !valid_hash(&meta.payload_sha256)
    {
        return Err("The Lumina setup metadata is invalid.".into());
    }
    Ok(Some((footer, meta)))
}

fn package_error(error: impl std::fmt::Display) -> String {
    format!("Could not read the Lumina setup package: {error}")
}

fn valid_hash(hash: &str) -> bool {
    hash.len() == 64
        && hash
            .bytes()
            .all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c))
}

pub fn sanitize_rel_path(rel: &str) -> Result<PathBuf, String> {
    let mut path = PathBuf::new();
    for segment in rel.split('/') {
        if segment.is_empty()
            || segment == "."
            || segment == ".."
            || segment.ends_with([' ', '.'])
            || segment
                .chars()
                .any(|c| c.is_control() || r#"\:*?"<>|"#.contains(c))
            || is_device_name(segment)
        {
            return Err(format!("Unsafe relative file path: {rel:?}"));
        }
        path.push(segment);
    }
    Ok(path)
}

fn is_device_name(segment: &str) -> bool {
    let stem = segment
        .split('.')
        .next()
        .unwrap_or_default()
        .trim_end()
        .to_ascii_uppercase();
    matches!(
        stem.as_str(),
        "CON" | "PRN" | "AUX" | "NUL" | "CONIN$" | "CONOUT$"
    ) || stem
        .strip_prefix("COM")
        .or_else(|| stem.strip_prefix("LPT"))
        .is_some_and(|suffix| {
            matches!(
                suffix,
                "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "¹" | "²" | "³"
            )
        })
}

pub fn managed_path(rel: &str) -> Result<PathBuf, String> {
    let path = sanitize_rel_path(rel)?;
    let first = rel
        .split('/')
        .next()
        .unwrap_or_default()
        .to_ascii_lowercase();
    if matches!(
        first.as_str(),
        "uninstall.exe" | ".lumina-manifest.json" | ".lumina-setup.lock"
    ) || first.starts_with(".lumina-setup-")
    {
        return Err(format!("Reserved setup file path: {rel:?}"));
    }
    Ok(path)
}

pub fn path_key(rel: &str) -> String {
    rel.to_uppercase()
}

fn payload_reader(path: &Path, footer: &Footer) -> Result<io::Take<File>, String> {
    let mut file = File::open(path).map_err(package_error)?;
    file.seek(SeekFrom::Start(footer.payload_offset))
        .map_err(package_error)?;
    Ok(file.take(footer.payload_size))
}

pub fn verify_payload_sha256(
    exe_path: &Path,
    footer: &Footer,
    expected_hex: &str,
    mut on_progress: impl FnMut(u64),
) -> Result<(), String> {
    let mut reader = payload_reader(exe_path, footer)?;
    let mut hasher = Sha256::new();
    let mut buffer = vec![0; 256 * 1024];
    loop {
        let count = reader.read(&mut buffer).map_err(package_error)?;
        if count == 0 {
            break;
        }
        hasher.update(&buffer[..count]);
        on_progress(footer.payload_size - reader.limit());
    }
    if reader.limit() != 0 || format!("{:x}", hasher.finalize()) != expected_hex {
        return Err(
            "The package SHA-256 check failed. Download a fresh copy of Lumina Setup.".into(),
        );
    }
    Ok(())
}

pub struct ExtractionProgress<'a> {
    pub files: u32,
    pub bytes: u64,
    pub path: &'a str,
}

pub fn extract_payload(
    exe_path: &Path,
    footer: &Footer,
    meta: &PayloadMeta,
    target_dir: &Path,
    mut on_progress: impl FnMut(ExtractionProgress<'_>),
) -> Result<Vec<String>, String> {
    let mut reader = ZlibDecoder::new(payload_reader(exe_path, footer)?);
    if &read_array::<8>(&mut reader).map_err(package_error)? != ARCHIVE_MAGIC {
        return Err("The Lumina archive header is invalid.".into());
    }
    let file_count = u32::from_le_bytes(read_array(&mut reader).map_err(package_error)?);
    if file_count != meta.file_count {
        return Err("The archive file count differs from the setup metadata.".into());
    }
    let mut paths = Vec::new();
    let mut seen = HashSet::new();
    let mut total = 0_u64;
    let mut buffer = vec![0; 128 * 1024];
    for files in 0..file_count {
        let path_len = u16::from_le_bytes(read_array(&mut reader).map_err(package_error)?);
        let mut name = vec![0; usize::from(path_len)];
        reader.read_exact(&mut name).map_err(package_error)?;
        let rel = String::from_utf8(name).map_err(package_error)?;
        let path = target_dir.join(managed_path(&rel)?);
        if !seen.insert(path_key(&rel)) {
            return Err(format!("Duplicate file in the Lumina archive: {rel}"));
        }
        let size = u64::from_le_bytes(read_array(&mut reader).map_err(package_error)?);
        if meta.uncompressed_bytes.saturating_sub(total) < size {
            return Err("The archive expands beyond its declared size.".into());
        }
        let write_error = |err| format!("Could not extract {rel}: {err}");
        fs::create_dir_all(path.parent().unwrap()).map_err(write_error)?;
        let mut output = BufWriter::new(File::create_new(&path).map_err(write_error)?);
        let mut left = size;
        while left > 0 {
            let count = left.min(buffer.len() as u64) as usize;
            reader
                .read_exact(&mut buffer[..count])
                .map_err(package_error)?;
            output.write_all(&buffer[..count]).map_err(write_error)?;
            left -= count as u64;
            total += count as u64;
            on_progress(ExtractionProgress {
                files,
                bytes: total,
                path: &rel,
            });
        }
        output.flush().map_err(write_error)?;
        on_progress(ExtractionProgress {
            files: files + 1,
            bytes: total,
            path: &rel,
        });
        paths.push(rel);
    }
    if total != meta.uncompressed_bytes
        || reader.read(&mut [0]).map_err(package_error)? != 0
        || reader.total_in() != footer.payload_size
    {
        return Err("The archive size differs from the setup metadata.".into());
    }
    Ok(paths)
}

pub fn copy_stub(exe_path: &Path, footer: &Footer, destination: &Path) -> Result<(), String> {
    let mut source = File::open(exe_path)
        .map_err(package_error)?
        .take(footer.stub_size);
    let write_error = |error| format!("Could not write the clean uninstaller: {error}");
    let mut output = File::create_new(destination).map_err(write_error)?;
    if io::copy(&mut source, &mut output).map_err(write_error)? != footer.stub_size {
        return Err("The setup executable ended while copying the uninstaller.".into());
    }
    output.sync_all().map_err(write_error)
}

fn read_array<const N: usize>(reader: &mut impl Read) -> io::Result<[u8; N]> {
    let mut bytes = [0; N];
    reader.read_exact(&mut bytes)?;
    Ok(bytes)
}

#[cfg(test)]
mod tests {
    use super::*;
    use flate2::{write::ZlibEncoder, Compression};
    use std::sync::atomic::{AtomicU32, Ordering};

    struct Temp(PathBuf);

    impl Temp {
        fn new() -> Self {
            static NEXT: AtomicU32 = AtomicU32::new(0);
            // Cargo's target directory also works in a sandbox without access to %TEMP%.
            let path = Path::new(env!("CARGO_MANIFEST_DIR"))
                .join("target")
                .join(format!(
                    "archive-test-{}-{}",
                    std::process::id(),
                    NEXT.fetch_add(1, Ordering::Relaxed)
                ));
            fs::create_dir_all(&path).unwrap();
            Self(path)
        }
    }

    impl Drop for Temp {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn pack(path: &Path, files: &[(&str, &[u8])]) -> (Footer, PayloadMeta) {
        let stub = b"MZ clean stub";
        let mut encoder = ZlibEncoder::new(Vec::new(), Compression::default());
        encoder.write_all(ARCHIVE_MAGIC).unwrap();
        encoder
            .write_all(&(files.len() as u32).to_le_bytes())
            .unwrap();
        for (rel, bytes) in files {
            encoder
                .write_all(&(rel.len() as u16).to_le_bytes())
                .unwrap();
            encoder.write_all(rel.as_bytes()).unwrap();
            encoder
                .write_all(&(bytes.len() as u64).to_le_bytes())
                .unwrap();
            encoder.write_all(bytes).unwrap();
        }
        let payload = encoder.finish().unwrap();
        let meta = PayloadMeta {
            version: "0.1.37".into(),
            product_name: "Lumina".into(),
            publisher: "FrYiLo".into(),
            file_count: files.len() as u32,
            uncompressed_bytes: files.iter().map(|(_, bytes)| bytes.len() as u64).sum(),
            payload_sha256: format!("{:x}", Sha256::digest(&payload)),
            notices: "Test notices".into(),
        };
        let meta_json = serde_json::to_vec(&meta).unwrap();
        let stub_size = stub.len() as u64;
        let payload_size = payload.len() as u64;
        let mut output = File::create(path).unwrap();
        for part in [stub.as_slice(), &payload, &meta_json, FOOTER_MAGIC] {
            output.write_all(part).unwrap();
        }
        for number in [
            stub_size,
            stub_size,
            payload_size,
            stub_size + payload_size,
            meta_json.len() as u64,
            0,
            0,
        ] {
            output.write_all(&number.to_le_bytes()).unwrap();
        }
        read_package(path).unwrap().unwrap()
    }

    #[test]
    fn round_trip_extract_and_clean_stub() {
        let temp = Temp::new();
        let setup = temp.0.join("setup.exe");
        let (footer, meta) = pack(
            &setup,
            &[
                ("lumina.exe", b"binary"),
                ("resources/pob2/ë.txt", b"asset"),
                ("empty", b""),
            ],
        );
        assert_eq!(meta.notices, "Test notices");
        let mut verified = 0;
        verify_payload_sha256(&setup, &footer, &meta.payload_sha256, |bytes| {
            verified = bytes
        })
        .unwrap();
        assert_eq!(verified, footer.payload_size);
        let target = temp.0.join("install");
        let mut last = (0, 0, String::new());
        let files = extract_payload(&setup, &footer, &meta, &target, |progress| {
            last = (progress.files, progress.bytes, progress.path.into());
        })
        .unwrap();
        assert_eq!(files, ["lumina.exe", "resources/pob2/ë.txt", "empty"]);
        assert_eq!(last, (3, 11, "empty".to_string()));
        assert_eq!(fs::read(target.join(&files[1])).unwrap(), b"asset");
        let clean = target.join("uninstall.exe");
        copy_stub(&setup, &footer, &clean).unwrap();
        assert_eq!(fs::read(&clean).unwrap(), b"MZ clean stub");
        assert!(read_package(&clean).unwrap().is_none());
    }

    #[test]
    fn rejects_tampered_payload_and_footer() {
        let temp = Temp::new();
        let setup = temp.0.join("setup.exe");
        let (footer, meta) = pack(&setup, &[("lumina.exe", b"binary")]);
        let mut bytes = fs::read(&setup).unwrap();
        bytes[footer.payload_offset as usize + 1] ^= 1;
        fs::write(&setup, &bytes).unwrap();
        assert!(verify_payload_sha256(&setup, &footer, &meta.payload_sha256, |_| {}).is_err());
        *bytes.last_mut().unwrap() = 1;
        fs::write(&setup, &bytes).unwrap();
        assert!(read_package(&setup).is_err());
    }

    #[test]
    fn rejects_traversal_and_win32_aliases() {
        for path in [
            "../evil.exe",
            "C:/abs",
            r"\backslash",
            "",
            "/abs",
            ".",
            "a/./b",
            "a//b",
            "a/../b",
            "a\0b",
            "a\nb",
            "file:stream",
            "NUL.txt",
            "COM¹",
            "dir./x",
            "a ",
        ] {
            assert!(sanitize_rel_path(path).is_err(), "{path:?}");
        }
        let temp = Temp::new();
        let setup = temp.0.join("setup.exe");
        let (footer, meta) = pack(&setup, &[("../evil.exe", b"binary")]);
        let target = temp.0.join("install");
        assert!(extract_payload(&setup, &footer, &meta, &target, |_| {}).is_err());
        assert!(!temp.0.join("evil.exe").exists());
    }

    #[test]
    fn rejects_duplicate_and_reserved_entries_and_wrong_totals() {
        let temp = Temp::new();
        let setup = temp.0.join("setup.exe");
        let (footer, meta) = pack(&setup, &[("lumina.exe", b"a"), ("LUMINA.EXE", b"b")]);
        assert!(
            extract_payload(&setup, &footer, &meta, &temp.0.join("duplicate"), |_| {}).is_err()
        );
        let (footer, meta) = pack(&setup, &[("uninstall.exe", b"a")]);
        assert!(extract_payload(&setup, &footer, &meta, &temp.0.join("reserved"), |_| {}).is_err());
        let (footer, mut meta) = pack(&setup, &[("lumina.exe", b"binary")]);
        meta.uncompressed_bytes = 1;
        assert!(
            extract_payload(&setup, &footer, &meta, &temp.0.join("wrong-size"), |_| {}).is_err()
        );
    }
}
