do
    -- The connector builder only needs dimensions. Read the PNG IHDR up
    -- front and leave decoding/uploading each orbit until it is actually drawn.
    if not common.classes.PassiveTree then LoadModule("Classes/PassiveTree") end
    local tree = common.classes.PassiveTree
    local loadImage = tree.LoadImage
    local function size(bytes, offset)
        local a,b,c,d = bytes:byte(offset, offset+3)
        return ((a*256+b)*256+c)*256+d
    end
    function tree:LoadImage(file, asset, mode)
        if mode == "MIPMAP" and file:match("_orbit_.*%.png$") and not getmetatable(asset) then
            local stream = io.open("TreeData/"..self.treeVersion.."/"..file, "rb")
            if stream then
                local header = stream:read(24)
                stream:close()
                if header and #header == 24 and header:sub(13,16) == "IHDR" then
                    asset.width, asset.height = size(header,17), size(header,21)
                    setmetatable(asset, { __index = function(t, key)
                        if key == "handle" then
                            setmetatable(t, nil)
                            loadImage(self, file, t, mode)
                            return t.handle
                        end
                    end })
                    return
                end
            end
        end
        return loadImage(self, file, asset, mode)
    end
end
