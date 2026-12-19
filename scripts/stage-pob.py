"""Stage only the trusted Lua/data files needed by Lumina's PoB2 worker."""
import argparse
import hashlib
from pathlib import Path, PurePosixPath
import shutil
import tempfile
from urllib.request import Request, urlopen
from zipfile import ZipFile

from pob_pin import VERSION

REVISION = "9a094f80853e72e5ca4a71530363dd5ea478dcb0"
DIGEST = "0135b252ed4ed7de47c514ab2c07fe0e81f9eb3d1304204e70f01a5e1984a9f1"
SIZE = 427998741
ROOT = Path(__file__).resolve().parents[1]
TARGET = ROOT / "src-tauri" / "resources" / "pob2"
SOURCE = "https://codeload.github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/zip/" + REVISION
# The portable editor includes a patched LuaJIT. Lower the pinned source's
# additional syntax for the headless worker's stock LuaJIT.
COMPOUND_ASSIGNMENTS = {
    "src/Classes/Item.lua": {
        "disabledRuneLines[strippedModLine] -= 1": 1,
        "score += implicitKeys[implicitMatchKey(line)] and 1 or -1": 1,
        "score += 1": 1,
        "score -= 1": 1,
        "score += value == (base.req[attribute] or 0) and 1 or -1": 1,
        "score += m_abs((weaponData[stat] or 0) - value) < 0.01 and 1 or -1": 1,
    },
    "src/Classes/CompareBuySimilar.lua": {
        'url ..= "/" .. encodedLeague': 1,
        'url ..= "/" .. tradeHelpers.B64GzipEncode(queryJson)': 1,
    },
    "src/Classes/ItemsTab.lua": {
        "rows += 1": 1,
        "y += self.controls.displayItemBaseVariant:IsShown() and 24 or 0": 1,
        "y += self.controls.displayItemVersion:IsShown() and 24 or 0": 1,
    },
    "src/Classes/PassiveTreeView.lua": {"connectorHandleQueue.n += 1": 1},
    "src/Classes/Tooltip.lua": {
        "depth += 1": 1, "depth -= 1": 1, "closeBrace += 1": 1, "line += 1": 2, "lastLine += 1": 1,
    },
    "src/Modules/CalcSetup.lua": {"limit.count += count": 1},
    "src/Modules/CalcTriggers.lua": {
        "events += chance * (keepExcessEnergy and eventsToMax or m_ceil(eventsToMax - 1e-9))": 1,
        "averageCost += chance * (maxEnergy - refund)": 1,
    },
    "src/Modules/ItemTools.lua": {"implicitIndex += 1": 1},
    "src/Modules/Main.lua": {"count += 1": 1},
    "src/Export/Scripts/uModsToText.lua": {'prefix ..= "{desecrated}"': 1},
}
LUA_COMPATIBILITY = {
    "src/Classes/Item.lua": {
        '\t\t\t\t\t\tcontinue\n\t\t\t\t\tend\n\t\t\t\t\tif modData.affix':
            '\t\t\t\t\t\tgoto skip_affix\n\t\t\t\t\tend\n\t\t\t\t\tif modData.affix',
        '\t\t\t\tend\n\t\t\t\tif #self.pendingAffixList == 0 and':
            '\t\t\t\t\t::skip_affix::\n\t\t\t\tend\n\t\t\t\tif #self.pendingAffixList == 0 and',
        '\t\t\t\t\tcontinue\n\t\t\t\tend\n\t\t\t\tlocal modLists':
            '\t\t\t\t\tgoto skip_magnitude\n\t\t\t\tend\n\t\t\t\tlocal modLists',
        '\t\t\t\t\t\t\tcontinue\n\t\t\t\t\t\tend\n\t\t\t\t\t\t-- Modifiers':
            '\t\t\t\t\t\t\tgoto skip_mod\n\t\t\t\t\t\tend\n\t\t\t\t\t\t-- Modifiers',
        '\t\t\t\t\tend\n\t\t\t\tend\n\t\t\tend\n\t\tend\n\tend\n\n\tfor _, runeName':
            '\t\t\t\t\t\t::skip_mod::\n\t\t\t\t\tend\n\t\t\t\tend\n\t\t\t\t::skip_magnitude::\n\t\t\tend\n\t\tend\n\tend\n\n\tfor _, runeName',
        "local baseTypeId = self.baseTypeIds?.[index]": "local baseTypeId = self.baseTypeIds and self.baseTypeIds[index]",
        "data.itemBases[baseTypeId]?.name": "(data.itemBases[baseTypeId] and data.itemBases[baseTypeId].name)",
    },
    "src/Modules/CalcOffence.lua": {
        "|_, key| -> skillCfg.skillCond[key] or cfg.skillCond[key]":
            "function(_, key) return skillCfg.skillCond[key] or cfg.skillCond[key] end",
    },
    "src/Classes/PassiveTreeView.lua": {
        "hoverNode?.name": "(hoverNode and hoverNode.name)",
    },
    "src/Classes/GemTooltip.lua": {
        "displayInstance.gemData?.gemType": "(displayInstance.gemData and displayInstance.gemData.gemType)",
    },
    "src/Modules/ModParser.lua": {
        "SkillType?.[skillTypeMap[skillTypeMaybe]]": "SkillType and SkillType[skillTypeMap[skillTypeMaybe]]",
    },
    "src/Modules/BuildExportPoE2.lua": {
        "if not activeGem then continue end": "if not activeGem then goto skip_skill_group end",
        "activeGem.gemData?.gameId": "activeGem.gemData and activeGem.gemData.gameId",
        "gem.gemData?.grantedEffect.support": "gem.gemData and gem.gemData.grantedEffect.support",
        "gem.gemData?.gameId": "gem.gemData and gem.gemData.gameId",
        "loadout?.specId": "loadout and loadout.specId",
        "loadout?.skillSetId": "loadout and loadout.skillSetId",
        "loadout?.itemSetId": "loadout and loadout.itemSetId",
        '\t\tend\n\tend\n\treturn out\nend\n\n-- additional_text':
            '\t\tend\n\t\t::skip_skill_group::\n\tend\n\treturn out\nend\n\n-- additional_text',
    },
}
STAGE_ID = REVISION + ":stock-luajit-6"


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
                assignments = COMPOUND_ASSIGNMENTS.get(name, {})
                compatibility = LUA_COMPATIBILITY.get(name, {})
                if assignments or compatibility:
                    body = files.read(file).decode("utf-8").replace("\r\n", "\n")
                    for source, count in assignments.items():
                        if body.count(source) != count:
                            raise ValueError(f"Unexpected compound assignment in {name}: {source}")
                        lhs, op, rhs = source.split(" ", 2)
                        body = body.replace(source, f"{lhs} = {lhs} {op[:-1]} ({rhs})")
                    for source, replacement in compatibility.items():
                        if body.count(source) != 1:
                            raise ValueError(f"Unexpected upstream Lua syntax in {name}: {source}")
                        body = body.replace(source, replacement)
                    target.write_bytes(body.encode("utf-8"))
                else:
                    with files.open(file) as source, target.open("wb") as output:
                        shutil.copyfileobj(source, output)
    (destination / "REVISION").write_text(REVISION, encoding="ascii")
    (destination / "STAGE").write_text(STAGE_ID, encoding="ascii")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", type=Path, help="Use a local copy of the pinned source archive")
    args = parser.parse_args()
    marker = TARGET / "STAGE"
    if not args.archive and marker.is_file() and marker.read_bytes().strip() == STAGE_ID.encode("ascii") and \
            all((TARGET / name).is_file() for name in ("LICENSE.md", "src/GameVersions.lua", "src/Modules/CalcDefence.lua")):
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
    print(f"Staged Path of Building 2 source v{VERSION}")


if __name__ == "__main__":
    main()
