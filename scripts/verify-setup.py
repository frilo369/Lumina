"""Read back a locally built setup file and compare every byte with the staged release."""
import argparse
import hashlib
import json
from pathlib import Path
import runpy
import struct
import zlib

build = runpy.run_path(str(Path(__file__).with_name("build-setup.py")))
CHUNK = build["CHUNK"]


def require(condition, message):
    if not condition:
        raise ValueError(message)


def verify(target, version, files):
    with target.open("rb") as handle:
        handle.seek(-64, 2)
        footer = handle.tell()
        magic, stub, start, size, offset, length, _ = struct.unpack("<8s5Q16s", handle.read(64))
        require(magic == b"LMNASFX1" and stub == start and start + size == offset
                and offset + length == footer, "Invalid setup footer")
        handle.seek(offset)
        metadata = json.loads(handle.read(length))
        require(metadata["version"] == version and metadata["file_count"] == len(files)
                and metadata["uncompressed_bytes"] == sum(f[2] for f in files), "Wrong setup metadata")
        handle.seek(0)
        with build["STUB"].open("rb") as source:
            while chunk := source.read(CHUNK):
                require(chunk == handle.read(len(chunk)), "Installer stub mismatch")
        require(handle.tell() == start, "Unexpected payload start")
        digest = hashlib.sha256()
        decoder = zlib.decompressobj()
        buffer = bytearray()

        def compare(expected, name):
            while len(buffer) < len(expected):
                block = handle.read(min(CHUNK, offset - handle.tell()))
                require(block, "Truncated payload at " + name)
                digest.update(block)
                buffer.extend(decoder.decompress(block))
            require(buffer[:len(expected)] == expected, "Mismatch at " + name)
            del buffer[:len(expected)]

        compare(struct.pack("<8sI", b"LMNAAR01", len(files)), "archive header")
        for name, source, count in files:
            encoded = name.encode("utf-8")
            compare(struct.pack("<H", len(encoded)) + encoded + struct.pack("<Q", count), name)
            with source.open("rb") as staged:
                while block := staged.read(CHUNK):
                    compare(block, name)
        while handle.tell() < offset:
            block = handle.read(min(CHUNK, offset - handle.tell()))
            require(block, "Truncated archive trailer")
            digest.update(block)
            buffer.extend(decoder.decompress(block))
        require(not buffer and not decoder.flush() and decoder.eof and not decoder.unused_data,
                "Invalid archive trailer")
        require(digest.hexdigest() == metadata["payload_sha256"], "Payload checksum mismatch")
        handle.seek(0)
        return hashlib.file_digest(handle, "sha256").hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sha256", help="Expected full SHA-256 from the build log")
    parser.add_argument("--write-sum", action="store_true", help="Update this version's entry in SHA256SUMS.txt")
    options = parser.parse_args()
    version, tauri = build["config"]()
    target = build["OUTPUT_DIR"] / f"Lumina_{version}_x64-setup.exe"
    files = build["files_for_bundle"](tauri["bundle"]["resources"])
    digest = verify(target, version, files)
    if options.sha256:
        require(options.sha256.lower() == digest, "Overall setup checksum mismatch")
    if options.write_sum:
        sums = target.with_name("SHA256SUMS.txt")
        lines = sums.read_text(encoding="utf-8-sig").splitlines() if sums.exists() else []
        lines = [line for line in lines if not line.endswith(target.name)]
        sums.write_text("\n".join([*lines, digest + "  " + target.name]) + "\n", encoding="utf-8", newline="\n")
    print(f"Verified {target.name}, {len(files):,} staged files, SHA-256 {digest}")


if __name__ == "__main__":
    main()
