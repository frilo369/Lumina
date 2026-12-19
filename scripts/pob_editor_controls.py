
"""Apply Lumina's typography and colors to the pinned editor's shared controls."""

THEME_IMPORT = 'local ui = LoadModule("Modules/LuminaControls")\n\n'


def section(source, start, end, edits):
    first = source.index(start)
    last = source.index(end, first + len(start))
    block = source[first:last]
    for old, new in edits:
        if old not in block:
            raise ValueError("Unexpected upstream control: " + old)
        block = block.replace(old, new)
    return source[:first] + block + source[last:]


def replace_between(source, start, end, content):
    first = source.index(start)
    last = source.index(end, first + len(start))
    return source[:first] + content + source[last:]


def buttons(source):
    source = replace_between(source, '\tif not enabled then', '\tif self.image then', '''
    local primary = enabled and self.luminaPrimary
    local edge = enabled and (primary or locked or mOver) and ui.focus or ui.edge
    local surface = not enabled and ui.disabled
        or locked and ui.selected
        or primary and (mOver and {.30, .23, .13} or ui.selected)
        or mOver and ui.hover
        or ui.panel
    if self.clicked and mOver then surface = primary and {.34, .26, .15} or ui.selected end
    ui.frame(x,y,width,height,surface,edge)
''')
    return section(source, '\tlocal label = self:GetProperty("label")', '\tif mOver then', [(
        'local label = self:GetProperty("label")',
        'local label = tostring(self:GetProperty("label") or "")'
    ), (
        'DrawString(x + width / 2, y + 2 - overSize, "CENTER_X", height - 4 + overSize * 2, "VAR", label)',
        '''local pad = width <= 24 and 2 or 8
        local size = self.luminaFontSize or math.max(9, height - 3 + overSize * 2)
        local smallest = math.min(size, math.max(width <= 24 and 9 or 12, size - 4))
        while size>smallest and DrawStringWidth(size,"VAR",label)>width-pad do size=size-1 end
        SetDrawColor(unpack(enabled and ui.text or ui.muted))
        DrawString(x + width/2, y + (height-size)/2, "CENTER_X", size, "VAR", ui.fit(label,size,math.max(0, width-pad)))'''
    )])


def dropdowns(source):
    return section(source, 'function DropDownClass:Draw(', 'function DropDownClass:OnKey', [
        ('SetDrawColor(0.5, 0.5, 0.5)', 'SetDrawColor(unpack(ui.edge))'),
        ('SetDrawColor(0.33, 0.33, 0.33)', 'SetDrawColor(unpack(ui.hover))'),
        ('SetDrawColor(0, 0, 0)', 'SetDrawColor(unpack(ui.field))'),
        ('SetDrawColor(0.66, 0.66, 0.66)', 'SetDrawColor(unpack(ui.muted))'),
        ('SetViewport(x + 2, y + 2, width - height, lineHeight)',
         'SetViewport(x + 5, y + 2, width - height - 3, lineHeight)'),
        ('DrawString(0, 0, "LEFT", lineHeight, "VAR", selLabel or "")',
         '''local size = math.min(22,lineHeight)
    local detailReserve = selDetail ~= nil and (DrawStringWidth(lineHeight, "VAR", selDetail) + 12) or 0
    local room = math.max(0, width - height - 5 - detailReserve)
    selLabel = tostring(selLabel or "")
    if #StripEscapes(selLabel)<=12 then
        while size>16 and DrawStringWidth(size,"VAR",selLabel)>room do size=size-1 end
    end
    DrawString(0,(lineHeight-size)/2,"LEFT",size,"VAR",ui.fit(selLabel,size,room))'''),
        ('DrawString(width - dx - 22, 0, "LEFT", lineHeight, "VAR", selDetail)',
         '''local dSize = math.min(22, lineHeight)
		local detailDx = DrawStringWidth(dSize, "VAR", selDetail)
		DrawString(width - height - detailDx - 8, (lineHeight - dSize) / 2, "LEFT", dSize, "VAR", selDetail)'''),
        ('DrawString(0, y, "LEFT", lineHeight, "VAR", label)',
         '''local rowW = (scrollBar.enabled and width - 22 or width - 4) - 6 - (detail ~= nil and (DrawStringWidth(lineHeight, "VAR", detail) + 10) or 0)
				DrawString(2, y, "LEFT", lineHeight, "VAR", ui.fit(tostring(label or ""), lineHeight, math.max(0, rowW)))'''),
        ('self:DrawSearchHighlights(label, searchInfo, 0, y, width - 4, lineHeight)',
         'self:DrawSearchHighlights(label, searchInfo, 2, y, width - 4, lineHeight)'),
    ])


def edit_fields(source):
    return section(source, 'function EditClass:Draw(', '\nfunction EditClass:', [
        ('SetDrawColor(0.5, 0.5, 0.5)', 'SetDrawColor(unpack(ui.edge))'),
        ('SetDrawColor(0, 0, 0)', 'SetDrawColor(unpack(ui.field))'),
        ('SetDrawColor(0.15, 0.15, 0.15)', 'SetDrawColor(unpack(ui.hover))'),
        ('SetDrawColor(self.disableCol)', 'SetDrawColor(unpack(ui.muted))'),
        ('SetDrawColor(self.inactiveCol)',
         'if not enabled then SetDrawColor(unpack(ui.muted)) elseif self.inactiveCol and self.inactiveCol ~= "^8" then SetDrawColor(self.inactiveCol) else SetDrawColor(unpack(ui.text)) end'),
    ])


def checkboxes(source):
    return section(source, 'function CheckBoxClass:Draw(', '\nfunction CheckBoxClass:', [
        ('SetDrawColor(0.5, 0.5, 0.5)', 'SetDrawColor(unpack(ui.edge))'),
        ('SetDrawColor(0, 0, 0)', 'SetDrawColor(unpack(ui.field))'),
    ])


def lists(source):
    return section(source, 'function ListClass:Draw(', '\nfunction ListClass:', [
        ('SetDrawColor(0.5, 0.5, 0.5)', 'SetDrawColor(unpack(ui.edge))'),
        ('SetDrawColor(0.15, 0.15, 0.15)', 'SetDrawColor(unpack(ui.panel))'),
        ('SetDrawColor(0.33, 0.33, 0.33)', 'SetDrawColor(unpack(ui.hover))'),
        ('SetDrawColor(0.05, 0.05, 0.05)', 'SetDrawColor(.10,.116,.132)'),
        ('SetDrawColor(0, 0, 0)', 'SetDrawColor(unpack(ui.field))'),
        ('DrawString(colOffset + colWidth/2, 4, "CENTER_X", 12, "VAR", label)',
         'DrawString(colOffset+colWidth/2, 3, "CENTER_X", 14, "VAR BOLD", ui.fit(label,14,colWidth-8,"VAR BOLD"))'),
        ('DrawString(2, 2, "LEFT", 14, self.font, self.defaultText)',
         '''local y0 = self.colLabels and 24 or 4
		for line in (tostring(self.defaultText) .. "\\n"):gmatch("([^\\n]*)\\n") do
			DrawString(6, y0, "LEFT", 15, self.font, ui.fit(line, 15, math.max(0, width - 12), self.font))
			y0 = y0 + 19
		end'''),
    ])


def panels(source):
    first = source.index('\tSetDrawLayer(nil, -10)')
    return source[:first] + '''
    SetDrawLayer(nil,-10)
    ui.frame(x,y,width,height)
    SetDrawLayer(nil,0)
    local size = 15
    local reserve = width <= 400 and 42 or 30
    local label = ui.fit(self:GetProperty("label"),size,math.max(0, width-reserve),"VAR BOLD")
    local labelWidth = DrawStringWidth(size,"VAR BOLD",label)
    ui.frame(x+8,y-8,labelWidth+16,18,ui.panel)
    SetDrawColor(unpack(ui.focus))
    DrawString(x+16,y-7,"LEFT",size,"VAR BOLD",label)
end
'''


def dialogs(source):
    return replace_between(source, '\t-- Draw dialog background', '\tif self.scrollBarFunc then', '''
    ui.frame(x,y,width,height,ui.panel,ui.focus)
    local size = 20
    local title = ui.fit(self:GetProperty("title"),size,width-36,"VAR BOLD")
    local titleWidth = DrawStringWidth(size,"VAR BOLD",title)+28
    local titleTop = math.max(0,y-17)
    ui.frame(x+(width-titleWidth)/2,titleTop,titleWidth,27,ui.selected,ui.edge)
    SetDrawColor(unpack(ui.text))
    DrawString(x+width/2,titleTop+3,"CENTER_X",size,"VAR BOLD",title)
''')


def tooltips(source):
    return section(source, 'function TooltipClass:AddLine(', '\nfunction TooltipClass:SetRecipe', [
        ('\tif text then', '\tif text then\n\t\tsize = math.max(size,16)'),
    ]).replace('SetDrawColor(0, 0, 0, .85)', 'SetDrawColor(.052,.065,.078,.96)')



