--// Enhanced Executor-side Report Sender
--// Improved version with better error handling, retry logic, and features

local Players = game:GetService("Players")
local LocalPlayer = Players.LocalPlayer
local MarketplaceService = game:GetService("MarketplaceService")
local HttpService = game:GetService("HttpService")
local RunService = game:GetService("RunService")

--// Backend config
local BACKEND_URL = "https://5cf0e170-d273-48f4-a85e-c2ed657c3433-00-1l3o003expft3.riker.replit.dev/api/report"
local AUTH_TOKEN = "your_64_char_hex_token_here" -- Replace with actual token from backend
local MAX_RETRIES = 3
local RETRY_DELAY = 2 -- seconds

--// Enhanced executor detection
local function getExecutor()
    local executors = {
        -- Try multiple detection methods
        {name = "Synapse X", check = function() return syn and syn.request end},
        {name = "Krnl", check = function() return krnl_request end},
        {name = "Fluxus", check = function() return fluxus and fluxus.request end},
        {name = "Oxygen U", check = function() return OxygenU end},
        {name = "Script-Ware", check = function() return ScriptWare end},
        {name = "SirHurt", check = function() return sirhurt end},
        {name = "ProtoSmasher", check = function() return protosmasher_savefile end},
        {name = "Calamari", check = function() return calamari end},
        {name = "Electron", check = function() return Electron end},
        {name = "JJSploit", check = function() return jjsploit end},
        {name = "WeAreDevs", check = function() return wrd_request or WeAreDevs end},
    }
    
    -- Check for known executors
    for _, executor in ipairs(executors) do
        local success, result = pcall(executor.check)
        if success and result then
            return executor.name
        end
    end
    
    -- Try generic identification function
    local success, name = pcall(function()
        return identifyexecutor() or getexecutorname()
    end)
    
    if success and name and name ~= "" then
        return name
    end
    
    -- Check for common globals that indicate an executor
    local commonGlobals = {
        "syn", "krnl_request", "fluxus", "request", "http_request",
        "HttpGet", "HttpPost", "readfile", "writefile", "isfolder"
    }
    
    for _, global in ipairs(commonGlobals) do
        if _G[global] or getgenv()[global] then
            return "Unknown Executor (Detected)"
        end
    end
    
    return "Unknown"
end

--// Enhanced HTTP request function detection
local function getRequestFunction()
    local requestFunctions = {
        function() return syn and syn.request end,
        function() return fluxus and fluxus.request end,
        function() return krnl_request end,
        function() return request end,
        function() return http_request end,
        function() return HttpPost end, -- Some executors use this
        function() 
            -- Properly bind HttpService.RequestAsync
            local HttpService = game:GetService("HttpService")
            if HttpService and HttpService.RequestAsync then
                return function(data) return HttpService:RequestAsync(data) end
            end
            return nil
        end
    }
    
    for _, getFunc in ipairs(requestFunctions) do
        local success, func = pcall(getFunc)
        if success and func then
            return func
        end
    end
    
    return nil
end

--// Get more detailed place information
local function getPlaceInfo()
    local placeName = "Unknown"
    local universeId = nil
    
    pcall(function()
        local info = MarketplaceService:GetProductInfo(game.PlaceId)
        if info and info.Name then
            placeName = info.Name
        end
    end)
    
    -- Try to get universe ID
    pcall(function()
        universeId = game.GameId -- Correct way to get universe ID
    end)
    
    return placeName, universeId
end

--// Build enhanced report data
local function buildReport()
    local placeName, universeId = getPlaceInfo()
    local executor = getExecutor()
    
    -- Get client IP (will be overridden by server but required for validation)
    local clientIp = "127.0.0.1" -- Default fallback, server will override with real IP
    
    return {
        playerName = LocalPlayer and LocalPlayer.Name or "Unknown",
        userId = LocalPlayer and tostring(LocalPlayer.UserId) or "0",
        placeId = tostring(game.PlaceId),
        placeName = placeName,
        jobId = tostring(game.JobId),
        executor = executor,
        publicIp = clientIp, -- Required by schema, but server will override
        time = os.date("!%Y-%m-%dT%H:%M:%S.000Z"), -- UTC ISO format
        -- Additional metadata for debugging
        _metadata = {
            scriptVersion = "2.0",
            robloxVersion = version(),
            universeId = universeId,
            fps = math.floor(1 / RunService.Heartbeat:Wait())
        }
    }
end

