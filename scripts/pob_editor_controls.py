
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
			<code>]] .. queryParams["error"] .. ": " .. queryParams["error_description"] .. [[</code>'''
    if source.count(old_fail) != 1:
        raise ValueError("Unexpected LaunchServer failure markup")
    source = source.replace(
        old_fail,
        '''			<h1>Lumina · Path of Building 2 — Authentication Failed</h1>
			<p>❌ Authentication failed. Please try again.</p>
			<code>]] .. tostring(queryParams["error"] or "cancelled") .. ": " .. tostring(queryParams["error_description"] or "Authorization was not completed.") .. [[</code>''',
        1,
    )
    return source


def poe_api(source):
    old_refresh = '''				local responseLua = dkjson.decode(response.body)
				self.authToken = responseLua.access_token
				self.refreshToken = responseLua.refresh_token
				self.tokenExpiry = os.time() + responseLua.expires_in
				self.retries = 0
				callback(true, true)'''
    if source.count(old_refresh) != 1:
        raise ValueError("Unexpected PoEAPI refresh handler")
    source = source.replace(
        old_refresh,
        '''				local responseLua = dkjson.decode(response.body)
				if type(responseLua) ~= "table" or not responseLua.access_token then
					ConPrintf("Failed to parse refreshed auth token response")
					self:ResetDetails()
					callback(false, true)
					return
				end
				self.authToken = responseLua.access_token
				self.refreshToken = responseLua.refresh_token
				self.tokenExpiry = os.time() + (tonumber(responseLua.expires_in) or 3600)
				self.retries = 0
				callback(true, true)''',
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
	self.controls.charImportStatusLabel = new("LabelControl"):LabelControl({ "TOPLEFT", self.controls.sectionCharImport, "TOPLEFT" }, { 12, 18, 490, 16 }, function()
		return "^7Status: "..(type(self.charImportStatus) == "function" and self.charImportStatus() or self.charImportStatus)
	end)

	self.controls.charRefreshListButton = new("ButtonControl"):ButtonControl({ "TOPRIGHT", self.controls.sectionCharImport, "TOPRIGHT" }, { -96, 15, 130, 22 }, "Refresh Characters", function()
		self:DownloadCharacterList()
	end)
	self.controls.charRefreshListButton.shown = function()
		return self.charImportMode == "SELECTCHAR"
	end

	self.controls.logoutApiButton = new("ButtonControl"):ButtonControl({ "TOPRIGHT", self.controls.sectionCharImport, "TOPRIGHT" }, { -10, 15, 78, 22 }, "Log Out", function()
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
	self.controls.authDesc = new("LabelControl"):LabelControl({ "TOPLEFT", self.controls.characterImportAnchor, "TOPLEFT" }, { 0, 0, 650, 16 }, "^7Sign in with Path of Exile to import your character's level, class, passive tree, jewels, quests, gear, and skills.")
	self.controls.authDesc.shown = function()
		return self.charImportMode == "AUTHENTICATION"
	end
	self.controls.authenticateButton = new("ButtonControl"):ButtonControl({ "TOPLEFT", self.controls.authDesc, "BOTTOMLEFT" }, { 0, 10, 260, 28 }, "Authorize with Path of Exile", function()
		main.api:FetchAuthToken(function(_, errCode)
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
		self.charImportStatus = function() return "Logging in... (" .. m_max(0, (clickTime + 60) - os.time()) .. "s) — URL copied to clipboard" end
	end)
	self.controls.authenticateButton.luminaPrimary = true
	self.controls.authenticateButton.shown = function()
		return self.charImportMode == "AUTHENTICATION"
	end
	self.controls.authHint = new("LabelControl"):LabelControl({ "TOPLEFT", self.controls.authenticateButton, "BOTTOMLEFT" }, { 0, 6, 650, 14 }, "^8Opens pathofexile.com in your browser (the sign-in URL is also copied to your clipboard).")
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
		local hasExistingData = self.build.spec:CountAllocNodes() > 0 or #self.build.skillsTab.socketGroupList > 0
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
		self:DownloadItems()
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
		return "^xF3D59E" .. (self.lastImportedSummary or "")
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
    new_refresh_auth = '''function ImportTabClass:RefreshAuthStatus()
	main.api:ValidateAuth(function(valid, updateSettings)
			if valid then
				if self.charImportMode == "AUTHENTICATION" then
					self.charImportMode = "GETACCOUNTNAME"
					self.charImportStatus = colorCodes.POSITIVE.."Authenticated with Path of Exile"
				end
				if updateSettings then
					self:SaveApiSettings()
				end
				if not self.lastCharList and not self.luminaAutoListTried and self.charImportMode == "GETACCOUNTNAME" then
					self.luminaAutoListTried = true
					self:DownloadCharacterList()
				end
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

	local _, h1 = self.controls.sectionCharImport:GetSize()
	local _, h2 = self.controls.sectionBuild:GetSize()
	local _, h3 = self.controls.sectionPoE2Export:GetSize()
	local totalHeight = 18 + h1 + 18 + h2 + 18 + h3 + 28
	self.controls.scrollBar.height = viewPort.height
	self.controls.scrollBar:SetContentDimension(totalHeight, viewPort.height)
	self.controls.sectionCharImport.y = 18 - self.controls.scrollBar.offset

	self:ProcessControlsInput(inputEvents, viewPort)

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

    # Guard DownloadCharacter nil selection and add DownloadFullCharacter + ImportFullCharacter.
    old_dl_item = '''function ImportTabClass:DownloadItems()
	self:DownloadCharacter(function(charData)
		self:ImportItemsAndSkills(charData)
	end)
end'''
    new_dl_item = '''function ImportTabClass:DownloadItems()
	self:DownloadCharacter(function(charData)
		self:ImportItemsAndSkills(charData)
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
		"%s  ·  Level %d %s  ·  %s  (%d passives, %d jewels, %d items, %d skills)",
		charData.name or "Character",
		charData.level or 1,
		charData.class or "?",
		charData.league or "?",
		passiveCount, jewelCount, itemCount, skillCount
	)
	self.charImportStatus = colorCodes.POSITIVE.."Full character imported: "..(charData.name or "Character").." (passives, jewels, gear, skills, and quests loaded)."
	main:SetWindowTitleSubtext(string.format("%s (%s, %s, %s)", self.build.buildName, charData.name or "?", charData.class or "?", charData.league or "?"))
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
    ]
    for old_line, new_line in nil_guards:
        if old_line in source:
            source = source.replace(old_line, new_line)

    # Also guard ImportItemsAndSkills final characterLevel lines (single tab indent).
    old_final_lvl = '\tself.build.characterLevel = charData.level\n\tself.build.configTab:UpdateLevel()'
    if source.count(old_final_lvl) == 1:
        source = source.replace(old_final_lvl, '\tself.build.characterLevel = charData.level or self.build.characterLevel\n\tself.build.characterLevelAutoMode = false\n\tif self.build.controls.levelScalingButton then self.build.controls.levelScalingButton.label = "Manual" end\n\tself.build.configTab:UpdateLevel()', 1)

    return source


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
    }
    for name, transform in edits.items():
        yield name + ".lua", THEME_IMPORT + transform(read("Classes/" + name + ".lua"))
