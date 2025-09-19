--[[
    Enhanced Roblox Executor Reporting System
    Version: 2.0.0
    Author: Security Team
    
    This script provides secure, robust reporting of executor usage with comprehensive
    error handling, retry logic, and detailed logging capabilities.
    
    SETUP INSTRUCTIONS:
    1. Get your AUTH_TOKEN from your dashboard at: https://your-domain.com/dashboard
    2. Go to Settings -> API Tokens -> Generate New Token
    3. Copy the generated token and paste it in the CONFIG.AUTH_TOKEN field below
    4. Configure the API_BASE_URL to match your server
    5. Adjust other configuration options as needed
    
    SECURITY FEATURES:
    - Uses secure token authentication (no hardcoded credentials)
    - Implements rate limiting and retry logic
    - Input validation and sanitization
    - Comprehensive error handling
    - Real-time logging and feedback
]]

-- ═══════════════════════════════════════════════════════════════════════════════
-- CONFIGURATION
-- ═══════════════════════════════════════════════════════════════════════════════

local CONFIG = {
    -- API Configuration
    API_BASE_URL = "https://your-domain.com", -- Replace with your actual domain
    AUTH_TOKEN = "", -- GET THIS FROM YOUR DASHBOARD: Settings -> API Tokens -> Generate New Token
    
    -- Retry Configuration
    MAX_RETRIES = 3,
    RETRY_DELAY_BASE = 2, -- Base delay in seconds (will use exponential backoff)
    REQUEST_TIMEOUT = 30, -- Request timeout in seconds
    
    -- Rate Limiting (client-side protection)
    MIN_REQUEST_INTERVAL = 1, -- Minimum seconds between requests
    
    -- Logging Configuration
    ENABLE_LOGGING = true,
    LOG_LEVEL = "INFO", -- DEBUG, INFO, WARN, ERROR
    LOG_TO_CONSOLE = true,
    MAX_LOG_ENTRIES = 100,
    
    -- Validation Settings
    STRICT_VALIDATION = true,
    SANITIZE_INPUTS = true,
    
    -- Feature Flags
    ENABLE_EXECUTOR_DETECTION = true,
    ENABLE_DUPLICATE_PROTECTION = true,
    ENABLE_PERFORMANCE_METRICS = true,
}

-- ═══════════════════════════════════════════════════════════════════════════════
-- ENHANCED EXECUTOR DETECTION
-- ═══════════════════════════════════════════════════════════════════════════════

local EXECUTOR_SIGNATURES = {
    -- Popular Executors
    ["Synapse X"] = {
        globals = {"syn", "Synapse", "syn_newcclosure"},
        methods = {
            function() return syn and type(syn) == "table" end,
            function() return getgenv and getgenv().syn end
        }
    },
    
    ["Script-Ware"] = {
        globals = {"ScriptWare", "swl_load"},
        methods = {
            function() return getgenv and getgenv().ScriptWare end,
            function() return swl_load ~= nil end
        }
    },
    
    ["Krnl"] = {
        globals = {"krnl_loaded", "Krnl"},
        methods = {
            function() return krnl_loaded == true end,
            function() return getgenv and getgenv().krnl_loaded end
        }
    },
    
    ["Fluxus"] = {
        globals = {"fluxus", "Fluxus"},
        methods = {
            function() return getgenv and getgenv().fluxus end,
            function() return fluxus ~= nil end
        }
    },
    
    ["Oxygen U"] = {
        globals = {"OXYGEN_LOADED", "oxygen"},
        methods = {
            function() return OXYGEN_LOADED == true end,
            function() return getgenv and getgenv().OXYGEN_LOADED end
        }
    },
    
    ["JJSploit"] = {
        globals = {"jjsploit", "JJSploit"},
        methods = {
            function() return jjsploit ~= nil end,
            function() return getgenv and getgenv().jjsploit end
        }
    },
    
    ["Electron"] = {
        globals = {"Electron", "electron_loaded"},
        methods = {
            function() return electron_loaded == true end,
            function() return getgenv and getgenv().Electron end
        }
    },
    
    ["Sentinel"] = {
        globals = {"Sentinel", "sentinel_loaded"},
        methods = {
            function() return sentinel_loaded == true end,
            function() return getgenv and getgenv().Sentinel end
        }
    },
    
    ["Coco Z"] = {
        globals = {"Coco", "coco_loaded"},
        methods = {
            function() return coco_loaded == true end,
            function() return getgenv and getgenv().Coco end
        }
    },
    
    ["SirHurt"] = {
        globals = {"sirhurt_loaded", "SirHurt"},
        methods = {
            function() return sirhurt_loaded == true end,
            function() return getgenv and getgenv().sirhurt_loaded end
        }
    },
    
    -- Generic detection methods for unknown executors
    ["Unknown/Generic"] = {
        globals = {},
        methods = {
            function() return loadstring ~= nil end,
            function() return getgenv ~= nil end,
            function() return hookfunction ~= nil end,
            function() return newcclosure ~= nil end
        }
    }
}

