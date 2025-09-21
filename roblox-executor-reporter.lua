--[[
    Enhanced Roblox Executor Reporting System with Targeted Announcements
    Version: 2.1.0
    Author: Security Team
    
    This script provides secure, robust reporting of executor usage with comprehensive
    error handling, retry logic, detailed logging capabilities, and real-time
    targeted announcement delivery system.
    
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
    
    NEW ANNOUNCEMENT FEATURES:
    - Real-time WebSocket connection for targeted announcements
    - User-specific announcement filtering based on userId
    - Professional GUI display with animations and styling
    - Configurable auto-dismiss timing and positioning
    - Comprehensive announcement management API
    - Automatic reconnection and error recovery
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
    
    -- Announcement System Configuration
    ENABLE_ANNOUNCEMENTS = true,
    ANNOUNCEMENT_DISPLAY_TIME = 10, -- Auto-dismiss time in seconds (0 = manual close only)
    ANNOUNCEMENT_GUI_POSITION = {x = 0.5, y = 0.1}, -- Center top of screen (0-1 scale)
    ANNOUNCEMENT_WEBSOCKET_RECONNECT_DELAY = 5, -- Seconds between reconnection attempts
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
-- WEBSOCKET CLIENT FOR ANNOUNCEMENTS
-- ═══════════════════════════════════════════════════════════════════════════════

local WebSocketClient = {}
WebSocketClient.connection = nil
WebSocketClient.connected = false
WebSocketClient.reconnectTimer = nil
WebSocketClient.lastHeartbeat = 0

function WebSocketClient:getWebSocketUrl()
    if not CONFIG.API_BASE_URL then
        return nil
    end
    
    -- Convert HTTP(S) URL to WebSocket URL
    local wsUrl = CONFIG.API_BASE_URL:gsub("^https://", "wss://"):gsub("^http://", "ws://")
    return wsUrl .. "/ws/announcements"
end

function WebSocketClient:connect()
    if not CONFIG.ENABLE_ANNOUNCEMENTS then
        Logger:debug("Announcements disabled, skipping WebSocket connection")
        return false
    end
    
    if not CONFIG.AUTH_TOKEN or CONFIG.AUTH_TOKEN == "" then
        Logger:error("Cannot connect to WebSocket: AUTH_TOKEN not configured")
        return false
    end
    
    local wsUrl = self:getWebSocketUrl()
    if not wsUrl then
        Logger:error("Cannot connect to WebSocket: Invalid API_BASE_URL")
        return false
    end
    
    Logger:info("Attempting to connect to WebSocket", {url = wsUrl})
    
    -- Try different WebSocket implementations
    local wsSuccess, wsError = pcall(function()
        -- Check for different WebSocket implementations available in Roblox executors
        if syn and syn.websocket then
            Logger:debug("Using syn.websocket")
            self.connection = syn.websocket.connect(wsUrl)
        elseif WebSocket then
            Logger:debug("Using WebSocket")
            self.connection = WebSocket.new(wsUrl)
        elseif websocket then
            Logger:debug("Using websocket")
            self.connection = websocket(wsUrl)
        else
            error("No WebSocket implementation available")
        end
    end)
    
    if not wsSuccess then
        Logger:error("Failed to create WebSocket connection", {error = wsError})
        self:scheduleReconnect()
        return false
    end
    
    -- Set up event handlers
    self:setupEventHandlers()
    
    return true
end

function WebSocketClient:setupEventHandlers()
    if not self.connection then return end
    
    -- Handle connection opened
    if self.connection.OnMessage then
        self.connection.OnMessage:Connect(function(message)
            self:handleMessage(message)
        end)
    elseif self.connection.onmessage then
        self.connection.onmessage = function(message)
            self:handleMessage(message.data or message)
        end
    end
    
    -- Handle connection opened
    if self.connection.OnOpen then
        self.connection.OnOpen:Connect(function()
            self:handleOpen()
        end)
    elseif self.connection.onopen then
        self.connection.onopen = function()
            self:handleOpen()
        end
    end
    
    -- Handle connection closed
    if self.connection.OnClose then
        self.connection.OnClose:Connect(function(code, reason)
            self:handleClose(code, reason)
        end)
    elseif self.connection.onclose then
        self.connection.onclose = function(event)
            self:handleClose(event.code, event.reason)
        end
    end
    
    -- Handle errors
    if self.connection.OnError then
        self.connection.OnError:Connect(function(error)
            self:handleError(error)
        end)
    elseif self.connection.onerror then
        self.connection.onerror = function(error)
            self:handleError(error)
        end
    end
end

function WebSocketClient:handleOpen()
    Logger:info("WebSocket connected successfully")
    self.connected = true
    self.lastHeartbeat = tick()
    
    -- Send authentication message
    self:authenticate()
    
    -- Cancel any pending reconnection
    if self.reconnectTimer then
        task.cancel(self.reconnectTimer)
        self.reconnectTimer = nil
    end
end

function WebSocketClient:authenticate()
    local authMessage = {
        type = "AUTH",
        token = CONFIG.AUTH_TOKEN,
        clientType = "EXECUTOR_REPORTER",
        version = "2.1.0"
    }
    
    local success, jsonMessage = pcall(function()
        return game:GetService("HttpService"):JSONEncode(authMessage)
    end)
    
    if success then
        self:sendMessage(jsonMessage)
        Logger:debug("Authentication message sent")
    else
        Logger:error("Failed to encode authentication message")
    end
end

function WebSocketClient:handleMessage(message)
    self.lastHeartbeat = tick()
    
    Logger:debug("Received WebSocket message", {message = message})
    
    local success, data = pcall(function()
        return game:GetService("HttpService"):JSONDecode(message)
    end)
    
    if not success then
        Logger:warn("Failed to parse WebSocket message as JSON", {message = message})
        return
    end
    
    -- Handle different message types
    if data.type == "AUTH_SUCCESS" then
        Logger:info("WebSocket authentication successful")
    elseif data.type == "AUTH_FAILED" then
        Logger:error("WebSocket authentication failed", {reason = data.reason})
        self:disconnect()
    elseif data.type == "NEW_TARGETED_ANNOUNCEMENT" then
        Logger:info("Received targeted announcement", {id = data.id, title = data.title})
        AnnouncementManager:processAnnouncement(data)
    elseif data.type == "HEARTBEAT" then
        Logger:debug("Received heartbeat")
    else
        Logger:debug("Unknown message type", {type = data.type})
    end
end

function WebSocketClient:handleClose(code, reason)
    Logger:warn("WebSocket connection closed", {code = code, reason = reason})
    self.connected = false
    self.connection = nil
    
    -- Schedule reconnection unless explicitly disconnected
    if CONFIG.ENABLE_ANNOUNCEMENTS then
        self:scheduleReconnect()
    end
end

function WebSocketClient:handleError(error)
    Logger:error("WebSocket error", {error = error})
    self.connected = false
    self:scheduleReconnect()
end

function WebSocketClient:sendMessage(message)
    if not self.connected or not self.connection then
        Logger:warn("Cannot send message: WebSocket not connected")
        return false
    end
    
    local success, error = pcall(function()
        if self.connection.Send then
            self.connection:Send(message)
        elseif self.connection.send then
            self.connection.send(message)
        else
            error("No send method available")
        end
    end)
    
    if not success then
        Logger:error("Failed to send WebSocket message", {error = error})
        return false
    end
    
    return true
end

function WebSocketClient:scheduleReconnect()
    if self.reconnectTimer then
        return -- Already scheduled
    end
    
    Logger:info("Scheduling WebSocket reconnection in " .. CONFIG.ANNOUNCEMENT_WEBSOCKET_RECONNECT_DELAY .. " seconds")
    
    self.reconnectTimer = task.delay(CONFIG.ANNOUNCEMENT_WEBSOCKET_RECONNECT_DELAY, function()
        self.reconnectTimer = nil
        
        if CONFIG.ENABLE_ANNOUNCEMENTS and not self.connected then
            Logger:info("Attempting WebSocket reconnection")
            self:connect()
        end
    end)
end

function WebSocketClient:disconnect()
    Logger:info("Disconnecting WebSocket")
    self.connected = false
    
    if self.reconnectTimer then
        task.cancel(self.reconnectTimer)
        self.reconnectTimer = nil
    end
    
    if self.connection then
        pcall(function()
            if self.connection.Close then
                self.connection:Close()
            elseif self.connection.close then
                self.connection.close()
            end
        end)
        self.connection = nil
    end
end

function WebSocketClient:isConnected()
    return self.connected and self.connection ~= nil
end

-- ═══════════════════════════════════════════════════════════════════════════════
-- ANNOUNCEMENT MANAGEMENT SYSTEM
-- ═══════════════════════════════════════════════════════════════════════════════

local AnnouncementManager = {}
AnnouncementManager.activeAnnouncements = {}
AnnouncementManager.currentUserId = nil

function AnnouncementManager:init()
    Logger:debug("Initializing Announcement Manager")
    
    -- Get current user ID
    local success = pcall(function()
        local Players = game:GetService("Players")
        if Players and Players.LocalPlayer then
            self.currentUserId = tostring(Players.LocalPlayer.UserId)
            Logger:info("Current user ID: " .. self.currentUserId)
        end
    end)
    
    if not success or not self.currentUserId then
        Logger:warn("Failed to get current user ID")
        self.currentUserId = "0"
    end
end

function AnnouncementManager:processAnnouncement(announcementData)
    if not CONFIG.ENABLE_ANNOUNCEMENTS then
        Logger:debug("Announcements disabled, ignoring announcement")
        return
    end
    
    Logger:info("Processing announcement", {
        id = announcementData.id,
        title = announcementData.title
    })
    
    -- Validate announcement data
    if not self:validateAnnouncementData(announcementData) then
        Logger:error("Invalid announcement data received")
        return
    end
    
    -- Check if this announcement targets the current user
    if not self:isTargetedToUser(announcementData.targetCriteria) then
        Logger:debug("Announcement not targeted to current user", {
            userId = self.currentUserId,
            targetCriteria = announcementData.targetCriteria
        })
        return
    end
    
    Logger:info("Announcement is targeted to current user, displaying GUI")
    
    -- Display the announcement
    self:displayAnnouncement(announcementData)
end

function AnnouncementManager:validateAnnouncementData(data)
    if not data or type(data) ~= "table" then
        return false
    end
    
    if not data.id or type(data.id) ~= "string" or #data.id == 0 then
        Logger:error("Announcement missing valid ID")
        return false
    end
    
    if not data.title or type(data.title) ~= "string" or #data.title == 0 then
        Logger:error("Announcement missing valid title")
        return false
    end
    
    if not data.message or type(data.message) ~= "string" or #data.message == 0 then
        Logger:error("Announcement missing valid message")
        return false
    end
    
    if not data.targetCriteria or type(data.targetCriteria) ~= "table" then
        Logger:error("Announcement missing valid targetCriteria")
        return false
    end
    
    return true
end

function AnnouncementManager:isTargetedToUser(targetCriteria)
    if not self.currentUserId then
        Logger:warn("Cannot check targeting: current user ID not available")
        return false
    end
    
    -- Check if user is in specificUsers array
    if targetCriteria.specificUsers and type(targetCriteria.specificUsers) == "table" then
        for _, targetUserId in ipairs(targetCriteria.specificUsers) do
            if tostring(targetUserId) == self.currentUserId then
                Logger:debug("User found in specificUsers list")
                return true
            end
        end
    end
    
    -- Future: Could add other targeting criteria here (all users, by group, etc.)
    
    Logger:debug("User not found in targeting criteria")
    return false
end

function AnnouncementManager:displayAnnouncement(announcementData)
    Logger:info("Creating announcement GUI", {id = announcementData.id})
    
    local success, gui = pcall(function()
        return self:createAnnouncementGUI(announcementData)
    end)
    
    if not success then
        Logger:error("Failed to create announcement GUI", {error = gui})
        return
    end
    
    -- Store active announcement
    self.activeAnnouncements[announcementData.id] = {
        gui = gui,
        data = announcementData,
        createdAt = tick()
    }
    
    -- Set up auto-dismiss if configured
    if CONFIG.ANNOUNCEMENT_DISPLAY_TIME > 0 then
        task.delay(CONFIG.ANNOUNCEMENT_DISPLAY_TIME, function()
            self:dismissAnnouncement(announcementData.id)
        end)
    end
    
    Logger:info("Announcement GUI displayed successfully")
end

function AnnouncementManager:createAnnouncementGUI(announcementData)
    local Players = game:GetService("Players")
    local TweenService = game:GetService("TweenService")
    local localPlayer = Players.LocalPlayer
    
    if not localPlayer then
        error("LocalPlayer not available")
    end
    
    local playerGui = localPlayer:WaitForChild("PlayerGui", 5)
    if not playerGui then
        error("PlayerGui not available")
    end
    
    -- Create main ScreenGui
    local screenGui = Instance.new("ScreenGui")
    screenGui.Name = "AnnouncementGUI_" .. announcementData.id
    screenGui.ResetOnSpawn = false
    screenGui.ZIndexBehavior = Enum.ZIndexBehavior.Sibling
    screenGui.Parent = playerGui
    
    -- Create main frame
    local mainFrame = Instance.new("Frame")
    mainFrame.Name = "AnnouncementFrame"
    mainFrame.Size = UDim2.new(0, 400, 0, 150)
    mainFrame.Position = UDim2.new(CONFIG.ANNOUNCEMENT_GUI_POSITION.x, -200, CONFIG.ANNOUNCEMENT_GUI_POSITION.y, 0)
    mainFrame.AnchorPoint = Vector2.new(0.5, 0)
    mainFrame.BackgroundColor3 = Color3.fromRGB(40, 40, 40)
    mainFrame.BorderSizePixel = 0
    mainFrame.ZIndex = 1000
    mainFrame.Parent = screenGui
    
    -- Add rounded corners
    local corner = Instance.new("UICorner")
    corner.CornerRadius = UDim.new(0, 12)
    corner.Parent = mainFrame
    
    -- Add border effect
    local stroke = Instance.new("UIStroke")
    stroke.Color = Color3.fromRGB(255, 215, 0) -- Gold border
    stroke.Thickness = 2
    stroke.Parent = mainFrame
    
    -- Add gradient background
    local gradient = Instance.new("UIGradient")
    gradient.Color = ColorSequence.new{
        ColorSequenceKeypoint.new(0, Color3.fromRGB(50, 50, 50)),
        ColorSequenceKeypoint.new(1, Color3.fromRGB(30, 30, 30))
    }
    gradient.Rotation = 90
    gradient.Parent = mainFrame
    
    -- Title label
    local titleLabel = Instance.new("TextLabel")
    titleLabel.Name = "TitleLabel"
    titleLabel.Size = UDim2.new(1, -20, 0, 30)
    titleLabel.Position = UDim2.new(0, 10, 0, 10)
    titleLabel.BackgroundTransparency = 1
    titleLabel.Text = Validator:sanitizeString(announcementData.title, 100)
    titleLabel.TextColor3 = Color3.fromRGB(255, 215, 0) -- Gold text
    titleLabel.TextScaled = true
    titleLabel.Font = Enum.Font.GothamBold
    titleLabel.ZIndex = 1001
    titleLabel.Parent = mainFrame
    
    -- Message label
    local messageLabel = Instance.new("TextLabel")
    messageLabel.Name = "MessageLabel"
    messageLabel.Size = UDim2.new(1, -20, 0, 80)
    messageLabel.Position = UDim2.new(0, 10, 0, 45)
    messageLabel.BackgroundTransparency = 1
    messageLabel.Text = Validator:sanitizeString(announcementData.message, 500)
    messageLabel.TextColor3 = Color3.fromRGB(255, 255, 255)
    messageLabel.TextScaled = true
    messageLabel.Font = Enum.Font.Gotham
    messageLabel.TextWrapped = true
    messageLabel.ZIndex = 1001
    messageLabel.Parent = mainFrame
    
    -- Close button
    local closeButton = Instance.new("TextButton")
    closeButton.Name = "CloseButton"
    closeButton.Size = UDim2.new(0, 30, 0, 30)
    closeButton.Position = UDim2.new(1, -35, 0, 5)
    closeButton.BackgroundColor3 = Color3.fromRGB(220, 53, 69) -- Red
    closeButton.Text = "✕"
    closeButton.TextColor3 = Color3.fromRGB(255, 255, 255)
    closeButton.TextScaled = true
    closeButton.Font = Enum.Font.GothamBold
    closeButton.ZIndex = 1002
    closeButton.Parent = mainFrame
    
    -- Close button corner
    local closeCorner = Instance.new("UICorner")
    closeCorner.CornerRadius = UDim.new(0, 6)
    closeCorner.Parent = closeButton
    
    -- Close button functionality
    closeButton.MouseButton1Click:Connect(function()
        Logger:info("User manually closed announcement", {id = announcementData.id})
        self:dismissAnnouncement(announcementData.id)
    end)
    
    -- Entrance animation
    mainFrame.Position = UDim2.new(CONFIG.ANNOUNCEMENT_GUI_POSITION.x, -200, CONFIG.ANNOUNCEMENT_GUI_POSITION.y, -200)
    
    local slideInTween = TweenService:Create(
        mainFrame,
        TweenInfo.new(0.5, Enum.EasingStyle.Back, Enum.EasingDirection.Out),
        {Position = UDim2.new(CONFIG.ANNOUNCEMENT_GUI_POSITION.x, -200, CONFIG.ANNOUNCEMENT_GUI_POSITION.y, 0)}
    )
    slideInTween:Play()
    
    return screenGui
end

function AnnouncementManager:dismissAnnouncement(announcementId)
    local announcement = self.activeAnnouncements[announcementId]
    if not announcement then
        Logger:debug("Announcement not found for dismissal", {id = announcementId})
        return
    end
    
    Logger:info("Dismissing announcement", {id = announcementId})
    
    local TweenService = game:GetService("TweenService")
    local gui = announcement.gui
    
    if gui and gui.Parent then
        local mainFrame = gui:FindFirstChild("AnnouncementFrame")
        if mainFrame then
            -- Slide out animation
            local slideOutTween = TweenService:Create(
                mainFrame,
                TweenInfo.new(0.3, Enum.EasingStyle.Quart, Enum.EasingDirection.In),
                {Position = UDim2.new(CONFIG.ANNOUNCEMENT_GUI_POSITION.x, -200, CONFIG.ANNOUNCEMENT_GUI_POSITION.y, -200)}
            )
            
            slideOutTween.Completed:Connect(function()
                gui:Destroy()
            end)
            slideOutTween:Play()
        else
            gui:Destroy()
        end
    end
    
    -- Remove from active announcements
    self.activeAnnouncements[announcementId] = nil
    
    Logger:debug("Announcement dismissed successfully")
end

function AnnouncementManager:dismissAllAnnouncements()
    Logger:info("Dismissing all active announcements")
    
    for announcementId, _ in pairs(self.activeAnnouncements) do
        self:dismissAnnouncement(announcementId)
    end
end

-- ═══════════════════════════════════════════════════════════════════════════════
-- MAIN REPORTER CLASS
-- ═══════════════════════════════════════════════════════════════════════════════

local ExecutorReporter = {}
ExecutorReporter.reportCache = {}

function ExecutorReporter:init()
    Logger:info("Initializing Enhanced Executor Reporter v2.1.0 with Announcement Support")
    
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
    
    -- Initialize announcement system if enabled
    if CONFIG.ENABLE_ANNOUNCEMENTS then
        Logger:info("Initializing announcement system")
        AnnouncementManager:init()
        
        -- Start WebSocket connection
        task.delay(2, function() -- Small delay to ensure everything is loaded
            local success = WebSocketClient:connect()
            if success then
                Logger:info("WebSocket connection initiated for announcements")
            else
                Logger:warn("Failed to initiate WebSocket connection for announcements")
            end
        end)
    else
        Logger:info("Announcement system disabled via configuration")
    end
    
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
        ["User-Agent"] = "Enhanced-Executor-Reporter/2.1.0"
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
        ["User-Agent"] = "Enhanced-Executor-Reporter/2.1.0"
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

-- Announcement System API
function API:getAnnouncementStatus()
    return {
        enabled = CONFIG.ENABLE_ANNOUNCEMENTS,
        websocketConnected = WebSocketClient:isConnected(),
        activeAnnouncements = #AnnouncementManager.activeAnnouncements,
        currentUserId = AnnouncementManager.currentUserId
    }
end

function API:enableAnnouncements()
    CONFIG.ENABLE_ANNOUNCEMENTS = true
    Logger:info("Announcements enabled via API")
    
    if not WebSocketClient:isConnected() then
        Logger:info("Attempting to connect WebSocket")
        task.spawn(function()
            WebSocketClient:connect()
        end)
    end
    
    return true, "Announcements enabled"
end

function API:disableAnnouncements()
    CONFIG.ENABLE_ANNOUNCEMENTS = false
    Logger:info("Announcements disabled via API")
    
    -- Disconnect WebSocket
    WebSocketClient:disconnect()
    
    -- Dismiss all active announcements
    AnnouncementManager:dismissAllAnnouncements()
    
    return true, "Announcements disabled"
end

function API:reconnectWebSocket()
    Logger:info("Manual WebSocket reconnection requested")
    
    WebSocketClient:disconnect()
    wait(1)
    
    local success = WebSocketClient:connect()
    if success then
        return true, "WebSocket reconnection initiated"
    else
        return false, "Failed to reconnect WebSocket"
    end
end

function API:dismissAllAnnouncements()
    AnnouncementManager:dismissAllAnnouncements()
    Logger:info("All announcements dismissed via API")
    return true, "All announcements dismissed"
end

function API:getActiveAnnouncements()
    local announcements = {}
    for id, announcement in pairs(AnnouncementManager.activeAnnouncements) do
        table.insert(announcements, {
            id = id,
            title = announcement.data.title,
            message = announcement.data.message,
            createdAt = announcement.createdAt
        })
    end
    return announcements
end

-- ═══════════════════════════════════════════════════════════════════════════════
-- USAGE EXAMPLES AND IMMEDIATE EXECUTION
-- ═══════════════════════════════════════════════════════════════════════════════

-- Make the API globally available
getgenv().ExecutorReporter = API

Logger:info("Enhanced Executor Reporter v2.1.0 with Announcement Support loaded successfully")
Logger:info("Usage examples:")
Logger:info("  ExecutorReporter:report() -- Submit a report")
Logger:info("  ExecutorReporter:testConnection() -- Test API connection") 
Logger:info("  ExecutorReporter:getLogs() -- Get recent logs")
Logger:info("  ExecutorReporter:getConfig() -- View current configuration")
Logger:info("")
Logger:info("Announcement System examples:")
Logger:info("  ExecutorReporter:getAnnouncementStatus() -- Check announcement system status")
Logger:info("  ExecutorReporter:enableAnnouncements() -- Enable announcement system")
Logger:info("  ExecutorReporter:disableAnnouncements() -- Disable announcement system")
Logger:info("  ExecutorReporter:reconnectWebSocket() -- Manually reconnect WebSocket")
Logger:info("  ExecutorReporter:dismissAllAnnouncements() -- Dismiss all announcements")
Logger:info("  ExecutorReporter:getActiveAnnouncements() -- Get list of active announcements")

-- ═══════════════════════════════════════════════════════════════════════════════
-- BOOTSTRAP INITIALIZATION
-- ═══════════════════════════════════════════════════════════════════════════════

-- Initialize the system properly with error handling
local function bootstrap()
    Logger:info("Starting Enhanced Executor Reporter v2.1.0 bootstrap process")
    
    -- Step 1: Initialize Announcement Manager
    if CONFIG.ENABLE_ANNOUNCEMENTS then
        Logger:info("Initializing Announcement Manager...")
        local initSuccess = pcall(function()
            AnnouncementManager:init()
        end)
        
        if not initSuccess then
            Logger:error("Failed to initialize Announcement Manager")
            CONFIG.ENABLE_ANNOUNCEMENTS = false
        else
            Logger:info("Announcement Manager initialized successfully")
        end
    end
    
    -- Step 2: Wait for Players.LocalPlayer to be available
    local function waitForLocalPlayer()
        local Players = game:GetService("Players")
        local startTime = tick()
        local timeout = 10 -- 10 second timeout
        
        while not Players.LocalPlayer and (tick() - startTime) < timeout do
            task.wait(0.1)
        end
        
        return Players.LocalPlayer ~= nil
    end
    
    -- Step 3: Initialize WebSocket connection if announcements are enabled
    if CONFIG.ENABLE_ANNOUNCEMENTS then
        task.delay(2, function() -- Delay to ensure game is fully loaded
            if waitForLocalPlayer() then
                Logger:info("LocalPlayer available, attempting WebSocket connection...")
                local connectSuccess = pcall(function()
                    WebSocketClient:connect()
                end)
                
                if connectSuccess then
                    Logger:info("WebSocket connection attempt completed")
                else
                    Logger:warn("WebSocket connection attempt failed")
                end
            else
                Logger:warn("LocalPlayer not available after timeout, skipping WebSocket connection")
            end
        end)
    end
    
    -- Step 4: Auto-submit report if properly configured
    if CONFIG.AUTH_TOKEN and CONFIG.AUTH_TOKEN ~= "" and CONFIG.API_BASE_URL ~= "https://your-domain.com" then
        Logger:info("Auto-submitting report...")
        
        task.delay(1, function() -- Small delay to ensure everything is loaded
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
    
    Logger:info("Bootstrap process completed")
end

-- Start the bootstrap process
bootstrap()

-- Return the API for manual usage
return API