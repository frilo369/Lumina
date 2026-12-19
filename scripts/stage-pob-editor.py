"""Stage the pinned portable editor and Lumina's native UI overrides."""
import argparse
import hashlib
from pathlib import Path
import shutil
import tempfile
from urllib.request import urlopen
from zipfile import ZipFile

from pob_editor_controls import styled_controls
from pob_pin import PORTABLE_SHA, PORTABLE_SIZE, VERSION

ROOT = Path(__file__).resolve().parents[1]
TARGET = ROOT / "src-tauri/resources/pob-editor"
URL = f"https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/releases/download/v{VERSION}/PathOfBuildingCommunity-PoE2-Portable.zip"


def replace(source, before, after):
    if source.count(before) != 1:
        raise ValueError("Unexpected upstream editor layout: " + before)
    return source.replace(before, after)


def matches_pin(source):
    if not source.is_file() or source.stat().st_size != PORTABLE_SIZE:
        return False
    with source.open("rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest() == PORTABLE_SHA


def stage(archive):
    TARGET.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="pob-editor-stage-", dir=TARGET.parent) as tmp:
        scratch = Path(tmp)
        staged = scratch / "editor"
        staged.mkdir()
        bundle = staged / "portable.zip"
        source = archive or TARGET / "portable.zip"
        if archive or matches_pin(source):
            shutil.copyfile(source, bundle)
        else:
            with urlopen(URL, timeout=180) as response, bundle.open("wb") as out:
                remaining = PORTABLE_SIZE
                while chunk := response.read(1024 * 1024):
                    remaining -= len(chunk)
                    if remaining < 0:
                        raise ValueError("Portable editor archive exceeds the pinned size")
                    out.write(chunk)
        if not matches_pin(bundle):
            raise ValueError("Portable editor checksum mismatch")
        prepare_theme(bundle, staged)

        previous = scratch / "previous"
        if TARGET.exists():
            TARGET.rename(previous)
        try:
            staged.rename(TARGET)
        except OSError:
            if previous.exists():
                previous.rename(TARGET)
            raise


