"""Stage the pinned portable editor and Lumina's native UI overrides."""
import argparse
import hashlib
from pathlib import Path
import shutil
import tempfile
from urllib.request import urlopen
from zipfile import ZipFile

from pob_editor_controls import launch_server, poe_api, styled_controls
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
        build = replace(build,
                        'elseif event.type == "KeyUp" and event.key == "LEFTBUTTON" and self.controls.pointDisplay:IsMouseInBounds() then',
                        'elseif event.type == "KeyUp" and event.key == "LEFTBUTTON" and not self.selControl and self.controls.pointDisplay:IsMouseInBounds() then')
        build = replace(build,
                        '\tself.viewMode = "IMPORT"\n\t\tself.importTab:RefreshAuthStatus()',
                        '\tself.viewMode = "IMPORT"\n\t\tself.importTab:RefreshAuthStatus(true)')
        build = replace(build,
                        '\t\t\t\tif event.key == "i" then\n\t\t\t\t\t\tself.viewMode = "IMPORT"\n\t\t\t\t\tself.importTab:SelectControl(self.importTab.controls.importCodeIn)',
                        '\t\t\t\tif event.key == "i" then\n\t\t\t\t\t\tself.viewMode = "IMPORT"\n\t\t\t\t\tself.importTab:RefreshAuthStatus(true)\n\t\t\t\t\tself.importTab:SelectControl(self.importTab.controls.importCodeIn)')
        begin = build.index('\tlocal sideBarWidth = 312')
        end = build.index('\tif self.viewMode == "IMPORT"', begin)
        build = build[:begin] + '\tlocal tabViewPort = skin.viewport(self)\n' + build[end:]
        begin = build.index('\t-- Draw top bar background')
        end = build.index('\tself:DrawControls(main.viewPort)', begin)
        build = build[:begin] + '\tskin.draw(self, tabViewPort)\n' + build[end:]
        build = replace(build,
                        '\t\t["UPDATE"] = "before updating?",',
                        '\t\t["UPDATE"] = "before updating?",\n\t\t["IMPORT_NEW"] = "before starting a new character import?",')
        build = replace(build,
                        '\t\telseif mode == "UPDATE" then\n\t\t\tlaunch:ApplyUpdate(launch.updateAvailable)\n\t\tend',
                        '\t\telseif mode == "UPDATE" then\n\t\t\tlaunch:ApplyUpdate(launch.updateAvailable)\n\t\telseif mode == "IMPORT_NEW" then\n\t\t\tmain:StartNewBuildFromCharacter()\n\t\tend')
        build = replace(build,
                        '\telseif action == "UPDATE" then\n\t\tlaunch:ApplyUpdate(launch.updateAvailable)\n\tend',
                        '\telseif action == "UPDATE" then\n\t\tlaunch:ApplyUpdate(launch.updateAvailable)\n\telseif action == "IMPORT_NEW" then\n\t\tmain:StartNewBuildFromCharacter()\n\tend')
        build = replace(build,
                        '\tmain:OpenPopup(300, 100, "Save Changes", controls)',
                        '\tlocal promptWidth = DrawStringWidth(16, "VAR", "^7Do you want to save them " .. (modeDesc[mode] or "")) + 48\n\tmain:OpenPopup(math.max(300, promptWidth), 100, "Save Changes", controls)')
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
        main = replace(main,
                       """\t\tif self.newModeChangeToTree then
\t\t\tself.modes[self.mode].viewMode = "TREE"
\t\tend
\t\tself.newModeChangeToTree = false""",
                       """\t\tif self.newModeChangeToTree then
\t\t\tself.modes[self.mode].viewMode = "TREE"
\t\tend
\t\tself.newModeChangeToTree = false
\t\tif self.newModeViewMode and self.mode == "BUILD" and self.modes.BUILD then
\t\t\tlocal targetView = self.newModeViewMode
\t\t\tself.newModeViewMode = nil
\t\t\tif targetView == "IMPORT_CODE" then
\t\t\t\tself.modes.BUILD.viewMode = "IMPORT"
\t\t\t\tif self.modes.BUILD.importTab and self.modes.BUILD.importTab.controls.importCodeIn then
\t\t\t\t\tself.modes.BUILD.importTab:SelectControl(self.modes.BUILD.importTab.controls.importCodeIn)
\t\t\t\tend
\t\t\telse
\t\t\t\tself.modes.BUILD.viewMode = targetView
\t\t\t\tif targetView == "IMPORT" and self.modes.BUILD.importTab then
\t\t\t\t\tself.modes.BUILD.importTab:RefreshAuthStatus(true)
\t\t\t\tend
\t\t\tend
\t\tend""")
        main = replace(main,
                       "\tself:CallMode(\"OnFrame\", self.inputEvents, self.viewPort)",
                       "\tself:ConsumeLuminaEditorCommand()\n\tself:CallMode(\"OnFrame\", self.inputEvents, self.viewPort)")
        main = replace(main,
                       "tokenExpiry = tostring(self.tokenExpiry)",
                       "tokenExpiry = self.tokenExpiry and tostring(self.tokenExpiry) or nil")
        main = replace(main,
                       "function main:SetManifestBranch(branchName)\n",
                       "function main:SetManifestBranch(branchName)\n\tif launch.luminaEdition then return end\n")
        main = replace(main,
                       '\tself.controls.about = new("ButtonControl"):ButtonControl({ "BOTTOMLEFT", self.anchorMain, "BOTTOMLEFT" }, { 72, 0, 68, 20 }, "About", function()\n\t\tself:OpenAboutPopup()\n\tend)',
                       '\tself.controls.about = new("ButtonControl"):ButtonControl({ "BOTTOMLEFT", self.anchorMain, "BOTTOMLEFT" }, { 72, 0, 68, 20 }, "About", function()\n\t\tself:OpenAboutPopup()\n\tend)\n\tself.luminaFooterStyled = false')
        main = replace(main, "\nreturn main", """

function main:StartNewBuildFromCharacter()
	self.newModeViewMode = "IMPORT"
	self:SetMode("BUILD", false, "Unnamed build")
end

function main:StartNewBuildFromCode()
	self.newModeViewMode = "IMPORT_CODE"
	self:SetMode("BUILD", false, "Unnamed build")
end

function main:OpenNewBuildPopup()
	local controls = { }
	controls.subtitle = new("LabelControl"):LabelControl(nil, { 0, 22, 0, 16 }, "^7How would you like to create your new build?")
	controls.importChar = new("ButtonControl"):ButtonControl(nil, { 0, 50, 444, 32 }, "Import from In-Game Character (Path of Exile)", function()
		main:ClosePopup()
		main:StartNewBuildFromCharacter()
	end)
	controls.importChar.luminaPrimary = true
	controls.importCharHint = new("LabelControl"):LabelControl(nil, { 0, 86, 0, 14 }, "^8Fetch class, level, passive tree, weapon sets, jewels, quests, gear & skills.")
	controls.blank = new("ButtonControl"):ButtonControl(nil, { 0, 112, 444, 28 }, "Start Blank Build", function()
		main:ClosePopup()
		main:SetMode("BUILD", false, "Unnamed build")
	end)
	controls.blankHint = new("LabelControl"):LabelControl(nil, { 0, 144, 0, 14 }, "^8Begin with an empty passive tree and configure everything manually.")
	controls.importCode = new("ButtonControl"):ButtonControl(nil, { 0, 168, 444, 28 }, "Import PoB2 Share Code or URL", function()
		main:ClosePopup()
		main:StartNewBuildFromCode()
	end)
	controls.importCodeHint = new("LabelControl"):LabelControl(nil, { 0, 200, 0, 14 }, "^8Paste a Path of Building 2 share code or build website link.")
	controls.cancel = new("ButtonControl"):ButtonControl(nil, { 0, 224, 96, 24 }, "Cancel", function()
		main:ClosePopup()
	end)
	main:OpenPopup(504, 260, "Create New Build", controls, "importChar", nil, "cancel")
end

function main:ConsumeLuminaEditorCommand()
	if self.popups and self.popups[1] then return end
	local now = GetTime()
	if self.luminaNextCmdCheck and self.luminaNextCmdCheck > now then return end
	self.luminaNextCmdCheck = now + 200
	local path = "../.lumina-editor-command"
	local handle = io.open(path, "rb")
	if not handle then return end
	local payload = handle:read(512)
	handle:close()
	if not os.remove(path) then return end
	local stamp, command = (payload or ""):match("^(%d+)%s+([%w%-_]+)%s*$")
	stamp = tonumber(stamp)
	local seconds = os.time()
	if not stamp or seconds < stamp or seconds - stamp > 120 then return end
	if command == "import-character" then
		local build = self.mode == "BUILD" and self.modes.BUILD
		if build and not build.dbFileName and build.spec and build.spec:CountAllocNodes() == 0 and build.skillsTab and #build.skillsTab.socketGroupList == 0 and build.itemsTab and next(build.itemsTab.items) == nil then
			build.viewMode = "IMPORT"
			if build.importTab then
				build.importTab:RefreshAuthStatus(true)
			end
		elseif build and (build.unsaved or build.modFlag) then
			build:OpenSavePopup("IMPORT_NEW")
		else
			self:StartNewBuildFromCharacter()
		end
	end
end

return main""")
        build_list = replace(
            read("Modules/BuildList.lua"),
            """\tself.controls.new = new("ButtonControl"):ButtonControl({ "TOP", self.anchor, "TOP" }, { -259, 0, 60, 20 }, "New", function()
\t\tmain:SetMode("BUILD", false, "Unnamed build")
\tend)
\tself.controls.newFolder = new("ButtonControl"):ButtonControl({ "LEFT", self.controls.new, "RIGHT" }, { 8, 0, 90, 20 }, "New Folder", function()""",
            """\tlocal skin = LoadModule("Modules/Lumina")
\tif skin and skin.styleFooter then skin.styleFooter(main) end
\tself.controls.new = new("ButtonControl"):ButtonControl({ "TOP", self.anchor, "TOP" }, { -334, 2, 60, 24 }, "New", function()
\t\tmain:OpenNewBuildPopup()
\tend)
\tself.controls.new.tooltipText = "Create a blank build, import your in-game PoE2 character, or paste a PoB2 share code."
\tself.controls.luminaImportChar = new("ButtonControl"):ButtonControl({ "LEFT", self.controls.new, "RIGHT" }, { 8, 0, 144, 24 }, "Import Character", function()
\t\tmain:StartNewBuildFromCharacter()
\tend)
\tself.controls.luminaImportChar.luminaPrimary = true
\tself.controls.luminaImportChar.tooltipText = "Create a new build and import your in-game PoE2 character's passives, jewels, gear, skills, and quest rewards."
\tself.controls.newFolder = new("ButtonControl"):ButtonControl({ "LEFT", self.controls.luminaImportChar, "RIGHT" }, { 8, 0, 90, 24 }, "New Folder", function()""",
        )
        for old_bl, new_bl in [
            ('{ 8, 0, 60, 20 }, "Open"', '{ 8, 0, 60, 24 }, "Open"'),
            ('{ 8, 0, 60, 20 }, "Copy"', '{ 8, 0, 60, 24 }, "Copy"'),
            ('{ 8, 0, 60, 20 }, "Rename"', '{ 8, 0, 60, 24 }, "Rename"'),
            ('{ 8, 0, 60, 20 }, "Delete"', '{ 8, 0, 60, 24 }, "Delete"'),
            ('{ 8, 0, 140, 20 }, buildSortDropList', '{ 8, 0, 140, 24 }, buildSortDropList'),
            ('{ 0, 75, 900, 0 }, self)', '{ 0, 84, 900, 0 }, self)'),
            ('return main.screenH - 80', 'return main.screenH - (main.screenW < 1524 and 140 or 90)'),
            ('\t\telse\n\t\t\treturn 900\n\t\tend', '\t\telse\n\t\t\treturn math.min(900, main.screenW - 24)\n\t\tend'),
            ('{ 0, 25, 640, 20 }, self.filterBuildList', '{ 0, 32, 640, 24 }, self.filterBuildList'),
            ('self.controls.searchText.width = buildListWidth', 'self.controls.searchText.width = function() return math.min(640, main.screenW - 24) end'),
            ('elseif event.key == "n" and IsKeyDown("CTRL") then\n\t\t\t\tmain:SetMode("BUILD", false, "Unnamed build")',
             'elseif event.key == "n" and IsKeyDown("CTRL") then\n\t\t\t\tmain:OpenNewBuildPopup()'),
        ]:
            if old_bl not in build_list:
                raise ValueError("Unexpected upstream BuildList layout: " + old_bl)
            build_list = build_list.replace(old_bl, new_bl, 1)
        api_lua = poe_api(read("Classes/PoEAPI.lua"))
        server_lua = launch_server(read("LaunchServer.lua"))
        viewer = replace(read("Classes/PassiveTreeView.lua"), "\tunseenPathHover = hoverNode", """
    local luminaApplied = false
    if treeClick == "LEFT" and hoverNode and IsKeyDown("ALT") then
        build.luminaPinned = build.luminaPinned ~= hoverNode and hoverNode or nil
        build.luminaNode = hoverNode.id
        treeClick = nil
    end
    if build.luminaApply then
        local node = build.luminaApply
        build.luminaApply = nil
        if spec.nodes[node.id] == node then
            hoverNode, treeClick, luminaApplied = node, "LEFT", true
            self.traceMode, self.tracePath = false, nil
        end
    end
\tunseenPathHover = hoverNode""")
        viewer = replace(viewer,
                         'if node == hoverNode and (not node.unlockConstraint or self:checkUnlockConstraints(build, node)) and (node.type ~= "Socket" or not IsKeyDown("SHIFT")) and not IsKeyDown("CTRL") and not main.popups[1] then',
                         'if not luminaApplied and node == hoverNode and (not node.unlockConstraint or self:checkUnlockConstraints(build, node)) and (node.type ~= "Socket" or not IsKeyDown("SHIFT")) and not IsKeyDown("CTRL") and not main.popups[1] then')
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
            ("64 + bottomDrawerHeight + linesHeight + convertTwoLineHeight", "76 + bottomDrawerHeight + linesHeight + convertTwoLineHeight"),
            ("64 + bottomDrawerHeight + linesHeight or", "76 + bottomDrawerHeight + linesHeight + convertTwoLineHeight or"),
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
        gem_select = replace(gem_select, "\t\t\tcoroutine.yield()\n\t\t\tstart = now",
                             "\t\t\tcoroutine.yield()\n\t\t\tstart = GetTime()")
        gem_select = replace(gem_select, "if enabled and self.dpsBuilder then",
                             "if enabled and self.dropped and self.dpsBuilder then")
        for name, data in [("Build.lua", build), ("BuildList.lua", build_list), ("Launch.lua", launch), ("LaunchServer.lua", server_lua), ("Main.lua", main),
                           ("PassiveTreeView.lua", viewer), ("TreeTab.lua", tree), ("PoEAPI.lua", api_lua),
                           ("GemSelectControl.lua", gem_select), *styled_controls(read)]:
            (target / name).write_text(data, encoding="utf-8", newline="\n")
    for name in ["Lumina.lua", "LuminaControls.lua", "Citadel.jpg", "Stone.jpg", "Planner.jpg"]:
        shutil.copyfile(ROOT / "editor" / name, target / name)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", type=Path)
    stage(parser.parse_args().archive)
