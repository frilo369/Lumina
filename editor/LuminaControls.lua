
-- Shared colors and text metrics for Lumina's native PoB controls.
local ui = {
    edge = {.34,.32,.28},
    focus = {.90,.69,.40},
    panel = {.084,.097,.11},
    field = {.052,.065,.078},
    hover = {.15,.162,.173},
    selected = {.23,.18,.104},
    disabled = {.075,.082,.092},
    text = {.95,.927,.89},
    muted = {.71,.71,.70},
}
local utf8 = require("lua-utf8")

function ui.rect(x,y,w,h,color)
    if w<=0 or h<=0 then return end
    SetDrawColor(unpack(color))
    DrawImage(nil,x,y,w,h)
end

function ui.frame(x,y,w,h,interior,border)
    ui.rect(x,y,w,h,border or ui.edge)
    ui.rect(x+1,y+1,w-2,h-2,interior or ui.panel)
end

local function fit(text,size,width,font)
    text = tostring(text or "")
    font = font or "VAR"
    if width<=0 then return "" end
    if DrawStringWidth(size,font,text)<=width then return text end
    if DrawStringWidth(size,font,"...")>width then return "" end
    local first,last = 1,utf8.len(text) or #text
    while first<=last do
        local middle=math.floor((first+last)/2)
        if DrawStringWidth(size,font,utf8.sub(text,1,middle).."...")<=width then
            first=middle+1
        else
            last=middle-1
        end
    end
    local clipped = utf8.sub(text,1,last)
    return (clipped:gsub("%^x%x?%x?%x?%x?%x?$",""):gsub("%^$","")).."..."
end

-- Keep the render path cheap for button labels, metrics and list headings.
-- A bounded cache resets as a unit so search text cannot accumulate forever.
local fitted, entryCount = {}, 0
function ui.fit(text,size,width,font)
    text, font = tostring(text or ""), font or "VAR"
    local key = font .. "\\0" .. size .. "\\0" .. width .. "\\0" .. text
    local value = fitted[key]
    if value ~= nil then return value end
    value = fit(text,size,width,font)
    if entryCount >= 512 then fitted, entryCount = {}, 0 end
    fitted[key], entryCount = value, entryCount + 1
    return value
end

local calcCaptions = {
    ["Aura and Buff Skills"] = "Auras & buffs",
    ["Curses and Debuffs"] = "Curses & debuffs",
    ["MH Total Increased"] = "MH Increased",
    ["OH Total Increased"] = "OH Increased",
    ["MH More Attack Speed"] = "MH More Speed",
    ["OH More Attack Speed"] = "OH More Speed",
    ["MH Att. per second"] = "MH Attacks/s",
    ["OH Att. per second"] = "OH Attacks/s",
}

function ui.calcCaption(name)
    return calcCaptions[name] or name
end

return ui
