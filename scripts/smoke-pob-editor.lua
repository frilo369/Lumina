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
        assert(main.mode == "BUILD" and build.spec.curClassName == "Ranger","Fixture did not open")
        assert(build.controls.luminaCompare,"Editor skin did not initialize")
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
