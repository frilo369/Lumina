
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
    local edge = enabled and (locked or mOver) and ui.focus or ui.edge
    local surface = not enabled and ui.disabled or locked and ui.selected or mOver and ui.hover or ui.panel
    if self.clicked and mOver then surface = ui.selected end
    ui.frame(x,y,width,height,surface,edge)
''')
    return section(source, '\tlocal label = self:GetProperty("label")', '\tif mOver then', [(
        'DrawString(x + width / 2, y + 2 - overSize, "CENTER_X", height - 4 + overSize * 2, "VAR", label)',
        '''local size = self.luminaFontSize or math.max(10, height - 3 + overSize * 2)
        local smallest = math.max(14, size-2)
        while size>smallest and DrawStringWidth(size,"VAR",label)>width-8 do size=size-1 end
        SetDrawColor(unpack(enabled and ui.text or ui.muted))
        DrawString(x + width/2, y + (height-size)/2, "CENTER_X", size, "VAR", ui.fit(label,size,width-8))'''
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
    local room = width-height-5
    selLabel = tostring(selLabel or "")
    if #StripEscapes(selLabel)<=12 then
        while size>16 and DrawStringWidth(size,"VAR",selLabel)>room do size=size-1 end
    end
    DrawString(0,(lineHeight-size)/2,"LEFT",size,"VAR",ui.fit(selLabel,size,room))'''),
        ('DrawString(0, y, "LEFT", lineHeight, "VAR", label)',
         'DrawString(2, y, "LEFT", lineHeight, "VAR", label)'),
    ])


def edit_fields(source):
    return section(source, 'function EditClass:Draw(', '\nfunction EditClass:', [
        ('SetDrawColor(0.5, 0.5, 0.5)', 'SetDrawColor(unpack(ui.edge))'),
        ('SetDrawColor(0, 0, 0)', 'SetDrawColor(unpack(ui.field))'),
        ('SetDrawColor(0.15, 0.15, 0.15)', 'SetDrawColor(unpack(ui.hover))'),
        ('SetDrawColor(self.disableCol)', 'SetDrawColor(unpack(ui.muted))'),
        ('SetDrawColor(self.inactiveCol)', 'SetDrawColor(unpack(ui.text))'),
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
         'DrawString(5, 4, "LEFT", 16, self.font, ui.fit(self.defaultText,16,width-12,self.font))'),
    ])