def notes(source):
    start = source.index("\tlocal notesDesc")
    end = source.index("\tself.controls.normal", start)
    source = source[:start] + '''
    self.controls.notesDesc = new("LabelControl"):LabelControl({"TOPLEFT",self,"TOPLEFT"}, {10, 8, 0, 20}, "^xF0C987Build notes")
    self.controls.notesHint = new("LabelControl"):LabelControl({"TOPLEFT",self,"TOPLEFT"}, {10, 34, 0, 17},
        "^xC2C0B8Use the color buttons below. Ctrl + mouse wheel changes text size.")
''' + source[end:]
    a = source.index("\tself.controls.normal")
    b = source.index("\tself:SelectControl",a)
    controls = source[a:b]
    for old_note, new_note, expected in [
        ("{ 0, 48, 100, 18 }", "{ 0, 47, 113, 25 }", 1),
        ("{ 120, 0, 100, 18 }", "{ 120, 0, 113, 25 }", 9),
        ("{ 0, 18, 100, 18 }", "{ 0, 31, 113, 25 }", 2),
        ("{ 0, 48, 0, 0 }", "{ 0, 65, 0, 0 }", 1),
        ("nil, nil, 16, true)", "nil, nil, 19, true)", 1),
        ("self.height - 128", "self.height - 156", 1),
        ("{ -10, 70, 160, 20 }", "{ -10, 55, 163, 25 }", 1),
    ]:
        if controls.count(old_note) != expected:
            raise ValueError(f"Unexpected NotesTab layout ({controls.count(old_note)} != {expected}): " + old_note)
        controls = controls.replace(old_note, new_note)
    for name in ("normal", "magic", "rare", "unique", "fire", "cold", "lightning",
                 "chaos", "strength", "dexterity", "intelligence"):
        old_lbl = '.. "' + name.upper() + '"'
        if controls.count(old_lbl) != 1:
            raise ValueError("Unexpected NotesTab color label: " + old_lbl)
        controls = controls.replace(old_lbl, '.. "' + name.title() + '"', 1)
    if controls.count('"^7DEFAULT"') != 1:
        raise ValueError("Unexpected NotesTab default color label")
    controls = controls.replace('"^7DEFAULT"', '"^7Default"', 1)
    controls += '''    for _, name in ipairs({"normal","magic","rare","unique","fire","cold","lightning",
        "chaos","strength","dexterity","intelligence","default","toggleColorCodes"}) do
        self.controls[name].luminaFontSize = 18
    end
    self.controls.toggleColorCodes.tooltipText = "Use a caret followed by x and six hex digits for a custom color. Ctrl + 0 resets the note size."\n'''
    source = source[:a] + controls + source[b:]
    for old_cc, new_cc in [('"Show Color Codes"', '"Show codes"'), ('"Hide Color Codes"', '"Hide codes"')]:
        if old_cc not in source:
            raise ValueError("Unexpected NotesTab toggle label: " + old_cc)
        source = source.replace(old_cc, new_cc)
    return section(source,"function NotesTabClass:Draw(","\n\tself:ProcessControlsInput", [
        ('''\t\t\tif event.key == "z" and IsKeyDown("CTRL") then
\t\t\t\tself.controls.edit:Undo()
\t\t\telseif event.key == "y" and IsKeyDown("CTRL") then
\t\t\t\tself.controls.edit:Redo()
\t\t\tend''',
         '''\t\t\tif self.selControl ~= self.controls.edit then
\t\t\t\tif event.key == "z" and IsKeyDown("CTRL") then
\t\t\t\t\tself.controls.edit:Undo()
\t\t\t\telseif event.key == "y" and IsKeyDown("CTRL") then
\t\t\t\t\tself.controls.edit:Redo()
\t\t\t\tend
\t\t\tend'''),
        ('self.height = viewPort.height', '''self.height = viewPort.height
    local narrow = self.width < 685
    self.controls.toggleColorCodes.x = narrow and -10 or -12
    self.controls.toggleColorCodes.y = narrow and 149 or 55
    self.controls.notesHint.shown = self.width>=DrawStringWidth(17,"VAR",self.controls.notesHint.label)+20
    self.controls.edit.y = narrow and 103 or 65
    self.controls.edit.height = function()
        return math.max(60,self.height - (narrow and 192 or 154))
    end'''),
    ]).replace(
        'self.modFlag = (self.lastContent ~= self.controls.edit.buf)',
        'local rawBuf = self.showColorCodes and self.controls.edit.buf:gsub("%^_x(%x%x%x%x%x%x)","^x%1"):gsub("%^_(%d)","^%1") or self.controls.edit.buf\n\tself.modFlag = (self.lastContent ~= rawBuf)',
        1,
    )


def calculations(source):
    source = section(source, "function CalcsTabClass:SearchMatch(", "\nfunction CalcsTabClass:", [
        ("txt:lower():find(searchStr)", "txt:lower():find(searchStr, 1, true)"),
    ])
    return section(source, "function CalcsTabClass:Draw(", "\nfunction CalcsTabClass:", [
        ("(main.portraitMode and section.group == 2 or section.group == 3)",
         "(maxCol < 4 and section.group == 2 or section.group == 3)"),
        ("local baseX = viewPort.x + 4", "local baseX = viewPort.x + 8"),
    ])


def calculation_sections(source):
    source = section(source, "function CalcSectionClass:Draw(", "\nfunction CalcSectionClass:", [
        ("SetDrawColor(0.10, 0.10, 0.10)", "SetDrawColor(unpack(ui.panel))"),
    ])
    start = source.index("function CalcSectionClass:DrawContent(")
    section_body = source[start:]
    for old, new in [
        ('SetDrawColor(rowData.bgCol or "^0")', 'SetDrawColor(rowData.bgCol or "^x0D1114")'),
        ('"RIGHT_X", 16, "VAR", textColor..rowData.label.."^7:"',
         '"RIGHT_X", 16, "VAR", ui.fit(textColor..ui.calcCaption(rowData.label).."^7:",16,125)'),
        ('"RIGHT_X", 16, "VAR", "^7"..rowData.label.."^7:"',
         '"RIGHT_X", 16, "VAR", ui.fit("^7"..ui.calcCaption(rowData.label).."^7:",16,125)'),
        ('local textSize = rowData.textSize or 14', 'local textSize = math.max(rowData.textSize or 16,14)'),
    ]:
        if old not in section_body:
            raise ValueError("Unexpected upstream calculation section: " + old)
        section_body = section_body.replace(old, new)
    return source[:start] + section_body


def comparison(source):
    source = section(source, 'function CompareTabClass:ReimportPrimary(', '\nend', [
        ('\t-- Trigger both async imports (passive tree + items/skills)\n\timportTab:DownloadPassiveTree()\n\timportTab:DownloadItems()',
         '\t-- Single request imports passive tree, jewels, items, skills, and quests atomically.\n\timportTab:DownloadFullCharacter()'),
    ])
    return section(source, 'if not compareEntry then\n\t\t-- No comparison build loaded', '\n\telse', [
        ('DrawString(0, 40, "CENTER"', 'DrawString(contentVP.width/2, 40, "CENTER_X"'),
        ('DrawString(0, 70, "CENTER"', 'DrawString(contentVP.width/2, 70, "CENTER_X"'),
        ('"^7Click " .. colorCodes.POSITIVE .. "Import..." .. "^7 above to import a build to compare against."',
         '"^7Import a build to start comparing."'),
    ])


def skills(source):
    source = source.replace("self.controls.groupLabel:SetText(socketGroup.label)",
                            'self.controls.groupLabel:SetText(socketGroup.label or "")').replace(
        '"^7Gem name:"', '"^7Gem name (Ctrl+F / type to search):"')
    # SetText resets the caret and undo buffer. Don't clear a live search or
    # reinitialize an unchanged empty row on each draw.
    for field, value in [("nameSpec", '""'), ("level", '""'), ("quality", '""'), ("count", '"1"')]:
        original = f"\t\t\tslot.{field}:SetText({1 if field == 'count' else value})"
        updated = (f'\t\t\tif not slot.{field}.hasFocus and slot.{field}.buf ~= {value} then\n'
                   f'\t\t\t\tslot.{field}:SetText({value})\n\t\t\tend')
        if source.count(original) != 1:
            raise ValueError("Unexpected Skills blank slot: " + field)
        source = source.replace(original, updated)

    old = "\tself:ProcessControlsInput(inputEvents, viewPort)"
    new = """    -- Focus an existing editor or the next empty slot without selecting a gem.
    for _, event in ipairs(inputEvents) do
        if event.type == "KeyDown" and event.key == "f" and IsKeyDown("CTRL") and self.displayGroup then
            local candidate
            local count = #self.displayGroup.gemList
            for i = count + 1, 1, -1 do
                local slot = self.gemSlots[i] and self.gemSlots[i].nameSpec
                if slot and slot:IsShown() and slot:IsEnabled() then
                    candidate = candidate or slot
                    if slot == self.selControl then candidate = slot; break end
                end
            end
            if candidate then
                self:SelectControl(candidate)
                candidate:SelectAll()
                event.type = "Handled"
            end
        end
    end
\tself:ProcessControlsInput(inputEvents, viewPort)"""
    if source.count(old) != 1:
        raise ValueError("Unexpected Skills input entry")
    source = source.replace(old, new)

    # SetList measures every label for dropdown width. Keep the current list
    # until the visible titles or their order actually change.
    old = """\tlocal newSetList = { }
\tfor index, skillSetId in ipairs(self.skillSetOrderList) do
\t\tlocal skillSet = self.skillSets[skillSetId]
\t\tt_insert(newSetList, skillSet.title or "Default")
\t\tif skillSetId == self.activeSkillSetId then
\t\t\tself.controls.setSelect.selIndex = index
\t\tend
\tend
\tself.controls.setSelect:SetList(newSetList)"""
    new = """    local selector = self.controls.setSelect
    local order = self.skillSetOrderList
    local changed = #selector.list ~= #order
    for index, skillSetId in ipairs(order) do
        local title = self.skillSets[skillSetId].title or "Default"
        changed = changed or selector.list[index] ~= title
        if skillSetId == self.activeSkillSetId then selector.selIndex = index end
    end
    if changed then
        local names = {}
        for index, skillSetId in ipairs(order) do names[index] = self.skillSets[skillSetId].title or "Default" end
        selector:SetList(names)
    end"""
    if source.count(old) != 1:
        raise ValueError("Unexpected Skills set selector")
    old_scroll = "local maxX = self.controls.gemCountHeader:GetPos() + self.controls.gemCountHeader:GetSize() + 25"
    new_scroll = "local maxX = self.controls.gemCountHeader:GetPos() + self.controls.gemCountHeader:GetSize() + 183"
    if source.count(old_scroll) != 1:
        raise ValueError("Unexpected Skills scrollBarH content width")
    source = source.replace(old_scroll, new_scroll, 1)
    return source.replace(old, new)


