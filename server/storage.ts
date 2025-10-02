import { type User, type InsertUser, type Report, type InsertReport, type ReportStats, type Alert, type InsertAlert, type AlertConfig, type InsertAlertConfig, type SavedFilter, type InsertSavedFilter, type Announcement, type InsertAnnouncement, type Script, type InsertScript } from "@shared/schema";
import { randomUUID } from "crypto";
import { writeFileSync, readFileSync, existsSync } from "fs";
import session from "express-session";
import createMemoryStore from "memorystore";
import { emailService } from "./services/email-service";

const MemoryStore = createMemoryStore(session);

export interface IStorage {
  getUser(id: string): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
  
  createReport(report: InsertReport): Promise<Report>;
  getReports(limit?: number): Promise<Report[]>;
  getStats(): Promise<ReportStats>;
  
  // Alert configuration methods
  getAlertConfigs(userId: string): Promise<AlertConfig[]>;
  createAlertConfig(config: InsertAlertConfig): Promise<AlertConfig>;
  updateAlertConfig(id: string, config: Partial<InsertAlertConfig>): Promise<AlertConfig>;
  deleteAlertConfig(id: string): Promise<void>;
  
  // Alert methods
  getAlerts(userId: string, limit?: number): Promise<Alert[]>;
  createAlert(alert: InsertAlert): Promise<Alert>;
  markAlertAsRead(id: string): Promise<void>;
  deleteAlert(id: string): Promise<void>;
  
  // Saved filter methods
  getSavedFilters(userId: string): Promise<SavedFilter[]>;
  createSavedFilter(filter: InsertSavedFilter): Promise<SavedFilter>;
  updateSavedFilter(id: string, filter: Partial<InsertSavedFilter>): Promise<SavedFilter>;
  deleteSavedFilter(id: string): Promise<void>;
  
  // Announcement methods
  getAnnouncements(activeOnly?: boolean): Promise<Announcement[]>;
  createAnnouncement(announcement: InsertAnnouncement): Promise<Announcement>;
  updateAnnouncement(id: string, announcement: Partial<InsertAnnouncement>): Promise<Announcement>;
  deleteAnnouncement(id: string): Promise<void>;
  getActiveAnnouncementsForUser(userId?: string, executor?: string): Promise<Announcement[]>;
  
  // Script methods
  getScripts(userId?: string, category?: string, isPublic?: boolean): Promise<Script[]>;
  createScript(script: InsertScript): Promise<Script>;
  getScriptById(id: string): Promise<Script | undefined>;
  updateScript(id: string, script: Partial<InsertScript>): Promise<Script>;
  deleteScript(id: string): Promise<void>;
  getScriptsByCategory(userId?: string): Promise<{ category: string | null; count: number }[]>;
  
  clearAllData(): Promise<void>;
  clearReports(): Promise<void>;
  clearUsers(): Promise<void>;
  clearSessions(): Promise<void>;
  deleteReportsByPlayerName(playerName: string): Promise<number>;
  
  sessionStore: session.Store;
}

export class MemStorage implements IStorage {
  private users: Map<string, User>;
  private reports: Report[] = [];
  private alertConfigs: AlertConfig[] = [];
  private alerts: Alert[] = [];
  private savedFilters: SavedFilter[] = [];
  private announcements: Announcement[] = [];
  private scripts: Script[] = [];
  private readonly REPORTS_FILE = 'reports.json';
  private readonly MAX_REPORTS = 500;
  
  public sessionStore: session.Store;

  constructor() {
    this.users = new Map();
    this.sessionStore = new MemoryStore({
      checkPeriod: 86400000,
    });
    
    // Load existing reports from file
    this.loadReportsFromFile();
  }