-- ═══════════════════════════════════════════════════════════════════════════════
-- LOGGING SYSTEM
-- ═══════════════════════════════════════════════════════════════════════════════

local Logger = {}
Logger.entries = {}
Logger.levels = {
    DEBUG = 1,
    INFO = 2,
    WARN = 3,
    ERROR = 4
}

function Logger:log(level, message, data)
    if not CONFIG.ENABLE_LOGGING then return end
    
    local levelNum = self.levels[level] or self.levels.INFO
    local configLevelNum = self.levels[CONFIG.LOG_LEVEL] or self.levels.INFO
    
    if levelNum < configLevelNum then return end
    
    local timestamp = os.date("%Y-%m-%d %H:%M:%S")
    local entry = {
        timestamp = timestamp,
        level = level,
        message = message,
        data = data
    }
    
    table.insert(self.entries, entry)
    
    -- Keep only the latest entries
    if #self.entries > CONFIG.MAX_LOG_ENTRIES then
        table.remove(self.entries, 1)
    end
    
    if CONFIG.LOG_TO_CONSOLE then
        local logMessage = string.format("[%s] [%s] %s", timestamp, level, message)
        if data then
            logMessage = logMessage .. " | Data: " .. tostring(data)
        end
        print(logMessage)
    end
end

function Logger:debug(message, data)
    self:log("DEBUG", message, data)
end

function Logger:info(message, data)
    self:log("INFO", message, data)
end

function Logger:warn(message, data)
    self:log("WARN", message, data)
end

function Logger:error(message, data)
    self:log("ERROR", message, data)
end

function Logger:getLogs()
    return self.entries
end

function Logger:clearLogs()
    self.entries = {}
end

-- ═══════════════════════════════════════════════════════════════════════════════
-- INPUT VALIDATION AND SANITIZATION
-- ═══════════════════════════════════════════════════════════════════════════════

local Validator = {}

function Validator:sanitizeString(input, maxLength)
    if type(input) ~= "string" then
        return tostring(input or "")
    end
    
    if not CONFIG.SANITIZE_INPUTS then
        return input
    end
    
    -- Remove potentially harmful characters
    local sanitized = input:gsub("[<>\"'&]", "")
    
    -- Limit length
    if maxLength and #sanitized > maxLength then
        sanitized = sanitized:sub(1, maxLength)
    end
    
    return sanitized
end

function Validator:isValidUserId(userId)
    if type(userId) ~= "string" and type(userId) ~= "number" then
        return false
    end
    
    local userIdStr = tostring(userId)
    return userIdStr:match("^%d+$") and #userIdStr > 0
end

function Validator:isValidPlaceId(placeId)
    if type(placeId) ~= "string" and type(placeId) ~= "number" then
        return false
    end
    
    local placeIdStr = tostring(placeId)
    return placeIdStr:match("^%d+$") and #placeIdStr > 0
end

