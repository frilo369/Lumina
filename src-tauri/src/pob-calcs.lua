-- Lumina planner calculations. Serves PoB2's Calcs tab: its sections, the cells the current skill
-- shows and each cell's breakdown, read from upstream CalcsTab, CalcSectionControl and
-- CalcBreakdownControl. Loaded before pob-session.lua.
local B = LuminaBridge
local MODES = {
    {value = "UNBUFFED", label = "Unbuffed"},
    {value = "BUFFED", label = "Buffed"},
    {value = "COMBAT", label = "In combat"},
    {value = "EFFECTIVE", label = "Effective DPS"},
}
local ROW_LIMIT = 400

local function hex(code)
    local value = type(code) == "string" and code:match("^%^x(%x%x%x%x%x%x)$")
    return value and ("#" .. value:lower()) or nil
end

local function text(value)
    if value == nil then return nil end
    if type(value) == "number" then return value end
    if type(value) ~= "string" then return nil end
    local clean = B.plain(value)
    return clean ~= "" and clean or nil
end

local function valid_mode(mode)
    for _, row in ipairs(MODES) do
        if row.value == mode then return mode end
    end
    return "EFFECTIVE"
end

-- Runs `body` with the Calcs view set to the requested skill, mode and actor, then restores the
-- build's own Calcs input and environment so nothing the player saves changes.
local function with_view(request, body)
    local tab = build.calcsTab
    local input = tab.input
    local groups = build.skillsTab.socketGroupList
    local saved = {skill = input.skill_number, mode = input.misc_buffMode, minion = input.showMinion, env = tab.calcsEnv}
    local group = tonumber(request.skill)
    if group and groups[group] then input.skill_number = group
    elseif build.mainSocketGroup and groups[build.mainSocketGroup] then input.skill_number = build.mainSocketGroup end
    local selected = groups[input.skill_number or 1]
    local savedActive = selected and selected.mainActiveSkillCalcs
    local active = tonumber(request.active)
    if selected and active then selected.mainActiveSkillCalcs = active end
    input.misc_buffMode = valid_mode(request.mode or input.misc_buffMode)
    input.showMinion = request.minion and true or nil
    local ok, result = pcall(function()
        tab.calcsEnv = tab.calcs.buildOutput(build, "CALCS")
        local actor = input.showMinion and tab.calcsEnv.minion or tab.calcsEnv.player
        if not actor then
            input.showMinion = nil
            actor = tab.calcsEnv.player
        end
        return body(tab, actor)
    end)
    input.skill_number, input.misc_buffMode, input.showMinion = saved.skill, saved.mode, saved.minion
    if selected then selected.mainActiveSkillCalcs = savedActive end
    tab.calcsEnv = saved.env
    if not ok then error(result) end
    return result
end

local function filled(list) return type(list) == "table" and #list > 0 end

-- Whether a cell has something to break down: a breakdown the calculation produced, or modifiers.
local function has_breakdown(tab, actor, colData)
    for _, entry in ipairs(colData) do
        if type(entry) == "table" and tab:CheckFlag(entry) then
            if entry.modName then return true end
            if entry.breakdown then
                local ns, name = entry.breakdown:match("^(%a+)%.(%a+)$")
                local found = actor.breakdown and (ns and actor.breakdown[ns] and actor.breakdown[ns][name] or actor.breakdown[entry.breakdown])
                if type(found) == "table" and (#found > 0 or found.radius or filled(found.rowList) or filled(found.reservations)
                    or filled(found.damageTypes) or filled(found.slots) or filled(found.modList)) then return true end
            end
        end
    end
    return false
end

