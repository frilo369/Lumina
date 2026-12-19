"""Build Lumina's standalone Windows installer and append the offline app package."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import tomllib
import zlib


ROOT = Path(__file__).resolve().parents[1]
TAURI = ROOT / "src-tauri"
INSTALLER = ROOT / "installer"
APP = TAURI / "target" / "release" / "lumina.exe"
STUB = INSTALLER / "target" / "release" / "lumina-setup.exe"
OUTPUT_DIR = APP.parent / "bundle" / "setup"
CHUNK = 1024 * 1024
MAX_NOTICES = 128 * 1024
MAX_FILES = 100_000
RESOURCE_MAPPINGS = {
    "../THIRD-PARTY-NOTICES.txt": "THIRD-PARTY-NOTICES.txt",
    "resources/catalog.sqlite3": "resources/catalog.sqlite3",
    "resources/pob2/": "resources/pob2/",
    "resources/pob-editor/": "resources/pob-editor/",
}


def config():
    package = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
    tauri = json.loads((TAURI / "tauri.conf.json").read_text(encoding="utf-8"))
    with (TAURI / "Cargo.toml").open("rb") as handle:
        cargo = tomllib.load(handle)
    version = package["version"]
    if version != tauri["version"] or version != cargo["package"]["version"]:
        raise ValueError("package.json, src-tauri/Cargo.toml and tauri.conf.json must have the same version.")
    if not re.fullmatch(r"\d+\.\d+\.\d+", version) or any(int(part) > 65535 for part in version.split(".")):
        raise ValueError(f"Expected a three-part Windows version, got {version!r}.")
    if tauri["bundle"]["resources"] != RESOURCE_MAPPINGS:
        raise ValueError("Tauri’s staged resource mappings changed. Update the setup resource map to match.")
    return version, tauri


def desktop_build():
    pnpm = shutil.which("pnpm")
    if pnpm:
        subprocess.run([pnpm, "build:desktop"], cwd=ROOT, check=True)
        return
    corepack = shutil.which("corepack")
    if not corepack:
        raise FileNotFoundError("Install pnpm or Corepack to build the Lumina frontend.")
    # build:desktop invokes pnpm itself. Give those nested scripts a local shim.
    with tempfile.TemporaryDirectory(prefix=".setup-pnpm-", dir=INSTALLER / "target") as shims:
        subprocess.run([corepack, "enable", "--install-directory", shims, "pnpm"], cwd=ROOT, check=True)
        env = os.environ.copy()
        env["PATH"] = shims + os.pathsep + env.get("PATH", "")
        subprocess.run([corepack, "pnpm", "build:desktop"], cwd=ROOT, env=env, check=True)


def build(skip_app):
    if not skip_app:
        STUB.parent.parent.mkdir(parents=True, exist_ok=True)
        desktop_build()
        env = {key: value for key, value in os.environ.items()
               if key.casefold() != "nodefaultcurrentdirectoryinexepath"}
        subprocess.run(
            ["cargo", "build", "--locked", "--release", "--features", "tauri/custom-protocol",
             "--manifest-path", "src-tauri/Cargo.toml"],
            cwd=ROOT, env=env, check=True,
        )
    subprocess.run(
        ["cargo", "build", "--locked", "--release", "--manifest-path", "installer/Cargo.toml"],
        cwd=ROOT, check=True,
    )


def raise_walk_error(error):
    raise error


def check_binary_version(path, version):
    result = subprocess.run(
        ["powershell.exe", "-NoProfile", "-NonInteractive", "-Command",
         "(Get-Item -LiteralPath $env:LUMINA_SETUP_BINARY -ErrorAction Stop).VersionInfo.ProductVersion"],
        env={**os.environ, "LUMINA_SETUP_BINARY": str(path)},
        capture_output=True, text=True, check=True, creationflags=subprocess.CREATE_NO_WINDOW,
    )
    actual = result.stdout.strip()
    if actual not in {version, version + ".0"}:
        raise ValueError(f"{path.name} has product version {actual or 'missing'}, expected {version}. Rebuild it before packaging.")


def files_for_bundle(resource_map):
    files = [("lumina.exe", APP)]
    for source, destination in resource_map.items():
        path = TAURI / source
        if not source.endswith("/"):
            files.append((destination, path))
            continue
        count = len(files)
        if path.is_symlink() or path.is_junction():
            raise ValueError(f"Unexpected linked staging folder: {path}")
        for folder, dirs, names in os.walk(path, onerror=raise_walk_error):
            current = Path(folder)
            for directory in dirs:
                child = current / directory
                if child.is_symlink() or child.is_junction():
                    raise ValueError(f"Unexpected linked directory in staged resources: {child}")
            for name in names:
                child = current / name
                files.append((destination + child.relative_to(path).as_posix(), child))
        if len(files) == count:
            raise ValueError(f"Staged resource folder is empty: {path}")
    if len(files) > MAX_FILES:
        raise ValueError(f"Setup supports at most {MAX_FILES:,} files.")
    result = []
    seen = set()
    for relative, path in sorted(files):
        key = relative.upper()
        if key in seen:
            raise ValueError(f"Duplicate Windows archive path: {relative}")
        seen.add(key)
        if path.is_symlink() or not path.is_file():
            raise ValueError(f"Missing or invalid staged file: {path}")
        result.append((relative, path, path.stat().st_size))
    return result


def pack(output, stub, files, version, tauri):
    if output in {stub.resolve(), *(source.resolve() for _, source, _ in files)}:
        raise ValueError("--output must be different from the stub and staged files.")
    output.parent.mkdir(parents=True, exist_ok=True)
    temporary = None
    bundle_hash = hashlib.sha256()
    payload_hash = hashlib.sha256()
    uncompressed = sum(size for _, _, size in files)
    try:
        with tempfile.NamedTemporaryFile(dir=output.parent, prefix=".lumina-setup-", suffix=".tmp", delete=False) as target:
            temporary = Path(target.name)

            def write(data):
                target.write(data)
                bundle_hash.update(data)

            with stub.open("rb") as handle:
                if handle.read(2) != b"MZ":
                    raise ValueError(f"The installer stub is not a Windows executable: {stub}")
                handle.seek(0)
                while data := handle.read(CHUNK):
                    write(data)
            stub_size = target.tell()
            compressor = zlib.compressobj(level=6)

            def write_payload(data):
                payload_hash.update(data)
                write(data)

            def compress(data):
                write_payload(compressor.compress(data))

            compress(struct.pack("<8sI", b"LMNAAR01", len(files)))
            for relative, source, size in files:
                name = relative.encode("utf-8")
                if not 0 < len(name) <= 65535:
                    raise ValueError(f"Invalid archive path length: {relative}")
                compress(struct.pack("<H", len(name)) + name + struct.pack("<Q", size))
                with source.open("rb") as handle:
                    original = os.fstat(handle.fileno())
                    remaining = size
                    while remaining:
                        data = handle.read(min(CHUNK, remaining))
                        if not data:
                            raise ValueError(f"A staged file changed while packaging: {source}")
                        compress(data)
                        remaining -= len(data)
                    if handle.read(1) or os.fstat(handle.fileno()).st_mtime_ns != original.st_mtime_ns:
                        raise ValueError(f"A staged file changed while packaging: {source}")
            write_payload(compressor.flush())
            metadata_offset = target.tell()
            with (ROOT / "THIRD-PARTY-NOTICES.txt").open("rb") as handle:
                excerpt = handle.read(MAX_NOTICES + 1)
            notices = excerpt[:MAX_NOTICES].decode("utf-8", errors="ignore")
            if len(excerpt) > MAX_NOTICES:
                notices += "\n\n[Full notices are included in the installed folder.]"
            metadata = json.dumps({
                "version": version,
                "product_name": tauri["productName"],
                "publisher": tauri["bundle"]["publisher"],
                "file_count": len(files),
                "uncompressed_bytes": uncompressed,
                "payload_sha256": payload_hash.hexdigest(),
                "notices": notices,
            }, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
            write(metadata)
            write(struct.pack(
                "<8s5Q16s", b"LMNASFX1", stub_size, stub_size,
                metadata_offset - stub_size, metadata_offset, len(metadata), b"",
            ))
            size = target.tell()
        temporary.replace(output)
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)

    print(f"Lumina {version} setup")
    print(f"  File          {output}")
    print(f"  Size          {size:,} bytes")
    print(f"  Payload       {len(files):,} files, {uncompressed:,} bytes uncompressed")
    print(f"  SHA-256       {bundle_hash.hexdigest()}")
    print(f"  Payload hash  {payload_hash.hexdigest()}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--skip-app-build", action="store_true", help="Reuse the local release executable and staged resources.")
    parser.add_argument("--output", type=Path, help="Write the self-extracting installer to this path.")
    options = parser.parse_args()
    try:
        if os.name != "nt":
            raise ValueError("The Lumina setup executable must be built on Windows.")
        version, tauri = config()
        output = (options.output or OUTPUT_DIR / f"Lumina_{version}_x64-setup.exe").resolve()
        build(options.skip_app_build)
        subprocess.run([sys.executable, "scripts/audit-data.py"], cwd=ROOT, check=True)
        check_binary_version(APP, version)
        check_binary_version(STUB, version)
        files = files_for_bundle(tauri["bundle"]["resources"])
        pack(output, STUB, files, version, tauri)
    except (OSError, ValueError, KeyError, subprocess.CalledProcessError) as error:
        parser.exit(1, f"Could not build Lumina setup: {error}\n")


if __name__ == "__main__":
    main()
