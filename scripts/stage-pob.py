"""Stage only the trusted Lua/data files needed by Lumina's PoB2 worker."""
import argparse
import hashlib
from pathlib import Path, PurePosixPath
import shutil
import tempfile
from urllib.request import Request, urlopen
from zipfile import ZipFile

REVISION = "7d6f530cbdab20389ff8bc6ba97a37ac27f74e41"
DIGEST = "67de3bbfe2bdbf43db3e138445e1dce56a58eb4302bac03605b4681ad46b5b9e"
SIZE = 390011097
ROOT = Path(__file__).resolve().parents[1]
TARGET = ROOT / "src-tauri" / "resources" / "pob2"
SOURCE = "https://codeload.github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/zip/" + REVISION


def download(archive):
    request = Request(SOURCE, headers={"User-Agent": "Lumina build (https://github.com/frilo369)"})
    with urlopen(request, timeout=120) as source, archive.open("wb") as output:
        remaining = SIZE
        while data := source.read(1024 * 1024):
            remaining -= len(data)
            if remaining < 0:
                raise ValueError("PoB2 archive exceeds the pinned size")
            output.write(data)


def stage(archive, destination):
    with archive.open("rb") as binary:
        if archive.stat().st_size != SIZE or hashlib.file_digest(binary, "sha256").hexdigest() != DIGEST:
            raise ValueError("PoB2 archive checksum mismatch")
    with ZipFile(archive) as files:
        for file in files.infolist():
            fields = PurePosixPath(file.filename).parts[1:]
            if file.is_dir() or not fields or any(part in {".", ".."} or ":" in part or "\\" in part for part in fields):
                continue
            name = "/".join(fields)
            if name == "LICENSE.md" or \
                (name.startswith("src/") and name.endswith((".lua", ".txt", ".xml", ".json"))) or \
                (name.startswith("runtime/lua/") and name.endswith(".lua") and not name.endswith("socket.lua")):
                target = destination.joinpath(*fields)
                target.parent.mkdir(parents=True, exist_ok=True)
                with files.open(file) as source, target.open("wb") as output:
                    shutil.copyfileobj(source, output)
    (destination / "REVISION").write_text(REVISION, encoding="ascii")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", type=Path, help="Use a local copy of the pinned source archive")
    args = parser.parse_args()
    marker = TARGET / "REVISION"
    if marker.is_file() and marker.read_text(encoding="ascii").strip() == REVISION:
        return
    TARGET.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="pob2-stage-", dir=TARGET.parent) as raw:
        temp = Path(raw)
        archive = args.archive
        if not archive:
            archive = temp / "source.zip"
            download(archive)
        new = temp / "pob2"
        stage(archive, new)
        previous = temp / "previous"
        if TARGET.exists():
            TARGET.rename(previous)
        try:
            new.rename(TARGET)
        except OSError:
            if previous.exists():
                previous.rename(TARGET)
            raise
    print("Staged Path of Building 2 source v0.23.1")


if __name__ == "__main__":
    main()