function Validator:validateReportData(data)
    local errors = {}
    
    if not data.playerName or #tostring(data.playerName) == 0 then
        table.insert(errors, "playerName is required")
    end
    
    if not self:isValidUserId(data.userId) then
        table.insert(errors, "userId must be a valid numeric ID")
    end
    
    if not self:isValidPlaceId(data.placeId) then
        table.insert(errors, "placeId must be a valid numeric ID")
    end
    
    if not data.placeName or #tostring(data.placeName) == 0 then
        table.insert(errors, "placeName is required")
    end
    
    if not data.jobId or #tostring(data.jobId) == 0 then
        table.insert(errors, "jobId is required")
    end
    
    if not data.executor or #tostring(data.executor) == 0 then
        table.insert(errors, "executor is required")
    end
    
    return #errors == 0, errors
end

-- ═══════════════════════════════════════════════════════════════════════════════
-- ENHANCED EXECUTOR DETECTION
-- ═══════════════════════════════════════════════════════════════════════════════

local ExecutorDetector = {}

function ExecutorDetector:detectExecutor()
    if not CONFIG.ENABLE_EXECUTOR_DETECTION then
        return "Detection Disabled"
    end
    
    Logger:debug("Starting executor detection")
    
    local detectedExecutors = {}
    
    -- Check each known executor
    for executorName, signature in pairs(EXECUTOR_SIGNATURES) do
        local detected = false
        
        -- Check global variables
        for _, globalVar in ipairs(signature.globals) do
            if getgenv and getgenv()[globalVar] ~= nil then
                detected = true
                Logger:debug("Detected " .. executorName .. " via global: " .. globalVar)
                break
            elseif _G[globalVar] ~= nil then
                detected = true
                Logger:debug("Detected " .. executorName .. " via _G: " .. globalVar)
                break
            end
        end
        
        -- Check detection methods
        if not detected then
            for _, method in ipairs(signature.methods) do
                local success, result = pcall(method)
                if success and result then
                    detected = true
                    Logger:debug("Detected " .. executorName .. " via method check")
                    break
                end
            end
        end
        
        if detected then
            table.insert(detectedExecutors, executorName)
        end
    end
    
    if #detectedExecutors == 0 then
        Logger:warn("No specific executor detected, using fallback detection")
        return "Unknown"
    elseif #detectedExecutors == 1 then
        Logger:info("Detected executor: " .. detectedExecutors[1])
        return detectedExecutors[1]
    else
        -- Multiple executors detected (unusual but possible)
        local result = table.concat(detectedExecutors, " + ")
        Logger:info("Multiple executors detected: " .. result)
        return result
    end
end

-- ═══════════════════════════════════════════════════════════════════════════════
-- HTTP CLIENT WITH RETRY LOGIC
-- ═══════════════════════════════════════════════════════════════════════════════

local HttpClient = {}
HttpClient.lastRequestTime = 0

function HttpClient:rateLimitCheck()
    local currentTime = tick()
    local timeSinceLastRequest = currentTime - self.lastRequestTime
    
    if timeSinceLastRequest < CONFIG.MIN_REQUEST_INTERVAL then
        local waitTime = CONFIG.MIN_REQUEST_INTERVAL - timeSinceLastRequest
        Logger:debug("Rate limiting: waiting " .. waitTime .. " seconds")
        wait(waitTime)
    end
    
    self.lastRequestTime = tick()
end

