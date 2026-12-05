"""Stage the pinned portable editor and Lumina's native UI overrides."""
import argparse
import hashlib
from pathlib import Path
import shutil
import tempfile
from urllib.request import urlopen
from zipfile import ZipFile

from pob_editor_controls import styled_controls

ROOT = Path(__file__).resolve().parents[1]
TARGET = ROOT / "src-tauri/resources/pob-editor"
URL = "https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/releases/download/v0.23.1/PathOfBuildingCommunity-PoE2-Portable.zip"
SHA = "7e190d3b66191b09416a9cd4d12394d37df374d6d6e59ab4f2366f3d9e81baf7"


def replace(source, before, after):
    if source.count(before) != 1:
        raise ValueError("Unexpected upstream editor layout: " + before)
    return source.replace(before, after)


def stage(archive):
    TARGET.mkdir(parents=True, exist_ok=True)
    bundle = TARGET / "portable.zip"
    with tempfile.TemporaryDirectory(dir=TARGET) as tmp:
        source = archive or bundle
        if not source.is_file():
            if archive:
                raise FileNotFoundError(archive)
            source = Path(tmp) / "portable.zip"
            with urlopen(URL, timeout=180) as response, source.open("wb") as out:
                shutil.copyfileobj(response, out)
        with source.open("rb") as f:
            if hashlib.file_digest(f, "sha256").hexdigest() != SHA:
                raise ValueError("Portable editor checksum mismatch")
        if source != bundle:
            staged = Path(tmp) / "verified.zip"
            shutil.copyfile(source, staged)
            staged.replace(bundle)
    with ZipFile(bundle) as z:
        def read(name):
            return z.read(name).decode().replace("\r\n", "\n")

        build = replace(read("Modules/Build.lua"), 'local buildMode = new("ControlHost")',
                        'local skin = LoadModule("Modules/Lumina")\nlocal buildMode = new("ControlHost")')
        build = replace(build, '\tself:ProcessControlsInput(inputEvents, main.viewPort)',
                        '\tskin.layout(self)\n\tself:ProcessControlsInput(inputEvents, main.viewPort)')
        build = replace(build, "self.spec.allocMode = (self.spec.allocMode + 1) % 3", "skin.selectPointMode(self)")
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
        viewer = replace(viewer, "local luminanceFactor = 0.5", "local luminanceFactor = 0.92")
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
        for name, data in [("Build.lua", build), ("Launch.lua", launch), ("Main.lua", main),
                           ("PassiveTreeView.lua", viewer), ("TreeTab.lua", tree), *styled_controls(read)]:
            (TARGET / name).write_text(data, encoding="utf-8", newline="\n")
    for name in ["Lumina.lua", "LuminaControls.lua", "Citadel.jpg", "Stone.jpg", "Planner.jpg"]:
        shutil.copyfile(ROOT / "editor" / name, TARGET / name)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", type=Path)
    stage(parser.parse_args().archive)