  private loadReportsFromFile() {
    try {
      if (existsSync(this.REPORTS_FILE)) {
        const data = readFileSync(this.REPORTS_FILE, 'utf-8');
        this.reports = JSON.parse(data).map((report: any) => ({
          ...report,
          time: new Date(report.time),
          createdAt: new Date(report.createdAt),
          executionCount: report.executionCount || 1, // Default to 1 for backward compatibility
          // Add VPN detection fields for backward compatibility
          isProxy: report.isProxy ?? false,
          isHosting: report.isHosting ?? false,
          country: report.country ?? null,
          countryCode: report.countryCode ?? null,
          region: report.region ?? null,
          city: report.city ?? null,
          isp: report.isp ?? null,
          org: report.org ?? null,
          timezone: report.timezone ?? null,
          ipAnalysis: report.ipAnalysis ?? null,
          riskScore: report.riskScore ?? 0,
        }));
      }
    } catch (error) {
      console.error('Error loading reports from file:', error);
    }
  }

  private saveReportsToFile() {
    try {
      writeFileSync(this.REPORTS_FILE, JSON.stringify(this.reports, null, 2));
    } catch (error) {
      console.error('Error saving reports to file:', error);
    }
  }

  async getUser(id: string): Promise<User | undefined> {
    return this.users.get(id);
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    return Array.from(this.users.values()).find(
      (user) => user.username === username,
    );
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const id = randomUUID();
    const user: User = { ...insertUser, id };
    this.users.set(id, user);
    return user;
  }

  async createReport(insertReport: InsertReport): Promise<Report> {
    // Check for duplicate report within the last 10 minutes using rolling window
    const timeThreshold = 10 * 60 * 1000; // 10 minutes in milliseconds
    
    console.log('[STORAGE] Looking for duplicates for:', {
      userId: insertReport.userId,
      placeId: insertReport.placeId,
      executor: insertReport.executor,
      time: insertReport.time.toISOString(),
      totalReports: this.reports.length
    });
    
    const existingReport = this.reports.find(report => {
      const timeDiff = insertReport.time.getTime() - report.time.getTime();
      const isMatch = (
        report.userId === insertReport.userId &&
        report.placeId === insertReport.placeId &&
        report.executor === insertReport.executor &&
        timeDiff <= timeThreshold &&
        timeDiff >= 0 // Ensure current execution is after the previous one
      );
      
      if (isMatch) {
        console.log('[STORAGE] Found duplicate match:', {
          reportId: report.id,
          currentCount: report.executionCount,
          timeDiffMinutes: Math.round(timeDiff / (1000 * 60))
        });
      }
      
      return isMatch;
    });

    if (existingReport) {
      // Increment execution count for existing report
      existingReport.executionCount += 1;
      existingReport.time = insertReport.time; // Update to latest execution time
      
      console.log('[STORAGE] Incremented execution count:', {
        reportId: existingReport.id,
        newCount: existingReport.executionCount,
        updatedTime: existingReport.time.toISOString()
      });
      
      // Save to file
      this.saveReportsToFile();
      
      return existingReport;
    } else {
      // Create new report
      const id = randomUUID();
      const report: Report = {
        ...insertReport,
        id,
        executionCount: 1,
        createdAt: new Date(),
        publicIp: insertReport.publicIp || 'Unknown',
        privateIp: insertReport.privateIp ?? null,
        // Ensure VPN detection fields have proper defaults
        isProxy: insertReport.isProxy ?? false,
        isHosting: insertReport.isHosting ?? false,
        country: insertReport.country ?? null,
        countryCode: insertReport.countryCode ?? null,
        region: insertReport.region ?? null,
        city: insertReport.city ?? null,
        isp: insertReport.isp ?? null,
        org: insertReport.org ?? null,
        timezone: insertReport.timezone ?? null,
        ipAnalysis: insertReport.ipAnalysis ?? null,
        riskScore: insertReport.riskScore ?? 0,
      };

      console.log('[STORAGE] Creating new report:', {
        id: report.id,
        playerName: report.playerName,
        userId: report.userId,
        executor: report.executor
      });

      // Add to beginning of array
      this.reports.unshift(report);
      
      // Keep only last 500 reports
      if (this.reports.length > this.MAX_REPORTS) {
        this.reports = this.reports.slice(0, this.MAX_REPORTS);
      }
      
      // Save to file
      this.saveReportsToFile();
      
      // Send email notification for new reports (don't wait for it)
      emailService.sendReportNotification(report).catch(error => {
        console.error('[STORAGE] Email notification failed:', error);
      });
      
      return report;
    }
  }

