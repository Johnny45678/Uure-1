import type { Express } from "express";
import { createServer, type Server } from "http";
import { WebSocketServer, WebSocket } from "ws";
import { storage } from "./storage";
import { alertService } from "./alert-service";
import { vpnDetectionService } from "./services/vpn-detection";
import { setupAuth } from "./auth";
import { insertReportSchema, insertAlertConfigSchema, insertSavedFilterSchema, insertAnnouncementSchema, insertScriptSchema } from "@shared/schema";
import { z } from "zod";
import { randomBytes, timingSafeEqual } from "crypto";
import { parse as parseUrl } from "url";
import { unsign } from "cookie-signature";

// Secure token management with expiration
interface TokenInfo {
  token: string;
  expiresAt: number;
  createdAt: number;
}

class SecureTokenManager {
  private validTokens: Map<string, TokenInfo> = new Map();
  private readonly TOKEN_LIFETIME = 24 * 60 * 60 * 1000; // 24 hours
  
  constructor() {
    // Initialize with environment token if provided
    if (process.env.AUTH_TOKEN) {
      this.addToken(process.env.AUTH_TOKEN, true); // Permanent token for env var
    } else if (process.env.NODE_ENV === 'development') {
      // Generate a secure development token
      const devToken = this.generateSecureToken();
      this.addToken(devToken, false);
      console.log(`[DEV] Generated secure AUTH_TOKEN: ${devToken}`);
    } else {
      throw new Error('AUTH_TOKEN environment variable is required in production');
    }
    
    // Clean up expired tokens every hour
    setInterval(() => this.cleanupExpiredTokens(), 60 * 60 * 1000);
  }
  
  private generateSecureToken(): string {
    return randomBytes(32).toString('hex');
  }
  
  private addToken(token: string, permanent: boolean = false): void {
    const now = Date.now();
    this.validTokens.set(token, {
      token,
      expiresAt: permanent ? Number.MAX_SAFE_INTEGER : now + this.TOKEN_LIFETIME,
      createdAt: now
    });
  }
  
  private cleanupExpiredTokens(): void {
    const now = Date.now();
    let removedCount = 0;
    
    const entries = Array.from(this.validTokens.entries());
    for (const [token, info] of entries) {
      if (info.expiresAt < now) {
        this.validTokens.delete(token);
        removedCount++;
      }
    }
    
    if (removedCount > 0) {
      console.log(`[AUTH] Cleaned up ${removedCount} expired tokens`);
    }
  }
  
  public isValidToken(providedToken: string): boolean {
    if (!providedToken || typeof providedToken !== 'string') {
      return false;
    }
    
    const now = Date.now();
    
    const entries = Array.from(this.validTokens.entries());
    for (const [storedToken, info] of entries) {
      if (info.expiresAt > now) {
        // Use timing-safe comparison to prevent timing attacks
        try {
          if (providedToken.length === storedToken.length && 
              timingSafeEqual(Buffer.from(providedToken), Buffer.from(storedToken))) {
            return true;
          }
        } catch (error) {
          // Buffer creation failed, tokens are different lengths or invalid
          continue;
        }
      }
    }
    
    return false;
  }
  
  public generateNewToken(): string {
    const newToken = this.generateSecureToken();
    this.addToken(newToken, false);
    return newToken;
  }
  
  public getActiveTokensCount(): number {
    const now = Date.now();
    return Array.from(this.validTokens.values()).filter(info => info.expiresAt > now).length;
  }
}

const tokenManager = new SecureTokenManager();

