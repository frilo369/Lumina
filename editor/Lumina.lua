-- Native chrome for Lumina's pinned PoB2 editor. Coordinates use PoB's virtual pixels.
local skin = {}
local image, stone, overview
local gold, ivory, muted = "^xF3D59E", "^xFAF4E8", "^xA4B5C5"
local blue, green, red = "^xB4D8FF", "^xBFE1A0", "^xFFAA9E"
local tabs = {
    {"modeTree", 88}, {"modeSkills", 88}, {"modeItems", 88}, {"modeCalcs", 88},
    {"modeNotes", 88}, {"modeConfig", 146}, {"modeImport", 166}, {"modeCompare", 102}, {"modeParty", 82},
}
local tools = {
    {"back", 76}, {"save", 68}, {"saveAs", 96}, {"levelScalingButton", 90, "Level mode"},
    {"characterLevel", 114, "Level"}, {"classDrop", 136, "Class"},
    {"ascendDrop", 148, "Ascendancy"}, {"buildLoadouts", 162, "Loadout"},
}

local function large()
    return main.screenW >= 1750
end

local function textSize()
    return large() and 22 or 19
end

local function rect(x, y, w, h, r, g, b, a)
    if w <= 0 or h <= 0 then return end
    SetDrawColor(r, g, b, a or 1)
    DrawImage(nil, x, y, w, h)
end

local function panel(x, y, w, h, titleBar)
    rect(x, y, w, h, .22, .31, .37)
    if titleBar then
        rect(x+1, y+1, w-2, h-2, .09, .15, .20)
    else
        rect(x+1, y+1, w-2, h-2, .065, .10, .14)
    end
end

local function label(x, y, size, txt, align, font)
    SetDrawColor(1, 1, 1)
    DrawString(x, y, align or "LEFT", size, font or "VAR", txt)
end

local function title(x, y, size, txt, align)
    label(x, y, size, txt, align, "FONTIN")
end

local fitted = LoadModule("Modules/LuminaControls").fit

local function button(self, viewPort, noTooltip)
    local x, y = self:GetPos()
    local w, h = self:GetSize()
    local enabled = self:IsEnabled()
    local selected = self:GetProperty("locked")
    local hovered = enabled and self:IsMouseOver()
    local size = math.min(textSize(), h - (h < 28 and 5 or 9))
    panel(x, y, w, h, true)
    if selected then
        rect(x+1, y+1, w-2, h-2, .10, .23, .25)
        rect(x+1, y+h-4, w-2, 3, .51, .87, .81)
    elseif hovered then
        rect(x+1, y+1, w-2, h-2, .15, .23, .29)
    elseif not enabled then
        rect(x+1, y+1, w-2, h-2, .10, .11, .12)
    end
    local color = enabled and ((selected or hovered) and gold or ivory) or "^x8D8E91"
    label(x+w/2, y+(h-size)/2, size, color..fitted(self:GetProperty("label"), size, w-10), "CENTER_X")
    if self:IsMouseOver() and not noTooltip then
        SetDrawLayer(nil, 100)
        self:DrawTooltip(x, y, w, h, viewPort)
        SetDrawLayer(nil, 0)
    end
end

local function place(control, x, y, w, h)
    if control.anchor.point ~= "TOPLEFT" or control.anchor.other ~= nil or control.anchor.otherPoint ~= "TOPLEFT" or control.anchor.collapse or control.x ~= x or control.y ~= y
        or control.width ~= w or control.height ~= h then
        control:SetAnchor("TOPLEFT", nil, "TOPLEFT", x, y)
        control.width, control.height = w, h
        control.luminaAnchored = control.anchor
    end
end

local function shortWindow()
    return main.screenH<700
end

local function summaryWidth(build)
    if build.viewMode=="CALCS" and main.screenW<1068 then return 0 end
    if large() then return 386 end
    return main.screenW >= 1024 and 336 or 296
end

local function railWidth(build)
    if build.viewMode ~= "TREE" or main.screenW < 1200 or main.screenH < 590 then return 0 end
    return large() and 385 or 304
end

local function toolbarWidth()
    local width = 0
    for _, item in ipairs(tools) do width = width + item[2] + 6 end
    return width - 6
end

local function tabWidth()
    local width = 0
    for _, item in ipairs(tabs) do width = width + item[2] + 5 end
    return width - 5
end

local function toolbarTop()
    if main.screenW >= toolbarWidth()+312 then return 24 end
    return 65
end

local function tabsTop()
    return toolbarTop() + (main.screenW < toolbarWidth()+24 and 99 or 42)
end

local function headerHeight()
    return tabsTop() + (main.screenW < tabWidth()+24 and 88 or 49)
