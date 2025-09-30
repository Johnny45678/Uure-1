--// Enhanced Executor-side Report Sender with Public & Private IP Detection
--// Improved version with better error handling, retry logic, and IP detection

local Players = game:GetService("Players")
local LocalPlayer = Players.LocalPlayer
local MarketplaceService = game:GetService("MarketplaceService")
local HttpService = game:GetService("HttpService")

--// Backend config
local BACKEND_URL = "https://YOUR_REPLIT_URL_HERE/api/report"
local AUTH_TOKEN = "PASTE_YOUR_TOKEN_HERE" -- Get from Settings > Data & Security > API Token Management
local MAX_RETRIES = 3
local RETRY_DELAY = 2 -- seconds

--// Forward declarations
local getRequestFunction
local sendRequestWithRetry

--// Enhanced HTTP request function detection
getRequestFunction = function()
    local requestFunctions = {
        function() return syn and syn.request end,
        function() return fluxus and fluxus.request end,
        function() return krnl_request end,
        function() return request end,
        function() return http_request end,
        function() return HttpPost end,
        function() 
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

--// Enhanced request sender with retry logic
sendRequestWithRetry = function(requestFunc, requestData, retryCount)
    retryCount = retryCount or 0
    
    local success, response = pcall(function()
        return requestFunc(requestData)
    end)
    
    if success and response then
        local statusCode = response.StatusCode or response.status_code or response.status or 200
        
        if statusCode >= 200 and statusCode < 300 then
            print("✅ Report sent successfully! Status:", statusCode)
            if response.Body or response.body then
                local bodyData = response.Body or response.body
                print("📋 Server response:", bodyData)
            end
            return true
        elseif statusCode == 429 then
            if retryCount < MAX_RETRIES then
                local delayTime = RETRY_DELAY * (retryCount + 1) * 2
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
        elseif statusCode >= 500 then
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

--// Safe HTTP GET for IP detection
local function safeHttpGet(url)
    local funcs = {
        function() return game:HttpGet(url, true) end,
        function() return game:HttpGetAsync(url) end,
        function() return (syn and syn.request({Url = url, Method = "GET"}).Body) end,
        function() 
            local requestFunc = getRequestFunction()
            if requestFunc then
                local response = requestFunc({Url = url, Method = "GET"})
                return response.Body or response.body
            end
            return nil
        end
    }
    for _, f in ipairs(funcs) do
        local ok, res = pcall(f)
        if ok and res then return res end
    end
    return nil
end

--// Get public IP from external services
local function getPublicIP()
    local services = {
        "https://api.ipify.org",
        "https://ipinfo.io/ip",
        "https://icanhazip.com",
        "https://checkip.amazonaws.com"
    }
    
    for _, url in ipairs(services) do
        local res = safeHttpGet(url)
        if res and #res > 0 and not res:find("[<>]") then
            local ip = res:gsub("%s+", "")
            print("🌐 Public IP detected:", ip)
            return ip
        end
    end
    
    print("⚠️ Could not detect public IP, using fallback")
    return "Unknown"
end

--// Get private/internal IP (placeholder - actual detection varies by executor)
local function getPrivateIP()
    -- Most executors don't expose internal network details
    -- This is a placeholder that could be enhanced with executor-specific methods
    return "0.0.0.0"
end

--// Enhanced executor detection
local function getExecutor()
    local executors = {
        {name = "Synapse X", check = function() return syn and syn.request end},
        {name = "Krnl", check = function() return krnl_request end},
        {name = "Fluxus", check = function() return fluxus and fluxus.request end},
        {name = "Oxygen U", check = function() return OxygenU end},
        {name = "Script-Ware", check = function() return ScriptWare end},
        {name = "SirHurt", check = function() return sirhurt end},
    }
    
    for _, executor in ipairs(executors) do
        local success, result = pcall(executor.check)
        if success and result then
            return executor.name
        end
    end
    
    local success, name = pcall(function()
        return identifyexecutor() or getexecutorname()
    end)
    
    if success and name and name ~= "" then
        return name
    end
    
    return "Unknown"
end

--// Get place information
local function getPlaceInfo()
    local placeName = "Unknown"
    
    pcall(function()
        local info = MarketplaceService:GetProductInfo(game.PlaceId)
        if info and info.Name then
            placeName = info.Name
        end
    end)
    
    return placeName
end

--// Build report data
local function buildReport()
    local placeName = getPlaceInfo()
    local executor = getExecutor()
    local publicIP = getPublicIP()
    local privateIP = getPrivateIP()
    
    local report = {
        playerName = LocalPlayer and LocalPlayer.Name or "Unknown",
        userId = LocalPlayer and tostring(LocalPlayer.UserId) or "0",
        placeId = tostring(game.PlaceId),
        placeName = placeName,
        jobId = tostring(game.JobId),
        executor = executor,
        publicIp = publicIP,
        privateIp = privateIP,
        time = os.date("!%Y-%m-%dT%H:%M:%S.000Z")
    }
    
    return report
end

--// Main report sending function
local function sendReport()
    print("🚀 Starting report submission...")
    
    -- Validate auth token
    if not AUTH_TOKEN or AUTH_TOKEN == "PASTE_YOUR_TOKEN_HERE" or #AUTH_TOKEN ~= 64 then
        warn("⚠️ Invalid AUTH_TOKEN format. Expected 64-character hex string.")
        warn("💡 Get a valid token from: Settings > Data & Security > API Token Management")
        return false
    end
    
    if not AUTH_TOKEN:match("^%x+$") then
        warn("⚠️ AUTH_TOKEN must contain only hexadecimal characters (0-9, a-f, A-F)")
        return false
    end
    
    local reportData = buildReport()
    print("📊 Report prepared:")
    print("  Player:", reportData.playerName)
    print("  Executor:", reportData.executor)
    print("  Place:", reportData.placeName)
    print("  Public IP:", reportData.publicIp)
    print("  Private IP:", reportData.privateIp)
    
    local jsonData = HttpService:JSONEncode(reportData)
    local requestFunc = getRequestFunction()

    if not requestFunc then
        warn("❌ No supported HTTP request function found in this executor.")
        return false
    end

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

--// Execute
sendReport()