function HttpClient:makeRequest(url, method, headers, body, retryCount)
    retryCount = retryCount or 0
    
    -- Rate limiting
    self:rateLimitCheck()
    
    Logger:debug("Making HTTP request", {
        url = url,
        method = method,
        retryCount = retryCount
    })
    
    local requestData = {
        Url = url,
        Method = method or "GET",
        Headers = headers or {},
        Body = body
    }
    
    -- Set timeout if supported
    if syn and syn.request then
        requestData.Timeout = CONFIG.REQUEST_TIMEOUT
    end
    
    local success, response = pcall(function()
        if syn and syn.request then
            return syn.request(requestData)
        elseif request then
            return request(requestData)
        elseif http_request then
            return http_request(requestData)
        elseif http and http.request then
            return http.request(requestData)
        else
            error("No HTTP client available")
        end
    end)
    
    if success and response then
        if response.StatusCode >= 200 and response.StatusCode < 300 then
            Logger:info("HTTP request successful", {
                statusCode = response.StatusCode,
                retryCount = retryCount
            })
            return true, response
        else
            Logger:warn("HTTP request failed", {
                statusCode = response.StatusCode,
                body = response.Body,
                retryCount = retryCount
            })
            
            -- Check if we should retry
            if retryCount < CONFIG.MAX_RETRIES and (response.StatusCode >= 500 or response.StatusCode == 429) then
                local delay = CONFIG.RETRY_DELAY_BASE ^ (retryCount + 1)
                Logger:info("Retrying in " .. delay .. " seconds")
                wait(delay)
                return self:makeRequest(url, method, headers, body, retryCount + 1)
            end
            
            return false, response
        end
    else
        local errorMsg = response or "Unknown error"
        Logger:error("HTTP request error", {
            error = errorMsg,
            retryCount = retryCount
        })
        
        -- Retry on connection errors
        if retryCount < CONFIG.MAX_RETRIES then
            local delay = CONFIG.RETRY_DELAY_BASE ^ (retryCount + 1)
            Logger:info("Retrying in " .. delay .. " seconds due to error")
            wait(delay)
            return self:makeRequest(url, method, headers, body, retryCount + 1)
        end
        
        return false, errorMsg
    end
end

-- ═══════════════════════════════════════════════════════════════════════════════
-- MAIN REPORTER CLASS
-- ═══════════════════════════════════════════════════════════════════════════════

local ExecutorReporter = {}
ExecutorReporter.reportCache = {}

function ExecutorReporter:init()
    Logger:info("Initializing Enhanced Executor Reporter v2.0.0")
    
    -- Validate configuration
    if not CONFIG.AUTH_TOKEN or CONFIG.AUTH_TOKEN == "" then
        Logger:error("AUTH_TOKEN is not configured! Please set your token from the dashboard.")
        Logger:error("Instructions:")
        Logger:error("1. Go to your dashboard: " .. CONFIG.API_BASE_URL .. "/dashboard")
        Logger:error("2. Navigate to Settings -> API Tokens")
        Logger:error("3. Click 'Generate New Token'")
        Logger:error("4. Copy the token and paste it in CONFIG.AUTH_TOKEN")
        return false
    end
    
    if not CONFIG.API_BASE_URL or CONFIG.API_BASE_URL == "https://your-domain.com" then
        Logger:error("API_BASE_URL is not configured! Please set your actual domain.")
        return false
    end
    
    Logger:info("Configuration validated successfully")
    return true
end

function ExecutorReporter:gatherGameInfo()
    Logger:debug("Gathering game information")
    
    local gameInfo = {}
    
    -- Safely get game information
    local success, game = pcall(function() return game end)
    if success and game then
        -- Player info
        pcall(function()
            local Players = game:GetService("Players")
            if Players and Players.LocalPlayer then
                gameInfo.playerName = Players.LocalPlayer.Name
                gameInfo.userId = tostring(Players.LocalPlayer.UserId)
            end
        end)
        
        -- Place info
        pcall(function()
            gameInfo.placeId = tostring(game.PlaceId)
            gameInfo.jobId = tostring(game.JobId)
        end)
        
        -- Place name (try to get from MarketplaceService)
        pcall(function()
            local MarketplaceService = game:GetService("MarketplaceService")
            if MarketplaceService then
                local productInfo = MarketplaceService:GetProductInfo(game.PlaceId)
                gameInfo.placeName = productInfo.Name
            end
        end)
    end
    
    -- Fallback values
    gameInfo.playerName = gameInfo.playerName or "Unknown Player"
    gameInfo.userId = gameInfo.userId or "0"
    gameInfo.placeId = gameInfo.placeId or "0"
    gameInfo.placeName = gameInfo.placeName or "Unknown Place"
    gameInfo.jobId = gameInfo.jobId or "unknown-job-id"
    
    Logger:debug("Game info gathered", gameInfo)
    return gameInfo