end

local function section(x, y, w, size, caption)
    panel(x, y, w, size+12, true)
    title(x+10, y+6, size, gold..caption)
end

local function number(n)
    if type(n) ~= "number" then return "-" end
    if math.abs(n) >= 1e12 then return string.format("%.2g",n) end
    for _, unit in ipairs({{1e9,"B"},{1e6,"M"},{1e4,"k"}}) do
        if math.abs(n) >= unit[1] then
            local divisor = unit[2]=="k" and 1e3 or unit[1]
            return string.format("%.2f",n/divisor):gsub("0+$",""):gsub("%.$","")..unit[2]
        end
    end
    return string.format("%.1f",n):gsub("%.0$","")
end

local function scrollPane(control, vp, total)
    local x,y = control:GetPos()
    local w,h = control:GetSize()
    local scroll = control.controls.scrollBar
    scroll:SetContentDimension(total, h-4)
    control:DrawControls(vp)
    local width = scroll:IsEnabled() and w-22 or w-4
    SetViewport(x+2,y+2,width,h-4)
    return width, scroll.offset
end

local function nodeOf(build)
    return build.spec.nodes[build.luminaNode or false]
end
local function setupSummary(build)
    local box = build.controls.statBox
    local groups = {
        {"Offense", {"Average hit","AverageHit"},{"Hit DPS","TotalDPS"},{"Crit chance","PreEffectiveCritChance","%"},{"Hit chance","HitChance","%"}},
        {"Defense", {"Life","Life"},{"Energy shield","EnergyShield"},{"Armour","Armour"},{"Evasion","Evasion"}},
        {"Resistances", {"Fire","FireResist","%",red},{"Cold","ColdResist","%",blue},{"Lightning","LightningResist","%",gold},{"Chaos","ChaosResist","%","^xDDB5EE"}},
        {"Attributes", {"Strength","Str",nil,red},{"Dexterity","Dex",nil,green},{"Intelligence","Int",nil,blue}},
        {"Utility", {"Mana regeneration","ManaRegenRecovery"},{"Spirit","Spirit"}},
    }
    box.controls.scrollBar.shown = function(ctl) return ctl:IsEnabled() end
    local revision, rows, fullList, sourceList, sourceCount, size
    box.Draw = function(self, vp)
        local body = textSize()
        local out = build.calcsTab.mainOutput or {}
        if revision ~= build.outputRevision or size ~= body or not rows or sourceList ~= self.list or sourceCount ~= #self.list then
            rows, fullList, revision, size = {}, {}, build.outputRevision, body
            sourceList, sourceCount = self.list, #self.list
            for _, group in ipairs(groups) do
                table.insert(rows, {height=body+14, title=group[1]})
                for i=2,#group do
                    local name,key,suffix,tone = unpack(group[i], 1, 4)
                    if key == "ChaosResist" and out.ChaosInoculation then
                        table.insert(rows, {height=body+7, name=(tone or ivory)..name, value=green.."Immune"})
                    else
                        local n = out[key]
                        if type(n)=="number" then
                            table.insert(rows, {height=body+7, name=(tone or ivory)..name,
                                value=(suffix and n<0 and red or ivory)..number(n)..(suffix or "")})
                        end
                    end
                end
                table.insert(rows, {height=8})
            end
            for _, stat in ipairs(self.list) do
                table.insert(fullList, {height=stat[1] and body+8 or 8, name=stat[1], value=stat[2], source=stat})
            end
        end
        local boxX, boxY = self:GetPos()
        local boxW, height = self:GetSize()
        if height<10 then return end
        local list = build.luminaAllStats and fullList or rows
        local total = 0
        for _, row in ipairs(list) do total = total+row.height end
        local inside, offset = scrollPane(self, vp, total)
        self.hoveredLine = nil
        local cursorX, cursorY = GetCursorPos()
        local overBox = build.luminaAllStats and cursorX >= boxX + 2 and cursorX < boxX + inside and cursorY >= boxY + 2 and cursorY < boxY + height - 2
        local y = -offset
        for _,row in ipairs(list) do
            if y+row.height>=0 and y<height then
                if row.title then
                    section(0, y, inside, body+1, row.title)
                elseif row.name then
                    local rowTop = boxY + 2 + y
                    local hovered = overBox and cursorY >= rowTop and cursorY < rowTop + row.height
                    if hovered and row.source then
                        self.hoveredLine = { line = row.source, x = boxX, y = rowTop, width = boxW }
                    end
                    if hovered then
                        rect(0, y, inside, row.height-1, .16, .19, .22)
                    else
                        rect(0, y, inside, row.height-1, .105, .119, .132)
                    end
                    local valueWidth = row.value and DrawStringWidth(body,"VAR",row.value) or 0
                    label(10, y+4, body, fitted(row.name, body, inside-30-valueWidth))
                    if row.value then label(inside-10, y+4, body, row.value, "RIGHT_X") end
                end
            end
            y = y+row.height
        end
        SetViewport()
    end
    local c = build.controls
    c.luminaStats = new("ButtonControl"):ButtonControl(nil,{0,0,110,30},"All stats",function()
        build.luminaAllStats = not build.luminaAllStats
        box.controls.scrollBar:SetOffset(0)
        c.luminaStats.label = build.luminaAllStats and "Overview" or "All stats"
    end)
    c.luminaStats.Draw = button
