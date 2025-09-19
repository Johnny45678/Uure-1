import { type User, type InsertUser, type Report, type InsertReport, type ReportStats } from "@shared/schema";
import { randomUUID } from "crypto";
import { writeFileSync, readFileSync, existsSync } from "fs";
import session from "express-session";
import createMemoryStore from "memorystore";

const MemoryStore = createMemoryStore(session);

export interface IStorage {
  getUser(id: string): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
  
  createReport(report: InsertReport): Promise<Report>;
  getReports(limit?: number): Promise<Report[]>;
  getStats(): Promise<ReportStats>;
  
  clearAllData(): Promise<void>;
  clearReports(): Promise<void>;
  clearUsers(): Promise<void>;
  clearSessions(): Promise<void>;
  
  sessionStore: session.Store;
}

export class MemStorage implements IStorage {
  private users: Map<string, User>;
  private reports: Report[] = [];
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
}

export const storage = new MemStorage();
