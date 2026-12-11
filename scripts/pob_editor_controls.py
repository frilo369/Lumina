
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
    return source.replace("self.controls.groupLabel:SetText(socketGroup.label)",
                          'self.controls.groupLabel:SetText(socketGroup.label or "")')


def items(source):
    return source.replace('"Create custom..."', '"Custom item..."')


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