  async getReports(limit?: number): Promise<Report[]> {
    if (limit) {
      return this.reports.slice(0, limit);
    }
    return [...this.reports];
  }

  async getStats(): Promise<ReportStats> {
    const totalReports = this.reports.reduce((sum, report) => sum + report.executionCount, 0);
    const uniquePlayers = new Set(this.reports.map(r => r.playerName)).size;
    
    // Most common executor by total executions
    const executorCounts = this.reports.reduce((acc, report) => {
      acc[report.executor] = (acc[report.executor] || 0) + report.executionCount;
      return acc;
    }, {} as Record<string, number>);
    
    const topExecutor = Object.entries(executorCounts)
      .sort(([,a], [,b]) => b - a)[0]?.[0] || 'None';
    
    const recentPlace = this.reports[0]?.placeName || 'None';
    
    return {
      totalReports,
      uniquePlayers,
      topExecutor,
      recentPlace,
    };
  }

  async clearAllData(): Promise<void> {
    console.log('[STORAGE] Clearing all data (reports, users, sessions)');
    await this.clearReports();
    await this.clearUsers();
    await this.clearSessions();
    console.log('[STORAGE] All data cleared successfully');
  }

  async clearReports(): Promise<void> {
    console.log(`[STORAGE] Clearing ${this.reports.length} reports from memory and file`);
    this.reports = [];
    this.saveReportsToFile();
    console.log('[STORAGE] Reports cleared');
  }

  async clearUsers(): Promise<void> {
    console.log(`[STORAGE] Clearing ${this.users.size} users from memory`);
    this.users.clear();
    console.log('[STORAGE] Users cleared');
  }

  async clearSessions(): Promise<void> {
    console.log('[STORAGE] Clearing session data');
    return new Promise((resolve, reject) => {
      // Check if clear method exists before calling it
      if (typeof this.sessionStore.clear === 'function') {
        this.sessionStore.clear((err) => {
          if (err) {
            console.error('[STORAGE] Error clearing sessions:', err);
            reject(err);
          } else {
            console.log('[STORAGE] Sessions cleared');
            resolve();
          }
        });
      } else {
        console.log('[STORAGE] Session store does not support clear operation');
        resolve();
      }
    });
  }

  async deleteReportsByPlayerName(playerName: string): Promise<number> {
    const initialCount = this.reports.length;
    this.reports = this.reports.filter(report => report.playerName !== playerName);
    const deletedCount = initialCount - this.reports.length;
    
    if (deletedCount > 0) {
      console.log(`[STORAGE] Deleted ${deletedCount} reports for player: ${playerName}`);
      this.saveReportsToFile();
    } else {
      console.log(`[STORAGE] No reports found for player: ${playerName}`);
    }
    
    return deletedCount;
  }

  // Alert configuration methods
  async getAlertConfigs(userId: string): Promise<AlertConfig[]> {
    return this.alertConfigs.filter(config => config.userId === userId);
  }