def items(source):
    source = source.replace('"Create custom..."', '"Custom item..."')
    old = """{ selectorsXOffset, 32, 310, 20 }, "Trade for these items" """
    old = old.rstrip()
    if source.count(old) != 1:
        raise ValueError("Unexpected item toolbar")
    source = source.replace(old, '{ selectorsXOffset, 32, 152, 20 }, "Trade for these items"')
    anchor = "\n\t-- Runes that fit Martial Artist slots"
    added = """
    self.controls.luminaCopyEquipped = new("ButtonControl"):ButtonControl(
        { "LEFT", self.controls.priceDisplayItem, "RIGHT" }, { 6, 0, 152, 20 }, "Send equipped base...", function()
            self:OpenLuminaEquippedCopyPopup()
        end)
    self.controls.luminaCopyEquipped.tooltipText = "Send an equipped base to Lumina Price Check without copying item rolls."
    self.controls.luminaCopySwap = new("ButtonControl"):ButtonControl(
        { "TOPLEFT", self, "TOPLEFT" }, { selectorsXOffset, 54, 310, 20 }, "Send swap results to Price Check", function()
            self:CopyLuminaSwapResults()
        end)
    self.controls.luminaCopySwap.shown = function() return self.luminaSwapItem and self.displayItem == self.luminaSwapItem and self.displayItem.raw == self.luminaSwapRaw end
    self.controls.luminaCopySwap.tooltipText = "Compare this pasted item without equipping it. Copies Life, Energy Shield, resistances, and PoB2 Full DPS."

"""
    if source.count(anchor) != 1:
        raise ValueError("Unexpected item slot setup")
    source = source.replace(anchor, added + anchor)
    slot_anchor = '\tself.slotAnchor = new("Control"):Control({ "TOPLEFT", self, "TOPLEFT" }, { selectorsXOffset, 76, 310, 0 })'
    if source.count(slot_anchor) != 1:
        raise ValueError("Unexpected item slotAnchor")
    source = source.replace(
        slot_anchor,
        slot_anchor + '\n\tself.slotAnchor.y = function() return self.controls.luminaCopySwap:IsShown() and 100 or 76 end',
        1,
    )
    old_set_item_set = "function ItemsTabClass:SetActiveItemSet(itemSetId, deferSync)\n"
    if source.count(old_set_item_set) != 1:
        raise ValueError("Unexpected ItemsTab SetActiveItemSet")
    source = source.replace(
        old_set_item_set,
        old_set_item_set + '\tif self.controls.luminaCopySwap then self.controls.luminaCopySwap.label = "Send swap results to Price Check" end\n',
        1,
    )
    capture = "\t\tself:SetDisplayItem(newItem)\n\tend\nend\n\nfunction ItemsTabClass:SelectDisplayItemVariant"
    if source.count(capture) != 1:
        raise ValueError("Unexpected pasted item preview")
    source = source.replace(capture, r"""        self:SetDisplayItem(newItem)
        if #itemRaw <= 16384 and itemRaw:match("^%s*Item Class:") then
            self.luminaSwapItem, self.luminaSwapSource, self.luminaSwapRaw = newItem, itemRaw, newItem.raw
            self.controls.luminaCopySwap.label = "Send swap results to Price Check"
        end
    end
end

function ItemsTabClass:SelectDisplayItemVariant""")
    return source + r"""
-- Read only the fixed local handoff file. Never paste, equip, save, or overwrite an open preview.
function ItemsTabClass:ConsumeLuminaPricePreview()
    if self.displayItem or main.popups[1] then return end
    local now = GetTime()
    if self.luminaNextPricePreview and self.luminaNextPricePreview > now then return end
    self.luminaNextPricePreview = now + 750
    local path = "../.lumina-price-preview"
    local handle = io.open(path, "rb")
    if not handle then return end
    local payload = handle:read(16500)
    handle:close()
    if not os.remove(path) then return end
    local stamp, ticket, raw = (payload or ""):match("^(%d+) ([%d%-]+)\n(.+)$")
    stamp = tonumber(stamp)
    local seconds = os.time()
    if not stamp or seconds < stamp or seconds - stamp > 120 or #raw > 16384
        or not raw:match("^Item Class: [^\r\n]+\r?\nRarity: ") then return end
    local ok = pcall(function() self:CreateDisplayItemFromRaw(raw, false) end)
    if ok and self.displayItem then
        self.luminaSwapTicket, self.luminaTicketItem = ticket, self.displayItem
        self.controls.luminaCopySwap.label = "Send swap results to Price Check"
        self.build.viewMode = "ITEMS"
    end
end

local function publishLuminaResult(path, payload, ticket)
    local staged = path .. ".tmp"
    local file = io.open(staged, "wb")
    if not file then return false end
    local written = file:write(tostring(os.time()), ticket and (" " .. ticket) or "", "\n", payload)
    local closed = file:close()
    if written and closed then
        os.remove(path)
        if os.rename(staged, path) then return true end
    end
    os.remove(staged)
    return false
end

function ItemsTabClass:CopyLuminaSwapResults()
    local source, item = self.luminaSwapSource, self.displayItem
    if not source or not item or item ~= self.luminaSwapItem or item.raw ~= self.luminaSwapRaw then
        main:OpenMessagePopup("Swap results", "Paste the original game item again before comparing.")
        return
    end
    local function stat(value)
        if type(value) ~= "number" or value ~= value or value > 1e9 then return nil end
        if value < 0 and value > -1e-6 then value = 0 end
        if value < 0 then return nil end
        return tostring(math.floor(value + 0.5))
    end
    local function fields(output, includeDps)
        local life, es = stat(output.Life), stat(output.EnergyShield)
        if not life or not es then return nil end
        local values = {life, es}
        for _, kind in ipairs({"Fire", "Cold", "Lightning", "Chaos"}) do
            if kind == "Chaos" and output.ChaosInoculation then
                values[#values+1] = "100"
                values[#values+1] = "100"
                values[#values+1] = "0"
            else
                local effective, missing, spare = output[kind.."Resist"], output["Missing"..kind.."Resist"], output[kind.."ResistOverCap"]
                if type(effective) ~= "number" or effective ~= effective or math.abs(effective) >= 1e8 then return nil end
                if not stat(missing) or not stat(spare) or missing >= 1e8 or spare >= 1e8 then return nil end
                values[#values+1] = tostring(math.floor(effective + 0.5))
                values[#values+1] = tostring(math.floor(effective + missing + 0.5))
                values[#values+1] = stat(spare)
            end
        end
        local dps = includeDps and output.FullDPS
        -- Send tenths as digits, without locale or scientific notation.
        values[#values+1] = type(dps) == "number" and dps == dps and dps >= 0 and dps < 1e12
            and string.format("%.0f", math.floor(dps * 10 + 0.5)) or "-"
        return table.concat(values, "\t")
    end
    local run, baseline = self.build.calcsTab:GetMiscCalculator()
    local includeDps = type(baseline.SkillDPS) == 'table' and #baseline.SkillDPS > 0
    local before = fields(baseline, includeDps)
    if not before then
        main:OpenMessagePopup("Swap results", "PoB2 could not calculate the defensive stats for this build.")
        return
    end
    local rows = {}
    for _, slot in ipairs(self.orderedSlots) do
        local name = slot.slotName
        if slot:IsShown() and not slot.parentSlot and not slot.nodeId and #name <= 36
            and name:match("^[%w ()%-]+$") and self:IsItemValidForSlot(item, name) then
            local after = run({ repSlotName = name, repItem = item })
            local values = fields(after, includeDps)
            if values then rows[#rows+1] = name .. "\t" .. values end
        end
    end
    if #rows == 0 then
        main:OpenMessagePopup("Swap results", "No compatible visible equipment slot could be compared.")
        return
    end
    local hex = source:gsub(".", function(c) return string.format("%02x", string.byte(c)) end)
    local ticket = item == self.luminaTicketItem and self.luminaSwapTicket or nil
    local function contextName(value, fallback)
        if type(value) ~= "string" or #value > 320 or value:find("%c") or not value:find("%S") then value = fallback end
        return (value:gsub(".", function(c) return string.format("%02x", string.byte(c)) end))
    end
    local itemSet = self.itemSets[self.activeItemSetId]
    local context = contextName(self.build.buildName, "Unnamed build") .. "\t" .. contextName(itemSet and itemSet.title, "Default")
    local result = table.concat({"Lumina PoB2 swap v4", hex, context, before, table.concat(rows, "\n")}, "\n")
    if publishLuminaResult("../.lumina-swap-result", result, ticket) then
        self.controls.luminaCopySwap.label = "Swap results sent"
        if not ticket then
            main:OpenMessagePopup("Swap results ready", "Choose Import swap results above Build Planner to view them in Price Check.")
        end
    else
        main:OpenMessagePopup("Swap results", "Could not deliver the local results. Try sending them again.")
    end
end

-- This exports only the explicitly selected base, not an item roll or build.
function ItemsTabClass:OpenLuminaEquippedCopyPopup()
    local choices, labels = {}, {}
    for _, slot in ipairs(self.orderedSlots) do
        local item = self.items[slot.selItemId]
        local base = item and item.baseName
        if item and slot:IsShown() and not slot.parentSlot and not slot.nodeId and item.base and not item.unreleased
            and (item.rarity == "NORMAL" or item.rarity == "MAGIC" or item.rarity == "RARE")
            and base and #base <= 80 and not base:find("[%c:{}]")
            and #(data.itemBasesByName[base] or {}) == 1 then
            choices[#choices+1] = { slot = slot, id = slot.selItemId, item = item, base = base }
            labels[#labels+1] = slot.slotName .. ": " .. base
        end
    end
    if #choices == 0 then
        main:OpenMessagePopup("Send equipped base", "No supported equipped base in this item set.")
        return
    end
    local controls = {}
    controls.note = new("LabelControl"):LabelControl(nil, { 0, 22, 0, 16 }, "Sends the base only, not the item's rolls.")
    controls.slot = new("DropDownControl"):DropDownControl(nil, { 0, 48, 360, 20 }, labels)
    controls.copy = new("ButtonControl"):ButtonControl(nil, { -66, 80, 120, 22 }, "Send base", function()
        local chosen = choices[controls.slot.selIndex]
        if not chosen or not chosen.slot:IsShown() or chosen.slot.selItemId ~= chosen.id
            or self.items[chosen.id] ~= chosen.item or chosen.item.baseName ~= chosen.base then
            main:ClosePopup()
            main:OpenMessagePopup("Send equipped base", "That slot changed. Reopen the picker and select it again.")
            return
        end
        local sent = publishLuminaResult("../.lumina-equipped-base", "Lumina PoB2 base: " .. chosen.base)
        main:ClosePopup()
        if sent then
            main:OpenMessagePopup("Base sent", "Choose Compare equipped base above Build Planner to see it in Price Check.")
        else
            main:OpenMessagePopup("Send equipped base", "Could not deliver the local base. Try again.")
        end
    end)
    controls.cancel = new("ButtonControl"):ButtonControl(nil, { 66, 80, 120, 22 }, "Cancel", function()
        main:ClosePopup()
    end)
    main:OpenPopup(420, 126, "Send equipped base for Price Check", controls, "copy", nil, "cancel")
end
"""


