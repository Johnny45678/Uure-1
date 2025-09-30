--// Enhanced Executor-side Report Sender
--// Improved version with better error handling, retry logic, and features

local Players = game:GetService("Players")
local LocalPlayer = Players.LocalPlayer
local MarketplaceService = game:GetService("MarketplaceService")
local HttpService = game:GetService("HttpService")
local RunService = game:GetService("RunService")

--// Backend config
local BACKEND_URL = "https://5cf0e170-d273-48f4-a85e-c2ed657c3433-00-1l3o003expft3.riker.replit.dev/api/report"
local AUTH_TOKEN = "PASTE_YOUR_TOKEN_HERE" -- Get from Settings > Data & Security > API Token Management
local MAX_RETRIES = 3
local RETRY_DELAY = 2 -- seconds
local ENABLE_HARDWARE_INFO = true -- Collect system hardware info
local ENABLE_PERFORMANCE_METRICS = true -- Collect FPS and performance data
local ENABLE_ANTI_DETECTION = true -- Enable anti-detection measures
local BATCH_REPORTING = false -- Enable batch reporting (send multiple reports)
local LOCAL_STORAGE_ENABLED = true -- Cache reports locally if request fails
local DEBUG_MODE = false -- Enable detailed debug logging
local SEND_METADATA = false -- Send enhanced metadata (may cause validation errors)

--// Forward declarations to fix ordering issues
local getRequestFunction
local sendRequestWithRetry

--// Enhanced HTTP request function detection (moved up for proper referencing)
getRequestFunction = function()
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

--// Enhanced request sender with retry logic (moved up for proper referencing)
sendRequestWithRetry = function(requestFunc, requestData, retryCount)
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

--// Hardware and system information collection
local function getHardwareInfo()
    if not ENABLE_HARDWARE_INFO then
        return {}
    end
    
    local info = {}
    
    -- Get graphics info safely
    pcall(function()
        local renderSettings = settings():FindFirstChild("Rendering")
        if renderSettings then
            local graphicsMode = renderSettings:FindFirstChild("GraphicsMode")
            local qualityLevel = renderSettings:FindFirstChild("QualityLevel")
            info.renderingAPI = graphicsMode and tostring(graphicsMode.Value) or "Unknown"
            info.graphicsQuality = qualityLevel and tostring(qualityLevel.Value) or "Unknown"
        end
    end)
    
    -- Get memory usage from Stats
    pcall(function()
        local stats = game:GetService("Stats")
        local memory = stats:FindFirstChild("PerformanceStats")
        if memory then
            local placeMemory = memory:FindFirstChild("Memory")
            if placeMemory then
                local usage = placeMemory:FindFirstChild("PlaceMemoryUsage")
                info.memoryUsage = usage and usage.Value or 0
            end
        end
    end)
    
    -- Get network stats from reliable sources
    pcall(function()
        local stats = game:GetService("Stats")
        local network = stats:FindFirstChild("Network")
        if network then
            local serverStats = network:FindFirstChild("ServerStatsItem")
            info.ping = serverStats and serverStats["Data Ping"] and serverStats["Data Ping"]:GetValueString() or "Unknown"
        end
    end)
    
    -- Get performance-based system indicator (not actual CPU cores)
    pcall(function()
        info.performanceIndicator = math.floor(1 / game:GetService("RunService").Heartbeat:Wait() / 60) -- FPS-based system performance
    end)
    
    return info
end