end

local function inspectorRows(build, node, body, w)
    local rows, height = {}, 8
    local contentWidth = w-28
    local function add(size, text, color, heading)
        local line = ""
        for word in text:gmatch("%S+") do
            local nextLine = line=="" and word or line.." "..word
            if line~="" and DrawStringWidth(size,"VAR",nextLine)>contentWidth-20 then
                table.insert(rows, {y=height, size=size, text=color..line, heading=heading})
                height,line = height+size+7,word
            else
                line = nextLine
            end
        end
        table.insert(rows, {y=height, size=size, text=color..fitted(line,size,contentWidth-20), heading=heading})
        height = height+size+(heading and 14 or 7)
    end
    add(body+2,build.luminaPinned and "Pinned node" or "Selected node",gold,true)
    if not node then
        add(body,"Hover a passive to inspect it. Alt-click a node to pin it.",muted)
    else
        local name = node.dn or node.name or "Passive"
        local asset = node.icon and build.spec.tree:GetAssetByName(node.icon)
        if asset and asset.found then
            table.insert(rows,{y=height+2,asset=asset})
            table.insert(rows,{y=height+13,size=body,text=gold..(node.type or "Passive"),x=64})
            height = height+53
        end
        local granted = build.calcsTab.mainEnv and build.calcsTab.mainEnv.grantedPassives and build.calcsTab.mainEnv.grantedPassives[node.id]
        add(body+3,name,ivory)
        add(body,node.alloc and "Allocated" or granted and "Granted (Anoint)" or "Unallocated",(node.alloc or granted) and green or muted)
        height = height+5
        for _,line in ipairs(node.sd or {}) do add(body,line,blue) end
        if not node.alloc and node.path then
            local path = #node.intuitiveLeapLikesAffecting>0 and {node} or build.spec:GetEffectiveAllocationPath(node)
            if path then
                local cost = #path
                height = height+4
                add(body,"Path cost: "..cost..(cost==1 and " node" or " nodes"),ivory)
            end
        end
        local comparison = build.luminaComparison
        if comparison and comparison.node == node and comparison.revision == build.outputRevision then
            height = height+9
            add(body+1,node.alloc and "Refund comparison" or granted and "Remove granted node" or "Node comparison",gold,true)
            local function readStat(out, key)
                if key == "MinionDPS" then return out and out.Minion and out.Minion.CombinedDPS end
                return out and out[key]
            end
            local hasFullDps = type(comparison.base.SkillDPS) == "table" and #comparison.base.SkillDPS > 0
            local stats = {}
            if hasFullDps then table.insert(stats, {"Full DPS","FullDPS"}) end
            table.insert(stats, {"Damage/s","CombinedDPS"})
            table.insert(stats, {"Minion DPS","MinionDPS"})
            for _, item in ipairs({
                {"Effective HP","TotalEHP"},{"Life","Life"},{"Energy Shield","EnergyShield"},
                {"Armour","Armour"},{"Evasion","Evasion"},{"Mana","Mana"},{"Spirit","Spirit"},
                {"Fire Res","FireResist"},{"Cold Res","ColdResist"},{"Lightning Res","LightningResist"},{"Chaos Res","ChaosResist"},
                {"Strength","Str"},{"Dexterity","Dex"},{"Intelligence","Int"}
            }) do
                table.insert(stats, item)
            end
            local first = #rows
            for _,stat in ipairs(stats) do
                local a,b = readStat(comparison.base, stat[2]), readStat(comparison.after, stat[2])
                if a and b and math.abs(a-b)>.0001 then
                    if first==#rows then
                        table.insert(rows,{y=height,size=body-1,before=muted.."Before",after=muted.."After"})
                        height = height+body+8
                    end
                    table.insert(rows,{y=height,size=body,text=ivory..stat[1],before=ivory..number(a),
                        after=(b>a and green or red)..number(b),band=true})
                    height = height+body+8
                end
            end
            if #rows==first then add(body,"No change to listed stats.",muted) end
        end
    end
    return rows, height