def launch_server(source):
    source = source.replace(
        "<title>PoB 2 - Authentication Complete</title>",
        "<title>Lumina · Path of Building 2 - Authentication</title>",
        1,
    )
    old_assert = "assert(bindSocket())"
    if source.count(old_assert) != 1:
        raise ValueError("Unexpected LaunchServer bindSocket assertion")
    source = source.replace(
        old_assert,
        '''local bound, bindErr = bindSocket()
if not bound then
	return nil, "Could not bind local OAuth callback port (49082-49084). Close any other Path of Building 2 window and try again. (" .. tostring(bindErr) .. ")"
end''',
        1,
    )
    old_method = '''		if method ~= "GET" then
			ConPrintf(
				"Attempt %d to handle incoming connection received an invalid HTTP request: non-GET method %s",
				attempt,
				method
			)

			return true
		end'''
    if source.count(old_method) != 1:
        raise ValueError("Unexpected LaunchServer method guard")
    source = source.replace(
        old_method,
        '''		if method ~= "GET" then
			ConPrintf(
				"Attempt %d to handle incoming connection received an invalid HTTP request: non-GET method %s",
				attempt,
				method
			)

			return true
		end
		if path == "/favicon.ico" then
			client:send("HTTP/1.1 404 Not Found\\r\\nContent-Length: 0\\r\\n\\r\\n")
			return true, nil, nil
		end''',
        1,
    )
    old_qp = '''		local queryParams = {}
		for k, v in path:gmatch("([^&=?]+)=([^&=?]+)") do
			queryParams[k] = v:gsub("%%(%x%x)", function(hex)
				return string.char(tonumber(hex, 16))
			end)
		end'''
    if source.count(old_qp) != 1:
        raise ValueError("Unexpected LaunchServer queryParams loop")
    source = source.replace(
        old_qp,
        '''		local function escapeHtml(str)
			return (tostring(str or ""):gsub("&", "&amp;"):gsub("<", "&lt;"):gsub(">", "&gt;"):gsub('"', "&quot;"):gsub("'", "&#39;"))
		end
		local queryParams = {}
		for k, v in path:gmatch("([^&=?]+)=([^&=?]+)") do
			queryParams[k] = v:gsub("+", " "):gsub("%%(%x%x)", function(hex)
				return string.char(tonumber(hex, 16))
			end)
		end''',
        1,
    )
    old_success = "<h1>PoB 2 - Authentication Successful</h1>"
    if source.count(old_success) != 1:
        raise ValueError("Unexpected LaunchServer success heading")
    source = source.replace(
        old_success,
        "<h1>Lumina · Path of Building 2 — Authentication Successful</h1>",
        1,
    )
    old_fail = '''			<h1>PoB 2 - Authentication Failed</h1>
			<p>❌ Authentication failed. Please try again.</p>
			<code>]] .. queryParams["error"] .. ": " .. queryParams["error_description"] .. [[</code>
			]] .. commonResponseEnd
		end

		shouldRetry = false'''
    if source.count(old_fail) != 1:
        raise ValueError("Unexpected LaunchServer failure markup")
    source = source.replace(
        old_fail,
        '''			<h1>Lumina · Path of Building 2 — Authentication Failed</h1>
			<p>❌ Authentication failed. Please try again.</p>
			<code>]] .. escapeHtml(queryParams["error"] or "cancelled") .. ": " .. escapeHtml(queryParams["error_description"] or "Authorization was not completed.") .. [[</code>
			]] .. commonResponseEnd
		end

		if queryParams["code"] ~= nil or queryParams["error"] ~= nil then
			shouldRetry = false
		else
			client:send("HTTP/1.1 404 Not Found\\r\\nContent-Length: 0\\r\\n\\r\\n")
			return true, nil, nil
		end''',
        1,
    )
    return source


def poe_api(source):
    old_validate = '''	if self.authToken and self.refreshToken and self.tokenExpiry then
		ConPrintf("Validating auth token")
		if self.tokenExpiry < os.time() then
			ConPrintf("Auth token expired")
			-- here recreate the token with the refresh_token
			local formText = "client_id=pob&grant_type=refresh_token&refresh_token=" .. self.refreshToken
			launch:DownloadPage("https://www.pathofexile.com/oauth/token", function (response, errMsg)
				ConPrintf("Recreating auth token")
				if errMsg then
					ConPrintf("Failed to recreate auth token: %s", errMsg)
					callback(false, false)
					return
				end
				local responseLua = dkjson.decode(response.body)
				self.authToken = responseLua.access_token
				self.refreshToken = responseLua.refresh_token
				self.tokenExpiry = os.time() + responseLua.expires_in
				self.retries = 0
				callback(true, true)
			end, { body = formText })
		else
			callback(true, false)
		end
	else
		callback(false, false)
	end'''
    if source.count(old_validate) != 1:
        raise ValueError("Unexpected PoEAPI ValidateAuth handler")
    source = source.replace(
        old_validate,
        '''	if self.authToken and self.refreshToken and self.tokenExpiry then
		ConPrintf("Validating auth token")
		if self.tokenExpiry < os.time() then
			ConPrintf("Auth token expired")
			self.luminaRefreshQueue = self.luminaRefreshQueue or {}
			table.insert(self.luminaRefreshQueue, callback)
			if #self.luminaRefreshQueue > 1 then
				return
			end
			local function flush(valid, updateSettings, transient)
				local queue = self.luminaRefreshQueue or {}
				self.luminaRefreshQueue = nil
				for _, cb in ipairs(queue) do
					cb(valid, updateSettings, transient)
				end
			end
			-- here recreate the token with the refresh_token
			local formText = "client_id=pob&grant_type=refresh_token&refresh_token=" .. self.refreshToken
			launch:DownloadPage("https://www.pathofexile.com/oauth/token", function (response, errMsg)
				ConPrintf("Recreating auth token")
				if errMsg then
					ConPrintf("Failed to recreate auth token: %s", errMsg)
					local status = errMsg:match("Response code:%s*(%d+)")
					local authRejected = status == "400" or status == "401" or status == "403"
					if authRejected then
						self:ResetDetails()
						flush(false, true, false)
					else
						flush(false, false, true)
					end
					return
				end
				local responseLua = dkjson.decode(response and response.body or "")
				if type(responseLua) ~= "table" or not responseLua.access_token then
					ConPrintf("Failed to parse refreshed auth token response")
					self:ResetDetails()
					flush(false, true, false)
					return
				end
				self.authToken = responseLua.access_token
				self.refreshToken = responseLua.refresh_token or self.refreshToken
				self.tokenExpiry = os.time() + (tonumber(responseLua.expires_in) or 3600)
				self.retries = 0
				flush(true, true, false)
			end, { body = formText })
		else
			callback(true, false, false)
		end
	else
		callback(false, false, false)
	end''',
        1,
    )
    old_dl_refresh = '''	self:ValidateAuth(function(valid, updateSettings)
		if not valid then
			-- Clean info about token and refresh token
			self:ResetDetails()
			callback(nil, self.ERROR_NO_AUTH, true)
			return
		end'''
    if source.count(old_dl_refresh) != 1:
        raise ValueError("Unexpected PoEAPI DownloadWithRefresh ValidateAuth call")
    source = source.replace(
        old_dl_refresh,
        '''	self:ValidateAuth(function(valid, updateSettings, transient)
		if not valid then
			if transient then
				callback(nil, "Temporary network error refreshing Path of Exile sign-in. Please retry.", false)
				return
			end
			-- Clean info about token and refresh token
			self:ResetDetails()
			callback(nil, self.ERROR_NO_AUTH, true)
			return
		end''',
        1,
    )
    old_state = '''				if initialState ~= state then
					ConPrintf("OAuth state mismatch during authentication")
					self.authToken = nil
					self.refreshToken = nil
					self.tokenExpiry = nil
					callback(nil, "OAuth state mismatch", true)
					return
				end'''
    if source.count(old_state) != 1:
        raise ValueError("Unexpected PoEAPI state mismatch handler")
    source = source.replace(
        old_state,
        '''				if initialState ~= state then
					ConPrintf("OAuth state mismatch during authentication")
					self:ResetDetails()
					callback(nil, "OAuth state mismatch", true)
					return
				end''',
        1,
    )
    old_server = '''	local server = io.open("LaunchServer.lua", "r")
	local id = LaunchSubScript(server:read("*a"), "", "ConPrintf,OpenURL,Copy", authUrl)'''
    if source.count(old_server) != 1:
        raise ValueError("Unexpected PoEAPI LaunchServer open")
    source = source.replace(
        old_server,
        '''	local server = io.open("LaunchServer.lua", "r")
	if not server then
		callback(nil, "OAuth helper LaunchServer.lua is missing", false)
		return
	end
	local serverSource = server:read("*a")
	server:close()
	local id = LaunchSubScript(serverSource, "", "ConPrintf,OpenURL,Copy", authUrl)''',
        1,
    )
    old_token = '''					local responseLua = dkjson.decode(response.body)
					self.authToken = responseLua.access_token
					self.refreshToken = responseLua.refresh_token
					self.tokenExpiry = os.time() + responseLua.expires_in
					self.retries = 0
					SetForeground()
					callback()'''
    if source.count(old_token) != 1:
        raise ValueError("Unexpected PoEAPI token exchange handler")
    source = source.replace(
        old_token,
        '''					local responseLua = dkjson.decode(response.body)
					if type(responseLua) ~= "table" or not responseLua.access_token then
						self:ResetDetails()
						callback(nil, "Invalid OAuth token response from Path of Exile", true)
						return
					end
					self.authToken = responseLua.access_token
					self.refreshToken = responseLua.refresh_token
					self.tokenExpiry = os.time() + (tonumber(responseLua.expires_in) or 3600)
					self.retries = 0
					SetForeground()
					callback()''',
        1,
    )
    old_sub_end = "\t\t\tend\n\t\t}\n\tend\nend\n\n--- @param endpoint string"
    if source.count(old_sub_end) != 1:
        raise ValueError("Unexpected PoEAPI LaunchSubScript fallback anchor")
    source = source.replace(
        old_sub_end,
        '\t\t\tend\n\t\t}\n\telse\n\t\tcallback(nil, "Could not start local OAuth callback listener.", false)\n\tend\nend\n\n--- @param endpoint string',
        1,
    )
    old_dl_hdr = '''			self.rateLimiter:UpdateFromHeader(response.header, policy)
			if response.header:match("HTTP/[%d%.]+ (%d+)") == "429" then
				timeNext = self.rateLimiter:NextRequestTime(policy, now)
				callback(timeNext, "Response code: 429")
				return
			end'''
    if source.count(old_dl_hdr) != 1:
        raise ValueError("Unexpected PoEAPI DownloadWithRateLimit header read")
    source = source.replace(
        old_dl_hdr,
        '''			if response.header then
				self.rateLimiter:UpdateFromHeader(response.header, policy)
				if response.header:match("HTTP/[%d%.]+ (%d+)") == "429" then
					timeNext = self.rateLimiter:NextRequestTime(policy, now)
					callback(timeNext, "Response code: 429")
					return
				end
			end''',
        1,
    )
    old_dl = '''function PoEAPIClass:DownloadCharacter(realm, name, callback)
	self:DownloadWithRateLimit("character-request-limit-poe2", "/character" .. (realm == "pc" and "" or "/" .. realm) .. "/" .. name, callback)
end'''
    if source.count(old_dl) != 1:
        raise ValueError("Unexpected PoEAPI DownloadCharacter")
    source = source.replace(
        old_dl,
        '''function PoEAPIClass:DownloadCharacter(realm, name, callback)
	local encodedName = tostring(name):gsub("([^%w%-_%.~])", function(c)
		return string.format("%%%02X", string.byte(c))
	end)
	self:DownloadWithRateLimit("character-request-limit-poe2", "/character" .. (realm == "pc" and "" or "/" .. realm) .. "/" .. encodedName, callback)
end''',
        1,
    )
    return source