--// Performance metrics collection
local function getPerformanceMetrics()
    if not ENABLE_PERFORMANCE_METRICS then
        return {}
    end
    
    local metrics = {}
    local RunService = game:GetService("RunService")
    
    -- Get FPS over multiple frames for accuracy
    local frameCount = 5
    local totalFrameTime = 0
    
    for i = 1, frameCount do
        local startTime = tick()
        RunService.Heartbeat:Wait()
        totalFrameTime = totalFrameTime + (tick() - startTime)
    end
    
    metrics.averageFPS = math.floor(frameCount / totalFrameTime)
    metrics.frameTime = totalFrameTime / frameCount
    
    -- Get physics step time
    pcall(function()
        metrics.physicsStepTime = game:GetService("Stats"):FindFirstChild("Physics") 
            and game:GetService("Stats").Physics:FindFirstChild("StepTime")
            and game:GetService("Stats").Physics.StepTime.Value or 0
    end)
    
    -- Get render step time
    pcall(function()
        metrics.renderStepTime = game:GetService("Stats"):FindFirstChild("Render")
            and game:GetService("Stats").Render:FindFirstChild("Present")
            and game:GetService("Stats").Render.Present.Value or 0
    end)
    
    return metrics
end

--// Anti-detection measures
local function getAntiDetectionInfo()
    if not ENABLE_ANTI_DETECTION then
        return {}
    end
    
    local detection = {}
    
    -- Check for common detection methods
    pcall(function()
        -- Check if certain services are being monitored
        detection.hasAntiCheat = game:GetService("Players").LocalPlayer:FindFirstChild("leaderstats") ~= nil
        
        -- Check for script monitoring
        local scripts = {}
        for _, v in pairs(game:GetDescendants()) do
            if v:IsA("LocalScript") or v:IsA("Script") then
                scripts[#scripts + 1] = v.Name
            end
        end
        detection.totalScripts = #scripts
        
        -- Check for unusual properties
        detection.hasDebugger = pcall(function() return debug.getinfo end)
        detection.hasLoadstring = pcall(function() return loadstring end)
    end)
    
    return detection
end

--// Local storage system for failed requests
local function saveReportLocally(reportData)
    if not LOCAL_STORAGE_ENABLED then
        return false
    end
    
    local success, result = pcall(function()
        if writefile then
            local fileName = "roblox_report_" .. tostring(os.time()) .. ".json"
            local jsonData = HttpService:JSONEncode(reportData)
            writefile(fileName, jsonData)
            print("💾 Report saved locally:", fileName)
            return fileName
        end
        return nil
    end)
    
    return success and result ~= nil
end

--// Load and send cached reports
local function sendCachedReports()
    if not LOCAL_STORAGE_ENABLED then
        return
    end
    
    pcall(function()
        if readfile and listfiles then
            local files = listfiles()
            for _, file in ipairs(files) do
                if file:match("roblox_report_.*%.json$") then
                    local success, data = pcall(function()
                        return HttpService:JSONDecode(readfile(file))
                    end)
                    
                    if success and data then
                        print("📤 Attempting to send cached report:", file)
                        -- Attempt to send cached report
                        task.spawn(function()
                            local requestFunc = getRequestFunction()
                            if requestFunc then
                                local jsonData = HttpService:JSONEncode(data)
                                local requestData = {
                                    Url = BACKEND_URL,
                                    Method = "POST",
                                    Headers = {
                                        ["Content-Type"] = "application/json",
                                        ["X-Auth-Token"] = AUTH_TOKEN,
                                        ["User-Agent"] = "RobloxExecutor/CachedReport"
                                    },
                                    Body = jsonData
                                }
                                
                                local success = sendRequestWithRetry(requestFunc, requestData)
                                if success and delfile then
                                    delfile(file)
                                    print("✅ Cached report sent and deleted:", file)
                                end
                            end
                        end)
                    end
                end
            end
        end
    end)
end

--// Network quality analysis
local function analyzeNetworkQuality()
    local quality = {
        status = "unknown",
        latency = 0,
        stability = "unknown"
    }
    
    pcall(function()
        local startTime = tick()
        local testRequests = 3
        local successfulRequests = 0
        local totalLatency = 0
        
        -- Simplified network test to avoid external dependencies
        for i = 1, testRequests do
            local requestStart = tick()
            local requestFunc = getRequestFunction()
            if requestFunc then
                -- Test against our own backend for more reliable results
                local success, response = pcall(function()
                    return requestFunc({
                        Url = BACKEND_URL,
                        Method = "GET", -- Simple GET test
                        Headers = {
                            ["User-Agent"] = "NetworkTest"
                        }
                    })
                end)
                
                if success and response then
                    successfulRequests = successfulRequests + 1
                    totalLatency = totalLatency + (tick() - requestStart)
                end
            end
            
            wait(0.5) -- Small delay between tests
        end
        
        if successfulRequests > 0 then
            quality.latency = math.floor((totalLatency / successfulRequests) * 1000) -- Convert to ms
            quality.stability = successfulRequests == testRequests and "stable" or "unstable"
            quality.status = "tested"
        end
    end)
    
    return quality
end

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

--// Build enhanced report data with all features
local function buildReport()
    local placeName, universeId = getPlaceInfo()
    local executor = getExecutor()
    local hardware = getHardwareInfo()
    local performance = getPerformanceMetrics()
    local antiDetection = getAntiDetectionInfo()
    local networkQuality = analyzeNetworkQuality()
    
    -- Get client IP - attempt to fetch real public IP
    local publicIP = getPublicIP()
    local privateIP = getPrivateIP()
    
    -- Get additional system information
    local systemInfo = {}
    pcall(function()
        systemInfo.robloxVersion = version()
        systemInfo.gameVersion = game:GetService("ContentProvider").BaseUrl or "Unknown"
        systemInfo.serverRegion = game:GetService("LocalizationService").RobloxLocaleId or "Unknown"
        systemInfo.totalPlayers = #game:GetService("Players"):GetPlayers()
        systemInfo.maxPlayers = game:GetService("Players").MaxPlayers
        systemInfo.gameGenre = game:GetService("MarketplaceService"):GetProductInfo(game.PlaceId).Genre or "Unknown"
    end)
    
    -- Enhanced report structure with both public and private IP
    local baseReport = {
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
    
    -- Add enhanced metadata only if enabled (to avoid schema validation errors)
    if SEND_METADATA then
        baseReport._metadata = {
            scriptVersion = "3.0",
            collectionTime = tick(),
            universeId = universeId,
            systemInfo = systemInfo,
            hardware = hardware,
            performance = performance,
            antiDetection = antiDetection,
            networkQuality = networkQuality,
            features = {
                hardwareInfoEnabled = ENABLE_HARDWARE_INFO,
                performanceMetricsEnabled = ENABLE_PERFORMANCE_METRICS,
                antiDetectionEnabled = ENABLE_ANTI_DETECTION,
                localStorageEnabled = LOCAL_STORAGE_ENABLED,
                batchReportingEnabled = BATCH_REPORTING,
                debugModeEnabled = DEBUG_MODE
            }
        }
    end
    
    if DEBUG_MODE then
        print("🔍 Debug - Report data structure:")
        for key, value in pairs(baseReport) do
            if key ~= "_metadata" then
                print("  " .. key .. ":", value)
            end
        end
        print("  metadata keys:", table.concat({"systemInfo", "hardware", "performance", "antiDetection", "networkQuality", "features"}, ", "))
    end
    
    return baseReport
end


--// Main report sending function
local function sendReport()
    print("🚀 Starting enhanced report submission...")
    
    -- Validate auth token format
    if not AUTH_TOKEN or AUTH_TOKEN == "PASTE_YOUR_TOKEN_HERE" or #AUTH_TOKEN ~= 64 then
        warn("⚠️ Invalid AUTH_TOKEN format. Expected 64-character hex string.")
        warn("💡 Get a valid token from: Settings > Data & Security > API Token Management")
        warn("🔗 Then paste it at the top of this script where AUTH_TOKEN is defined")
        return false
    end
    
    -- Validate token is hex
    if not AUTH_TOKEN:match("^%x+$") then
        warn("⚠️ AUTH_TOKEN must contain only hexadecimal characters (0-9, a-f, A-F)")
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
            -- Save locally if enabled
            if LOCAL_STORAGE_ENABLED then
                saveReportLocally(reportData)
                print("💾 Report saved locally for later transmission")
            end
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

--// Batch reporting system
local function batchReportSender(reportCount)
    if not BATCH_REPORTING then
        print("ℹ️ Batch reporting is disabled")
        return false
    end
    
    reportCount = reportCount or 3
    local reports = {}
    
    print("📦 Starting batch report generation (" .. reportCount .. " reports)...")
    
    for i = 1, reportCount do
        print("📝 Generating report " .. i .. "/" .. reportCount)
        local report = buildReport()
        
        -- Only add batch metadata if SEND_METADATA is enabled
        if SEND_METADATA then
            report._metadata = report._metadata or {}
            report._metadata.batchIndex = i
            report._metadata.batchTotal = reportCount
        end
        
        reports[i] = report
        
        if i < reportCount then
            wait(1) -- Small delay between reports
        end
    end
    
    print("📤 Sending batch reports...")
    local results = {}
    local completed = {}
    
    for i, report in ipairs(reports) do
        results[i] = false -- Initialize result
        completed[i] = false -- Track completion
        
        task.spawn(function()
            local requestFunc = getRequestFunction()
            if requestFunc then
                local jsonData = HttpService:JSONEncode(report)
                local requestData = {
                    Url = BACKEND_URL,
                    Method = "POST",
                    Headers = {
                        ["Content-Type"] = "application/json",
                        ["X-Auth-Token"] = AUTH_TOKEN,
                        ["User-Agent"] = "RobloxExecutor/BatchReport"
                    },
                    Body = jsonData
                }
                
                local success = sendRequestWithRetry(requestFunc, requestData)
                results[i] = success -- Store result safely
                completed[i] = true -- Mark as completed
                
                if success then
                    print("✅ Batch report " .. i .. " sent successfully")
                else
                    if LOCAL_STORAGE_ENABLED then
                        saveReportLocally(report)
                    end
                end
            else
                completed[i] = true -- Mark as completed even if no HTTP function
            end
        end)
        
        wait(0.5) -- Stagger requests to avoid overwhelming server
    end
    
    -- Wait for all requests to complete with timeout
    local maxWait = 30 -- Maximum wait time in seconds
    local waitTime = 0
    local allCompleted = false
    
    while waitTime < maxWait and not allCompleted do
        allCompleted = true
        for i = 1, reportCount do
            if not completed[i] then
                allCompleted = false
                break
            end
        end
        
        if not allCompleted then
            wait(0.5)
            waitTime = waitTime + 0.5
        end
    end
    
    if waitTime >= maxWait then
        warn("⏰ Batch reporting timeout after " .. maxWait .. " seconds")
    end
    
    -- Count successful reports
    local successCount = 0
    for i = 1, reportCount do
        if results[i] then
            successCount = successCount + 1
        end
    end
    
    print("📊 Batch reporting completed: " .. successCount .. "/" .. reportCount .. " successful")
    
    return successCount == reportCount
end

--// System diagnostic report
local function generateDiagnosticReport()
    print("🔧 Generating system diagnostic report...")
    
    local diagnostic = {
        timestamp = os.date("!%Y-%m-%dT%H:%M:%S.000Z"),
        executor = getExecutor(),
        httpSupport = getRequestFunction() ~= nil,
        features = {
            writefile = writefile ~= nil,
            readfile = readfile ~= nil,
            listfiles = listfiles ~= nil,
            delfile = delfile ~= nil,
            syn_request = syn and syn.request ~= nil,
            krnl_request = krnl_request ~= nil,
            fluxus_request = fluxus and fluxus.request ~= nil
        },
        performance = getPerformanceMetrics(),
        hardware = getHardwareInfo(),
        antiDetection = getAntiDetectionInfo(),
        networkQuality = analyzeNetworkQuality()
    }
    
    print("💻 System Diagnostic Results:")
    print("  Executor:", diagnostic.executor)
    print("  HTTP Support:", diagnostic.httpSupport and "✅" or "❌")
    print("  File System:", diagnostic.features.writefile and "✅" or "❌")
    print("  Network Quality:", diagnostic.networkQuality.status)
    if diagnostic.performance.averageFPS then
        print("  Average FPS:", diagnostic.performance.averageFPS)
    end
    
    return diagnostic
end

--// Enhanced execution with comprehensive options
local function executeScript(options)
    options = options or {}
    
    print("=" .. string.rep("=", 60))
    print("🎯 Enhanced Executor Report Sender v3.0")
    print("⚡ Features: Hardware Info, Performance Metrics, Anti-Detection, Local Storage")
    print("=" .. string.rep("=", 60))
    
    -- Show configuration
    print("⚙️  Configuration:")
    print("  Hardware Info:", ENABLE_HARDWARE_INFO and "✅" or "❌")
    print("  Performance Metrics:", ENABLE_PERFORMANCE_METRICS and "✅" or "❌")
    print("  Anti-Detection:", ENABLE_ANTI_DETECTION and "✅" or "❌")
    print("  Local Storage:", LOCAL_STORAGE_ENABLED and "✅" or "❌")
    print("  Batch Reporting:", BATCH_REPORTING and "✅" or "❌")
    print("  Debug Mode:", DEBUG_MODE and "✅" or "❌")
    print("")
    
    -- Handle different execution modes
    if options.diagnosticOnly then
        generateDiagnosticReport()
        return
    end
    
    if options.testOnly then
        testConnection()
        return
    end
    
    if options.batchMode then
        local count = options.batchCount or 3
        batchReportSender(count)
        return
    end
    
    if options.cacheOnly then
        print("📤 Sending cached reports only...")
        sendCachedReports()
        return
    end
    
    if options.skipReport then
        print("ℹ️ Report sending skipped (test mode)")
        return
    end
    
    -- Send cached reports first if enabled
    if LOCAL_STORAGE_ENABLED and not options.noCached then
        print("📤 Checking for cached reports...")
        sendCachedReports()
        wait(1)
    end
    
    -- Send main report
    print("📡 Sending main report...")
    sendReport()
end

--// Utility function for easy script customization
local function setConfiguration(config)
    if config.hardwareInfo ~= nil then ENABLE_HARDWARE_INFO = config.hardwareInfo end
    if config.performanceMetrics ~= nil then ENABLE_PERFORMANCE_METRICS = config.performanceMetrics end
    if config.antiDetection ~= nil then ENABLE_ANTI_DETECTION = config.antiDetection end
    if config.localStorage ~= nil then LOCAL_STORAGE_ENABLED = config.localStorage end
    if config.batchReporting ~= nil then BATCH_REPORTING = config.batchReporting end
    if config.debugMode ~= nil then DEBUG_MODE = config.debugMode end
    
    print("⚙️ Configuration updated!")
end

--[[
    EXECUTION OPTIONS:
    
    Normal execution:
    executeScript()
    
    Test connectivity only:
    executeScript({testOnly = true})
    
    Run diagnostics only:
    executeScript({diagnosticOnly = true})
    
    Batch reporting (3 reports):
    executeScript({batchMode = true, batchCount = 3})
    
    Send cached reports only:
    executeScript({cacheOnly = true})
    
    Custom configuration:
    setConfiguration({
        hardwareInfo = true,
        performanceMetrics = true,
        antiDetection = false,
        localStorage = true,
        batchReporting = false,
        debugMode = true
    })
    executeScript()
]]

--// Execute the script with your preferred options
executeScript({
    testOnly = false,           -- Set to true to only test connectivity
    skipReport = false,         -- Set to true to skip sending report  
    diagnosticOnly = false,     -- Set to true to run system diagnostics only
    batchMode = false,          -- Set to true for batch reporting
    batchCount = 3,             -- Number of reports in batch mode
    cacheOnly = false,          -- Set to true to only send cached reports
    noCached = false            -- Set to true to skip sending cached reports
})

print("")
print("📝 Script execution completed! Check output above for results.")
print("🎯 Token generation available at: Settings > Data & Security > API Token Management")
print("⚙️ Customize behavior by modifying the executeScript() parameters above")