export function registerRoutes(app: Express): Server {
  // Setup authentication routes
  setupAuth(app);

  // HTTPS Access Control Middleware (after session is initialized)
  // Enable for all environments so users can test the functionality
  app.use((req, res, next) => {
      // Skip access control for asset requests in development
      if (process.env.NODE_ENV === 'development' && 
          (req.path.startsWith('/src/') || req.path.startsWith('/@') || req.path.includes('.'))) {
        return next();
      }
      
      // For testing: treat all connections as HTTPS (remove this in production)
      const isHttps = true; // req.secure || req.headers['x-forwarded-proto'] === 'https';
      const now = Date.now();
      
      // Check if bypass exists and is not expired
      let hasValidBypass = false;
      if (req.session && req.session.httpsAccess) {
        if (!req.session.httpsAccessExpiry || now < req.session.httpsAccessExpiry) {
          hasValidBypass = true;
        } else {
          // Clear expired access
          req.session.httpsAccess = false;
          delete req.session.httpsAccessExpiry;
        }
      }
      
      const isAccessControlRoute = req.path === '/access-control' || req.path.startsWith('/api/access-control');
      const isReportEndpoint = req.path === '/api/report';
      
      // Allow non-HTTPS requests to proceed normally (disabled for testing)
      // if (!isHttps) {
      //   return next();
      // }
      
      // Allow HTTPS requests that have valid bypass, are accessing the control page, or are report submissions
      if (hasValidBypass || isAccessControlRoute || isReportEndpoint) {
        return next();
      }
      
      // For HTTPS requests without bypass, serve access control page
      if (req.path.startsWith('/api/')) {
        return res.status(403).json({ 
          message: 'HTTPS access restricted. Please use HTTP or enter bypass password.',
          requiresHttpsBypass: true
        });
      }
      
      // For frontend routes, redirect to access control page
      return res.redirect('/access-control');
    });

  // Rate limiting for HTTPS bypass attempts
  const httpsAttemptCounts = new Map<string, { count: number; resetTime: number; lockoutUntil?: number }>();
  const HTTPS_RATE_LIMIT_WINDOW = 15 * 60 * 1000; // 15 minutes
  const HTTPS_MAX_ATTEMPTS = 5; // 5 attempts per window
  const LOCKOUT_DURATION = 60 * 60 * 1000; // 1 hour lockout
  
  function httpsRateLimitMiddleware(req: any, res: any, next: any) {
    const clientIP = getRealClientIP(req);
    const now = Date.now();
    
    const attemptInfo = httpsAttemptCounts.get(clientIP);
    
    // Check if IP is in lockout
    if (attemptInfo && attemptInfo.lockoutUntil && now < attemptInfo.lockoutUntil) {
      console.log(`[HTTPS_AUTH] IP ${clientIP} is locked out until ${new Date(attemptInfo.lockoutUntil)}`);
      return res.status(429).json({ 
        message: 'Too many failed attempts. Please try again later.',
        retryAfter: Math.ceil((attemptInfo.lockoutUntil - now) / 1000)
      });
    }
    
    if (!attemptInfo || now > attemptInfo.resetTime) {
      // Reset or initialize rate limit for this IP
      httpsAttemptCounts.set(clientIP, {
        count: 0,
        resetTime: now + HTTPS_RATE_LIMIT_WINDOW
      });
    }
    
    next();
  }

  // HTTPS Access Control endpoint with security improvements
  app.post("/api/access-control/verify", httpsRateLimitMiddleware, (req, res) => {
    const { password } = req.body;
    let expectedPassword = process.env.HTTPS_BYPASS_PASSWORD;
    const clientIP = getRealClientIP(req);
    const now = Date.now();
    
    // Use environment variable or fallback to 'Test' for testing
    if (!expectedPassword) {
      expectedPassword = 'Test'; // Fallback for testing
      console.log('[HTTPS_AUTH] Using fallback password for testing');
    }
    
    if (!password || typeof password !== 'string') {
      return res.status(400).json({ message: 'Password is required' });
    }
    
    // Check and update rate limiting
    const attemptInfo = httpsAttemptCounts.get(clientIP) || { count: 0, resetTime: now + HTTPS_RATE_LIMIT_WINDOW };
    attemptInfo.count++;
    
    // Use timing-safe comparison
    let isValid = false;
    try {
      if (password.length === expectedPassword.length) {
        isValid = timingSafeEqual(Buffer.from(password), Buffer.from(expectedPassword));
      }
    } catch (error) {
      // Invalid input, leave isValid as false
    }
    
    if (isValid) {
      // Grant HTTPS access by setting session flag with expiry
      req.session.httpsAccess = true;
      req.session.httpsAccessExpiry = now + (24 * 60 * 60 * 1000); // 24 hours
      
      // Clear failed attempts on success
      httpsAttemptCounts.delete(clientIP);
      
      console.log(`[HTTPS_AUTH] Access granted for IP: ${clientIP}`);
      res.json({ 
        success: true, 
        message: 'HTTPS access granted' 
      });
    } else {
      // Record failed attempt
      httpsAttemptCounts.set(clientIP, attemptInfo);
      
      // Implement progressive lockout
      if (attemptInfo.count >= HTTPS_MAX_ATTEMPTS) {
        attemptInfo.lockoutUntil = now + LOCKOUT_DURATION;
        console.log(`[HTTPS_AUTH] IP ${clientIP} locked out after ${attemptInfo.count} failed attempts`);
      }
      
      console.log(`[HTTPS_AUTH] Failed attempt ${attemptInfo.count}/${HTTPS_MAX_ATTEMPTS} for IP: ${clientIP}`);
      res.status(401).json({ 
        success: false, 
        message: 'Invalid password' 
      });
    }
  });

  // Rate limiting for API endpoints
  const apiRequestCounts = new Map<string, { count: number; resetTime: number }>();
  const RATE_LIMIT_WINDOW = 60 * 1000; // 1 minute
  const RATE_LIMIT_MAX_REQUESTS = 100; // 100 requests per minute per IP
  
  function rateLimitMiddleware(req: any, res: any, next: any) {
    const clientIP = getRealClientIP(req);
    const now = Date.now();
    
    const requestInfo = apiRequestCounts.get(clientIP);
    
    if (!requestInfo || now > requestInfo.resetTime) {
      // Reset or initialize rate limit for this IP
      apiRequestCounts.set(clientIP, {
        count: 1,
        resetTime: now + RATE_LIMIT_WINDOW
      });
      return next();
    }
    
    if (requestInfo.count >= RATE_LIMIT_MAX_REQUESTS) {
      console.log(`[RATE_LIMIT] IP ${clientIP} exceeded rate limit (${requestInfo.count} requests)`);
      return res.status(429).json({ 
        message: 'Rate limit exceeded. Too many requests.',
        retryAfter: Math.ceil((requestInfo.resetTime - now) / 1000)
      });
    }
    
    requestInfo.count++;
    next();
  }

  // Middleware to verify X-Auth-Token
  function verifyAuthToken(req: any, res: any, next: any) {
    const token = req.headers['x-auth-token'];
    
    if (!tokenManager.isValidToken(token)) {
      console.log(`[AUTH] Authentication failed for IP: ${getRealClientIP(req)}, token: ${token ? '[PRESENT]' : '[MISSING]'}`);
      return res.status(401).json({ message: 'Invalid or missing X-Auth-Token' });
    }
    
    next();
  }

  // Helper function to get real client IP with security hardening
  function getRealClientIP(req: any): string {
    // Secure IP validation (IPv4 and IPv6) with IPv4-mapped IPv6 support
    const isValidIP = (ip: string): boolean => {
      if (!ip || typeof ip !== 'string') return false;
      
      // IPv4 validation - each octet must be 0-255
      const ipv4Regex = /^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/;
      
      // Enhanced IPv6 validation with IPv4-mapped addresses (::ffff:127.0.0.1)
      const ipv6Regex = /^(?:[0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}$|^::1$|^::$|^(?:[0-9a-fA-F]{1,4}:){1,7}::?$|^::(?:[0-9a-fA-F]{1,4}:){1,6}[0-9a-fA-F]{1,4}$|^::ffff:(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/;
      
      return ipv4Regex.test(ip) || ipv6Regex.test(ip);
    };
    
    // Normalize IPv4-mapped IPv6 addresses to IPv4
    const normalizeIP = (ip: string): string => {
      if (ip.startsWith('::ffff:')) {
        const ipv4Part = ip.substring(7);
        if (/^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/.test(ipv4Part)) {
          return ipv4Part;
        }
      }
      return ip;
    };
    
    // Simplified: rely on Express req.ip which already handles proxy trust configuration
    if (req.ip && isValidIP(req.ip)) {
      const normalizedIP = normalizeIP(req.ip);
      console.log(`[SECURITY] Using Express req.ip: ${normalizedIP}`);
      return normalizedIP;
    }
    
    // Fallback to connection remote address
    const remoteAddr = req.connection?.remoteAddress || req.socket?.remoteAddress;
    if (remoteAddr && isValidIP(remoteAddr)) {
      const normalizedIP = normalizeIP(remoteAddr);
      console.log(`[SECURITY] Using connection remote address: ${normalizedIP}`);
      return normalizedIP;
    }
    
    console.log('[SECURITY] No valid IP found, returning Unknown');
    return 'Unknown';
  }

  // POST /api/report endpoint with rate limiting
  app.post("/api/report", rateLimitMiddleware, verifyAuthToken, async (req, res) => {
    try {
      console.log('[REPORT] Received report submission:', {
        ip: getRealClientIP(req),
        headers: {
          'x-auth-token': req.headers['x-auth-token'] ? '[PRESENT]' : '[MISSING]',
          'content-type': req.headers['content-type'],
          'user-agent': req.headers['user-agent']
        },
        bodyFields: Object.keys(req.body)
      });
      
      const reportData = insertReportSchema.parse(req.body);
      console.log('[REPORT] Parsed report data:', {
        playerName: reportData.playerName,
        userId: reportData.userId,
        placeId: reportData.placeId,
        executor: reportData.executor,
        clientPublicIp: reportData.publicIp,
        clientPrivateIp: reportData.privateIp
      });
      
      // Get server-detected IP (this is the REAL public IP from the request)
      const serverDetectedIp = getRealClientIP(req);
      console.log('[REPORT] IPs: client-public =', reportData.publicIp, ', client-private =', reportData.privateIp, ', server-detected =', serverDetectedIp);
      
      // SWAP: Client's "publicIp" from Roblox is actually the private IP, server-detected is the real public IP
      // Save the client-provided IP (Roblox internal) as private IP
      const robloxInternalIp = reportData.publicIp;
      
      // Store server-detected IP (the real public IP) as publicIp
      reportData.publicIp = serverDetectedIp;
      
      // Store client-provided "publicIp" (actually Roblox's internal IP) as privateIp
      if (robloxInternalIp && robloxInternalIp !== 'Unknown' && robloxInternalIp !== '127.0.0.1') {
        reportData.privateIp = robloxInternalIp;
      } else if (!reportData.privateIp || reportData.privateIp === '0.0.0.0') {
        reportData.privateIp = serverDetectedIp;  // Fallback
      }
      
      // Use the real public IP (server-detected) for VPN analysis
      const publicIpForAnalysis = serverDetectedIp;
      
      // Perform VPN detection and IP analysis on the PUBLIC IP
      let enhancedAnalysis = null;
      try {
        console.log('[VPN_DETECTION] Starting analysis for public IP:', publicIpForAnalysis);
        enhancedAnalysis = await vpnDetectionService.getEnhancedAnalysis(publicIpForAnalysis);
        console.log('[VPN_DETECTION] Analysis complete:', {
          ip: publicIpForAnalysis,
          isProxy: enhancedAnalysis.analysis.proxy,
          isHosting: enhancedAnalysis.analysis.hosting,
          country: enhancedAnalysis.analysis.country,
          riskScore: enhancedAnalysis.riskScore,
          riskLevel: enhancedAnalysis.riskLevel
        });
      } catch (vpnError) {
        console.error('[VPN_DETECTION] Failed to analyze IP:', vpnError);
        // Continue without VPN data if analysis fails
      }
      
      // Enhance report data with VPN analysis
      const enhancedReportData = {
        ...reportData,
        isProxy: enhancedAnalysis?.analysis.proxy || false,
        isHosting: enhancedAnalysis?.analysis.hosting || false,
        country: enhancedAnalysis?.analysis.country || null,
        countryCode: enhancedAnalysis?.analysis.countryCode || null,
        region: enhancedAnalysis?.analysis.regionName || null,
        city: enhancedAnalysis?.analysis.city || null,
        isp: enhancedAnalysis?.analysis.isp || null,
        org: enhancedAnalysis?.analysis.org || null,
        timezone: enhancedAnalysis?.analysis.timezone || null,
        ipAnalysis: enhancedAnalysis?.analysis || null,
        riskScore: enhancedAnalysis?.riskScore || 0
      };
      
      const report = await storage.createReport(enhancedReportData);
      console.log('[REPORT] Created report:', {
        id: report.id,
        executionCount: report.executionCount,
        publicIp: report.publicIp,
        privateIp: report.privateIp,
        isDuplicate: report.executionCount > 1
      });
      
      // Check for alerts for authenticated dashboard users
      try {
        const triggeredAlerts: any[] = [];
        
        // Get all actual dashboard users (not hardcoded demo user)
        // For now, we'll use a simple approach - check alerts for a system-wide user
        // In production, you'd iterate through all authenticated dashboard users
        const systemUserId = "system-alerts"; 
        const alerts = await alertService.checkAlertsForReport(report, systemUserId);
        triggeredAlerts.push(...alerts);
        
        if (triggeredAlerts.length > 0) {
          console.log('[ALERTS] Triggered', triggeredAlerts.length, 'alerts for new report');
          
          // Broadcast alerts to authenticated clients
          const connectedClients = Array.from(authenticatedClients).filter(client => client.readyState === WebSocket.OPEN);
          connectedClients.forEach(client => {
            triggeredAlerts.forEach(alert => {
              client.send(JSON.stringify({
                type: 'NEW_ALERT',
                data: alert
              }));
            });
          });
        }
      } catch (alertError) {
        console.error('[ALERTS] Error checking alerts for new report:', alertError);
        // Don't fail the report creation if alert checking fails
      }
      
      // Broadcast to authenticated WebSocket clients with redacted sensitive data
      const connectedClients = Array.from(authenticatedClients).filter(client => client.readyState === WebSocket.OPEN);
      console.log('[WEBSOCKET] Broadcasting to', connectedClients.length, 'authenticated clients');
      
      // Create sanitized report data for broadcast (remove sensitive fields)
      const sanitizedReport = {
        ...report,
        publicIp: '[REDACTED]', // Hide IP address from broadcasts
        // Keep userId but could be redacted based on requirements
        // userId: '[REDACTED]',
      };
      
      connectedClients.forEach(client => {
        client.send(JSON.stringify({
          type: 'NEW_REPORT',
          data: sanitizedReport
        }));
      });
      
      res.status(201).json(report);
    } catch (error) {
      console.error('[REPORT] Error processing report:', error);
      if (error instanceof z.ZodError) {
        console.log('[REPORT] Validation errors:', error.errors);
        return res.status(400).json({ message: 'Invalid request data', errors: error.errors });
      }
      res.status(500).json({ message: 'Internal server error' });
    }
  });

  // GET /api/stats endpoint
  app.get("/api/stats", async (req, res) => {
    if (!req.isAuthenticated()) {
      return res.status(401).json({ message: 'Authentication required' });
    }
    
    try {
      const stats = await storage.getStats();
      res.json(stats);
    } catch (error) {
      res.status(500).json({ message: 'Internal server error' });
    }
  });

  // GET /api/reports endpoint
  app.get("/api/reports", async (req, res) => {
    if (!req.isAuthenticated()) {
      return res.status(401).json({ message: 'Authentication required' });
    }
    
    try {
      const limit = req.query.limit ? parseInt(req.query.limit as string) : undefined;
      const reports = await storage.getReports(limit);
      res.json(reports);
    } catch (error) {
      res.status(500).json({ message: 'Internal server error' });
    }
  });

  // POST /api/auth/token/generate - Generate new API token (admin only)
  app.post("/api/auth/token/generate", async (req, res) => {
    if (!req.isAuthenticated()) {
      return res.status(401).json({ message: 'Authentication required' });
    }
    
    try {
      const newToken = tokenManager.generateNewToken();
      const activeTokens = tokenManager.getActiveTokensCount();
      
      console.log(`[AUTH] New token generated by user: ${req.user?.username}, active tokens: ${activeTokens}`);
      
      res.json({ 
        token: newToken,
        expiresIn: '24 hours',
        activeTokens,
        message: 'New API token generated successfully'
      });
    } catch (error) {
      console.error('[AUTH] Error generating token:', error);
      res.status(500).json({ message: 'Failed to generate token' });
    }
  });

  // GET /api/auth/token/info - Get token information (admin only)
  app.get("/api/auth/token/info", async (req, res) => {
    if (!req.isAuthenticated()) {
      return res.status(401).json({ message: 'Authentication required' });
    }
    
    try {
      const activeTokens = tokenManager.getActiveTokensCount();
      
      res.json({
        activeTokens,
        tokenLifetime: '24 hours',
        rateLimitWindow: '1 minute',
        rateLimitMaxRequests: 100
      });
    } catch (error) {
      console.error('[AUTH] Error getting token info:', error);
      res.status(500).json({ message: 'Failed to get token information' });
    }
  });

  // DELETE /api/data/clear endpoint - Clear all data
  app.delete("/api/data/clear", async (req, res) => {
    if (!req.isAuthenticated()) {
      return res.status(401).json({ message: 'Authentication required' });
    }
    
    try {
      console.log('[API] Data clear requested by user:', req.user?.username);
      
      // Get current stats before clearing
      const statsBefore = await storage.getStats();
      console.log('[API] Data before clearing:', statsBefore);
      
      // Clear all data
      await storage.clearAllData();
      
      // Broadcast data clear event to authenticated WebSocket clients only
      const connectedClients = Array.from(authenticatedClients).filter(client => client.readyState === WebSocket.OPEN);
      console.log('[WEBSOCKET] Broadcasting data clear event to', connectedClients.length, 'authenticated clients');
      
      connectedClients.forEach(client => {
        client.send(JSON.stringify({
          type: 'DATA_CLEARED',
          data: {
            clearedAt: new Date().toISOString(),
            previousStats: statsBefore
          }
        }));
      });
      
      res.json({ 
        message: 'All data cleared successfully',
        clearedAt: new Date().toISOString(),
        previousStats: statsBefore
      });
    } catch (error) {
      console.error('[API] Error clearing data:', error);
      res.status(500).json({ message: 'Failed to clear data' });
    }
  });

  // Alert API Routes
  
  // GET /api/alerts - Get alerts for current user
  app.get("/api/alerts", async (req, res) => {
    if (!req.isAuthenticated()) {
      return res.status(401).json({ message: 'Authentication required' });
    }
    
    try {
      const userId = req.user?.id || "system-alerts"; // Use consistent user ID
      const limit = req.query.limit ? parseInt(req.query.limit as string) : 50;
      const alerts = await storage.getAlerts(userId, limit);
      res.json(alerts);
    } catch (error) {
      console.error('[ALERTS] Error fetching alerts:', error);
      res.status(500).json({ message: 'Failed to fetch alerts' });
    }
  });

  // POST /api/alerts/:id/read - Mark alert as read
  app.post("/api/alerts/:id/read", async (req, res) => {
    if (!req.isAuthenticated()) {
      return res.status(401).json({ message: 'Authentication required' });
    }
    
    try {
      const alertId = req.params.id;
      const userId = req.user?.id || "system-alerts"; // Use actual user ID
      
      // Verify ownership - get the alert first to check if it belongs to the user
      const userAlerts = await storage.getAlerts(userId);
      const alert = userAlerts.find(a => a.id === alertId);
      
      if (!alert) {
        return res.status(404).json({ message: 'Alert not found or access denied' });
      }
      
      await storage.markAlertAsRead(alertId);
      res.json({ message: 'Alert marked as read' });
    } catch (error) {
      console.error('[ALERTS] Error marking alert as read:', error);
      res.status(500).json({ message: 'Failed to mark alert as read' });
    }
  });

  // DELETE /api/alerts/:id - Delete alert
  app.delete("/api/alerts/:id", async (req, res) => {
    if (!req.isAuthenticated()) {
      return res.status(401).json({ message: 'Authentication required' });
    }
    
    try {
      const alertId = req.params.id;
      const userId = req.user?.id || "system-alerts"; // Use actual user ID
      
      // Verify ownership - get the alert first to check if it belongs to the user
      const userAlerts = await storage.getAlerts(userId);
      const alert = userAlerts.find(a => a.id === alertId);
      
      if (!alert) {
        return res.status(404).json({ message: 'Alert not found or access denied' });
      }
      
      await storage.deleteAlert(alertId);
      res.json({ message: 'Alert deleted successfully' });
    } catch (error) {
      console.error('[ALERTS] Error deleting alert:', error);
      res.status(500).json({ message: 'Failed to delete alert' });
    }
  });

  // GET /api/alert-configs - Get alert configurations for current user
  app.get("/api/alert-configs", async (req, res) => {
    if (!req.isAuthenticated()) {
      return res.status(401).json({ message: 'Authentication required' });
    }
    
    try {
      const userId = req.user?.id || "system-alerts"; // Use consistent user ID
      const configs = await storage.getAlertConfigs(userId);
      
      // Initialize default configurations if none exist
      if (configs.length === 0) {
        await alertService.initializeDefaultAlertConfigs(userId);
        const newConfigs = await storage.getAlertConfigs(userId);
        res.json(newConfigs);
      } else {
        res.json(configs);
      }
    } catch (error) {
      console.error('[ALERTS] Error fetching alert configs:', error);
      res.status(500).json({ message: 'Failed to fetch alert configurations' });
    }
  });

  // POST /api/alert-configs - Create alert configuration
  app.post("/api/alert-configs", async (req, res) => {
    if (!req.isAuthenticated()) {
      return res.status(401).json({ message: 'Authentication required' });
    }
    
    try {
      const userId = req.user?.id || "system-alerts"; // Use consistent user ID
      const configData = {
        ...req.body,
        userId
      };
      
      // Validate with Zod schema
      const validatedData = insertAlertConfigSchema.parse(configData);
      
      const config = await storage.createAlertConfig(validatedData);
      res.status(201).json(config);
    } catch (error) {
      console.error('[ALERTS] Error creating alert config:', error);
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: 'Invalid request data', errors: error.errors });
      }
      res.status(500).json({ message: 'Failed to create alert configuration' });
    }
  });

  // PUT /api/alert-configs/:id - Update alert configuration
  app.put("/api/alert-configs/:id", async (req, res) => {
    if (!req.isAuthenticated()) {
      return res.status(401).json({ message: 'Authentication required' });
    }
    
    try {
      const configId = req.params.id;
      
      // Validate partial updates with Zod schema
      const updates = insertAlertConfigSchema.partial().parse(req.body);
      
      const config = await storage.updateAlertConfig(configId, updates);
      res.json(config);
    } catch (error) {
      console.error('[ALERTS] Error updating alert config:', error);
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: 'Invalid request data', errors: error.errors });
      }
      if (error instanceof Error && error.message.includes('not found')) {
        res.status(404).json({ message: 'Alert configuration not found' });
      } else {
        res.status(500).json({ message: 'Failed to update alert configuration' });
      }
    }
  });

  // DELETE /api/alert-configs/:id - Delete alert configuration
  app.delete("/api/alert-configs/:id", async (req, res) => {
    if (!req.isAuthenticated()) {
      return res.status(401).json({ message: 'Authentication required' });
    }
    
    try {
      const configId = req.params.id;
      await storage.deleteAlertConfig(configId);
      res.json({ message: 'Alert configuration deleted successfully' });
    } catch (error) {
      console.error('[ALERTS] Error deleting alert config:', error);
      if (error instanceof Error && error.message.includes('not found')) {
        res.status(404).json({ message: 'Alert configuration not found' });
      } else {
        res.status(500).json({ message: 'Failed to delete alert configuration' });
      }
    }
  });

  // ==================== SAVED FILTERS API ====================
  
  // GET /api/saved-filters - Get saved filters for current user
  app.get("/api/saved-filters", async (req, res) => {
    if (!req.isAuthenticated()) {
      return res.status(401).json({ message: 'Authentication required' });
    }
    
    try {
      const userId = req.user?.id || "system-alerts"; // Use consistent user ID
      const savedFilters = await storage.getSavedFilters(userId);
      res.json(savedFilters);
    } catch (error) {
      console.error('[SAVED_FILTERS] Error fetching saved filters:', error);
      res.status(500).json({ message: 'Failed to fetch saved filters' });
    }
  });
  
  // POST /api/saved-filters - Create saved filter
  app.post("/api/saved-filters", async (req, res) => {
    if (!req.isAuthenticated()) {
      return res.status(401).json({ message: 'Authentication required' });
    }
    
    try {
      const userId = req.user?.id || "system-alerts"; // Use consistent user ID
      const filterData = {
        ...req.body,
        userId
      };
      
      // Validate with Zod schema
      const validatedData = insertSavedFilterSchema.parse(filterData);
      
      const savedFilter = await storage.createSavedFilter(validatedData);
      res.status(201).json(savedFilter);
    } catch (error) {
      console.error('[SAVED_FILTERS] Error creating saved filter:', error);
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: 'Invalid request data', errors: error.errors });
      }
      res.status(500).json({ message: 'Failed to create saved filter' });
    }
  });
  
  // PUT /api/saved-filters/:id - Update saved filter
  app.put("/api/saved-filters/:id", async (req, res) => {
    if (!req.isAuthenticated()) {
      return res.status(401).json({ message: 'Authentication required' });
    }
    
    try {
      const filterId = req.params.id;
      const userId = req.user?.id || "system-alerts"; // Use consistent user ID
      
      // Verify ownership - get the filter first to check if it belongs to the user
      const userFilters = await storage.getSavedFilters(userId);
      const filter = userFilters.find(f => f.id === filterId);
      
      if (!filter) {
        return res.status(404).json({ message: 'Saved filter not found or access denied' });
      }
      
      // Validate partial updates with Zod schema
      const updates = insertSavedFilterSchema.partial().parse(req.body);
      
      const updatedFilter = await storage.updateSavedFilter(filterId, updates);
      res.json(updatedFilter);
    } catch (error) {
      console.error('[SAVED_FILTERS] Error updating saved filter:', error);
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: 'Invalid request data', errors: error.errors });
      }
      if (error instanceof Error && error.message.includes('not found')) {
        res.status(404).json({ message: 'Saved filter not found' });
      } else {
        res.status(500).json({ message: 'Failed to update saved filter' });
      }
    }
  });
  
  // DELETE /api/saved-filters/:id - Delete saved filter
  app.delete("/api/saved-filters/:id", async (req, res) => {
    if (!req.isAuthenticated()) {
      return res.status(401).json({ message: 'Authentication required' });
    }
    
    try {
      const filterId = req.params.id;
      const userId = req.user?.id || "system-alerts"; // Use consistent user ID
      
      // Verify ownership - get the filter first to check if it belongs to the user
      const userFilters = await storage.getSavedFilters(userId);
      const filter = userFilters.find(f => f.id === filterId);
      
      if (!filter) {
        return res.status(404).json({ message: 'Saved filter not found or access denied' });
      }
      
      await storage.deleteSavedFilter(filterId);
      res.json({ message: 'Saved filter deleted successfully' });
    } catch (error) {
      console.error('[SAVED_FILTERS] Error deleting saved filter:', error);
      res.status(500).json({ message: 'Failed to delete saved filter' });
    }
  });

  // ==================== ANNOUNCEMENTS API ====================
  
  // GET /api/announcements - Get all announcements (admin) or active announcements for Lua clients
  app.get("/api/announcements", async (req, res) => {
    try {
      const isAdmin = req.isAuthenticated && req.isAuthenticated();
      const activeOnly = req.query.active === 'true' || !isAdmin;
      const userId = req.query.userId as string;
      const executor = req.query.executor as string;
      
      let announcements;
      
      if (isAdmin && !activeOnly) {
        // Admin view - get all announcements
        announcements = await storage.getAnnouncements(false);
      } else if (userId || executor) {
        // Lua client - get targeted active announcements
        announcements = await storage.getActiveAnnouncementsForUser(userId, executor);
      } else {
        // Public view - get all active announcements
        announcements = await storage.getAnnouncements(true);
      }
      
      res.json(announcements);
    } catch (error) {
      console.error('[ANNOUNCEMENTS] Error fetching announcements:', error);
      res.status(500).json({ message: 'Failed to fetch announcements' });
    }
  });
  
  // POST /api/announcements - Create announcement (admin only)
  app.post("/api/announcements", async (req, res) => {
    if (!req.isAuthenticated()) {
      return res.status(401).json({ message: 'Authentication required' });
    }
    
    try {
      const userId = req.user?.id || "system-admin";
      const announcementData = {
        ...req.body,
        createdBy: userId
      };
      
      // Validate with Zod schema
      const validatedData = insertAnnouncementSchema.parse(announcementData);
      
      const announcement = await storage.createAnnouncement(validatedData);
      
      // Broadcast new announcement to all connected WebSocket clients
      const connectedClients = Array.from(authenticatedClients).filter(client => client.readyState === WebSocket.OPEN);
      console.log('[ANNOUNCEMENTS] Broadcasting new announcement to', connectedClients.length, 'clients');
      
      connectedClients.forEach(client => {
        client.send(JSON.stringify({
          type: 'NEW_ANNOUNCEMENT',
          data: announcement
        }));
      });
      
      res.status(201).json(announcement);
    } catch (error) {
      console.error('[ANNOUNCEMENTS] Error creating announcement:', error);
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: 'Invalid request data', errors: error.errors });
      }
      res.status(500).json({ message: 'Failed to create announcement' });
    }
  });
  
  // PUT /api/announcements/:id - Update announcement (admin only)
  app.put("/api/announcements/:id", async (req, res) => {
    if (!req.isAuthenticated()) {
      return res.status(401).json({ message: 'Authentication required' });
    }
    
    try {
      const announcementId = req.params.id;
      
      // Validate partial updates with Zod schema
      const updates = insertAnnouncementSchema.partial().parse(req.body);
      
      const announcement = await storage.updateAnnouncement(announcementId, updates);
      
      // Broadcast announcement update to all connected WebSocket clients
      const connectedClients = Array.from(authenticatedClients).filter(client => client.readyState === WebSocket.OPEN);
      console.log('[ANNOUNCEMENTS] Broadcasting announcement update to', connectedClients.length, 'clients');
      
      connectedClients.forEach(client => {
        client.send(JSON.stringify({
          type: 'ANNOUNCEMENT_UPDATED',
          data: announcement
        }));
      });
      
      res.json(announcement);
    } catch (error) {
      console.error('[ANNOUNCEMENTS] Error updating announcement:', error);
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: 'Invalid request data', errors: error.errors });
      }
      if (error instanceof Error && error.message.includes('not found')) {
        res.status(404).json({ message: 'Announcement not found' });
      } else {
        res.status(500).json({ message: 'Failed to update announcement' });
      }
    }
  });
  
  // DELETE /api/announcements/:id - Delete announcement (admin only)
  app.delete("/api/announcements/:id", async (req, res) => {
    if (!req.isAuthenticated()) {
      return res.status(401).json({ message: 'Authentication required' });
    }
    
    try {
      const announcementId = req.params.id;
      await storage.deleteAnnouncement(announcementId);
      
      // Broadcast announcement deletion to all connected WebSocket clients
      const connectedClients = Array.from(authenticatedClients).filter(client => client.readyState === WebSocket.OPEN);
      console.log('[ANNOUNCEMENTS] Broadcasting announcement deletion to', connectedClients.length, 'clients');
      
      connectedClients.forEach(client => {
        client.send(JSON.stringify({
          type: 'ANNOUNCEMENT_DELETED',
          data: { id: announcementId }
        }));
      });
      
      res.json({ message: 'Announcement deleted successfully' });
    } catch (error) {
      console.error('[ANNOUNCEMENTS] Error deleting announcement:', error);
      if (error instanceof Error && error.message.includes('not found')) {
        res.status(404).json({ message: 'Announcement not found' });
      } else {
        res.status(500).json({ message: 'Failed to delete announcement' });
      }
    }
  });

  // POST /api/announcements/targeted - Send targeted announcement to specific user (admin only)
  app.post("/api/announcements/targeted", async (req, res) => {
    if (!req.isAuthenticated()) {
      return res.status(401).json({ message: 'Authentication required' });
    }
    
    try {
      const { userId, playerName, title, message } = req.body;
      const adminUserId = req.user?.id || "system-admin";
      
      // Validate required fields
      if (!userId || !playerName || !title || !message) {
        return res.status(400).json({ 
          message: 'Missing required fields: userId, playerName, title, and message are required' 
        });
      }
      
      // Validate field types and lengths
      if (typeof userId !== 'string' || typeof playerName !== 'string' || 
          typeof title !== 'string' || typeof message !== 'string') {
        return res.status(400).json({ 
          message: 'Invalid field types: all fields must be strings' 
        });
      }
      
      if (title.trim().length === 0 || message.trim().length === 0) {
        return res.status(400).json({ 
          message: 'Title and message cannot be empty' 
        });
      }
      
      if (title.length > 200) {
        return res.status(400).json({ 
          message: 'Title cannot exceed 200 characters' 
        });
      }
      
      if (message.length > 2000) {
        return res.status(400).json({ 
          message: 'Message cannot exceed 2000 characters' 
        });
      }
      
      // Create targeted announcement with specific user criteria
      const announcementData = {
        title: title.trim(),
        message: message.trim(),
        priority: 'normal' as const,
        isActive: true,
        targetAudience: 'specific_users' as const,
        targetCriteria: {
          userIds: [userId],
          playerNames: [playerName],
          createdBy: adminUserId,
          createdAt: new Date().toISOString(),
          type: 'targeted_announcement'
        },
        expiresAt: undefined, // No expiration for targeted announcements
        createdBy: adminUserId
      };
      
      // Validate with Zod schema
      const validatedData = insertAnnouncementSchema.parse(announcementData);
      
      const announcement = await storage.createAnnouncement(validatedData);
      
      console.log(`[ANNOUNCEMENTS] Targeted announcement created: "${title}" for user ${playerName} (${userId}) by admin ${adminUserId}`);
      
      // Broadcast targeted announcement to all connected WebSocket clients
      // The client can filter based on targetCriteria if needed
      const connectedClients = Array.from(authenticatedClients).filter(client => client.readyState === WebSocket.OPEN);
      console.log('[ANNOUNCEMENTS] Broadcasting targeted announcement to', connectedClients.length, 'clients');
      
      connectedClients.forEach(client => {
        client.send(JSON.stringify({
          type: 'NEW_TARGETED_ANNOUNCEMENT',
          data: announcement
        }));
      });
      
      res.status(201).json({
        id: announcement.id,
        title: announcement.title,
        message: announcement.message,
        targetUser: {
          userId,
          playerName
        },
        createdAt: announcement.createdAt,
        success: `Targeted announcement sent successfully to ${playerName}`
      });
    } catch (error) {
      console.error('[ANNOUNCEMENTS] Error creating targeted announcement:', error);
      if (error instanceof z.ZodError) {
        return res.status(400).json({ 
          message: 'Invalid request data', 
          errors: error.errors.map(e => `${e.path.join('.')}: ${e.message}`)
        });
      }
      res.status(500).json({ message: 'Failed to send targeted announcement' });
    }
  });

  // Script API Routes
  
  // GET /api/scripts - Get scripts with optional filtering
  app.get("/api/scripts", async (req, res) => {
    if (!req.isAuthenticated()) {
      return res.status(401).json({ message: 'Authentication required' });
    }
    
    try {
      const userId = req.user?.id;
      const { category, isPublic } = req.query;
      
      // Parse isPublic query parameter
      let publicFilter: boolean | undefined = undefined;
      if (isPublic === 'true') publicFilter = true;
      else if (isPublic === 'false') publicFilter = false;
      
      const scripts = await storage.getScripts(userId, category as string, publicFilter);
      res.json(scripts);
    } catch (error) {
      console.error('[SCRIPTS] Error fetching scripts:', error);
      res.status(500).json({ message: 'Failed to fetch scripts' });
    }
  });

  // POST /api/scripts - Create new script
  app.post("/api/scripts", async (req, res) => {
    if (!req.isAuthenticated()) {
      return res.status(401).json({ message: 'Authentication required' });
    }
    
    try {
      const userId = req.user?.id;
      const scriptData = {
        ...req.body,
        userId
      };
      
      // Validate with Zod schema
      const validatedData = insertScriptSchema.parse(scriptData);
      
      const script = await storage.createScript(validatedData);
      
      // Broadcast new script only to the owner (and public scripts to all if needed)
      const connectedClients = Array.from(authenticatedClients).filter(client => client.readyState === WebSocket.OPEN);
      
      connectedClients.forEach(client => {
        // Only send to script owner
        if ((client as any).userId === script.userId) {
          client.send(JSON.stringify({
            type: 'NEW_SCRIPT',
            data: script
          }));
        }
        // For public scripts, send minimal notification to other users
        else if (script.isPublic) {
          client.send(JSON.stringify({
            type: 'PUBLIC_SCRIPT_CREATED',
            data: {
              id: script.id,
              name: script.name,
              category: script.category,
              language: script.language,
              isTemplate: script.isTemplate,
              userId: script.userId
            }
          }));
        }
      });
      
      res.status(201).json(script);
    } catch (error) {
      console.error('[SCRIPTS] Error creating script:', error);
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: 'Invalid request data', errors: error.errors });
      }
      res.status(500).json({ message: 'Failed to create script' });
    }
  });

  // GET /api/scripts/:id - Get specific script by ID
  app.get("/api/scripts/:id", async (req, res) => {
    if (!req.isAuthenticated()) {
      return res.status(401).json({ message: 'Authentication required' });
    }
    
    try {
      const scriptId = req.params.id;
      const userId = req.user?.id;
      
      const script = await storage.getScriptById(scriptId);
      
      if (!script) {
        return res.status(404).json({ message: 'Script not found' });
      }
      
      // Check if user can access this script (owner or public)
      if (script.userId !== userId && !script.isPublic) {
        return res.status(403).json({ message: 'Access denied' });
      }
      
      res.json(script);
    } catch (error) {
      console.error('[SCRIPTS] Error fetching script:', error);
      res.status(500).json({ message: 'Failed to fetch script' });
    }
  });

  // PUT /api/scripts/:id - Update script
  app.put("/api/scripts/:id", async (req, res) => {
    if (!req.isAuthenticated()) {
      return res.status(401).json({ message: 'Authentication required' });
    }
    
    try {
      const scriptId = req.params.id;
      const userId = req.user?.id;
      
      // First check if script exists and user has access
      const existingScript = await storage.getScriptById(scriptId);
      if (!existingScript) {
        return res.status(404).json({ message: 'Script not found' });
      }
      
      if (existingScript.userId !== userId) {
        return res.status(403).json({ message: 'Access denied - you can only edit your own scripts' });
      }
      
      // Validate partial updates with Zod schema
      const updates = insertScriptSchema.partial().parse(req.body);
      
      const updatedScript = await storage.updateScript(scriptId, updates);
      
      // Broadcast script update only to the owner (and public scripts to others as minimal notification)
      const connectedClients = Array.from(authenticatedClients).filter(client => client.readyState === WebSocket.OPEN);
      
      connectedClients.forEach(client => {
        // Only send full update to script owner
        if ((client as any).userId === updatedScript.userId) {
          client.send(JSON.stringify({
            type: 'SCRIPT_UPDATED',
            data: updatedScript
          }));
        }
        // For public scripts, send minimal notification to other users
        else if (updatedScript.isPublic) {
          client.send(JSON.stringify({
            type: 'PUBLIC_SCRIPT_UPDATED',
            data: {
              id: updatedScript.id,
              name: updatedScript.name,
              category: updatedScript.category,
              language: updatedScript.language,
              isTemplate: updatedScript.isTemplate
            }
          }));
        }
      });
      
      res.json(updatedScript);
    } catch (error) {
      console.error('[SCRIPTS] Error updating script:', error);
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: 'Invalid request data', errors: error.errors });
      }
      if (error instanceof Error && error.message.includes('not found')) {
        res.status(404).json({ message: 'Script not found' });
      } else {
        res.status(500).json({ message: 'Failed to update script' });
      }
    }
  });

  // DELETE /api/scripts/:id - Delete script
  app.delete("/api/scripts/:id", async (req, res) => {
    if (!req.isAuthenticated()) {
      return res.status(401).json({ message: 'Authentication required' });
    }
    
    try {
      const scriptId = req.params.id;
      const userId = req.user?.id;
      
      // First check if script exists and user has access
      const existingScript = await storage.getScriptById(scriptId);
      if (!existingScript) {
        return res.status(404).json({ message: 'Script not found' });
      }
      
      if (existingScript.userId !== userId) {
        return res.status(403).json({ message: 'Access denied - you can only delete your own scripts' });
      }
      
      await storage.deleteScript(scriptId);
      
      // Broadcast script deletion only to the owner (and public scripts to others)
      const connectedClients = Array.from(authenticatedClients).filter(client => client.readyState === WebSocket.OPEN);
      
      connectedClients.forEach(client => {
        // Only send to script owner
        if ((client as any).userId === existingScript.userId) {
          client.send(JSON.stringify({
            type: 'SCRIPT_DELETED',
            data: { id: scriptId }
          }));
        }
        // For public scripts, send minimal notification to other users
        else if (existingScript.isPublic) {
          client.send(JSON.stringify({
            type: 'PUBLIC_SCRIPT_DELETED',
            data: { id: scriptId }
          }));
        }
      });
      
      res.json({ message: 'Script deleted successfully' });
    } catch (error) {
      console.error('[SCRIPTS] Error deleting script:', error);
      if (error instanceof Error && error.message.includes('not found')) {
        res.status(404).json({ message: 'Script not found' });
      } else {
        res.status(500).json({ message: 'Failed to delete script' });
      }
    }
  });

  // GET /api/scripts/categories - Get available script categories for current user
  app.get("/api/scripts/categories", async (req, res) => {
    if (!req.isAuthenticated()) {
      return res.status(401).json({ message: 'Authentication required' });
    }
    
    try {
      const userId = req.user?.id;
      const categories = await storage.getScriptsByCategory(userId);
      res.json(categories);
    } catch (error) {
      console.error('[SCRIPTS] Error fetching script categories:', error);
      res.status(500).json({ message: 'Failed to fetch script categories' });
    }
  });

  const httpServer = createServer(app);
  
  // Helper function to extract session ID from signed cookie
  function extractSessionId(signedCookie: string, secret: string): string | null {
    try {
      // Handle signed cookies (format: "s:<sessionId>.<signature>")
      if (signedCookie.startsWith('s:')) {
        const unsigned = unsign(signedCookie.slice(2), secret);
        if (unsigned === false) {
          console.log('[WEBSOCKET] Invalid signed cookie signature');
          return null;
        }
        return unsigned;
      }
      
      // Handle unsigned cookies (raw session ID)
      return signedCookie;
    } catch (error) {
      console.error('[WEBSOCKET] Error extracting session ID:', error);
      return null;
    }
  }

  // Authenticated WebSocket clients storage
  const authenticatedClients = new Set<WebSocket>();

  // Setup secure WebSocket server with authentication
  const wss = new WebSocketServer({ 
    server: httpServer, 
    path: '/ws',
    verifyClient: (info: { req: any }) => {
      // Allow all connections - authentication will be handled in the connection event
      // where we can properly parse cookies and verify sessions
      return true;
    }
  });

  wss.on('connection', async (ws, req) => {
    console.log('[WEBSOCKET] Client attempting connection');
    
    try {
      // Parse cookies from the WebSocket request headers
      const cookieHeader = req.headers.cookie;
      if (!cookieHeader) {
        console.log('[WEBSOCKET] Connection rejected: No cookies found');
        ws.close(1008, 'Authentication required');
        return;
      }
      
      // Parse cookies to find the session cookie
      const cookies = cookieHeader.split(';').reduce((acc: any, cookie: string) => {
        const [name, value] = cookie.trim().split('=');
        acc[name] = decodeURIComponent(value || '');
        return acc;
      }, {});
      
      const signedSessionCookie = cookies['connect.sid'];
      if (!signedSessionCookie) {
        console.log('[WEBSOCKET] Connection rejected: No session cookie found');
        ws.close(1008, 'Authentication required');
        return;
      }
      
      // Extract the raw session ID from the signed cookie
      const sessionSecret = process.env.SESSION_SECRET;
      if (!sessionSecret) {
        console.error('[WEBSOCKET] SESSION_SECRET not configured');
        ws.close(1011, 'Server configuration error');
        return;
      }
      
      const sessionId = extractSessionId(signedSessionCookie, sessionSecret);
      if (!sessionId) {
        console.log('[WEBSOCKET] Connection rejected: Invalid session cookie format');
        ws.close(1008, 'Invalid session token');
        return;
      }
      
      console.log('[WEBSOCKET] Extracted session ID for verification');
      
      // Verify session ID against session store and extract userId
      const sessionData = await new Promise<{isAuthenticated: boolean, userId?: string}>((resolve) => {
        (storage.sessionStore as any).get(sessionId, (err: any, session: any) => {
          if (err) {
            console.error('[WEBSOCKET] Session store error:', err);
            resolve({isAuthenticated: false});
          } else if (!session) {
            console.log('[WEBSOCKET] Session not found or expired');
            resolve({isAuthenticated: false});
          } else if (!session.passport?.user) {
            console.log('[WEBSOCKET] Session found but no authenticated user');
            console.log('[WEBSOCKET] Session object:', JSON.stringify(session, null, 2));
            resolve({isAuthenticated: false});
          } else {
            console.log('[WEBSOCKET] Valid authenticated session found');
            console.log('[WEBSOCKET] Session passport user:', JSON.stringify(session.passport.user, null, 2));
            console.log('[WEBSOCKET] Extracted userId:', session.passport.user);
            resolve({isAuthenticated: true, userId: session.passport.user});
          }
        });
      });
      
      if (!sessionData.isAuthenticated || !sessionData.userId) {
        console.log('[WEBSOCKET] Connection rejected: Invalid or expired session');
        console.log('[WEBSOCKET] Session data check - isAuthenticated:', sessionData.isAuthenticated, 'userId:', sessionData.userId);
        ws.close(1008, 'Authentication required');
        return;
      }
      
      // Attach userId to the WebSocket client for later use
      (ws as any).userId = sessionData.userId;
      console.log('[WEBSOCKET] Authenticated client connected with userId:', sessionData.userId);
      authenticatedClients.add(ws);
      
      ws.on('close', () => {
        console.log('[WEBSOCKET] Authenticated client disconnected');
        authenticatedClients.delete(ws);
      });
      
      ws.on('error', (error) => {
        console.error('[WEBSOCKET] Client error:', error);
        authenticatedClients.delete(ws);
      });
      
    } catch (error) {
      console.error('[WEBSOCKET] Authentication error:', error);
      ws.close(1011, 'Authentication error');
    }
  });

  // Store authenticated clients reference for access from other parts of the application
  (httpServer as any).authenticatedWebSocketClients = authenticatedClients;
  
  return httpServer;
}
