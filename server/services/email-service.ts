import { google } from 'googleapis';
import type { Report } from '@shared/schema';

let connectionSettings: any;

async function getAccessToken() {
  if (connectionSettings && connectionSettings.settings.expires_at && new Date(connectionSettings.settings.expires_at).getTime() > Date.now()) {
    return connectionSettings.settings.access_token;
  }
  
  const hostname = process.env.REPLIT_CONNECTORS_HOSTNAME;
  const xReplitToken = process.env.REPL_IDENTITY 
    ? 'repl ' + process.env.REPL_IDENTITY 
    : process.env.WEB_REPL_RENEWAL 
    ? 'depl ' + process.env.WEB_REPL_RENEWAL 
    : null;

  if (!xReplitToken) {
    throw new Error('X_REPLIT_TOKEN not found for repl/depl');
  }

  connectionSettings = await fetch(
    'https://' + hostname + '/api/v2/connection?include_secrets=true&connector_names=google-mail',
    {
      headers: {
        'Accept': 'application/json',
        'X_REPLIT_TOKEN': xReplitToken
      }
    }
  ).then(res => res.json()).then(data => data.items?.[0]);

  const accessToken = connectionSettings?.settings?.access_token || connectionSettings.settings?.oauth?.credentials?.access_token;

  if (!connectionSettings || !accessToken) {
    throw new Error('Gmail not connected');
  }
  return accessToken;
}

async function getUncachableGmailClient() {
  const accessToken = await getAccessToken();

  const oauth2Client = new google.auth.OAuth2();
  oauth2Client.setCredentials({
    access_token: accessToken
  });

  return google.gmail({ version: 'v1', auth: oauth2Client });
}

export class EmailService {
  private notificationEmail: string;

  constructor() {
    this.notificationEmail = process.env.NOTIFICATION_EMAIL || '';
    if (this.notificationEmail) {
      console.log(`[EMAIL_SERVICE] Initialized with notification email: ${this.notificationEmail}`);
    } else {
      console.log('[EMAIL_SERVICE] No notification email configured. Set NOTIFICATION_EMAIL environment variable to enable email notifications.');
    }
  }

  async sendReportNotification(report: Report): Promise<void> {
    if (!this.notificationEmail) {
      console.log('[EMAIL_SERVICE] Skipping email notification - no email configured');
      return;
    }

    try {
      const gmail = await getUncachableGmailClient();
      
      const serverUrl = `https://www.roblox.com/games/${report.placeId}/${report.placeName.replace(/[^a-zA-Z0-9]+/g, '-')}?serverJobId=${report.jobId}`;
      const profileUrl = `https://www.roblox.com/users/${report.userId}/profile`;
      
      const emailHtml = `
        <html>
          <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
            <div style="max-width: 600px; margin: 0 auto; padding: 20px;">
              <h2 style="color: #e74c3c; border-bottom: 2px solid #e74c3c; padding-bottom: 10px;">
                🚨 New Roblox Script Report Detected
              </h2>
              
              <div style="background: #f8f9fa; padding: 15px; border-radius: 5px; margin: 20px 0;">
                <h3 style="margin-top: 0; color: #2c3e50;">Player Information</h3>
                <p><strong>Player Name:</strong> ${report.playerName}</p>
                <p><strong>User ID:</strong> ${report.userId}</p>
                <p><strong>Profile:</strong> <a href="${profileUrl}" style="color: #3498db;">${profileUrl}</a></p>
              </div>
              
              <div style="background: #f8f9fa; padding: 15px; border-radius: 5px; margin: 20px 0;">
                <h3 style="margin-top: 0; color: #2c3e50;">Game Information</h3>
                <p><strong>Game:</strong> ${report.placeName}</p>
                <p><strong>Place ID:</strong> ${report.placeId}</p>
                <p><strong>Job ID:</strong> ${report.jobId}</p>
                <p><strong>Join Server:</strong> <a href="${serverUrl}" style="color: #3498db;">Click to join</a></p>
              </div>
              
              <div style="background: #fff3cd; padding: 15px; border-radius: 5px; margin: 20px 0; border-left: 4px solid #ffc107;">
                <h3 style="margin-top: 0; color: #856404;">Exploit Information</h3>
                <p><strong>Executor:</strong> ${report.executor}</p>
                <p><strong>Execution Count:</strong> ${report.executionCount}${report.executionCount > 1 ? ' (Repeat offender!)' : ''}</p>
                <p><strong>Time:</strong> ${new Date(report.time).toLocaleString()}</p>
              </div>
              
              <div style="background: #f8f9fa; padding: 15px; border-radius: 5px; margin: 20px 0;">
                <h3 style="margin-top: 0; color: #2c3e50;">Network Information</h3>
                <p><strong>Public IP:</strong> ${report.publicIp}</p>
                <p><strong>Private IP:</strong> ${report.privateIp || 'N/A'}</p>
                ${report.country ? `<p><strong>Location:</strong> ${report.city || ''}, ${report.region || ''}, ${report.country}</p>` : ''}
                ${report.isp ? `<p><strong>ISP:</strong> ${report.isp}</p>` : ''}
                ${report.isProxy || report.isHosting ? `
                  <p style="color: #e74c3c;">
                    <strong>⚠️ Security Alert:</strong> 
                    ${report.isProxy ? 'VPN/Proxy detected. ' : ''}
                    ${report.isHosting ? 'Hosting/datacenter IP detected.' : ''}
                  </p>
                ` : ''}
                ${report.riskScore && report.riskScore > 50 ? `<p style="color: #e74c3c;"><strong>Risk Score:</strong> ${report.riskScore}/100 (High Risk)</p>` : ''}
              </div>
              
              <div style="margin-top: 30px; padding-top: 20px; border-top: 1px solid #dee2e6; font-size: 12px; color: #6c757d;">
                <p>This is an automated notification from your Roblox Script Report Monitoring System.</p>
              </div>
            </div>
          </body>
        </html>
      `;

      const subject = `🚨 New Script Report: ${report.playerName} in ${report.placeName}`;
      
      const message = [
        `To: ${this.notificationEmail}`,
        `Subject: ${subject}`,
        'MIME-Version: 1.0',
        'Content-Type: text/html; charset=utf-8',
        '',
        emailHtml
      ].join('\n');

      const encodedMessage = Buffer.from(message)
        .toString('base64')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');

      await gmail.users.messages.send({
        userId: 'me',
        requestBody: {
          raw: encodedMessage,
        },
      });

      console.log(`[EMAIL_SERVICE] Notification sent successfully to ${this.notificationEmail} via Gmail`);
    } catch (error) {
      console.error('[EMAIL_SERVICE] Failed to send email notification:', error);
      throw error;
    }
  }

  setNotificationEmail(email: string): void {
    this.notificationEmail = email;
    console.log(`[EMAIL_SERVICE] Updated notification email to: ${email}`);
  }

  getNotificationEmail(): string {
    return this.notificationEmail;
  }
}

export const emailService = new EmailService();