local function skill_list(tab)
    local groups = {}
    for index, group in ipairs(build.skillsTab.socketGroupList) do
        local skills = {}
        for active, skill in ipairs(group.displaySkillListCalcs or {}) do
            skills[#skills + 1] = {index = active, name = text(tab.calcs.getActiveSkillDisplayName(skill)) or ("Skill " .. active)}
        end
        groups[#groups + 1] = {index = index, label = text(group.displayLabel) or ("Group " .. index), enabled = group.enabled ~= false, skills = skills}
    end
    return groups
end

-- Every enabled section and row for the view, in PoB2's order. Cells keep PoB2's formatted text
-- without colour codes; `path` addresses a cell for its breakdown.
local function calcs(request)
    return with_view(request, function(tab, actor)
        local sections = {}
        for sectionIndex, section in ipairs(tab.sectionList) do
            if tab:CheckFlag(section) then
                local groups = {}
                for subIndex, sub in ipairs(section.subSection) do
                    local rows = {}
                    for rowIndex, rowData in ipairs(sub.data) do
                        -- A row without a label and without placeholders is a column header.
                        local header = not rowData.label
                        if header then
                            for _, colData in ipairs(rowData) do
                                if colData.control or (colData.format and colData.format:find("{", 1, true)) then header = false end
                            end
                        end
                        if tab:CheckFlag(rowData) and (rowData.label or header) then
                            local cells, control = {}, false
                            for colIndex, colData in ipairs(rowData) do
                                if colData.control then
                                    control = true
                                elseif colData.format and tab:CheckFlag(colData) then
                                    local ok, value = pcall(formatCalcStr, colData.format, actor, colData)
                                    local cell = {text = ok and text(value) or "", colour = hex(colData.format:match("^%^x%x%x%x%x%x%x"))}
                                    if not header then
                                        cell.path = table.concat({sectionIndex, subIndex, rowIndex, colIndex}, ".")
                                        cell.breakdown = has_breakdown(tab, actor, colData) or nil
                                    end
                                    cells[#cells + 1] = cell
                                else
                                    cells[#cells + 1] = {text = ""}
                                end
                            end
                            local shown = false
                            for _, cell in ipairs(cells) do
                                if cell.text ~= "" then shown = true end
                            end
                            if not control and shown then
                                rows[#rows + 1] = {label = text(rowData.label), colour = hex(rowData.color), header = header or nil, cells = cells}
                            end
                        end
                    end
                    if #rows > 0 then
                        local extra
                        if sub.data.extra then
                            local ok, value = pcall(formatCalcStr, sub.data.extra, actor)
                            extra = ok and text(value) or nil
                        end
                        groups[#groups + 1] = {label = text(sub.label), extra = extra, rows = rows, collapsed = sub.defaultCollapsed or nil}
                    end
                end
                if #groups > 0 then
                    sections[#sections + 1] = {id = section.id, group = section.group, width = section.widthCols or 1,
                        colour = hex(section.colour), groups = groups}
                end
            end
        end
        return {
            sections = sections,
            skills = skill_list(tab),
            skill = tab.input.skill_number or 1,
            active = (build.skillsTab.socketGroupList[tab.input.skill_number or 1] or {}).mainActiveSkillCalcs or 1,
            mode = tab.input.misc_buffMode,
            modes = MODES,
            minion = tab.input.showMinion and true or false,
            has_minion = tab.calcsEnv.minion ~= nil,
        }
    end)
end

local function cell_at(tab, path)
    local s, sub, row, col = tostring(path or ""):match("^(%d+)%.(%d+)%.(%d+)%.(%d+)$")
    local section = s and tab.sectionList[tonumber(s)]
    local subSection = section and section.subSection[tonumber(sub)]
    local rowData = subSection and subSection.data[tonumber(row)]
    local colData = rowData and rowData[tonumber(col)]
    if not colData or colData.control or not colData.format then error("Scenario: that calculation is no longer shown") end
    return colData, rowData, subSection
end

local function slot_for_item_id(itemId)
    if not itemId or not build or not build.itemsTab then return nil end
    for _, slot in ipairs(build.itemsTab.orderedSlots or {}) do
        if slot.selItemId == itemId and (not slot.nodeId or build.spec.allocNodes[slot.nodeId]) then
            return slot.slotName
        end
    end
    return nil
end

local function serial_rows(rowList, colList)
    local rows = {}
    for index, row in ipairs(rowList) do
        if index > ROW_LIMIT then break end
        local out = {}
        for i, col in ipairs(colList) do out[i] = text(row[col.key]) or "" end
        local node = row.sourceNameNode
        local src = row.mod and row.mod.source
        local slot
        if row.mod and type(row.mod.sourceSlot) == "string" and row.mod.sourceSlot ~= ""
            and build and build.itemsTab and build.itemsTab.slots and build.itemsTab.slots[row.mod.sourceSlot] then
            slot = row.mod.sourceSlot
        elseif type(src) == "string" then
            local itemId = tonumber(src:match("^Item:(%d+):"))
            if itemId then slot = slot_for_item_id(itemId) end
        end
        local skill = type(src) == "string" and src:match("^Skill:") ~= nil or nil
        rows[#rows + 1] = {cells = out, node = node and node.id or nil, slot = slot, skill = skill}
    end
    return rows
end

-- The first shown cell that displays an output stat and has a breakdown, for sidebar stats.
local function path_for_stat(tab, actor, stat)
    if type(stat) ~= "string" or not stat:match("^[%w%.]+$") then return nil end
    local plainKey, numbered = "{output:" .. stat .. "}", ":output:" .. stat .. "}"
    for sectionIndex, section in ipairs(tab.sectionList) do
        if tab:CheckFlag(section) then
            for subIndex, sub in ipairs(section.subSection) do
                for rowIndex, rowData in ipairs(sub.data) do
                    if tab:CheckFlag(rowData) then
                        for colIndex, colData in ipairs(rowData) do
                            local format = colData.format
                            if format and not colData.control and (format:find(plainKey, 1, true) or format:find(numbered, 1, true))
                                and tab:CheckFlag(colData) and has_breakdown(tab, actor, colData) then
                                return table.concat({sectionIndex, subIndex, rowIndex, colIndex}, ".")
                            end
                        end
                    end
                end
            end
        end
    end
end

-- Upstream recalculates Life, Mana and Spirit a second time into the same breakdown, which
-- appends its steps again after the base line. An exactly repeated block of steps is shown once.
local function unrepeat(lines)
    local tail = #lines - 1
    if tail < 2 or tail % 2 ~= 0 then return lines end
    local half = tail / 2
    for i = 2, half + 1 do
        if lines[i] ~= lines[i + half] then return lines end
    end
    local out = {}
    for i = 1, half + 1 do out[i] = lines[i] end
    return out
end

-- One cell's breakdown, as upstream CalcBreakdownControl lays it out: text lines and tables.
local function breakdown(request)
    return with_view(request, function(tab, actor)
        local path = request.path
        if request.stat then
            path = path_for_stat(tab, actor, request.stat)
            if not path then return {stat = request.stat, missing = true, sections = {}} end
        end
        local colData, rowData, subSection = cell_at(tab, path)
        local control = tab.controls.breakdown
        control.sourceData = nil
        control:SetBreakdownData(colData)
        local sections = {}
        for _, section in ipairs(control.shown and control.sectionList or {}) do
            if section.type == "TEXT" then
                local lines = {}
                for _, line in ipairs(section.lines) do lines[#lines + 1] = text(line) or "" end
                lines = unrepeat(lines)
                sections[#sections + 1] = {type = "text", lines = lines}
            elseif section.type == "TABLE" then
                local columns = {}
                for i, col in ipairs(section.colList) do columns[i] = {label = text(col.label) or "", right = col.right or nil} end
                sections[#sections + 1] = {type = "table", label = text(section.label), footer = text(section.footer),
                    columns = columns, rows = serial_rows(section.rowList, section.colList), total = #section.rowList}
            elseif section.type == "RADIUS" then
                sections[#sections + 1] = {type = "text", lines = {"Area radius: " .. tostring(section.radius)}}
            end
        end
        control.sourceData = nil
        control.sectionList = {}
        local ok, value = pcall(formatCalcStr, colData.format, actor, colData)
        return {path = path, stat = request.stat, label = text(rowData.label), group = text(subSection.label),
            value = ok and text(value) or "", sections = sections}
    end)
end

LuminaCalcs = {
    handlers = {
        calcs = calcs,
        breakdown = breakdown,
    },
}