def panels(source):
    first = source.index('\tSetDrawLayer(nil, -10)')
    return source[:first] + '''
    SetDrawLayer(nil,-10)
    ui.frame(x,y,width,height)
    SetDrawLayer(nil,0)
    local size = 17
    local label = ui.fit(self:GetProperty("label"),size,width-30,"VAR BOLD")
    local labelWidth = DrawStringWidth(size,"VAR BOLD",label)
    ui.frame(x+8,y-9,labelWidth+18,22,ui.panel)
    SetDrawColor(unpack(ui.focus))
    DrawString(x+17,y-7,"LEFT",size,"VAR BOLD",label)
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
    controls = source[a:b].replace("{0, 48, 100, 18}", "{0, 47, 113, 25}")
    controls = controls.replace("{120, 0, 100, 18}", "{120, 0, 113, 25}").replace("{0, 18, 100, 18}", "{0, 31, 113, 25}")
    controls = controls.replace('{0, 48, 0, 0}', '{0, 65, 0, 0}').replace('nil, nil, 16, true)', 'nil, nil, 19, true)')
    controls = controls.replace("self.height - 128", "self.height - 156")
    controls = controls.replace('{-10, 70, 160, 20}', '{-10, 55, 163, 25}')
    for name in ("normal", "magic", "rare", "unique", "fire", "cold", "lightning",
                 "chaos", "strength", "dexterity", "intelligence", "default"):
        controls = controls.replace('.."' + name.upper() + '"', '.."' + name.title() + '"')
    controls = controls.replace('"^7DEFAULT"', '"^7Default"')
    controls += '''    for _, name in ipairs({"normal","magic","rare","unique","fire","cold","lightning",
        "chaos","strength","dexterity","intelligence","default","toggleColorCodes"}) do
        self.controls[name].luminaFontSize = 18
    end
    self.controls.toggleColorCodes.tooltipText = "Use a caret followed by x and six hex digits for a custom color. Ctrl + 0 resets the note size."\n'''
    source = source[:a] + controls + source[b:]
    source = source.replace('"Show Color Codes"','"Show codes"').replace('"Hide Color Codes"','"Hide codes"')
    return section(source,"function NotesTabClass:Draw(","\n\tself:ProcessControlsInput", [
        ('self.height = viewPort.height', '''self.height = viewPort.height
    local narrow = self.width < 685
    self.controls.toggleColorCodes.x = narrow and -10 or -12
    self.controls.toggleColorCodes.y = narrow and 149 or 55
    self.controls.notesHint.shown = self.width>=DrawStringWidth(17,"VAR",self.controls.notesHint.label)+20
    self.controls.edit.y = narrow and 103 or 65
    self.controls.edit.height = function()
        return math.max(60,self.height - (narrow and 192 or 154))
    end'''),
    ])


def calculations(source):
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
         '"RIGHT_X", 16, "VAR", ui.fit(textColor..ui.calcCaption(rowData.label)..":",16,125)'),
        ('local textSize = rowData.textSize or 14', 'local textSize = math.max(rowData.textSize or 16,14)'),
    ]:
        if old not in section_body:
            raise ValueError("Unexpected upstream calculation section: " + old)
        section_body = section_body.replace(old, new)
    return source[:start] + section_body


def comparison(source):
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
    self.controls.luminaCopySwap.shown = function() return self.luminaSwapItem and self.displayItem == self.luminaSwapItem end
    self.controls.luminaCopySwap.tooltipText = "Compare this pasted item without equipping it. Copies Life, Energy Shield, resistances, and PoB2 Full DPS."

"""
    if source.count(anchor) != 1:
        raise ValueError("Unexpected item slot setup")
    source = source.replace(anchor, added + anchor)
    capture = "\t\tself:SetDisplayItem(newItem)\n\tend\nend\n\nfunction ItemsTabClass:SelectDisplayItemVariant"
    if source.count(capture) != 1:
        raise ValueError("Unexpected pasted item preview")
    source = source.replace(capture, r"""        self:SetDisplayItem(newItem)
        if #itemRaw <= 16384 and itemRaw:match("^%s*Item Class:") then
            self.luminaSwapItem, self.luminaSwapSource, self.luminaSwapRaw = newItem, itemRaw, newItem.raw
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
    local ok = pcall(function() self:CreateDisplayItemFromRaw(raw, true) end)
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
        if type(value) ~= "number" or value ~= value or value < 0 or value > 1e9 then return nil end
        return tostring(math.floor(value + 0.5))
    end
    local function fields(output, includeDps)
        local life, es = stat(output.Life), stat(output.EnergyShield)
        if not life or not es then return nil end
        local values = {life, es}
        for _, kind in ipairs({"Fire", "Cold", "Lightning", "Chaos"}) do
            local effective, missing, spare = output[kind.."Resist"], output["Missing"..kind.."Resist"], output[kind.."ResistOverCap"]
            if type(effective) ~= "number" or effective ~= effective or math.abs(effective) >= 1e8 then return nil end
            if not stat(missing) or not stat(spare) or missing >= 1e8 or spare >= 1e8 then return nil end
            values[#values+1] = tostring(math.floor(effective + 0.5))
            values[#values+1] = tostring(math.floor(effective + missing + 0.5))
            values[#values+1] = stat(spare)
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
    main:OpenPopup(420, 126, "Send equipped base for Price Check", controls, "copy", "slot", "cancel")
end
"""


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
    }
    for name, transform in edits.items():
        yield name + ".lua", THEME_IMPORT + transform(read("Classes/" + name + ".lua"))