end

local function drawInspector(build, control, vp)
    local w,h = control:GetSize()
    if h<24 then return end
    local x,y = control:GetPos()
    panel(x, y, w, h)
    local body = textSize()
    local viewer = build.treeTab.viewer
    local dragging = viewer.dragging
    local cached = control.luminaRows
    -- Keep the last inspected node stable while panning, rather than wrapping
    -- text and recomputing a path for every passive passing under the pointer.
    if not dragging or not cached or cached.width ~= w or cached.font ~= body then
        local node = nodeOf(build)
        local comparison = build.luminaComparison
        local path = node and node.path
        local allocated = node and node.alloc
        if not cached or cached.node ~= node or cached.width ~= w or cached.font ~= body
            or cached.pinned ~= build.luminaPinned or cached.spec ~= build.spec
            or cached.revision ~= build.outputRevision or cached.path ~= path
            or cached.allocated ~= allocated or cached.mode ~= build.spec.allocMode
            or cached.comparison ~= comparison then
            local rows, height = inspectorRows(build, node, body, w)
            cached = {rows=rows, height=height, node=node, width=w, font=body,
                pinned=build.luminaPinned, spec=build.spec, revision=build.outputRevision,
                path=path, allocated=allocated, mode=build.spec.allocMode, comparison=comparison}
            control.luminaRows = cached
        end
    end
    local node, rows, height = cached.node, cached.rows, cached.height
    local scroll = control.controls.scrollBar
    if control.node ~= node then
        control.node = node
        scroll:SetOffset(0)
    end
    local inside,offset = scrollPane(control,vp,height+5)
    for _,row in ipairs(rows) do
        local at = row.y-offset
        if at>-56 and at<h then
            if row.asset then
                SetDrawColor(1,1,1)
                DrawImage(row.asset.handle,10,at,44,44,unpack(row.asset))
            else
                if row.heading then
                    rect(5,at,inside-10,row.size+7,.16,.143,.11)
                elseif row.band then
                    rect(5,at,inside-10,row.size+6,.106,.124,.145)
                end
                if row.text then label(row.x or 11,at+2,row.size,row.text) end
                if row.before then
                    label(inside-88,at+2,row.size,row.before,"RIGHT_X")
                    label(inside-13,at+2,row.size,row.after,"RIGHT_X")
                end
            end
        end
    end
    SetViewport()
end

