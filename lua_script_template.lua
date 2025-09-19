-- Roblox Script Reporter
-- Place this script in your Roblox executor and modify the values below

local HttpService = game:GetService("HttpService")
local Players = game:GetService("Players")

-- Configuration - USERS NEED TO UPDATE THESE VALUES
local SERVER_URL = "http://localhost:5000"  -- Change this to your server URL
local AUTH_TOKEN = "123"  -- Your auth token from the server

-- Auto-detect script executor
local function getExecutorName()
    if syn and syn.request then return "Synapse X"
    elseif KRNL_LOADED then return "KRNL"
    elseif getgenv().ScriptWare then return "Script-Ware"  
    elseif getgenv().OxygenU then return "Oxygen U"
    else return "Unknown"
    end
end

-- Function to submit report
local function submitReport()
    local player = Players.LocalPlayer
    if not player then
        warn("Player not found")
        return
    end
    
    local reportData = {
        playerName = player.Name,
        userId = tostring(player.UserId),
        placeId = tostring(game.PlaceId),
        placeName = game:GetService("MarketplaceService"):GetProductInfo(game.PlaceId).Name,
        jobId = game.JobId,
        publicIp = "0.0.0.0", -- Server will override this with real IP
        executor = getExecutorName(),
        time = os.date("!%Y-%m-%dT%H:%M:%SZ") -- ISO format timestamp
    }
    
    local success, result = pcall(function()
        return HttpService:RequestAsync({
            Url = SERVER_URL .. "/api/report",
            Method = "POST",
            Headers = {
                ["Content-Type"] = "application/json",
                ["X-Auth-Token"] = AUTH_TOKEN
            },
            Body = HttpService:JSONEncode(reportData)
        })
    end)
    
    if success then
        if result.StatusCode == 201 then
            print("✅ Report submitted successfully!")
            print("Player: " .. reportData.playerName)
            print("Game: " .. reportData.placeName)
            print("Executor: " .. reportData.executor)
        else
            warn("❌ Server returned status: " .. tostring(result.StatusCode))
            warn("Response: " .. tostring(result.Body))
        end
    else
        warn("❌ Failed to submit report: " .. tostring(result))
    end
end

-- Submit the report
submitReport()

-- Optional: Submit report every time script is executed
print("🔍 Script executed - submitting report to monitoring system")