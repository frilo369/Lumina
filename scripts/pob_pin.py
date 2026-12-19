"""The portable editor and passive tree artwork use the same PoB2 release."""

from pathlib import Path

VERSION = "0.25.0"
PORTABLE_SHA = Path(__file__).with_name("pob-portable.sha256").read_text(encoding="ascii").strip()
PORTABLE_SIZE = 420499210