end

function ExecutorReporter:createReportData()
    local gameInfo = self:gatherGameInfo()
    local executor = ExecutorDetector:detectExecutor()
    
    local reportData = {
        playerName = Validator:sanitizeString(gameInfo.playerName, 100),
        userId = Validator:sanitizeString(gameInfo.userId, 20),
        placeId = Validator:sanitizeString(gameInfo.placeId, 20),
        placeName = Validator:sanitizeString(gameInfo.placeName, 200),
        jobId = Validator:sanitizeString(gameInfo.jobId, 100),
        executor = Validator:sanitizeString(executor, 50),
        time = os.date("!%Y-%m-%dT%H:%M:%SZ") -- ISO 8601 format
    }
    
    Logger:debug("Created report data", reportData)
    return reportData
end

function ExecutorReporter:isDuplicate(reportData)
    if not CONFIG.ENABLE_DUPLICATE_PROTECTION then
        return false
    end
    
    local key = reportData.userId .. ":" .. reportData.placeId .. ":" .. reportData.executor
    local currentTime = tick()
    
    -- Check if we've reported this combination recently (within 5 minutes)
    if self.reportCache[key] and (currentTime - self.reportCache[key]) < 300 then
        Logger:info("Duplicate report detected, skipping", {key = key})
        return true
    end
    
    self.reportCache[key] = currentTime
    return false
end

function ExecutorReporter:submitReport()
    local startTime = tick()
    
    Logger:info("Starting report submission")
    
    -- Create report data
    local reportData = self:createReportData()
    
    -- Validate data
    local isValid, errors = Validator:validateReportData(reportData)
    if not isValid then
        Logger:error("Report data validation failed", {errors = errors})
        return false, "Validation failed: " .. table.concat(errors, ", ")
    end
    
    -- Check for duplicates
    if self:isDuplicate(reportData) then
        return true, "Duplicate report ignored (already reported recently)"
    end
    
    -- Prepare request
    local url = CONFIG.API_BASE_URL .. "/api/report"
    local headers = {
        ["Content-Type"] = "application/json",
        ["X-Auth-Token"] = CONFIG.AUTH_TOKEN,
        ["User-Agent"] = "Enhanced-Executor-Reporter/2.0.0"
    }
    
    -- Convert to JSON
    local body = game:GetService("HttpService"):JSONEncode(reportData)
    
    -- Make request
    local success, response = HttpClient:makeRequest(url, "POST", headers, body)
    
    if success then
        Logger:info("Report submitted successfully", {
            statusCode = response.StatusCode,
            executionTime = tick() - startTime
        })
        
        -- Try to parse response for additional info
        pcall(function()
            local responseData = game:GetService("HttpService"):JSONDecode(response.Body)
            if responseData and responseData.executionCount then
                Logger:info("Server response", {
                    reportId = responseData.id,
                    executionCount = responseData.executionCount,
                    isDuplicate = responseData.executionCount > 1
                })
            end
        end)
        
        return true, "Report submitted successfully"
    else
        local errorMsg = "Failed to submit report"
        if response then
            if type(response) == "table" then
                errorMsg = errorMsg .. " (Status: " .. (response.StatusCode or "Unknown") .. ")"
                if response.Body then
                    pcall(function()
                        local errorData = game:GetService("HttpService"):JSONDecode(response.Body)
                        if errorData and errorData.message then
                            errorMsg = errorMsg .. " - " .. errorData.message
                        end
                    end)
                end
            else
                errorMsg = errorMsg .. " - " .. tostring(response)
            end
        end
        
        Logger:error("Report submission failed", {
            error = errorMsg,
            executionTime = tick() - startTime
        })
        
        return false, errorMsg
    end
end

-- ═══════════════════════════════════════════════════════════════════════════════
-- PERFORMANCE MONITORING
-- ═══════════════════════════════════════════════════════════════════════════════

local PerformanceMonitor = {}
PerformanceMonitor.metrics = {}