  async createAlertConfig(insertConfig: InsertAlertConfig): Promise<AlertConfig> {
    const id = randomUUID();
    const config: AlertConfig = {
      ...insertConfig,
      id,
      enabled: insertConfig.enabled ?? true, // Ensure enabled is always set
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.alertConfigs.push(config);
    return config;
  }

  async updateAlertConfig(id: string, updates: Partial<InsertAlertConfig>): Promise<AlertConfig> {
    const configIndex = this.alertConfigs.findIndex(config => config.id === id);
    if (configIndex === -1) {
      throw new Error(`Alert config with id ${id} not found`);
    }
    
    this.alertConfigs[configIndex] = {
      ...this.alertConfigs[configIndex],
      ...updates,
      updatedAt: new Date(),
    };
    
    return this.alertConfigs[configIndex];
  }

  async deleteAlertConfig(id: string): Promise<void> {
    const configIndex = this.alertConfigs.findIndex(config => config.id === id);
    if (configIndex === -1) {
      throw new Error(`Alert config with id ${id} not found`);
    }
    
    this.alertConfigs.splice(configIndex, 1);
  }

  // Alert methods
  async getAlerts(userId: string, limit?: number): Promise<Alert[]> {
    const userAlerts = this.alerts
      .filter(alert => alert.userId === userId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    
    if (limit) {
      return userAlerts.slice(0, limit);
    }
    return userAlerts;
  }

  async createAlert(insertAlert: InsertAlert): Promise<Alert> {
    const id = randomUUID();
    const alert: Alert = {
      ...insertAlert,
      id,
      metadata: insertAlert.metadata ?? null, // Ensure metadata is always set
      isRead: insertAlert.isRead ?? false, // Ensure isRead is always set
      createdAt: new Date(),
    };
    this.alerts.push(alert);
    return alert;
  }

  async markAlertAsRead(id: string): Promise<void> {
    const alert = this.alerts.find(alert => alert.id === id);
    if (alert) {
      alert.isRead = true;
    }
  }

  async deleteAlert(id: string): Promise<void> {
    const alertIndex = this.alerts.findIndex(alert => alert.id === id);
    if (alertIndex !== -1) {
      this.alerts.splice(alertIndex, 1);
    }
  }

  // Saved filter methods
  async getSavedFilters(userId: string): Promise<SavedFilter[]> {
    return this.savedFilters
      .filter(filter => filter.userId === userId)
      .sort((a, b) => a.name.localeCompare(b.name)); // Sort alphabetically by name
  }

  async createSavedFilter(insertSavedFilter: InsertSavedFilter): Promise<SavedFilter> {
    const id = randomUUID();
    const savedFilter: SavedFilter = {
      ...insertSavedFilter,
      id,
      description: insertSavedFilter.description ?? null,
      isDefault: insertSavedFilter.isDefault ?? false,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.savedFilters.push(savedFilter);
    return savedFilter;
  }

  async updateSavedFilter(id: string, updates: Partial<InsertSavedFilter>): Promise<SavedFilter> {
    const filterIndex = this.savedFilters.findIndex(filter => filter.id === id);
    if (filterIndex === -1) {
      throw new Error(`Saved filter with id ${id} not found`);
    }

    const existingFilter = this.savedFilters[filterIndex];
    const updatedFilter: SavedFilter = {
      ...existingFilter,
      ...updates,
      updatedAt: new Date(),
    };
    
    this.savedFilters[filterIndex] = updatedFilter;
    return updatedFilter;
  }

  async deleteSavedFilter(id: string): Promise<void> {
    const filterIndex = this.savedFilters.findIndex(filter => filter.id === id);
    if (filterIndex === -1) {
      throw new Error(`Saved filter with id ${id} not found`);
    }
    
    this.savedFilters.splice(filterIndex, 1);
  }

  // Announcement methods
  async getAnnouncements(activeOnly = false): Promise<Announcement[]> {
    let filteredAnnouncements = this.announcements;
    
    if (activeOnly) {
      const now = new Date();
      filteredAnnouncements = this.announcements.filter(announcement => 
        announcement.isActive && 
        (!announcement.expiresAt || announcement.expiresAt > now)
      );
    }
    
    return filteredAnnouncements
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  async createAnnouncement(insertAnnouncement: InsertAnnouncement): Promise<Announcement> {
    const id = randomUUID();
    const announcement: Announcement = {
      ...insertAnnouncement,
      id,
      isActive: insertAnnouncement.isActive ?? true,
      targetAudience: insertAnnouncement.targetAudience ?? 'all',
      targetCriteria: insertAnnouncement.targetCriteria ?? null,
      expiresAt: insertAnnouncement.expiresAt ?? null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.announcements.push(announcement);
    return announcement;
  }

  async updateAnnouncement(id: string, updates: Partial<InsertAnnouncement>): Promise<Announcement> {
    const announcementIndex = this.announcements.findIndex(announcement => announcement.id === id);
    if (announcementIndex === -1) {
      throw new Error(`Announcement with id ${id} not found`);
    }
    
    this.announcements[announcementIndex] = {
      ...this.announcements[announcementIndex],
      ...updates,
      updatedAt: new Date(),
    };
    
    return this.announcements[announcementIndex];
  }

  async deleteAnnouncement(id: string): Promise<void> {
    const announcementIndex = this.announcements.findIndex(announcement => announcement.id === id);
    if (announcementIndex === -1) {
      throw new Error(`Announcement with id ${id} not found`);
    }
    
    this.announcements.splice(announcementIndex, 1);
  }

  async getActiveAnnouncementsForUser(userId?: string, executor?: string): Promise<Announcement[]> {
    const now = new Date();
    
    return this.announcements
      .filter(announcement => {
        // Must be active and not expired
        if (!announcement.isActive || (announcement.expiresAt && announcement.expiresAt <= now)) {
          return false;
        }
        
        // Check targeting criteria
        switch (announcement.targetAudience) {
          case 'all':
            return true;
          case 'specific_executors':
            if (!executor || !announcement.targetCriteria) return false;
            const targetExecutors = (announcement.targetCriteria as any)?.executors as string[] || [];
            return targetExecutors.includes(executor);
          case 'new_users':
          case 'returning_users':
            // These would require more complex logic based on user history
            // For now, treat as 'all'
            return true;
          default:
            return true;
        }
      })
      .sort((a, b) => {
        // Sort by priority first, then by creation date
        const priorityOrder = { critical: 4, high: 3, normal: 2, low: 1 };
        const aPriority = priorityOrder[a.priority as keyof typeof priorityOrder] || 1;
        const bPriority = priorityOrder[b.priority as keyof typeof priorityOrder] || 1;
        
        if (aPriority !== bPriority) {
          return bPriority - aPriority; // Higher priority first
        }
        
        return b.createdAt.getTime() - a.createdAt.getTime(); // Newer first
      });
  }

  // Script methods
  async getScripts(userId?: string, category?: string, isPublic?: boolean): Promise<Script[]> {
    let filteredScripts = this.scripts;
    
    // Filter by userId if provided
    if (userId !== undefined) {
      filteredScripts = filteredScripts.filter(script => script.userId === userId);
    }
    
    // Filter by category if provided
    if (category !== undefined) {
      filteredScripts = filteredScripts.filter(script => script.category === category);
    }
    
    // Filter by isPublic if provided
    if (isPublic !== undefined) {
      filteredScripts = filteredScripts.filter(script => script.isPublic === isPublic);
    }
    
    return filteredScripts.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  async createScript(insertScript: InsertScript): Promise<Script> {
    const id = randomUUID();
    const script: Script = {
      ...insertScript,
      id,
      description: insertScript.description ?? null,
      category: insertScript.category ?? null,
      isPublic: insertScript.isPublic ?? false,
      isTemplate: insertScript.isTemplate ?? false,
      templateDescription: insertScript.templateDescription ?? null,
      tags: insertScript.tags ?? [],
      executionCount: 0,
      lastExecuted: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.scripts.push(script);
    return script;
  }

  async getScriptById(id: string): Promise<Script | undefined> {
    return this.scripts.find(script => script.id === id);
  }

  async updateScript(id: string, updates: Partial<InsertScript>): Promise<Script> {
    const scriptIndex = this.scripts.findIndex(script => script.id === id);
    if (scriptIndex === -1) {
      throw new Error(`Script with id ${id} not found`);
    }
    
    this.scripts[scriptIndex] = {
      ...this.scripts[scriptIndex],
      ...updates,
      updatedAt: new Date(),
    };
    
    return this.scripts[scriptIndex];
  }

  async deleteScript(id: string): Promise<void> {
    const scriptIndex = this.scripts.findIndex(script => script.id === id);
    if (scriptIndex === -1) {
      throw new Error(`Script with id ${id} not found`);
    }
    
    this.scripts.splice(scriptIndex, 1);
  }

  async getScriptsByCategory(userId?: string): Promise<{ category: string | null; count: number }[]> {
    let filteredScripts = this.scripts;
    
    // Filter by userId if provided
    if (userId !== undefined) {
      filteredScripts = filteredScripts.filter(script => script.userId === userId);
    }
    
    // Group by category and count
    const categoryCounts = filteredScripts.reduce((acc, script) => {
      const category = script.category ?? 'uncategorized';
      acc[category] = (acc[category] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);
    
    // Convert to array format
    return Object.entries(categoryCounts).map(([category, count]) => ({
      category: category === 'uncategorized' ? null : category,
      count
    }));
  }
}

export const storage = new MemStorage();
