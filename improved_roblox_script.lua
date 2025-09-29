--// Enhanced Executor-side Report Sender
--// Version: 2.0
--// Features: Improved error handling, retry logic, configurable settings

local Players = game:GetService("Players")
local LocalPlayer = Players.LocalPlayer
local MarketplaceService = game:GetService("MarketplaceService")
local HttpService = game:GetService("HttpService")
local RunService = game:GetService("RunService")

--// Configuration (modify these for your setup)
local CONFIG = {
    -- Backend configuration
    BACKEND_URL = "https://your-replit-domain.replit.dev/api/report",
    AUTH_TOKEN = "your-auth-token-here", -- Replace with actual token from server logs
    
    -- Request settings
    TIMEOUT = 10, -- Request timeout in seconds
    MAX_RETRIES = 3, -- Maximum retry attempts
    RETRY_DELAY = 2, -- Base retry delay in seconds
    
    -- Debug settings
    ENABLE_DEBUG = true, -- Set to false to disable debug output
    ENABLE_SUCCESS_MESSAGES = true, -- Set to false to hide success messages
    
    -- Safety settings
    VERIFY_GAME_LOADED = true, -- Wait for game to be fully loaded
    BATCH_REPORTS = false -- Future feature for batching multiple reports
}

--// Enhanced logging system
local function debugLog(message, level)
    if not CONFIG.ENABLE_DEBUG then return end
    
    local prefix = ""
    if level == "ERROR" then
        prefix = "❌ [ERROR] "
    elseif level == "WARNING" then
        prefix = "⚠️ [WARNING] "
    elseif level == "SUCCESS" then
        prefix = "✅ [SUCCESS] "
    else
        prefix = "ℹ️ [INFO] "
    end
    
    print(prefix .. tostring(message))
end

--// Enhanced executor detection
local function getExecutor()
    local executors = {
        -- Modern executors
        {name = "Synapse X", check = function() return syn and syn.request end},
        {name = "Script-Ware", check = function() return SCRIPT_WARE_VERSION end},
        {name = "Krnl", check = function() return krnl_request end},
        {name = "Fluxus", check = function() return fluxus and fluxus.request end},
        {name = "Oxygen U", check = function() return oxygen_request end},
        {name = "Sentinel", check = function() return sentinel and sentinel.request end},
        
        -- Generic checks
        {name = "Unknown (identifyexecutor)", check = function() 
            local success, name = pcall(identifyexecutor)
            return success and name ~= "Unknown" and name
        end}
    }
    
    for _, executor in ipairs(executors) do
        local success, result = pcall(executor.check)
        if success and result then
            if type(result) == "string" then
                return result
            else
                return executor.name
            end
        end
    end
    
    return "Unknown Executor"
end

--// Enhanced HTTP request function detection
local function getRequestFunction()
    local requestFunctions = {
        function() return syn and syn.request end,
        function() return fluxus and fluxus.request end,
        function() return krnl_request end,
        function() return request end,
        function() return http_request end,
        function() return oxygen_request end,
        function() return sentinel and sentinel.request end
    }
    
    for _, getFunc in ipairs(requestFunctions) do
        local success, requestFunc = pcall(getFunc)
        if success and requestFunc then
            return requestFunc
        end
    end
    
    return nil
end

--// Enhanced game info retrieval with error handling
local function getPlaceInfo()
    local placeInfo = {
        name = "Unknown",
        id = tostring(game.PlaceId),
        jobId = tostring(game.JobId)
    }
    
    -- Try to get place name with timeout
    local success, result = pcall(function()
        local info = MarketplaceService:GetProductInfo(game.PlaceId)
        return info and info.Name or "Unknown"
    end)
    
    if success and result then
        placeInfo.name = result
    else
        debugLog("Failed to fetch place name: " .. tostring(result), "WARNING")
    end
    
    return placeInfo
end

--// Enhanced player info with validation
local function getPlayerInfo()
    if not LocalPlayer then
        return {
            name = "Unknown",
            userId = "0"
        }
    end
    
    return {
        name = LocalPlayer.Name or "Unknown",
        userId = tostring(LocalPlayer.UserId or 0)
    }
end

--// Build comprehensive report data
local function buildReport()
    local playerInfo = getPlayerInfo()
    local placeInfo = getPlaceInfo()
    local executor = getExecutor()
    
    local report = {
        playerName = playerInfo.name,
        userId = playerInfo.userId,
        placeId = placeInfo.id,
        placeName = placeInfo.name,
        jobId = placeInfo.jobId,
        executor = executor,
        time = os.date("!%Y-%m-%dT%H:%M:%S.000Z"), -- UTC ISO format
        publicIp = "0.0.0.0" -- Server will override this with actual IP
    }
    
    debugLog("Built report data for player: " .. playerInfo.name)
    return report
