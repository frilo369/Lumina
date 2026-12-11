"""Read and verify Lumina's pinned ExileData archive."""

import hashlib
from urllib.request import Request, urlopen


def archive_bytes(path, pin):
    size = pin["bytes"]
    if path is not None:
        with path.open("rb") as handle:
            payload = handle.read(size + 1)
    else:
        patch = pin["patch"]
        url = f"https://data.exiledata.dev/poe2/{patch}/poe2-{patch}.zip"
        request = Request(url, headers={"User-Agent": "Lumina build (https://github.com/frilo369)"})
        with urlopen(request, timeout=35) as response:
            payload = response.read(size + 1)
    if len(payload) != size or hashlib.sha256(payload).hexdigest() != pin["sha256"]:
        raise ValueError("Catalog archive checksum mismatch")
    return payload
