# Enhanced Roblox Executor Reporter - Quick Setup Guide

## 🚀 Quick Start (5 minutes)

### Step 1: Get Your Authentication Token
1. Open your browser and go to your dashboard: `https://your-domain.com/dashboard`
2. Navigate to **Settings** → **API Tokens**
3. Click **"Generate New Token"**
4. Copy the generated token (it will look like: `a1b2c3d4e5f6...`)

### Step 2: Configure the Script
1. Open the `roblox-executor-reporter.lua` file
2. Find the `CONFIG` section at the top
3. Update these two critical settings:
   ```lua
   CONFIG = {
       API_BASE_URL = "https://your-actual-domain.com", -- Replace with your domain
       AUTH_TOKEN = "paste-your-token-here", -- Paste the token from Step 1
       -- ... other settings
   }
   ```

### Step 3: Run the Script
1. Load the script in your Roblox executor
2. The script will automatically submit a report if configured correctly
3. Check the console for confirmation messages

## ✅ Verification

You should see messages like:
- `✅ Executor usage reported successfully!` (success)
- `❌ Failed to report executor usage: ...` (configuration error)

## 🔧 Advanced Configuration

### Common Settings You Might Want to Adjust

```lua
CONFIG = {
    -- Logging
    ENABLE_LOGGING = true,        -- Enable/disable logging
    LOG_TO_CONSOLE = true,        -- Show logs in console
    LOG_LEVEL = "INFO",           -- DEBUG, INFO, WARN, ERROR
    
    -- Retry Behavior  
    MAX_RETRIES = 3,              -- Number of retry attempts
    RETRY_DELAY_BASE = 2,         -- Base delay between retries
    
    -- Rate Limiting
    MIN_REQUEST_INTERVAL = 1,     -- Minimum seconds between requests
    
    -- Features
    ENABLE_EXECUTOR_DETECTION = true,    -- Detect executor type
    ENABLE_DUPLICATE_PROTECTION = true,  -- Prevent duplicate reports
    ENABLE_PERFORMANCE_METRICS = true,   -- Track performance
}
```

## 🛠️ Manual Usage

After the script loads, you can also use it manually:

```lua
-- Submit a report
local success, message = ExecutorReporter:report()

-- Test connection
ExecutorReporter:testConnection()

-- View logs
local logs = ExecutorReporter:getLogs()

-- Update configuration
ExecutorReporter:setConfig({
    LOG_LEVEL = "DEBUG",
    MAX_RETRIES = 5
})
```

## ❗ Troubleshooting

### "Invalid or missing X-Auth-Token"
- Your token is wrong or expired
- Generate a new token from the dashboard
- Make sure you copied the entire token

### "Connection test failed"  
- Check your `API_BASE_URL` is correct
- Verify your internet connection
- The server might be down

### "Rate limit exceeded"
- You're sending too many requests
- The script has built-in rate limiting
- Wait a minute and try again

### No executor detected
- The script supports 10+ executors
- If your executor isn't detected, it will show as "Unknown"
- This is normal and the report will still work

## 🔒 Security Features

The improved script includes:

- ✅ **Secure token authentication** (no hardcoded credentials)
- ✅ **Rate limiting protection** (prevents API abuse)  
- ✅ **Input validation and sanitization** (prevents injection attacks)
- ✅ **Comprehensive error handling** (graceful failure)
- ✅ **Retry logic with exponential backoff** (handles temporary failures)
- ✅ **Duplicate detection** (prevents spam reporting)
- ✅ **Performance monitoring** (tracks execution times)

## 📊 Supported Executors

The script automatically detects these executors:

- Synapse X
- Script-Ware  
- Krnl
- Fluxus
- Oxygen U
- JJSploit
- Electron
- Sentinel
- Coco Z
- SirHurt
- Unknown/Generic (fallback)

## 🆘 Need Help?

1. Check the console logs for detailed error messages
2. Use `ExecutorReporter:getLogs()` to see all recent activity  
3. Try `ExecutorReporter:testConnection()` to verify your setup
4. Make sure your token hasn't expired (tokens last 24 hours)

## 📈 Version History

- **v2.0.0**: Complete rewrite with security improvements, better error handling, and enhanced executor detection
- **v1.0.0**: Original version with hardcoded AUTH_TOKEN = "123" (INSECURE - DO NOT USE)