end

--// Enhanced request function with retry logic
local function makeRequest(requestFunc, data, attempt)
    attempt = attempt or 1
    
    local success, response = pcall(function()
        return requestFunc({
            Url = CONFIG.BACKEND_URL,
            Method = "POST",
            Headers = {
                ["Content-Type"] = "application/json",
                ["X-Auth-Token"] = CONFIG.AUTH_TOKEN,
                ["User-Agent"] = "RobloxReporter/2.0"
            },
            Body = data
        })
    end)
    
    if success then
        -- Check if response indicates success (some executors return response objects)
        if type(response) == "table" and response.StatusCode then
            if response.StatusCode >= 200 and response.StatusCode < 300 then
                return true, response
            else
                return false, "HTTP " .. response.StatusCode .. ": " .. (response.Body or "Unknown error")
            end
        else
            -- For executors that don't return detailed responses
            return true, response
        end
    else
        return false, tostring(response)
    end
end

--// Main report sending function with retry logic
local function sendReportWithRetries()
    local reportData = buildReport()
    local jsonData = HttpService:JSONEncode(reportData)
    local requestFunc = getRequestFunction()
    
    if not requestFunc then
        debugLog("No supported HTTP request function found. Make sure you're using a compatible executor.", "ERROR")
        return false
    end
    
    debugLog("Sending report (attempt 1/" .. CONFIG.MAX_RETRIES .. ")...")
    
    for attempt = 1, CONFIG.MAX_RETRIES do
        local success, response = makeRequest(requestFunc, jsonData, attempt)
        
        if success then
            if CONFIG.ENABLE_SUCCESS_MESSAGES then
                debugLog("Report sent successfully! Response: " .. tostring(response), "SUCCESS")
            end
            return true
        else
            debugLog("Attempt " .. attempt .. " failed: " .. tostring(response), "WARNING")
            
            if attempt < CONFIG.MAX_RETRIES then
                local delay = CONFIG.RETRY_DELAY * attempt -- Exponential backoff
                debugLog("Retrying in " .. delay .. " seconds...", "INFO")
                wait(delay)
            end
        end
    end
    
    debugLog("All attempts failed. Report could not be sent.", "ERROR")
    return false
end

--// Safety check to ensure game is loaded
local function waitForGameLoad()
    if not CONFIG.VERIFY_GAME_LOADED then
        return true
    end
    
    local maxWaitTime = 30 -- Maximum wait time in seconds
    local waitTime = 0
    
    debugLog("Waiting for game to load...", "INFO")
    
    while waitTime < maxWaitTime do
        if LocalPlayer and game.PlaceId ~= 0 and game:IsLoaded() then
            debugLog("Game loaded successfully!", "SUCCESS")
            return true
        end
        
        wait(1)
        waitTime = waitTime + 1
    end
    
    debugLog("Game loading timeout reached", "WARNING")
    return false
end

--// Main execution function
local function main()
    debugLog("=== Enhanced Roblox Reporter v2.0 ===", "INFO")
    debugLog("Executor: " .. getExecutor(), "INFO")
    
    -- Validate configuration
    if CONFIG.AUTH_TOKEN == "your-auth-token-here" then
        debugLog("AUTH_TOKEN not configured! Please update CONFIG.AUTH_TOKEN with the token from your server logs.", "ERROR")
        return
    end
    
    if not CONFIG.BACKEND_URL:match("^https?://") then
        debugLog("Invalid BACKEND_URL format. Please provide a valid URL.", "ERROR")
        return
    end
    
    -- Wait for game to load
    if not waitForGameLoad() then
        debugLog("Game not fully loaded, continuing anyway...", "WARNING")
    end
    
    -- Send report in a separate thread to avoid blocking
    task.spawn(function()
        local success = sendReportWithRetries()
        if success then
            debugLog("Report operation completed successfully!", "SUCCESS")
        else
            debugLog("Report operation failed after all retries.", "ERROR")
        end
    end)
end

--// Execute the script
main()

--// Optional: Expose functions for advanced users
getgenv().RobloxReporter = {
    sendReport = sendReportWithRetries,
    buildReport = buildReport,
    getExecutor = getExecutor,
    config = CONFIG
}

debugLog("Script loaded. Functions available in getgenv().RobloxReporter", "INFO")