--// Enhanced request sender with retry logic
local function sendRequestWithRetry(requestFunc, requestData, retryCount)
    retryCount = retryCount or 0
    
    local success, response = pcall(function()
        return requestFunc(requestData)
    end)
    
    if success and response then
        -- Check if response has status code
        local statusCode = response.StatusCode or response.status_code or response.status or 200
        
        if statusCode >= 200 and statusCode < 300 then
            print("✅ Report sent successfully! Status:", statusCode)
            if response.Body or response.body then
                local bodyData = response.Body or response.body
                print("📋 Server response:", bodyData)
            end
            return true
        elseif statusCode == 429 then
            -- Rate limited
            if retryCount < MAX_RETRIES then
                local delayTime = RETRY_DELAY * (retryCount + 1) * 2 -- Exponential backoff
                warn("⏳ Rate limited. Retrying in", delayTime, "seconds... (Attempt", retryCount + 1 .. "/" .. MAX_RETRIES .. ")")
                wait(delayTime)
                return sendRequestWithRetry(requestFunc, requestData, retryCount + 1)
            else
                warn("❌ Rate limited. Max retries exceeded.")
                return false
            end
        elseif statusCode == 401 then
            warn("🔐 Authentication failed. Please check your AUTH_TOKEN.")
            return false
        elseif statusCode >= 400 and statusCode < 500 then
            warn("❌ Client error:", statusCode, response.Body or response.body or "No error details")
            return false
        elseif statusCode >= 500 then
            -- Server error, might be temporary
            if retryCount < MAX_RETRIES then
                warn("🔄 Server error", statusCode .. ". Retrying in", RETRY_DELAY, "seconds... (Attempt", retryCount + 1 .. "/" .. MAX_RETRIES .. ")")
                wait(RETRY_DELAY)
                return sendRequestWithRetry(requestFunc, requestData, retryCount + 1)
            else
                warn("❌ Server error. Max retries exceeded.")
                return false
            end
        end
    else
        -- Request failed
        if retryCount < MAX_RETRIES then
            warn("🔄 Request failed:", response or "Unknown error", "Retrying in", RETRY_DELAY, "seconds... (Attempt", retryCount + 1 .. "/" .. MAX_RETRIES .. ")")
            wait(RETRY_DELAY)
            return sendRequestWithRetry(requestFunc, requestData, retryCount + 1)
        else
            warn("❌ Request failed after", MAX_RETRIES, "retries:", response or "Unknown error")
            return false
        end
    end
    
    return false
end

--// Main report sending function
local function sendReport()
    print("🚀 Starting enhanced report submission...")
    
    -- Validate auth token format
    if not AUTH_TOKEN or AUTH_TOKEN == "your_64_char_hex_token_here" or #AUTH_TOKEN ~= 64 then
        warn("⚠️ Invalid AUTH_TOKEN format. Expected 64-character hex string.")
        warn("💡 Please get a valid token from the backend and update the script.")
        return false
    end
    
    local reportData = buildReport()
    print("📊 Report data prepared:", HttpService:JSONEncode({
        playerName = reportData.playerName,
        executor = reportData.executor,
        placeId = reportData.placeId,
        placeName = reportData.placeName
    }))
    
    local jsonData = HttpService:JSONEncode(reportData)
    local requestFunc = getRequestFunction()

    if not requestFunc then
        warn("❌ No supported HTTP request function found in this executor.")
        warn("💡 Supported executors: Synapse X, Krnl, Fluxus, and others with HTTP capabilities.")
        return false
    end

    print("🌐 Detected executor:", reportData.executor)
    print("📡 Sending report to backend...")

    task.spawn(function()
        local requestData = {
            Url = BACKEND_URL,
            Method = "POST",
            Headers = {
                ["Content-Type"] = "application/json",
                ["X-Auth-Token"] = AUTH_TOKEN,
                ["User-Agent"] = "RobloxExecutor/" .. reportData.executor
            },
            Body = jsonData
        }
        
        local success = sendRequestWithRetry(requestFunc, requestData)
        
        if success then
            print("🎉 Report submission completed successfully!")
        else
            warn("💥 Report submission failed after all retries.")
        end
    end)
end

--// Utility function to test connectivity (optional)
local function testConnection()
    local requestFunc = getRequestFunction()
    if not requestFunc then
        warn("❌ No HTTP request function available")
        return false
    end
    
    print("🔍 Testing backend connectivity...")
    print("⚠️ Note: Testing against main endpoint since health endpoint may not exist")
    
    task.spawn(function()
        -- Test with a minimal request to the main endpoint
        local success, response = pcall(function()
            return requestFunc({
                Url = BACKEND_URL,
                Method = "POST",
                Headers = {
                    ["Content-Type"] = "application/json",
                    ["User-Agent"] = "RobloxExecutor/ConnectivityTest"
                },
                Body = '{}' -- Empty JSON to trigger validation error but test connectivity
            })
        end)
        
        if success and response then
            local statusCode = response.StatusCode or response.status_code or response.status or 0
            if statusCode == 401 then
                print("✅ Backend is reachable (authentication required as expected)")
            elseif statusCode == 400 then
                print("✅ Backend is reachable (validation error as expected for empty request)")
            else
                print("✅ Backend is reachable, status:", statusCode)
            end
        else
            warn("❌ Backend connectivity test failed:", response or "Unknown error")
        end
    end)
end

--// Enhanced execution with options
local function executeScript(options)
    options = options or {}
    
    print("=" .. string.rep("=", 50))
    print("🎯 Enhanced Executor Report Sender v2.0")
    print("=" .. string.rep("=", 50))
    
    if options.testOnly then
        testConnection()
        return
    end
    
    if options.skipReport then
        print("ℹ️ Report sending skipped (testOnly mode)")
        return
    end
    
    sendReport()
end

--// Execute the script
executeScript({
    testOnly = false, -- Set to true to only test connectivity
    skipReport = false -- Set to true to skip sending report
})

print("📝 Script execution completed. Check output above for results.")