def prepare_theme(bundle, target):
    with ZipFile(bundle) as z:
        def read(name):
            return z.read(name).decode().replace("\r\n", "\n")

        build = replace(read("Modules/Build.lua"), 'local buildMode = new("ControlHost")',
                        'local skin = LoadModule("Modules/Lumina")\nlocal buildMode = new("ControlHost")')
        build = replace(build, '\tself:ProcessControlsInput(inputEvents, main.viewPort)',
                        '\tself.itemsTab:ConsumeLuminaPricePreview()\n\tskin.layout(self)\n\tself:ProcessControlsInput(inputEvents, main.viewPort)')
        build = replace(build, "self.spec.allocMode = (self.spec.allocMode + 1) % (self.itemsTab:GetWeaponSetCount() + 1)", "skin.selectPointMode(self)")
        begin = build.index('\tlocal sideBarWidth = 312')
        end = build.index('\tif self.viewMode == "IMPORT"', begin)
        build = build[:begin] + '\tlocal tabViewPort = skin.viewport(self)\n' + build[end:]
        begin = build.index('\t-- Draw top bar background')
        end = build.index('\tself:DrawControls(main.viewPort)', begin)
        build = build[:begin] + '\tskin.draw(self, tabViewPort)\n' + build[end:]
        # The bundle's native modules and game data are upgraded together by Lumina.
        launch = replace(read("Launch.lua"), "function launch:CheckForUpdate(inBackground)",
                         "function launch:CheckForUpdate(inBackground)\n\tif self.luminaEdition then self.lastUpdateCheck = GetTime(); return end")
        launch = replace(launch, "self.devMode = false", "self.devMode = false\n\tself.luminaEdition = true")
        main = replace(read("Modules/Main.lua"), "return not launch.devMode and (not launch.updateAvailable",
                       "return not launch.luminaEdition and not launch.devMode and (not launch.updateAvailable")
        main = replace(main, """	-- Draw main controls
	SetDrawColor(0.85, 0.85, 0.85)
	DrawImage(nil, 0, self.screenH - 58, 312, 58)
	SetDrawColor(0.1, 0.1, 0.1)
	DrawImage(nil, 0, self.screenH - 54, 308, 54)""", """
    -- Footer follows the width of the active build overview.
    local width = self.mode == "BUILD" and self.luminaFooterWidth or 312
    SetDrawColor(.49, .38, .23)
    DrawImage(nil, 0, self.screenH - 48, width, 48)
    SetDrawColor(.08, .092, .105)
    DrawImage(nil, 1, self.screenH - 47, width-2, 46)""")
        viewer = replace(read("Classes/PassiveTreeView.lua"), "\tunseenPathHover = hoverNode", """
    if treeClick == "LEFT" and hoverNode and IsKeyDown("ALT") then
        build.luminaPinned = build.luminaPinned ~= hoverNode and hoverNode or nil
        build.luminaNode = hoverNode.id
        treeClick = nil
    end
    if build.luminaApply then
        local node = build.luminaApply
        build.luminaApply = nil
        if spec.nodes[node.id] == node then hoverNode, treeClick = node, "LEFT" end
    end
\tunseenPathHover = hoverNode""")
        viewer = replace(viewer, "self.zoomLevel = 3", "self.zoomLevel = 4")
        viewer = replace(viewer, '\t\tif self.searchStrResults[nodeId] then', """
        if node == build.luminaPinned then
            SetDrawLayer(nil, 35)
            SetDrawColor(1, .85, .52)
            local radius = math.max(9, math.sqrt(node.rsq) * scale + 4)
            DrawImage(self.highlightRing, scrX-radius, scrY-radius, radius*2, radius*2)
        end
\t\tif self.searchStrResults[nodeId] then""")
        viewer = viewer.replace("local fontSizeBig = main.showFlavourText and 18 or 16",
                                "local fontSizeBig = main.showFlavourText and 21 or 19")
        tree = read("Classes/TreeTab.lua")
        tree = replace(tree, "local ipairs = ipairs", 'local skin = LoadModule("Modules/Lumina")\nlocal ipairs = ipairs')
        tree = replace(tree, "self.anchorControls.y = viewPort.y + viewPort.height - 24", """
    local row = 32
    self.anchorControls.y = viewPort.y + viewPort.height - row
    self.anchorControls.height = 26
    skin.treeControls(self, viewPort.width)""")
        start, end = tree.index("function TreeTabClass:Draw("), tree.index("function TreeTabClass:GetSpecList")
        frame = tree[start:end]
        for old, new in [
            ("local linesHeight = 24", "local linesHeight = row"),
            ("+ 130", "+ self.controls.treeHeatMap.labelWidth + 8"),
            (', "RIGHT", 130, 0)', ', "RIGHT", self.controls.treeHeatMap.labelWidth + 8, 0)'),
            (', "BOTTOMLEFT", 124, 4)', ', "BOTTOMLEFT", self.controls.treeHeatMap.labelWidth, 6)'),
            (', "BOTTOMLEFT", -124,', ', "BOTTOMLEFT", -self.controls.treeHeatMap.labelWidth,'),
            ("local convertTwoLineHeight = 24", "local convertTwoLineHeight = row"),
            ('"TOPLEFT", 0, -38)', '"TOPLEFT", 0, -46)'),
            ("64 + bottomDrawerHeight", "76 + bottomDrawerHeight"),
            ("32 + bottomDrawerHeight", "38 + bottomDrawerHeight"),
            ("28 + bottomDrawerHeight", "35 + bottomDrawerHeight"),
            ("60 + bottomDrawerHeight", "73 + bottomDrawerHeight"),
            ("viewPort.width, 28 + height", "viewPort.width, 35 + height"),
            ("SetDrawColor(0.05, 0.05, 0.05)", "SetDrawColor(.10, .112, .129)"),
            ("SetDrawColor(0.85, 0.85, 0.85)", "SetDrawColor(.51, .39, .24)"),
        ]:
            if old not in frame:
                raise ValueError("Unexpected upstream tree layout: " + old)
            frame = frame.replace(old, new)
        tree = tree[:start] + frame + tree[end:]
        # Panning moves the viewport, not the selection. Skip the full node
        # hit-test and dependent hover paths until the mouse button is released.
        viewer = replace(viewer, "\tif mOver then\n\t\t-- Cursor is over the tree, check if it is over a node",
                         "\tif mOver and not self.dragging then\n\t\t-- Cursor is over the tree, check if it is over a node")
        gem_select = read("Classes/GemSelectControl.lua")
        gem_select = replace(gem_select, "\tself.skillsTab = skillsTab",
                             '\tself:SetPlaceholder("Search active or support gems")\n\tself.skillsTab = skillsTab')
        # Upstream ranks candidate gems in a coroutine but can consume 50ms
        # before yielding. Preserve results and ordering while letting input
        # and drawing run sooner, and pause the work when the picker is closed.
        gem_select = replace(gem_select, "if now - start > 50 then",
                             "if now - start >= 6 then")
        gem_select = replace(gem_select, "if enabled and self.dpsBuilder then",
                             "if enabled and self.dropped and self.dpsBuilder then")
        for name, data in [("Build.lua", build), ("Launch.lua", launch), ("Main.lua", main),
                           ("PassiveTreeView.lua", viewer), ("TreeTab.lua", tree),
                           ("GemSelectControl.lua", gem_select), *styled_controls(read)]:
            (target / name).write_text(data, encoding="utf-8", newline="\n")
    for name in ["Lumina.lua", "LuminaControls.lua", "Citadel.jpg", "Stone.jpg", "Planner.jpg"]:
        shutil.copyfile(ROOT / "editor" / name, target / name)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", type=Path)
    stage(parser.parse_args().archive)
