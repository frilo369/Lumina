-- Loaded only by the ignored native-editor smoke test, inside its temporary copy.
local screenSize = GetVirtualScreenSize
function GetVirtualScreenSize()
    local w,h = screenSize()
    return math.max(1280,w), math.max(720,h)
end
local original = launch.OnFrame
local step = 0
local tabs = {"modeSkills","modeItems","modeCalcs","modeNotes","modeConfig","modeImport","modeCompare","modeParty","modeTree"}
function launch:OnFrame()
    original(self)
    if step < 0 then return end
    local ok, err = pcall(function()
        assert(not self.promptMsg, self.promptMsg)
        local build = main.modes.BUILD
        if step <= #tabs+9 then
            assert(main.mode == "BUILD" and build.spec.curClassName == "Ranger","Fixture did not open")
            assert(build.controls.luminaCompare,"Editor skin did not initialize")
        end
        if step < #tabs then
            build.controls[tabs[step+1]]:Click()
        elseif step == #tabs then
            assert(build.viewMode == "TREE","Tree tab did not open")
            local skin = LoadModule("Modules/Lumina")
            for _,width in ipairs({900,1024,1260,1672,1920}) do
                local old = main.screenW
                main.screenW = width
                skin.layout(build)
                local v = skin.viewport(build)
                assert(v.width>0 and v.x+v.width<=width)
                local keys = {"back","save","saveAs","levelScalingButton","characterLevel","classDrop","ascendDrop","buildLoadouts"}
                for _,key in ipairs(tabs) do table.insert(keys,key) end
                for _,key in ipairs(keys) do
                    local control = build.controls[key]
                    local x,y = control:GetPos()
                    local cw,ch = control:GetSize()
                    local name = control:GetProperty("label")
                    assert(x>=0 and x+cw<=width and y+ch<=v.y,key.." out of bounds")
                    if type(name)=="string" then
                        local size = width>=1750 and 22 or 19
                        assert(DrawStringWidth(size,"VAR",name)<=cw-10,key.." label clips at width "..width)
                    end
                end
                if width==1672 then
                    local points = build.controls.pointDisplay
                    local x,y = points:GetPos()
                    local w,h = points:GetSize()
                    skin.selectPointMode(build,x+w*.80,y+h*.75)
                    assert(build.spec.allocMode==2,"Weapon set II point cell could not be selected")
                    skin.selectPointMode(build,x+w*.20,y+h*.25)
                    assert(build.spec.allocMode==0,"Passive point cell could not be selected")
                    local best
                    for id,n in pairs(build.spec.nodes) do
                        if n.type == "Notable" and not n.alloc and not n.ascendancyName and n.path and (not best or #n.path<best) then
                            best,build.luminaNode=#n.path,id
                        end
                    end
                    assert(build.controls.luminaInspector:IsShown(), "Node inspector is hidden on a wide layout")
                    build.controls.luminaCompare:Click()
                    assert(build.luminaComparison and build.luminaComparison.after.Life)
                    assert(type(build.luminaComparison.after.EnergyShield) == "number"
                        and type(build.luminaComparison.after.Armour) == "number"
                        and type(build.luminaComparison.after.FireResist) == "number",
                        "Node comparison missing ES/Armour/Resist outputs")
                    skin.draw(build,v)
                    local chosen = build.spec.nodes[build.luminaNode]
                    build.luminaPinned = chosen
                    build.controls.luminaStats:Click()
                    assert(build.luminaAllStats)
                    build.controls.luminaStats:Click()
                    build.controls.luminaSearch:SetText("Life",true)
                    assert(build.treeTab.viewer.searchStr=="Life")
                    build.controls.luminaSearch:SetText("",true)
                    build.controls.luminaFit:Click()
                    assert(build.treeTab.viewer.zoomLevel == 2)
                    build.controls.luminaIn:Click()
                    build.controls.luminaIn:Click()
                    assert(build.treeTab.viewer.zoomLevel==4)
                    build.controls.luminaApply:Click()
                    assert(build.luminaApply == chosen)
                    build.controls.luminaFind:Click()
                    assert(build.treeTab.jumpToNode)
                    build.treeTab.jumpToNode=false
                end
                main.screenW=old
            end
        elseif step == #tabs+1 then
            assert(build.luminaApply == nil and build.luminaPinned.alloc, "Node allocation failed")
            -- Let the native engine finish recalculating before requesting a refund.
        elseif step == #tabs+2 then
            build.controls.luminaApply:Click()
        elseif step == #tabs+3 then
            assert(not build.luminaPinned.alloc, "Node refund failed")
        elseif step == #tabs+4 then
            build.controls.luminaCompare:Click()
        elseif step == #tabs+5 then
            assert(build.luminaComparison.node == build.luminaPinned)
            assert(build.luminaComparison.revision == build.outputRevision)
            local oldW,oldMode = main.screenW,build.viewMode
            main.screenW,build.viewMode = 900,"CALCS"
            local skin = LoadModule("Modules/Lumina")
            skin.layout(build)
            local view = skin.viewport(build)
            assert(view.x==0 and not build.controls.statBox:IsShown())
            build.calcsTab:Draw(view,{})
            local defenses = 0
            for _,section in ipairs(build.calcsTab.sectionList) do
                if section.enabled then
                    local x = section:GetPos()
                    assert(x+section:GetSize()<=view.width,"Calculation section overflows its pane")
                    if section.group==2 then defenses=defenses+1 end
                end
            end
            assert(defenses>0,"Defense sections missing on compact layout")
            main.screenW,build.viewMode = oldW,oldMode
            main:OpenOptionsPopup()
        elseif step == #tabs+6 then
            assert(main.popups[1],"Options dialog did not open")
            main:ClosePopup()
            build:OpenSaveAsPopup()
        elseif step == #tabs+7 then
            assert(main.popups[1],"Save As dialog did not open")
            main:ClosePopup()
            main:OpenAboutPopup()
        elseif step == #tabs+8 then
            assert(main.popups[1],"About dialog did not open")
            main:ClosePopup()
        elseif step == #tabs+9 then
            build.controls.modeItems:Click()
            local items = build.itemsTab
            local beforeDirty = build.modFlag
            local ring1,ring2 = items.slots["Ring 1"],items.slots["Ring 2"]
            local id1,id2 = ring1.selItemId,ring2.selItemId
            local raw1,raw2 = items.items[id1].raw,items.items[id2].raw
            items.controls.luminaCopyEquipped:Click()
            local popup = main.popups[1]
            assert(popup and popup.controls.slot and popup.controls.copy, "Equipped-base picker did not open")
            local choice
            for index,label in ipairs(popup.controls.slot.list) do
                if label == "Ring 2: Sapphire Ring" then choice = index end
            end
            assert(choice, "Equipped Ring 2 not listed")
            popup.controls.slot.selIndex = choice
            local savedCopy = Copy
            Copy = function() error("Equipped base touched the clipboard") end
            local ok, copyErr = pcall(function() popup.controls.copy:Click() end)
            Copy = savedCopy
            assert(ok, copyErr)
            local sentBase = assert(io.open("../.lumina-equipped-base","rb"))
            local payload = sentBase:read("*a"):match("^%d+\n(.+)$")
            sentBase:close()
            assert(payload == "Lumina PoB2 base: Sapphire Ring", "Export did not contain only the selected slot's base")
            assert(ring1.selItemId==id1 and ring2.selItemId==id2 and build.modFlag==beforeDirty,
                "Copying an equipped base modified the build")
            main:ClosePopup()
            local candidate = new("Item"):Item(table.concat({
                "Item Class: Rings", "Rarity: Rare", "Lumina QA Candidate", "Ruby Ring", "--------",
                "Item Level: 22", "--------", "+100 to maximum Life"
            }, "\n"))
            assert(candidate.baseName=="Ruby Ring","PoB2 did not recognize the copied candidate")
            assert(items:IsItemValidForSlot(candidate,"Ring 1") and items:IsItemValidForSlot(candidate,"Ring 2"))
            local copiedExact = table.concat({
                "Item Class: Rings", "Rarity: Rare", "Lumina QA Candidate", "Ruby Ring", "--------",
                "Item Level: 65", "--------", "+100 to maximum Life", "Adds 10 to 20 Lightning Damage to Attacks",
            }, "\n")
            local zeroQualRaw = table.concat({
                "Item Class: Body Armours", "Rarity: Rare", "Plain Coat", "Rusted Cuirass", "--------",
                "Item Level: 65", "--------", "+50 to maximum Life",
            }, "\n")
            local mailbox = "../.lumina-price-preview"
            local function stagePreview(stamp, payload)
                local handle = assert(io.open(mailbox, "wb"))
                handle:write(tostring(stamp), " 123-456\n", payload or copiedExact)
                handle:close()
            end
            stagePreview(os.time(), zeroQualRaw)
            items.luminaNextPricePreview = nil
            items:ConsumeLuminaPricePreview()
            assert(items.displayItem and (items.displayItem.quality or 0) == 0,
                "Price preview unexpectedly normalized 0% quality item")
            items:SetDisplayItem()
            stagePreview(os.time() - 180)
            items.luminaNextPricePreview = nil
            items:ConsumeLuminaPricePreview()
            assert(not items.displayItem, "Expired preview was accepted")
            stagePreview(os.time())
            items:SetDisplayItem(candidate)
            items:ConsumeLuminaPricePreview()
            assert(items.displayItem == candidate, "Existing preview was overwritten")
            items:SetDisplayItem()
            items.luminaNextPricePreview = nil
            items:ConsumeLuminaPricePreview()
            assert(not io.open(mailbox,"rb"), "Preview was not consumed")
            candidate = items.displayItem
            assert(candidate and items.controls.luminaCopySwap:IsShown(), "Pasted item did not enable swap export")
            local clipboard, copyFn = nil, Copy
            Copy = function() error("Swap handoff touched the clipboard") end
            local swapOk, swapErr = pcall(function() items.controls.luminaCopySwap:Click() end)
            Copy = copyFn
            assert(swapOk, swapErr)
            local returned = assert(io.open("../.lumina-swap-result","rb"))
            clipboard = returned:read("*a"):match("^%d+ 123%-456\n(.+)$")
            returned:close()
            assert(clipboard and clipboard:match("^Lumina PoB2 swap v4\n"), "Swap did not export")
            local buildHex, setHex = clipboard:match("^[^\n]+\n[^\n]+\n(%x+)\t(%x+)\n")
            local function decodeHex(value) return (value:gsub("..", function(pair) return string.char(tonumber(pair, 16)) end)) end
            assert(decodeHex(assert(buildHex)) == build.buildName, "Snapshot did not name its source build")
            assert(decodeHex(assert(setHex)) == (items.activeItemSet.title or "Default"), "Snapshot did not name its item set")
            assert(clipboard:find("Ring 1\t", 1, true) and clipboard:find("Ring 2\t", 1, true),
                "Swap export did not contain both compatible rings")
            assert(not main.popups[1], "Direct return left a modal open")
            local calc,baseline = build.calcsTab:GetMiscCalculator()
            local first = calc({repSlotName="Ring 1",repItem=candidate}).Life
            local secondOutput = calc({repSlotName="Ring 2",repItem=candidate})
            local second = secondOutput.Life
            local swapRow = clipboard:match("\n(Ring 2\t[^\n]+)")
            local exportedDps = swapRow and tonumber(swapRow:match("\t(%d+)$"))
            assert(baseline.FullDPS and baseline.FullDPS > 0 and secondOutput.FullDPS > baseline.FullDPS,
                "Lightning Arrow did not benefit from added attack damage")
            assert(exportedDps == math.floor(secondOutput.FullDPS * 10 + 0.5), "Wrong native Full DPS snapshot")
            local fire,cap,over = clipboard:match("Ring 2\t%d+\t%d+\t(-?%d+)\t(-?%d+)\t(%d+)")
            assert(tonumber(fire) == math.floor(secondOutput.FireResist + 0.5)
                and tonumber(cap) == math.floor(secondOutput.FireResist + secondOutput.MissingFireResist + 0.5)
                and tonumber(over) == math.floor(secondOutput.FireResistOverCap + 0.5), "Wrong native fire resistance snapshot")
            assert(tonumber(clipboard:match("Ring 1\t(%d+)")) == math.floor(first + 0.5)
                and tonumber(clipboard:match("Ring 2\t(%d+)")) == math.floor(second + 0.5),
                "Snapshot results do not match the native replacement calculator")

            assert(type(baseline.Life)=="number" and first>baseline.Life and second>first,
                "Real PoB2 did not account for the different equipped Life in each ring slot")
            items:SetDisplayItem()
            assert(items.displayItem==nil and ring1.selItemId==id1 and ring2.selItemId==id2,
                "Preview or cancel changed the equipped rings")
            assert(items.items[id1].raw==raw1 and items.items[id2].raw==raw2 and build.modFlag==beforeDirty,
                "Preview changed saved item data or marked the build dirty")
            local again = build.calcsTab:GetMiscCalculator()
            assert(again({}).Life==baseline.Life,"Preview changed the original calculator output")
            -- Close the fixture build cleanly before testing the New Build -> Character Import flow.
            build:CloseBuild()
        elseif step == #tabs+10 then
            assert(main.mode == "LIST", "Did not enter build list mode")
            local listMode = main.modes.LIST
            assert(listMode.controls.luminaImportChar and listMode.controls.luminaImportChar.luminaPrimary,
                "Build list is missing primary Import Character button")
            listMode.controls.new:Click()
        elseif step == #tabs+11 then
            local popup = main.popups[1]
            assert(popup and popup.title == "Create New Build", "Create New Build popup did not open")
            assert(popup.selControl == nil, "Create New Build popup should not set defaultControl")
            assert(popup.controls.importChar and popup.controls.importChar.luminaPrimary,
                "Create New Build popup missing primary character import button")
            assert(popup.controls.blank and popup.controls.importCode,
                "Create New Build popup missing blank/code options")
            popup.controls.importChar:Click()
        elseif step == #tabs+12 then
            local newBuild = main.modes.BUILD
            assert(main.mode == "BUILD" and newBuild.viewMode == "IMPORT", "Import Character did not open Import tab")
            assert(newBuild.buildName == "Unnamed build", "New character import did not start an unnamed build")
            local imp = newBuild.importTab
            assert(imp.controls.charImportAll and imp.controls.charImportAll.luminaPrimary,
                "Import tab missing primary full character import button")
            assert(imp.controls.authenticateButton and imp.controls.authenticateButton.luminaPrimary,
                "Import tab missing primary Authorize button")
            imp.charImportMode = "SELECTCHAR"
            local mockChar = {
                name = "LuminaHero",
                class = "Ranger",
                level = 35,
                league = "Standard",
                passives = {
                    hashes = {},
                    specialisations = { set1 = {} },
                    skill_overrides = {},
                    quest_stats = { "+30 to Spirit" },
                    jewel_data = {},
                    mastery_effects = {},
                },
                jewels = {},
                equipment = {
                    {
                        inventoryId = "Ring",
                        frameType = 2,
                        name = "Storm Coil",
                        typeLine = "Ruby Ring",
                        id = "qa-ring-1",
                        ilvl = 35,
                        implicitMods = { "+20% to Fire Resistance" },
                        explicitMods = { "+55 to maximum Life" },
                    },
                },
                skills = {
                    {
                        typeLine = "Lightning Arrow",
                        properties = {
                            { name = "Level", values = { { "10" } } },
                            { name = "Quality", values = { { "+10%" } } },
                        },
                        socketedItems = {},
                    },
                },
            }
            imp:ImportFullCharacter(mockChar)
            assert(newBuild.buildName == "LuminaHero", "Full character import did not auto-name new build")
            assert(newBuild.characterLevel == 35, "Full character import did not set level")
            assert(newBuild.controls.levelScalingButton.label == "Manual", "Full character import did not switch level mode to Manual")
            assert(newBuild.spec.curClassName == "Ranger", "Full character import did not set class")
            assert(imp.lastImportedSummary and imp.lastImportedSummary:find("LuminaHero", 1, true) and imp.lastImportedSummary:find("Level 35", 1, true),
                "Full character import summary missing expected details")
            assert(imp.controls.charPostTree:IsShown() and imp.controls.charPostSave:IsShown(),
                "Post-import quick actions are not shown")
            assert(#newBuild.skillsTab.socketGroupList > 0, "Full character import did not import skills")
            assert(imp.charImportStatus:find("Full character imported", 1, true), "Full character import status missing success message")
            -- Exercise NotesTab styled controls (25px height, Title Case labels).
            local notes = newBuild.notesTab
            assert(notes.controls.normal.height == 25, "NotesTab color buttons were not resized to 25px")
            assert(notes.controls.normal.label:find("Normal", 1, true), "NotesTab Normal button is not Title Case")
            assert(notes.controls.default.label:find("Default", 1, true), "NotesTab Default button is not Title Case")
            -- Exercise the Import tab scrollbar draw and wheel scroll path and command mailbox IPC.
            imp:Draw({ x = 0, y = 0, width = 900, height = 560 }, { { type = "KeyUp", key = "WHEELDOWN" } })
            local cmdPath = "../.lumina-editor-command"
            local cmdFile = assert(io.open(cmdPath, "wb"))
            cmdFile:write(tostring(os.time()), " import-character")
            cmdFile:close()
            main.luminaNextCmdCheck = 0
            main:ConsumeLuminaEditorCommand()
            assert(not io.open(cmdPath, "rb"), "Editor command mailbox was not consumed")
            -- Round 2 regressions: CalcsTab pattern chars, NotesTab Show codes modFlag, 18x18 weapon set buttons, ConfigTab narrow width, ItemsTab slotAnchor shift.
            newBuild.calcsTab.controls.search:SetText("(Life)[100%]", false)
            assert(newBuild.calcsTab:SearchMatch("Total (Life)[100%] value"), "CalcsTab SearchMatch failed on pattern characters")
            newBuild.calcsTab.controls.search:SetText("", false)
            notes.controls.edit:SetText("^xF0C987Note")
            notes.lastContent = notes.controls.edit.buf
            notes:SetShowColorCodes(true)
            notes:Draw({ x = 0, y = 0, width = 900, height = 560 }, {})
            assert(not notes.modFlag, "NotesTab Show codes falsely set modFlag")
            notes:SetShowColorCodes(false)
            newBuild.configTab:Draw({ x = 0, y = 0, width = 500, height = 560 }, {})
            assert(newBuild.configTab.controls.search.width < 360, "ConfigTab search bar did not narrow on <596px viewport")
            local itemsTab = newBuild.itemsTab
            local baseSlotY = type(itemsTab.slotAnchor.y) == "function" and itemsTab.slotAnchor.y() or itemsTab.slotAnchor.y
            local prevDisp, prevSwap, prevRaw = itemsTab.displayItem, itemsTab.luminaSwapItem, itemsTab.luminaSwapRaw
            local dummy = { raw = "Item Class: Rings\nRarity: Rare\nDummy\nRuby Ring" }
            itemsTab.displayItem, itemsTab.luminaSwapItem, itemsTab.luminaSwapRaw = dummy, dummy, dummy.raw
            local shiftedSlotY = type(itemsTab.slotAnchor.y) == "function" and itemsTab.slotAnchor.y() or itemsTab.slotAnchor.y
            itemsTab.displayItem, itemsTab.luminaSwapItem, itemsTab.luminaSwapRaw = prevDisp, prevSwap, prevRaw
            assert(shiftedSlotY > baseSlotY, "ItemsTab slotAnchor did not shift down when luminaCopySwap is shown")
        else
            local f=assert(io.open("lumina-smoke.txt","w"))
            f:write("PASS"); f:close()
            step=-1
            return
        end
        step=step+1
    end)
    if not ok then
        local f=assert(io.open("lumina-smoke.txt","w"))
        f:write(tostring(err)); f:close()
        step=-1
    end
end
