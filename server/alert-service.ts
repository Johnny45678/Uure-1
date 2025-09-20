import { storage } from "./storage";
import { Report, Alert, AlertConfig, AlertCondition } from "@shared/schema";

export class AlertService {
  // Check for alerts when a new report is created
  async checkAlertsForReport(report: Report, userId: string): Promise<Alert[]> {
    const alertConfigs = await storage.getAlertConfigs(userId);
    const triggeredAlerts: Alert[] = [];

    for (const config of alertConfigs) {
      if (!config.enabled) continue;

      const condition = config.conditions as AlertCondition;
      const alert = await this.evaluateCondition(condition, report, userId);
      
      if (alert) {
        const createdAlert = await storage.createAlert({
          userId,
          alertType: config.alertType,
          title: alert.title,
          message: alert.message,
          severity: alert.severity,
          metadata: alert.metadata,
          isRead: false,
        });
        
        triggeredAlerts.push(createdAlert);
      }
    }

    return triggeredAlerts;
  }

  private async evaluateCondition(condition: AlertCondition, report: Report, userId: string): Promise<{
    title: string;
    message: string;
    severity: 'info' | 'warning' | 'critical';
    metadata?: any;
  } | null> {
    switch (condition.type) {
      case 'new_executor':
        return await this.checkNewExecutor(report);
      
      case 'high_activity':
        return await this.checkHighActivity(condition, report);
      
      case 'repeat_offender':
        return await this.checkRepeatOffender(condition, report);
      
      case 'suspicious_ip':
        return await this.checkSuspiciousIp(condition, report);
      
      default:
        return null;
    }
  }

  private async checkNewExecutor(report: Report) {
    const allReports = await storage.getReports();
    const existingExecutors = new Set(allReports.map(r => r.executor));
    
    // Check if this executor has been seen before (excluding current report)
    const previousReports = allReports.filter(r => r.id !== report.id);
    const hasBeenSeenBefore = previousReports.some(r => r.executor === report.executor);
    
    if (!hasBeenSeenBefore && existingExecutors.size > 1) {
      return {
        title: 'New Executor Detected',
        message: `New executor "${report.executor}" detected in ${report.placeName}`,
        severity: 'warning' as const,
        metadata: {
          executor: report.executor,
          playerName: report.playerName,
          placeName: report.placeName,
          reportId: report.id
        }
      };
    }
    
    return null;
  }

  private async checkHighActivity(condition: any, report: Report) {
    const timeWindowMs = condition.timeWindow * 60 * 1000; // Convert minutes to milliseconds
    const cutoffTime = new Date(Date.now() - timeWindowMs);
    
    const allReports = await storage.getReports();
    const recentReports = allReports.filter(r => r.time >= cutoffTime); // Use report.time instead of createdAt
    const totalActivity = recentReports.reduce((sum, r) => sum + r.executionCount, 0);
    
    const reportsPerHour = totalActivity / (condition.timeWindow / 60);
    
    if (reportsPerHour >= condition.threshold) {
      return {
        title: 'High Activity Alert',
        message: `High activity detected: ${totalActivity} reports in the last ${condition.timeWindow} minutes (${reportsPerHour.toFixed(1)}/hour)`,
        severity: totalActivity >= condition.threshold * 2 ? 'critical' as const : 'warning' as const,
        metadata: {
          recentActivity: totalActivity,
          timeWindow: condition.timeWindow,
          threshold: condition.threshold,
          reportsPerHour: Math.round(reportsPerHour)
        }
      };
    }
    
    return null;
  }

