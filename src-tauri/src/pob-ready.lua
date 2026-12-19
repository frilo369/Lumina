
-- Signal the host on the callback after a successful draw. Docking can
-- recreate the GL surface, so acknowledge a second draw after the resize.
do
    local draw = launch.OnFrame
    local phase, painted = "loaded", false
    local width, height
    local function signal(value)
        local marker = io.open(".lumina-frame", "wb")
        if not marker then return false end
        marker:write(value)
        marker:close()
        return true
    end
    function launch:OnFrame()
        if self.promptMsg then
            signal("error")
            self.OnFrame = draw
        elseif painted and (phase ~= "ready" or
            (width == self.main.screenW and height == self.main.screenH)) and signal(phase) then
            if phase == "ready" then
                self.OnFrame = draw
            end
            phase, painted = nil, false
        end
        if not phase and self.OnFrame ~= draw then
            local request = io.open(".lumina-frame", "rb")
            if request then
                if request:read(16) == "docked" then phase = "ready" end
                request:close()
            end
        end
        draw(self)
        painted = phase and self.main and self.main.mode and not self.main.newMode and not self.promptMsg
        if painted and phase == "ready" then
            -- Resize messages and rendering are separate. Require consecutive
            -- complete frames with the same virtual viewport before revealing it.
            painted = width == self.main.screenW and height == self.main.screenH
            width, height = self.main.screenW, self.main.screenH
        end
    end
end