def import_tab(source):
    # 1. Replace Character Import section setup with a clear, reliable, non-overlapping Lumina layout.
    char_start = '\tself.charImportMode = "AUTHENTICATION"'
    char_end = '\n\t-- Build import/export'
    char_ui = '''\tself.charImportMode = "AUTHENTICATION"
	self.charImportStatus = colorCodes.WARNING.."Not authenticated"
	self.lastImportedSummary = nil
	self.controls.scrollBar = new("ScrollBarControl"):ScrollBarControl({ "TOPRIGHT", self, "TOPRIGHT" }, { 0, 0, 18, 0 }, 50, "VERTICAL", true)
	self.controls.sectionCharImport = new("SectionControl"):SectionControl({ "TOPLEFT", self, "TOPLEFT" }, { 14, 18, 690, 260 }, "In-Game Character Import (Path of Exile 2)")
	self.controls.charImportStatusLabel = new("LabelControl"):LabelControl({ "TOPLEFT", self.controls.sectionCharImport, "TOPLEFT" }, { 12, 18, 420, 16 }, function()
		local avail = (self.controls.sectionCharImport.width or 690) - 24
		if self.controls.logoutApiButton:IsShown() then avail = avail - 88 end
		if self.controls.charRefreshListButton:IsShown() then avail = avail - 138 end
		return "^7Status: "..ui.fit(type(self.charImportStatus) == "function" and self.charImportStatus() or self.charImportStatus, 16, math.max(120, avail - 48))
	end)

	self.controls.charRefreshListButton = new("ButtonControl"):ButtonControl({ "TOPRIGHT", self.controls.sectionCharImport, "TOPRIGHT" }, { -96, 15, 130, 22 }, "Refresh Characters", function()
		self:DownloadCharacterList()
	end)
	self.controls.charRefreshListButton.shown = function()
		return self.charImportMode == "SELECTCHAR"
	end

	self.controls.logoutApiButton = new("ButtonControl"):ButtonControl({ "TOPRIGHT", self.controls.sectionCharImport, "TOPRIGHT" }, { -10, 15, 78, 22 }, "Log Out", function()
		self.luminaAuthGen = (self.luminaAuthGen or 0) + 1
		self.luminaAuthPending = false
		main.api:ResetDetails()
		self.lastCharList = nil
		self.lastImportedSummary = nil
		self.luminaAutoListTried = nil
		self.charImportMode = "AUTHENTICATION"
		self.charImportStatus = colorCodes.WARNING.."Not authenticated"
	end)
	self.controls.logoutApiButton.shown = function()
		return (self.charImportMode == "SELECTCHAR" or self.charImportMode == "GETACCOUNTNAME") and main.api.authToken ~= nil
	end

	self.controls.characterImportAnchor = new("Control"):Control({ "TOPLEFT", self.controls.sectionCharImport, "TOPLEFT" }, { 12, 46, 200, 16 })
	self.controls.sectionCharImport.height = function()
		if self.charImportMode == "AUTHENTICATION" then
			return 126
		elseif self.charImportMode == "GETACCOUNTNAME" or self.charImportMode == "DOWNLOADCHARLIST" then
			return 118
		elseif self.lastImportedSummary then
			return 296
		else
			return 244
		end
	end

	-- Stage: Authenticate
	self.controls.authDesc = new("LabelControl"):LabelControl({ "TOPLEFT", self.controls.characterImportAnchor, "TOPLEFT" }, { 0, 0, 650, 16 }, function()
		return "^7"..ui.fit("Sign in with Path of Exile to import your character's level, class, passive tree, jewels, quests, gear, and skills.", 16, math.max(240, (self.controls.sectionCharImport.width or 690) - 28))
	end)
	self.controls.authDesc.shown = function()
		return self.charImportMode == "AUTHENTICATION"
	end
	self.controls.authenticateButton = new("ButtonControl"):ButtonControl({ "TOPLEFT", self.controls.authDesc, "BOTTOMLEFT" }, { 0, 10, 260, 28 }, "Authorize with Path of Exile", function()
		if self.luminaAuthPending then return end
		self.luminaAuthPending = true
		self.luminaAuthGen = (self.luminaAuthGen or 0) + 1
		local gen = self.luminaAuthGen
		main.api:FetchAuthToken(function(_, errCode)
			if gen ~= self.luminaAuthGen then return end
			self.luminaAuthPending = false
			if main.api.authToken then
				self.charImportMode = "GETACCOUNTNAME"
				self.charImportStatus = colorCodes.POSITIVE.."Authenticated with Path of Exile"
				self.luminaAutoListTried = true
				main.lastToken = main.api.authToken
				main.lastRefreshToken = main.api.refreshToken
				main.tokenExpiry = main.api.tokenExpiry
				main:SaveSettings()
				self:DownloadCharacterList()
			elseif errCode and errCode ~= main.api.ERROR_NO_AUTH then
				self.charImportStatus = colorCodes.NEGATIVE .. "Authentication failed: " .. tostring(errCode)
			else
				self.charImportStatus = colorCodes.WARNING.."Not authenticated"
			end
		end)
		local clickTime = os.time()
		self.charImportStatus = function() return "Logging in... (" .. m_max(0, (clickTime + 60) - os.time()) .. "s) - URL copied to clipboard" end
	end)
	self.controls.authenticateButton.luminaPrimary = true
	self.controls.authenticateButton.enabled = function()
		return not self.luminaAuthPending
	end
	self.controls.authenticateButton.shown = function()
		return self.charImportMode == "AUTHENTICATION"
	end
	self.controls.authHint = new("LabelControl"):LabelControl({ "TOPLEFT", self.controls.authenticateButton, "BOTTOMLEFT" }, { 0, 6, 650, 14 }, function()
		return "^8"..ui.fit("Opens pathofexile.com in your browser (the sign-in URL is also copied to your clipboard).", 14, math.max(240, (self.controls.sectionCharImport.width or 690) - 28))
	end)
	self.controls.authHint.shown = function()
		return self.charImportMode == "AUTHENTICATION"
	end

	-- Stage: Fetch characters
	self.controls.accountNameHeader = new("LabelControl"):LabelControl({ "TOPLEFT", self.controls.characterImportAnchor, "TOPLEFT" }, { 0, 0, 420, 16 }, "^7Select your Path of Exile 2 realm and load your characters:")
	self.controls.accountNameHeader.shown = function()
		return self.charImportMode == "GETACCOUNTNAME" or self.charImportMode == "DOWNLOADCHARLIST"
	end
	self.controls.accountRealm = new("DropDownControl"):DropDownControl({ "TOPLEFT", self.controls.accountNameHeader, "BOTTOMLEFT" }, { 0, 8, 96, 24 }, realmList)
	self.controls.accountRealm:SelByValue(main.lastRealm or "PoE2", "id")
	self.controls.accountRealm.shown = function()
		return self.charImportMode == "GETACCOUNTNAME" or self.charImportMode == "DOWNLOADCHARLIST"
	end
	self.controls.accountNameGo = new("ButtonControl"):ButtonControl({ "LEFT", self.controls.accountRealm, "RIGHT" }, { 10, 0, 150, 24 }, "Load Characters", function()
		self:DownloadCharacterList()
	end)
	self.controls.accountNameGo.luminaPrimary = true
	self.controls.accountNameGo.shown = function()
		return self.charImportMode == "GETACCOUNTNAME" or self.charImportMode == "DOWNLOADCHARLIST"
	end
	self.controls.accountNameGo.enabled = function()
		return self.charImportMode == "GETACCOUNTNAME"
	end

	-- Stage: Select character and import data
	self.controls.charSelectHeader = new("LabelControl"):LabelControl({ "TOPLEFT", self.controls.characterImportAnchor, "TOPLEFT" }, { 0, 0, 420, 16 }, "^7Choose a character to import:")
	self.controls.charSelectHeader.shown = function()
		return self.charImportMode == "SELECTCHAR" or self.charImportMode == "IMPORTING"
	end
	self.controls.charSelectLeagueLabel = new("LabelControl"):LabelControl({ "TOPLEFT", self.controls.charSelectHeader, "BOTTOMLEFT" }, { 0, 8, 60, 16 }, "^7League:")
	self.controls.charSelectLeague = new("DropDownControl"):DropDownControl({ "TOPLEFT", self.controls.charSelectLeagueLabel, "BOTTOMLEFT" }, { 0, 4, 210, 24 }, nil, function(index, value)
		self:BuildCharacterList(value.league)
	end)
	self.controls.charSelectLeague.enabled = function()
		return self.charImportMode == "SELECTCHAR"
	end
	self.controls.charSelectLabel = new("LabelControl"):LabelControl({ "LEFT", self.controls.charSelectLeagueLabel, "LEFT" }, { 222, 0, 120, 16 }, "^7Character:")
	self.controls.charSelect = new("DropDownControl"):DropDownControl({ "TOPLEFT", self.controls.charSelectLabel, "BOTTOMLEFT" }, { 0, 4, 444, 24 })
	self.controls.charSelect.enabled = function()
		return self.charImportMode == "SELECTCHAR"
	end

	self.controls.charImportAll = new("ButtonControl"):ButtonControl({ "TOPLEFT", self.controls.charSelectLeague, "BOTTOMLEFT" }, { 0, 12, 420, 30 }, "Import Full Character (Tree, Jewels, Gear & Skills)", function()
		if not self.controls.charSelect.list[self.controls.charSelect.selIndex] then return end
		local hasExistingData = self.build.spec:CountAllocNodes() > 0
			or #self.build.skillsTab.socketGroupList > 0
			or next(self.build.itemsTab.items) ~= nil
		if hasExistingData then
			main:OpenConfirmPopup("Import Full Character", "Importing this character will replace your current passive tree, jewels, equipment, skills, and quest rewards.", "Import All", function()
				self:DownloadFullCharacter()
			end)
		else
			self:DownloadFullCharacter()
		end
	end)
	self.controls.charImportAll.luminaPrimary = true
	self.controls.charImportAll.enabled = function()
		return self.charImportMode == "SELECTCHAR" and self.controls.charSelect.list[self.controls.charSelect.selIndex] ~= nil
	end
	self.controls.charImportAll.tooltipText = "Fetches your character once and imports class, level, passive tree, weapon sets, jewels, quest bonuses, equipped gear, runes, and all skill gems."

	self.controls.charImportTree = new("ButtonControl"):ButtonControl({ "TOPLEFT", self.controls.charImportAll, "BOTTOMLEFT" }, { 0, 12, 200, 24 }, "Passive Tree & Jewels only", function()
		if not self.controls.charSelect.list[self.controls.charSelect.selIndex] then return end
		if self.build.spec:CountAllocNodes() > 0 then
			main:OpenConfirmPopup("Character Import", "Importing the passive tree will overwrite your current tree.", "Import", function()
				self:DownloadPassiveTree()
			end)
		else
			self:DownloadPassiveTree()
		end
	end)
	self.controls.charImportTree.enabled = function()
		return self.charImportMode == "SELECTCHAR" and self.controls.charSelect.list[self.controls.charSelect.selIndex] ~= nil
	end
	self.controls.charImportItems = new("ButtonControl"):ButtonControl({ "LEFT", self.controls.charImportTree, "RIGHT" }, { 10, 0, 160, 24 }, "Items & Skills only", function()
		if not self.controls.charSelect.list[self.controls.charSelect.selIndex] then return end
		local clearItems = self.controls.charImportItemsClearItems.state and next(self.build.itemsTab.items) ~= nil
		local clearSkills = self.controls.charImportItemsClearSkills.state and #self.build.skillsTab.socketGroupList > 0
		if clearItems or clearSkills then
			main:OpenConfirmPopup("Character Import", "Importing will replace your existing items and/or skills.", "Import", function()
				self:DownloadItems()
			end)
		else
			self:DownloadItems()
		end
	end)
	self.controls.charImportItems.enabled = function()
		return self.charImportMode == "SELECTCHAR" and self.controls.charSelect.list[self.controls.charSelect.selIndex] ~= nil
	end

	self.controls.charImportTreeClearJewels = new("CheckBoxControl"):CheckBoxControl({ "TOPLEFT", self.controls.charImportTree, "BOTTOMLEFT" }, { 0, 10, 18 }, "Delete jewels", nil, "Delete all existing jewels when importing.", true)
	self.controls.charImportTreeClearJewels.labelRight = true
	self.controls.charImportItemsClearSkills = new("CheckBoxControl"):CheckBoxControl({ "LEFT", self.controls.charImportTreeClearJewels, "RIGHT" }, { 112, 0, 18 }, "Delete skills", nil, "Delete all existing skills when importing.", true)
	self.controls.charImportItemsClearSkills.labelRight = true
	self.controls.charImportItemsClearItems = new("CheckBoxControl"):CheckBoxControl({ "LEFT", self.controls.charImportItemsClearSkills, "RIGHT" }, { 106, 0, 18 }, "Delete equipment", nil, "Delete all equipped items when importing.", true)
	self.controls.charImportItemsClearItems.labelRight = true
	self.controls.charImportItemsIgnoreWeaponSwap = new("CheckBoxControl"):CheckBoxControl({ "LEFT", self.controls.charImportItemsClearItems, "RIGHT" }, { 138, 0, 18 }, "Ignore weapon swap", nil, "Ignore items and skills in weapon swap.", false)
	self.controls.charImportItemsIgnoreWeaponSwap.labelRight = true

	self.controls.charImportSummaryLabel = new("LabelControl"):LabelControl({ "TOPLEFT", self.controls.charImportTreeClearJewels, "BOTTOMLEFT" }, { 0, 12, 650, 16 }, function()
		return "^xF3D59E" .. ui.fit(self.lastImportedSummary or "", 16, math.max(240, (self.controls.sectionCharImport.width or 690) - 28))
	end)
	self.controls.charImportSummaryLabel.shown = function()
		return (self.charImportMode == "SELECTCHAR" or self.charImportMode == "IMPORTING") and self.lastImportedSummary ~= nil
	end
	self.controls.charPostTree = new("ButtonControl"):ButtonControl({ "TOPLEFT", self.controls.charImportSummaryLabel, "BOTTOMLEFT" }, { 0, 6, 146, 24 }, "Open Passive Tree", function()
		self.build.viewMode = "TREE"
	end)
	self.controls.charPostTree.shown = self.controls.charImportSummaryLabel.shown
	self.controls.charPostSkills = new("ButtonControl"):ButtonControl({ "LEFT", self.controls.charPostTree, "RIGHT" }, { 8, 0, 108, 24 }, "Open Skills", function()
		self.build.viewMode = "SKILLS"
	end)
	self.controls.charPostSkills.shown = self.controls.charImportSummaryLabel.shown
	self.controls.charPostItems = new("ButtonControl"):ButtonControl({ "LEFT", self.controls.charPostSkills, "RIGHT" }, { 8, 0, 108, 24 }, "Open Items", function()
		self.build.viewMode = "ITEMS"
	end)
	self.controls.charPostItems.shown = self.controls.charImportSummaryLabel.shown
	self.controls.charPostSave = new("ButtonControl"):ButtonControl({ "LEFT", self.controls.charPostItems, "RIGHT" }, { 8, 0, 108, 24 }, "Save Build", function()
		self.build:SaveDBFile()
	end)
	self.controls.charPostSave.luminaPrimary = true
	self.controls.charPostSave.shown = self.controls.charImportSummaryLabel.shown
'''
    source = replace_between(source, char_start, char_end, char_ui)

    # 2. Match section widths cleanly.
    for old_sec, new_sec in [
        ('{ 0, 18, 650, 182 }, "Build Sharing"', '{ 0, 18, 690, 182 }, "Build Sharing"'),
        ('{ 0, 18, 650, 330 }, "Export to in-game build planner"', '{ 0, 18, 690, 330 }, "Export to in-game build planner"'),
    ]:
        if source.count(old_sec) != 1:
            raise ValueError("Unexpected ImportTab section width: " + old_sec)
        source = source.replace(old_sec, new_sec, 1)

    # 3. Auto-load character list when returning user already has a valid OAuth token.
    old_refresh_auth = '''function ImportTabClass:RefreshAuthStatus()
	main.api:ValidateAuth(function(valid, updateSettings)
			if valid then
				if self.charImportMode == "AUTHENTICATION" then
					self.charImportMode = "GETACCOUNTNAME"
					self.charImportStatus = "Authenticated"
				end
				if updateSettings then
					self:SaveApiSettings()
				end
			else
				self.charImportMode = "AUTHENTICATION"
				self.charImportStatus = colorCodes.WARNING.."Not authenticated"
			end
		end)
end'''
    new_refresh_auth = '''function ImportTabClass:RefreshAuthStatus(autoLoad)
	main.api:ValidateAuth(function(valid, updateSettings, transient)
			if valid then
				if self.charImportMode == "AUTHENTICATION" then
					self.charImportMode = "GETACCOUNTNAME"
					self.charImportStatus = colorCodes.POSITIVE.."Authenticated with Path of Exile"
				end
				if updateSettings then
					self:SaveApiSettings()
				end
				if autoLoad and not self.lastCharList and not self.luminaAutoListTried and self.charImportMode == "GETACCOUNTNAME" then
					self.luminaAutoListTried = true
					self:DownloadCharacterList()
				end
			elseif transient then
				self.charImportStatus = colorCodes.WARNING.."Temporary network error verifying Path of Exile sign-in. Retry in a moment."
			else
				self.charImportMode = "AUTHENTICATION"
				self.charImportStatus = colorCodes.WARNING.."Not authenticated"
			end
		end)
end'''
    if source.count(old_refresh_auth) != 1:
        raise ValueError("Unexpected ImportTab RefreshAuthStatus")
    source = source.replace(old_refresh_auth, new_refresh_auth, 1)

    # 4. Fix default realm "PC" -> "PoE2" and nil crash on self.controls.accountName in Load().
    old_load_realm = 'self.controls.accountRealm:SelByValue(self.lastRealm or main.lastRealm or "PC", "id")'
    if source.count(old_load_realm) != 1:
        raise ValueError("Unexpected ImportTab Load realm")
    source = source.replace(old_load_realm, 'self.controls.accountRealm:SelByValue(self.lastRealm or main.lastRealm or "PoE2", "id")', 1)

    old_load_acc = '\t\t\t\tself.controls.accountName:SetText(accountName)'
    if source.count(old_load_acc) != 1:
        raise ValueError("Unexpected ImportTab Load accountName")
    source = source.replace(old_load_acc, '\t\t\t\tif self.controls.accountName then\n\t\t\t\t\tself.controls.accountName:SetText(accountName)\n\t\t\t\tend', 1)

    # 5. Wire ScrollBarControl inside ImportTab:Draw so all sections scroll smoothly on shorter windows.
    old_draw = '''function ImportTabClass:Draw(viewPort, inputEvents)
	self.x = viewPort.x
	self.y = viewPort.y
	self.width = viewPort.width
	self.height = viewPort.height

	self:ProcessControlsInput(inputEvents, viewPort)

	main:DrawBackground(viewPort)

	self:DrawControls(viewPort)
end'''
    new_draw = '''function ImportTabClass:Draw(viewPort, inputEvents)
	self.x = viewPort.x
	self.y = viewPort.y
	self.width = viewPort.width
	self.height = viewPort.height

	local sectionWidth = math.min(690, math.max(360, viewPort.width - 36))
	self.controls.sectionCharImport.width = sectionWidth
	self.controls.sectionBuild.width = sectionWidth
	self.controls.sectionPoE2Export.width = sectionWidth
	local leagueW = math.min(210, math.max(120, math.floor((sectionWidth - 36) * 0.34)))
	self.controls.charSelectLeague.width = leagueW
	self.controls.charSelectLabel.x = leagueW + 12
	self.controls.charSelect.width = math.max(140, sectionWidth - leagueW - 36)
	self.controls.charImportAll.width = math.min(420, math.max(220, sectionWidth - 24))
	local _, h1 = self.controls.sectionCharImport:GetSize()
	local _, h2 = self.controls.sectionBuild:GetSize()
	local _, h3 = self.controls.sectionPoE2Export:GetSize()
	local totalHeight = 18 + h1 + 18 + h2 + 18 + h3 + 28
	self.controls.scrollBar.height = viewPort.height
	self.controls.scrollBar:SetContentDimension(totalHeight, viewPort.height)
	self.controls.sectionCharImport.y = 18 - self.controls.scrollBar.offset

	self:ProcessControlsInput(inputEvents, viewPort)
	for _, event in ipairs(inputEvents) do
		if event.type == "KeyUp" then
			if self.controls.scrollBar:IsScrollDownKey(event.key) then
				self.controls.scrollBar:Scroll(1)
			elseif self.controls.scrollBar:IsScrollUpKey(event.key) then
				self.controls.scrollBar:Scroll(-1)
			end
		end
	end

	main:DrawBackground(viewPort)

	self:DrawControls(viewPort)
end'''
    if source.count(old_draw) != 1:
        raise ValueError("Unexpected ImportTab Draw")
    source = source.replace(old_draw, new_draw, 1)

    # 6. Fix GETSESSIONID soft-lock on 401/403 and accidental global charSelectLeague.
    old_401 = '''		elseif errMsg == "Response code: 401" then
			self.charImportStatus = colorCodes.NEGATIVE.."Sign-in is required."
			self.charImportMode = "GETSESSIONID"
			return
		elseif errMsg == "Response code: 403" then
			self.charImportStatus = colorCodes.NEGATIVE.."Account profile is private."
			self.charImportMode = "GETSESSIONID"
			return'''
    new_401 = '''		elseif errMsg == "Response code: 401" then
			main.api:ResetDetails()
			self.charImportStatus = colorCodes.NEGATIVE.."Path of Exile session expired. Click Authorize with Path of Exile to sign in again."
			self.charImportMode = "AUTHENTICATION"
			return
		elseif errMsg == "Response code: 403" then
			self.charImportStatus = colorCodes.NEGATIVE.."Access denied (403). Check your Path of Exile account privacy/OAuth permissions and try again."
			self.charImportMode = "GETACCOUNTNAME"
			return'''
    if source.count(old_401) != 1:
        raise ValueError("Unexpected ImportTab 401/403 handling")
    source = source.replace(old_401, new_401, 1)

    for old_g, new_g in [
        ('\t\tcharSelectLeague = self.controls.charSelectLeague', '\t\tlocal charSelectLeague = self.controls.charSelectLeague'),
        ('\t\tif not self.lastLeague then\n\t\t\tself.lastLeague = charSelectLeague:GetSelValueByKey("league")\n\t\tend',
         '\t\tif not self.lastLeague and self.controls.charSelectLeague and self.controls.charSelectLeague:GetSelValue() then\n\t\t\tself.lastLeague = self.controls.charSelectLeague:GetSelValueByKey("league")\n\t\tend'),
        ('\tif not self.lastLeague then\n\t\tself.lastLeague = charSelectLeague and charSelectLeague:GetSelValueByKey("league")\n\tend',
         '\tif not self.lastLeague then\n\t\tself.lastLeague = (self.controls.charSelectLeague and self.controls.charSelectLeague:GetSelValue() and self.controls.charSelectLeague:GetSelValueByKey("league")) or charData.league\n\tend'),
        ('if #charList == 0 then', 'if not charList or #charList == 0 then'),
        ('charList = charList.characters', 'charList = charList and charList.characters or {}'),
        ('local charList, _pos, errDecode = dkjson.decode(body)\n\t\tif errDecode then',
         'local charList, _pos, errDecode = dkjson.decode(body)\n\t\tif errDecode or type(charList) ~= "table" then'),
        ('if errParsing then', 'if errParsing or type(fullCharData) ~= "table" or type(fullCharData.character) ~= "table" then'),
        ('if not self.controls.charSelect.list[self.controls.charSelect.selIndex] then return end',
         'if not self.controls.charSelect.list[self.controls.charSelect.selIndex] then return end'),
    ]:
        if old_g == 'if not self.controls.charSelect.list[self.controls.charSelect.selIndex] then return end':
            continue
        if source.count(old_g) != 1:
            raise ValueError("Unexpected ImportTab global fix: " + old_g)
        source = source.replace(old_g, new_g, 1)

    # Guard DownloadCharacter nil selection, 401/403/429 handling, and add DownloadFullCharacter + ImportFullCharacter.
    old_dl_429_list = 'self.charImportStatus = function() return colorCodes.NEGATIVE.."Requests are being sent too fast, try again in " .. tostring(m_max(0, body - os.time())) .. " seconds." end'
    new_dl_429_list = 'self.charImportStatus = function() return colorCodes.NEGATIVE.."Requests are being sent too fast, try again in " .. tostring(m_max(0, (tonumber(body) or os.time() + 60) - os.time())) .. " seconds." end'
    if source.count(old_dl_429_list) != 2:
        raise ValueError("Unexpected ImportTab 429 handlers: " + str(source.count(old_dl_429_list)))
    source = source.replace(old_dl_429_list, new_dl_429_list)

    old_dl_char_err = '''			if errMsg == main.api.ERROR_NO_AUTH then
				self.charImportMode = "AUTHENTICATION"
				self.charImportStatus = colorCodes.WARNING.."Not authenticated"
				return
			elseif errMsg == "Response code: 429" then
				self.charImportStatus = function() return colorCodes.NEGATIVE.."Requests are being sent too fast, try again in " .. tostring(m_max(0, (tonumber(body) or os.time() + 60) - os.time())) .. " seconds." end
				self.charImportMode = "GETACCOUNTNAME"
				return
			else'''
    new_dl_char_err = '''			if errMsg == main.api.ERROR_NO_AUTH or errMsg == "Response code: 401" then
				if errMsg == "Response code: 401" then main.api:ResetDetails() end
				self.charImportMode = "AUTHENTICATION"
				self.charImportStatus = colorCodes.WARNING.."Path of Exile session expired. Sign in again."
				return
			elseif errMsg == "Response code: 403" then
				self.charImportMode = "SELECTCHAR"
				self.charImportStatus = colorCodes.NEGATIVE.."Access denied (403). Check your Path of Exile account privacy settings."
				return
			elseif errMsg == "Response code: 429" then
				self.charImportStatus = function() return colorCodes.NEGATIVE.."Requests are being sent too fast, try again in " .. tostring(m_max(0, (tonumber(body) or os.time() + 60) - os.time())) .. " seconds." end
				self.charImportMode = "SELECTCHAR"
				return
			else'''
    if source.count(old_dl_char_err) != 1:
        raise ValueError("Unexpected ImportTab DownloadCharacter error branch")
    source = source.replace(old_dl_char_err, new_dl_char_err, 1)

    old_dl_tree = '''function ImportTabClass:DownloadPassiveTree()
	self:DownloadCharacter(function(charData)
		self:ImportPassiveTreeAndJewels(charData)
	end)
end'''
    new_dl_tree = '''function ImportTabClass:DownloadPassiveTree()
	self:DownloadCharacter(function(charData)
		self:ImportPassiveTreeAndJewels(charData)
		local passiveCount = self.build.spec:CountAllocNodes()
		local jewelCount = #(charData.jewels or {})
		self.lastImportedSummary = string.format(
			"%s  |  Level %d %s  (%d passives, %d jewels imported)",
			tostring(charData.name or "Character"),
			tonumber(charData.level) or 1,
			tostring(charData.class or "?"),
			passiveCount, jewelCount
		)
	end)
end'''
    if source.count(old_dl_tree) != 1:
        raise ValueError("Unexpected ImportTab DownloadPassiveTree")
    source = source.replace(old_dl_tree, new_dl_tree, 1)

    old_dl_item = '''function ImportTabClass:DownloadItems()
	self:DownloadCharacter(function(charData)
		self:ImportItemsAndSkills(charData)
	end)
end'''
    new_dl_item = '''function ImportTabClass:DownloadItems()
	self:DownloadCharacter(function(charData)
		self:ImportItemsAndSkills(charData)
		local itemCount = #(charData.equipment or {})
		local skillCount = #(charData.skills or {})
		self.lastImportedSummary = string.format(
			"%s  |  Level %d %s  (%d items, %d skills imported)",
			tostring(charData.name or "Character"),
			tonumber(charData.level) or 1,
			tostring(charData.class or "?"),
			itemCount, skillCount
		)
	end)
end

function ImportTabClass:DownloadFullCharacter()
	self:DownloadCharacter(function(charData)
		self:ImportFullCharacter(charData)
	end)
end

function ImportTabClass:ImportFullCharacter(charData)
	if type(charData) ~= "table" then
		self.charImportStatus = colorCodes.NEGATIVE.."Invalid character data returned by Path of Exile."
		return
	end
	self:ImportPassiveTreeAndJewels(charData)
	-- Recalculate once so ascendancy-granted slots (e.g. Ritualist Ring 3) and jewel sockets exist before equipping items.
	self.build.calcsTab:BuildOutput()
	self:ImportItemsAndSkills(charData)

	if not self.build.dbFileName and (not self.build.buildName or self.build.buildName == "Unnamed build" or self.build.buildName == "New build") then
		local cleanName = tostring(charData.name or ""):gsub('[\\\\/:%*%?\"<>|%c]', ''):gsub('^%s+', ''):gsub('%s+$', '')
		if #cleanName > 0 then
			self.build.buildName = cleanName
			if self.controls.buildPlannerBuildName then
				self.controls.buildPlannerBuildName:SetPlaceholder(cleanName)
			end
		end
	end

	self:RefreshBuildPlannerSets()
	self.build.modFlag = true
	self.build.buildFlag = true

	local passiveCount = self.build.spec:CountAllocNodes()
	local jewelCount = #(charData.jewels or {})
	local itemCount = #(charData.equipment or {})
	local skillCount = #(charData.skills or {})
	self.lastImportedSummary = string.format(
		"%s  |  Level %d %s  |  %s  (%d passives, %d jewels, %d items, %d skills)",
		tostring(charData.name or "Character"),
		tonumber(charData.level) or 1,
		tostring(charData.class or "?"),
		tostring(charData.league or "?"),
		passiveCount, jewelCount, itemCount, skillCount
	)
	self.charImportStatus = colorCodes.POSITIVE.."Full character imported: "..tostring(charData.name or "Character").." (passives, jewels, gear, skills, and quests loaded)."
	main:SetWindowTitleSubtext(string.format("%s (%s, %s, %s)", tostring(self.build.buildName or "Unnamed build"), tostring(charData.name or "?"), tostring(charData.class or "?"), tostring(charData.league or "?")))
	return charData
end'''
    if source.count(old_dl_item) != 1:
        raise ValueError("Unexpected ImportTab DownloadItems")
    source = source.replace(old_dl_item, new_dl_item, 1)

    # Guard nil tables across ImportQuestRewardConfig, ImportPassiveTreeAndJewels, ImportItemsAndSkills, ImportItem.
    nil_guards = [
        ('\tfor _, stat in ipairs(questStats) do', '\tfor _, stat in ipairs(questStats or {}) do'),
        ('\tlocal charPassiveData = charData.passives', '\tlocal charPassiveData = charData.passives or {}'),
        ('\tfor _, itemData in ipairs(charData.jewels) do', '\tfor _, itemData in ipairs(charData.jewels or {}) do'),
        ('\tlocal hashes = copyTable(charPassiveData.hashes, true)', '\tlocal hashes = copyTable(charPassiveData.hashes or {}, true)'),
        ('\tfor setName, nodesId in pairs(charPassiveData.specialisations) do', '\tfor setName, nodesId in pairs(charPassiveData.specialisations or {}) do'),
        ('\tfor skillId, nodeInfo in pairs(charPassiveData.skill_overrides) do', '\tfor skillId, nodeInfo in pairs(charPassiveData.skill_overrides or {}) do'),
        ('\tself.build.characterLevel = charData.level\n\tself.build.characterLevelAutoMode = false',
         '\tself.build.characterLevel = charData.level or self.build.characterLevel\n\tself.build.characterLevelAutoMode = false\n\tif self.build.controls.levelScalingButton then self.build.controls.levelScalingButton.label = "Manual" end'),
        ('\tfor _, itemData in ipairs(charItemData) do', '\tfor _, itemData in ipairs(charItemData or {}) do'),
        ('\tfor _, skillData in pairs(charData.skills) do', '\tfor _, skillData in pairs(charData.skills or {}) do'),
        ('\t\t\tfor _, property in pairs(skillData.properties) do', '\t\t\tfor _, property in pairs(skillData.properties or {}) do'),
        ('\tif #itemData.name > 0 then', '\tif itemData.name and #itemData.name > 0 then'),
        ('\tif itemData.ilvl > 0 then', '\tif itemData.ilvl and itemData.ilvl > 0 then'),
        ('\t\tself.build.characterLevel = charData.level\n\tself.build.configTab:UpdateLevel()',
         '\t\tself.build.characterLevel = charData.level or self.build.characterLevel\n\tself.build.configTab:UpdateLevel()'),
        ('\tself.build.controls.characterLevel:SetText(charData.level)',
         '\tself.build.controls.characterLevel:SetText(tostring(charData.level or self.build.characterLevel or 1))'),
        ('if type(self.build.Act) == "string" and self.build.Act == "Endgame" then resistancePenaltyIndex = 7',
         'if type(self.build.Act) == "string" and self.build.Act == "Endgame" then resistancePenaltyIndex = 7\n\t\telseif type(self.build.Act) == "string" then local actNum = tonumber(self.build.Act:match("(%d+)")); if actNum then resistancePenaltyIndex = math.max(1, math.min(7, actNum)) end'),
        ('main:SetWindowTitleSubtext(string.format("%s (%s, %s, %s)", self.build.buildName, charData.name, charData.class, charData.league))',
         'main:SetWindowTitleSubtext(string.format("%s (%s, %s, %s)", tostring(self.build.buildName or "Unnamed build"), tostring(charData.name or "?"), tostring(charData.class or "?"), tostring(charData.league or "?")))'),
    ]
    for old_line, new_line in nil_guards:
        if old_line in source:
            source = source.replace(old_line, new_line)

    # Also guard ImportItemsAndSkills final characterLevel lines (single tab indent).
    old_final_lvl = '\tself.build.characterLevel = charData.level\n\tself.build.configTab:UpdateLevel()'
    if source.count(old_final_lvl) == 1:
        source = source.replace(old_final_lvl, '\tself.build.characterLevel = charData.level or self.build.characterLevel\n\tself.build.characterLevelAutoMode = false\n\tif self.build.controls.levelScalingButton then self.build.controls.levelScalingButton.label = "Manual" end\n\tself.build.configTab:UpdateLevel()', 1)

    return source


def config_tab(source):
    old = "\tself.height = viewPort.height\n"
    new = """\tself.height = viewPort.height
\tlocal narrow = viewPort.width < 596
\tself.controls.search.width = narrow and math.max(160, viewPort.width - 208) or 360
\tself.controls.toggleConfigs.width = narrow and math.min(180, math.max(120, viewPort.width - self.controls.search.width - 36)) or 200
"""
    return section(source, "function ConfigTabClass:Draw(", "\n\tself:ProcessControlsInput", [
        (old, new),
    ])


def styled_controls(read):
    edits = {
        "ButtonControl": buttons,
        "DropDownControl": dropdowns,
        "EditControl": edit_fields,
        "CheckBoxControl": checkboxes,
        "ListControl": lists,
        "SectionControl": panels,
        "PopupDialog": dialogs,
        "Tooltip": tooltips,
        "NotesTab": notes,
        "CalcsTab": calculations,
        "CalcSectionControl": calculation_sections,
        "CompareTab": comparison,
        "SkillsTab": skills,
        "ItemsTab": items,
        "ImportTab": import_tab,
        "ConfigTab": config_tab,
    }
    for name, transform in edits.items():
        yield name + ".lua", THEME_IMPORT + transform(read("Classes/" + name + ".lua"))