function PerformanceMonitor:startTimer(name)
    if not CONFIG.ENABLE_PERFORMANCE_METRICS then return end
    self.metrics[name] = tick()
end

function PerformanceMonitor:endTimer(name)
    if not CONFIG.ENABLE_PERFORMANCE_METRICS then return end
    if self.metrics[name] then
        local duration = tick() - self.metrics[name]
        Logger:debug("Performance metric: " .. name .. " took " .. duration .. " seconds")
        self.metrics[name] = nil
        return duration
    end
end

-- ═══════════════════════════════════════════════════════════════════════════════
-- PUBLIC API
-- ═══════════════════════════════════════════════════════════════════════════════

local API = {}

function API:report()
    PerformanceMonitor:startTimer("total_report")
    
    -- Initialize if not done already
    if not ExecutorReporter:init() then
        return false, "Failed to initialize reporter"
    end
    
    -- Submit report
    local success, message = ExecutorReporter:submitReport()
    
    PerformanceMonitor:endTimer("total_report")
    
    return success, message
end

function API:getConfig()
    return CONFIG
end

function API:setConfig(newConfig)
    for key, value in pairs(newConfig) do
        if CONFIG[key] ~= nil then
            CONFIG[key] = value
            Logger:info("Config updated: " .. key .. " = " .. tostring(value))
        end
    end
end

function API:getLogs()
    return Logger:getLogs()
end

function API:clearLogs()
    Logger:clearLogs()
    Logger:info("Logs cleared")
end

function API:testConnection()
    Logger:info("Testing connection to API server")
    
    local url = CONFIG.API_BASE_URL .. "/api/auth/token/info"
    local headers = {
        ["X-Auth-Token"] = CONFIG.AUTH_TOKEN,
        ["User-Agent"] = "Enhanced-Executor-Reporter/2.0.0"
    }
    
    local success, response = HttpClient:makeRequest(url, "GET", headers)
    
    if success then
        Logger:info("Connection test successful")
        return true, "Connection test successful"
    else
        Logger:error("Connection test failed")
        return false, "Connection test failed"
    end
end

-- ═══════════════════════════════════════════════════════════════════════════════
-- USAGE EXAMPLES AND IMMEDIATE EXECUTION
-- ═══════════════════════════════════════════════════════════════════════════════

-- Make the API globally available
getgenv().ExecutorReporter = API

Logger:info("Enhanced Executor Reporter loaded successfully")
Logger:info("Usage examples:")
Logger:info("  ExecutorReporter:report() -- Submit a report")
Logger:info("  ExecutorReporter:testConnection() -- Test API connection") 
Logger:info("  ExecutorReporter:getLogs() -- Get recent logs")
Logger:info("  ExecutorReporter:getConfig() -- View current configuration")

-- Auto-submit report if AUTH_TOKEN is properly configured
if CONFIG.AUTH_TOKEN and CONFIG.AUTH_TOKEN ~= "" and CONFIG.API_BASE_URL ~= "https://your-domain.com" then
    Logger:info("Auto-submitting report...")
    
    spawn(function()
        wait(1) -- Small delay to ensure everything is loaded
        local success, message = API:report()
        
        if success then
            Logger:info("✅ Auto-report successful: " .. message)
            if CONFIG.LOG_TO_CONSOLE then
                print("✅ Executor usage reported successfully!")
            end
        else
            Logger:error("❌ Auto-report failed: " .. message)
            if CONFIG.LOG_TO_CONSOLE then
                print("❌ Failed to report executor usage: " .. message)
                print("💡 Check your AUTH_TOKEN and API_BASE_URL configuration")
            end
        end
    end)
else
    Logger:warn("Auto-report skipped: AUTH_TOKEN or API_BASE_URL not configured")
    if CONFIG.LOG_TO_CONSOLE then
        print("⚠️  Enhanced Executor Reporter loaded but auto-report is disabled")
        print("🔧 Please configure AUTH_TOKEN and API_BASE_URL in the script")
        print("📖 See setup instructions at the top of the script")
    end
end

-- Return the API for manual usage
return API