local function pointPairs(str)
    local rows = {}
    for used,max in StripEscapes(str or ""):gmatch("(%d+)%s*/%s*(%d+)") do
        rows[#rows + 1] = {used, max}
    end
    return rows
end

local function pointMode(control, x, y)
    local left,top = control:GetPos()
    local w,h = control:GetSize()
    if x<left or x>=left+w or y<top or y>=top+h then return end
    if y<top+h/2 then
        if x<left+w/2 then return 0 end
        return
    end
    local count = #pointPairs(control.str)
    if count >= 5 then
        local col = math.floor((x - left) / (w / 3))
        return math.max(1, math.min(3, col + 1))
    end
    return x<left+w/2 and 1 or 2
end

function skin.selectPointMode(build,x,y)
    if not x then x,y = GetCursorPos() end
    local mode = pointMode(build.controls.pointDisplay,x,y)
    if mode then build.spec.allocMode = mode end
end

local function setup(build)
    local c = build.controls
    if c.luminaFind then return end
    if not image then
        image = NewImageHandle()
        image:Load("Assets/LuminaCitadel.jpg")
        stone = NewImageHandle()
        stone:Load("Assets/LuminaStone.jpg")
        overview = NewImageHandle()
        overview:Load("Assets/LuminaPlanner.jpg")
    end
    c.characterLevel.prompt = nil
    c.characterLevel.inactiveCol = ivory
    local pointsTip = new("Tooltip"):Tooltip()
    c.pointDisplay.Draw = function(ctl)
        local x,y = ctl:GetPos()
        local width,height = ctl:GetSize()
        local halfW,halfH = width/2,height/2
        local pairsList = pointPairs(ctl.str)
        local five = #pairsList >= 5
        local labels = five and {"Passives","Weapon set I","Weapon set II","Weapon set III","Ascendancy"}
            or {"Passives","Weapon set I","Weapon set II","Ascendancy"}
        local shortLabels = five and {"Passives","Wpn I","Wpn II","Wpn III","Ascendancy"}
            or {"Passives","Weapon I","Weapon II","Ascendancy"}
        local tinyLabels = five and {"Pass","I","II","III","Asc"} or {"Pass","I","II","Asc"}
        local tones = five and {gold,red,green,blue,blue} or {gold,red,green,blue}
        local hovered = pointMode(ctl,GetCursorPos())
        panel(x,y,width,height)
        rect(x+halfW,y+5,1,five and halfH-6 or height-10,.30,.27,.21)
        rect(x+6,y+halfH,width-12,1,.30,.27,.21)
        if five then
            local third = width/3
            rect(x+third,y+halfH+4,1,halfH-9,.30,.27,.21)
            rect(x+third*2,y+halfH+4,1,halfH-9,.30,.27,.21)
        end
        for index, pair in ipairs(pairsList) do
            local used, max = pair[1], pair[2]
            local px, py, cellW, modeIndex
            if five then
                if index == 1 then px, py, cellW, modeIndex = x, y, halfW, 0
                elseif index == 5 then px, py, cellW, modeIndex = x+halfW, y, halfW, 4
                else
                    local third = width/3
                    px, py, cellW, modeIndex = x+(index-2)*third, y+halfH, third, index-1
                end
            else
                local columns, rows = {0,0,1,1}, {0,1,1,0}
                px, py, cellW, modeIndex = x+columns[index]*halfW, y+rows[index]*halfH, halfW, index-1
            end
            local active = modeIndex == build.spec.allocMode and modeIndex < (five and 4 or 3)
            if active or hovered == modeIndex then
                rect(px+2,py+2,cellW-4,halfH-4,.163,.142,.105)
            end
            if active then rect(px+2,py+6,3,halfH-12,.94,.70,.36) end
            local value = used.." / "..max
            local valueSize = five and modeIndex >= 1 and modeIndex <= 3 and 15 or 17
            local labelSize = five and modeIndex >= 1 and modeIndex <= 3 and 14 or 16
            local available = cellW-(five and modeIndex >= 1 and modeIndex <= 3 and 22 or 27)-DrawStringWidth(valueSize,"VAR BOLD",value)
            local name = DrawStringWidth(labelSize,"VAR",labels[index])<=available and labels[index]
                or DrawStringWidth(labelSize,"VAR",shortLabels[index])<=available and shortLabels[index]
                or tinyLabels[index]
            label(px+10,py+(halfH-labelSize)/2,labelSize,(active and tones[index] or ivory)..fitted(name,labelSize,available))
            local countColor = tonumber(used)>tonumber(max) and red or ivory
            label(px+cellW-8,py+(halfH-valueSize)/2,valueSize,countColor..value,"RIGHT_X","VAR BOLD")
        end
        if ctl:IsMouseInBounds() then
            SetDrawLayer(nil,10)
            pointsTip:Clear()
            pointsTip:AddLine(17,ctl.req or "")
            if hovered and labels[hovered+1] then pointsTip:AddLine(17,"Select "..labels[hovered+1].." allocation") end
            pointsTip:Draw(x,y,width,height,main.viewPort)
            SetDrawLayer(nil,0)
        end
    end
    setupSummary(build)
    c.buildName.shown = false
    build.luminaNode, build.luminaComparison = nil,nil
    for key,ctl in pairs(c) do
        if key=="pointDisplay" or key=="statBox" or key=="statBoxAnchor" or key=="warnings" or
            key=="mainSocketGroup" or key=="statSet" or key=="luminaStats" or key:match("^mainSkill") then
            local isShown = ctl.IsShown
            ctl.IsShown = function(control)
                return summaryWidth(build)>0 and isShown(control)
            end
        end
    end
    c.back.label = "Builds"
    c.modeImport.label = "Import / Export"
    for _,t in ipairs(tabs) do c[t[1]].Draw = button end
    for _,id in ipairs({"back","save","saveAs","levelScalingButton"}) do c[id].Draw = button end
    c.luminaFind = new("ButtonControl"):ButtonControl(nil,{0,0,0,24},"Find on tree",function()
        local n = nodeOf(build)
        if n then
            build.treeTab.jumpToX,build.treeTab.jumpToY,build.treeTab.jumpToNode = n.x,n.y,true
        end
    end)
    c.luminaCompare = new("ButtonControl"):ButtonControl(nil,{0,0,0,24},"Compare node",function()
        local n = nodeOf(build)
        if not n then return end
        local calc,base = build.calcsTab:GetMiscCalculator(build)
        local granted = build.calcsTab.mainEnv and build.calcsTab.mainEnv.grantedPassives and build.calcsTab.mainEnv.grantedPassives[n.id]
        local modifier
        if n.alloc then
            local removed = {[n] = true}
            for _, dep in ipairs(n.depends or {}) do removed[dep] = true end
            modifier = {removeNodes = removed}
        elseif granted then
            modifier = {removeNodes = {[n.id] = true}}
        else
            local path = n.intuitiveLeapLikesAffecting and #n.intuitiveLeapLikesAffecting > 0 and {n}
                or (n.path and build.spec:GetEffectiveAllocationPath(n))
                or {n}
            local added = {}
            for _, pn in ipairs(path) do added[pn] = true end
            modifier = {addNodes = added}
        end
        build.luminaComparison = {node=n,revision=build.outputRevision,base=base,after=calc(modifier)}
    end)
    c.luminaApply = new("ButtonControl"):ButtonControl(nil,{0,0,0,24},"Allocate path",function()
        build.luminaApply = nodeOf(build)
    end)
    c.luminaApply.label = function()
        local n = nodeOf(build)
        return n and n.alloc and "Refund node" or "Allocate path"
    end
    c.luminaSearch = new("EditControl"):EditControl(nil,{0,0,0,22},"",nil,"%c",100,function(buf)
        build.treeTab.controls.treeSearch:SetText(buf,true)
    end, nil, nil, true)
    c.luminaSearch:SetPlaceholder(muted.."Name or modifier")
    c.luminaSearch.inactiveCol = ivory
    c.luminaSearch.shown = function() return railWidth(build)>0 end
    c.luminaFit = new("ButtonControl"):ButtonControl(nil,{0,0,0,24},"Whole tree",function()
        local v = build.treeTab.viewer
        v.zoomLevel,v.zoom,v.zoomX,v.zoomY = 2,1.2^2,0,0
    end)
    for _,ctl in ipairs({c.luminaFind,c.luminaCompare,c.luminaApply,c.luminaFit}) do
        ctl.Draw = button
        ctl.shown = function() return railWidth(build)>0 end
        ctl.enabled = function() return nodeOf(build) ~= nil end
    end
    for _,step in ipairs({-1,1}) do
        local ctl = new("ButtonControl"):ButtonControl(nil,{0,0,26,25},step==-1 and "-" or "+",function()
            local v = build.treeTab.viewer
            local level = math.max(0,math.min(20,v.zoomLevel+step))
            local scale = 1.2^level
            v.zoomX,v.zoomY = v.zoomX*scale/v.zoom,v.zoomY*scale/v.zoom
            v.zoomLevel,v.zoom = level,scale
        end)
        ctl.Draw = button
        ctl.shown = c.luminaFit.shown
        c[step==-1 and "luminaOut" or "luminaIn"] = ctl
    end
    skin.styleFooter(main)
    c.luminaInspector = new("TextListControl"):TextListControl(nil,{0,0,0,0})
    c.luminaInspector.shown = c.luminaFit.shown
    c.luminaInspector.controls.scrollBar.shown = function(ctl) return ctl:IsEnabled() end
    c.luminaInspector.Draw = function(ctl,vp) drawInspector(build,ctl,vp) end
    c.luminaFit.enabled = true
    c.luminaApply.enabled = function()
        local n = nodeOf(build)
        if not n or not (n.type=="Normal" or n.type=="Notable" or n.type=="Keystone" or n.type=="Socket") then return false end
        if not (n.alloc or n.path) then return false end
        local isGlobal = n.type == "Keystone" or n.type == "Socket" or n.containJewelSocket
        if isGlobal and build.spec.allocMode > 0 then
            if not n.alloc or n.allocMode == 0 then return false end
        end
        if n.ascendancyName and build.spec.allocMode > 0 then return false end
        return true
    end
end

function skin.styleFooter(target)
    if not target or not target.controls or not target.controls.options or not target.controls.about then return end
    target.controls.options.Draw, target.controls.about.Draw = button, button
    target.controls.options.width, target.controls.options.height = 84,30
    target.controls.about.x, target.controls.about.height = 90,30
    if target.controls.forkLabel then target.controls.forkLabel.shown = false end
    if target.controls.versionLabel then
        target.controls.versionLabel.x, target.controls.versionLabel.y, target.controls.versionLabel.height = 184, -9, 17
        target.controls.versionLabel.label = muted.."PoB2 "..launch.versionNumber
    end
    target.luminaFooterStyled = true
end
function skin.layout(build)
    setup(build)
    local c, w = build.controls, main.screenW
    local hh, side, right = headerHeight(), summaryWidth(build), railWidth(build)
    main.luminaFooterWidth = side>0 and side or 312
    local footer = main.controls
    footer.forkLabel.shown = false
    footer.versionLabel.x,footer.versionLabel.y,footer.versionLabel.height = 184,-9,17
    footer.versionLabel.label = muted.."PoB2 "..launch.versionNumber
    local x = w>=toolbarWidth()+312 and 290 or 12
    local y = toolbarTop()
    for _,item in ipairs(tools) do
        if x+item[2]>w-10 then x,y = 12,y+56 end
        place(c[item[1]],x,y,item[2],32)
        x = x+item[2]+6
    end

    local tabY = tabsTop()
    x = math.max(12,math.floor((w-tabWidth())/2))
    for i,item in ipairs(tabs) do
        if i==6 and w<tabWidth()+24 then x,tabY = 12,tabY+41 end
        place(c[item[1]],x,tabY,item[2],37)
        x = x+item[2]+5
    end

    local pointsY = hh+(shortWindow() and 120 or 152)
    local pointsHeight = shortWindow() and 58 or 66
    place(c.pointDisplay,12,pointsY,math.max(0,side-24),pointsHeight)
    build.anchorSideBar.x,build.anchorSideBar.y = 12,pointsY+pointsHeight+13
    c.mainSkillLabel.y, c.mainSkillLabel.height = 0, textSize()
    c.mainSkillLabel.label = gold.."Main skill"
    c.statBox.width = side-24
    for _,key in ipairs({"mainSocketGroup","mainSkill","statSet","mainSkillPart","mainSkillMinionSkill","mainSkillMinionSkillStatSet"}) do
        c[key].height = large() and 29 or 25
        c[key].width = side-24
    end
    c.mainSkillMinion.height = 26
    c.mainSkillMinion.width = side-164
    c.mainSkillMinionLibrary.width, c.mainSkillBeastLibrary.width = 138,138
    place(c.luminaStats,side-122,pointsY+pointsHeight+7,110,26)

    if right>0 then
        local px, bottom = w-right+12, main.screenH
        local inside, half = right-24, (right-31)/2
        place(c.luminaInspector,px-5,hh+7,inside+10,bottom-hh-241)
        place(c.luminaApply,px,bottom-185,inside,34)
        place(c.luminaFind,px,bottom-145,half,34)
        place(c.luminaCompare,px+7+half,bottom-145,half,34)
        place(c.luminaSearch,px,bottom-68,inside,31)
        place(c.luminaOut,px,bottom-34,37,30)
        place(c.luminaFit,px+43,bottom-34,inside-86,30)
        place(c.luminaIn,w-49,bottom-34,37,30)
    end
    local query = build.treeTab.viewer.searchStr or ""
    if not c.luminaSearch.hasFocus and c.luminaSearch.buf ~= query then c.luminaSearch:SetText(query) end
end

function skin.treeControls(tree, available)
    local c = tree.controls
    local compact = available<720
    local height = compact and 23 or 26
    for _,name in ipairs({"specSelect","compareSelect","reset","versionSelect","treeSearch",
        "nodePowerMaxDepthSelect","nodePowerMaxDepthCustom","treeHeatMapStatSelect","powerReport"}) do
        c[name].height = height
    end
    c.specSelect.enableChangeBoxWidth = false
    c.specSelect.width = compact and 134 or 169
    c.compareSelect.enableChangeBoxWidth = false
    c.compareSelect.x = 5
    c.compareSelect.width = compact and 114 or 160
    if c.powerReportList then
        c.powerReportList.width = math.min(700, math.max(360, available - 16))
    end
    c.reset.Draw = button
    c.reset.label = "Reset"
    c.reset.width = 68
    c.versionText.height = height-4
    c.versionSelect.enableChangeBoxWidth = false
    c.versionSelect.width = 70
    c.treeSearch.width = compact and 178 or 227
    c.treeSearch.prompt = nil
    if c.treeSearch.placeholder ~= muted.."Search passives" then c.treeSearch:SetPlaceholder(muted.."Search passives") end
    c.treeSearch.inactiveCol = ivory
    c.nodePowerMaxDepthSelect.width = tree.isCustomMaxDepth and 90 or 61
    for _,name in ipairs({"compareCheck","treeHeatMap"}) do
        local ctl = c[name]
        ctl.width,ctl.height = height,height
        ctl.labelWidth = DrawStringWidth(height-4,"VAR",ctl.label)+7
    end
    c.compareCheck.x = c.compareCheck.labelWidth+8
end

function skin.viewport(build)
    local x, y = summaryWidth(build), headerHeight()
    local footer = x==0 and 49 or 0
    return {x=x,y=y,width=main.screenW-x-railWidth(build),height=main.screenH-y-footer}
end

function skin.draw(build,v)
    local w,y = main.screenW,v.y
    local out = build.calcsTab.mainOutput or {}
    panel(0,0,w,y)
    SetDrawColor(.55,.55,.55)
    DrawImage(stone,1,1,w-2,y-2)
    SetDrawColor(.72,.74,.78)
    DrawImage(image,1,1,w-2,y-2,0,.29,1,.29+math.min(.66,3*y/w))
    title(13,5,16,gold.."LUMINA")
    title(12,23,30,ivory.."Path of Building 2")

    for _,item in ipairs(tools) do
        if item[3] then
            local fx,fy = build.controls[item[1]]:GetPos()
            rect(fx,fy-20,item[2],19,.04,.047,.057,.92)
            label(fx+4,fy-19,16,gold..item[3])
        end
    end
    rect(0,y-6,w,1,.78,.61,.35)
    rect(0,y-5,w,4,.105,.097,.081)

    local side = v.x
    if side==0 then return end
    local compact = shortWindow()
    local cover, tileTop, tileHeight = compact and 50 or 65, compact and 62 or 79, compact and 50 or 63
    panel(0,y,side,main.screenH-y)
    SetDrawColor(.78,.78,.78)
    DrawImage(overview,12,y+7,side-24,cover,0,.29,1,.77)
    rect(12,y+7,side-24,cover,.026,.032,.038,.70)
    local name = fitted(build.buildName or "Unnamed build",23,side-38)
    label(21,y+(compact and 9 or 12),23,ivory..name)
    local desc = (build.spec.curClassName or "").."  /  Level "..tostring(build.characterLevel)
    local descY = y+(compact and 34 or 43)
    local unsavedReserve = build.unsaved and (DrawStringWidth(17, "VAR", "Unsaved") + 10) or 0
    label(21,descY,17,muted..fitted(desc, 17, side-42-unsavedReserve))
    if build.unsaved then label(side-21,descY,17,gold.."Unsaved","RIGHT_X") end

    local heroDpsLabel, heroDpsVal = "DPS", out.CombinedDPS
    if type(out.SkillDPS) == "table" and #out.SkillDPS > 0 and (out.FullDPS or 0) > 0 then
        heroDpsLabel, heroDpsVal = "Full DPS", out.FullDPS
    elseif out.Minion and (out.Minion.CombinedDPS or 0) > 0 and (not heroDpsVal or heroDpsVal <= 0) then
        heroDpsLabel, heroDpsVal = "Minion DPS", out.Minion.CombinedDPS
    elseif (not heroDpsVal or heroDpsVal <= 0) and (out.TotalDot or 0) > 0 then
        heroDpsLabel, heroDpsVal = "DoT DPS", out.TotalDot
    end
    local metrics = {{heroDpsLabel,heroDpsVal,gold},{"Effective HP",out.TotalEHP,green},{"Mana",out.Mana,blue}}
    local tile = (side-24)/3
    local baseY = y+tileTop
    panel(12,baseY,side-24,tileHeight)
    local captionSize = compact and 16 or 17
    local metricSize = compact and 26 or 30
    for i,metric in ipairs(metrics) do
        local x = 12+(i-1)*tile
        if i>1 then rect(x,baseY+8,1,tileHeight-16,.35,.30,.23) end
        local caption = DrawStringWidth(captionSize,"VAR",metric[1])<=tile-12 and metric[1] or (i==2 and "EHP" or "DPS")
        label(x+tile/2,baseY+(compact and 4 or 7),captionSize,ivory..caption,"CENTER_X")
        local value = fitted(number(metric[2]),metricSize,tile-12)
        label(x+tile/2,baseY+(compact and 20 or 25),metricSize,metric[3]..value,"CENTER_X","VAR BOLD")
    end

    local right = railWidth(build)
    if right>0 then
        local x, bottom = w-right, main.screenH
        local viewer = build.treeTab.viewer
        local pinned = build.luminaPinned
        if pinned and build.spec.nodes[pinned.id] ~= pinned then build.luminaPinned = nil end
        local inspected = build.luminaPinned or viewer.hoverNode
        if inspected then build.luminaNode = inspected.id end
        panel(x,y,right,bottom-y)
        panel(x+5,bottom-225,right-10,120)
        section(x+6,bottom-224,right-12,19,"Quick actions")
        panel(x+5,bottom-99,right-10,97)
        section(x+6,bottom-98,right-12,18,"Search passives")
    end
    rect(v.x,v.y,v.width,1,.64,.50,.29)
    rect(v.x,v.y+1,1,v.height-1,.49,.38,.23)
    rect(v.x+v.width-1,v.y+1,1,v.height-1,.49,.38,.23)
end
return skin