  private async checkRepeatOffender(condition: any, report: Report) {
    const timeWindowMs = condition.timeWindow * 60 * 60 * 1000; // Convert hours to milliseconds
    const cutoffTime = new Date(Date.now() - timeWindowMs);
    
    const allReports = await storage.getReports();
    const recentReports = allReports.filter(r => r.time >= cutoffTime); // Use report.time instead of createdAt
    
    // Check for repeat offenses by userId
    const userReports = recentReports.filter(r => r.userId === report.userId);
    const totalUserActivity = userReports.reduce((sum, r) => sum + r.executionCount, 0);
    
    // Check for repeat offenses by IP
    const ipReports = recentReports.filter(r => r.publicIp === report.publicIp && r.publicIp !== 'Unknown');
    const totalIpActivity = ipReports.reduce((sum, r) => sum + r.executionCount, 0);
    
    if (totalUserActivity >= condition.threshold) {
      return {
        title: 'Repeat Offender - User',
        message: `User ${report.playerName} has ${totalUserActivity} reports in the last ${condition.timeWindow} hours`,
        severity: totalUserActivity >= condition.threshold * 2 ? 'critical' as const : 'warning' as const,
        metadata: {
          playerName: report.playerName,
          userId: report.userId,
          totalActivity: totalUserActivity,
          timeWindow: condition.timeWindow,
          threshold: condition.threshold,
          type: 'user'
        }
      };
    }
    
    if (totalIpActivity >= condition.threshold && report.publicIp !== 'Unknown') {
      return {
        title: 'Repeat Offender - IP',
        message: `IP ${report.publicIp} has ${totalIpActivity} reports in the last ${condition.timeWindow} hours`,
        severity: totalIpActivity >= condition.threshold * 2 ? 'critical' as const : 'warning' as const,
        metadata: {
          publicIp: report.publicIp,
          totalActivity: totalIpActivity,
          timeWindow: condition.timeWindow,
          threshold: condition.threshold,
          type: 'ip'
        }
      };
    }
    
    return null;
  }

  private async checkSuspiciousIp(condition: any, report: Report) {
    if (report.publicIp === 'Unknown') return null;
    
    const timeWindowMs = condition.timeWindow * 60 * 60 * 1000; // Convert hours to milliseconds
    const cutoffTime = new Date(Date.now() - timeWindowMs);
    
    const allReports = await storage.getReports();
    const recentReports = allReports.filter(r => r.time >= cutoffTime); // Use report.time instead of createdAt
    const ipReports = recentReports.filter(r => r.publicIp === report.publicIp);
    const totalIpActivity = ipReports.reduce((sum, r) => sum + r.executionCount, 0);
    
    if (totalIpActivity >= condition.maxReportsPerIp) {
      // Get unique players from this IP
      const uniquePlayers = new Set(ipReports.map(r => r.playerName));
      
      return {
        title: 'Suspicious IP Activity',
        message: `IP ${report.publicIp} has ${totalIpActivity} reports from ${uniquePlayers.size} different players in the last ${condition.timeWindow} hours`,
        severity: uniquePlayers.size >= 5 ? 'critical' as const : 'warning' as const,
        metadata: {
          publicIp: report.publicIp,
          totalActivity: totalIpActivity,
          uniquePlayers: uniquePlayers.size,
          timeWindow: condition.timeWindow,
          maxReportsPerIp: condition.maxReportsPerIp,
          playerNames: Array.from(uniquePlayers)
        }
      };
    }
    
    return null;
  }

  // Initialize default alert configurations for a user
  async initializeDefaultAlertConfigs(userId: string): Promise<void> {
    const defaultConfigs = [
      {
        userId,
        alertType: 'new_executor',
        enabled: true,
        conditions: { type: 'new_executor', enabled: true }
      },
      {
        userId,
        alertType: 'high_activity',
        enabled: true,
        conditions: { 
          type: 'high_activity', 
          enabled: true, 
          threshold: 10, // 10 reports per hour
          timeWindow: 60 // 60 minutes
        }
      },
      {
        userId,
        alertType: 'repeat_offender',
        enabled: true,
        conditions: {
          type: 'repeat_offender',
          enabled: true,
          threshold: 5, // 5 reports
          timeWindow: 24 // 24 hours
        }
      },
      {
        userId,
        alertType: 'suspicious_ip',
        enabled: true,
        conditions: {
          type: 'suspicious_ip',
          enabled: true,
          maxReportsPerIp: 10, // max 10 reports per IP
          timeWindow: 12 // 12 hours
        }
      }
    ];

    for (const config of defaultConfigs) {
      await storage.createAlertConfig(config);
    }
  }
}

export const alertService = new AlertService();