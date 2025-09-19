import type { Express } from "express";
import { createServer, type Server } from "http";
import { WebSocketServer, WebSocket } from "ws";
import { storage } from "./storage";
import { setupAuth } from "./auth";
import { insertReportSchema } from "@shared/schema";
import { z } from "zod";

// Secure token handling - no hardcoded defaults in production
const AUTH_TOKEN = (() => {
  if (process.env.AUTH_TOKEN) return process.env.AUTH_TOKEN;
  if (process.env.NODE_ENV === 'development') {
    const devToken = "dev-" + Math.random().toString(36).substring(2, 15);
    console.log(`[DEV] Using generated AUTH_TOKEN: ${devToken}`);
    return devToken;
  }
  throw new Error('AUTH_TOKEN environment variable is required in production');
})();

const LEGACY_TOKENS = process.env.LEGACY_TOKENS?.split(',') || 
  (process.env.NODE_ENV === 'development' ? ["23"] : []); // Allow "23" only in development

export function registerRoutes(app: Express): Server {
  // Setup authentication routes
  setupAuth(app);

  // Middleware to verify X-Auth-Token
  function verifyAuthToken(req: any, res: any, next: any) {
    const token = req.headers['x-auth-token'];
    const validTokens = [AUTH_TOKEN, ...LEGACY_TOKENS];
    if (!token || !validTokens.includes(token)) {
      return res.status(401).json({ message: 'Invalid or missing X-Auth-Token' });
    }
    next();
  }

  // Helper function to get real client IP
  function getRealClientIP(req: any): string {
    // Safely get header value (can be string or string[])
    const getHeader = (headerName: string): string | undefined => {
      const header = req.headers[headerName];
      if (Array.isArray(header)) {
        return header[0]?.trim();
      }
      return typeof header === 'string' ? header.trim() : undefined;
    };
    
    // Basic IP validation (IPv4 and IPv6)
    const isValidIP = (ip: string): boolean => {
      const ipv4Regex = /^(\d{1,3}\.){3}\d{1,3}$/;
      const ipv6Regex = /^([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}$|^::1$|^::$/;
      return ipv4Regex.test(ip) || ipv6Regex.test(ip);
    };
    
    // Check for forwarded IP in common headers
    const xForwardedFor = getHeader('x-forwarded-for');
    const xRealIP = getHeader('x-real-ip');
    const cfConnectingIP = getHeader('cf-connecting-ip'); // Cloudflare
    
    if (xForwardedFor) {
      // X-Forwarded-For can contain multiple IPs, take the first one
      const firstIP = xForwardedFor.split(',')[0]?.trim();
      if (firstIP && isValidIP(firstIP)) {
        return firstIP;
      }
    }
    
    if (xRealIP && isValidIP(xRealIP)) {
      return xRealIP;
    }
    
    if (cfConnectingIP && isValidIP(cfConnectingIP)) {
      return cfConnectingIP;
    }
    
    // Use Express req.ip if available (respects trust proxy setting)
    if (req.ip && isValidIP(req.ip)) {
      return req.ip;
    }
    
    // Fallback to connection remote address
    const remoteAddr = req.connection?.remoteAddress || req.socket?.remoteAddress;
    if (remoteAddr && isValidIP(remoteAddr)) {
      return remoteAddr;
    }
    
    return 'Unknown';
  }

  // POST /api/report endpoint
  app.post("/api/report", verifyAuthToken, async (req, res) => {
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
        originalIp: reportData.publicIp
      });
      
      // Always use server-detected IP instead of client-provided IP
      const detectedIp = getRealClientIP(req);
      console.log('[REPORT] IP override: client-provided =', reportData.publicIp, ', server-detected =', detectedIp);
      reportData.publicIp = detectedIp;
      
      const report = await storage.createReport(reportData);
      console.log('[REPORT] Created report:', {
        id: report.id,
        executionCount: report.executionCount,
        finalIp: report.publicIp,
        isDuplicate: report.executionCount > 1
      });
      
      // Broadcast to all connected WebSocket clients
      const connectedClients = Array.from(wss.clients).filter(client => client.readyState === WebSocket.OPEN);
      console.log('[WEBSOCKET] Broadcasting to', connectedClients.length, 'connected clients');
      
      connectedClients.forEach(client => {
        client.send(JSON.stringify({
          type: 'NEW_REPORT',
          data: report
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
      
      // Broadcast data clear event to all connected WebSocket clients
      const connectedClients = Array.from(wss.clients).filter(client => client.readyState === WebSocket.OPEN);
      console.log('[WEBSOCKET] Broadcasting data clear event to', connectedClients.length, 'connected clients');
      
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

  const httpServer = createServer(app);
  
  // Setup WebSocket server
  const wss = new WebSocketServer({ 
    server: httpServer, 
    path: '/ws' 
  });

  wss.on('connection', (ws) => {
    console.log('Client connected to WebSocket');
    
    ws.on('close', () => {
      console.log('Client disconnected from WebSocket');
    });
    
    ws.on('error', (error) => {
      console.error('WebSocket error:', error);
    });
  });

  return httpServer;
}
