/**
 * VPN Detection Service using ip-api.com
 * Provides comprehensive IP analysis including VPN/proxy detection,
 * geolocation, ISP information, and risk scoring.
 */

import { IpAnalysisResult } from "@shared/schema";

// Rate limiting for ip-api.com (45 requests per minute)
class RateLimiter {
  private requests: number[] = [];
  private readonly maxRequests = 40; // Leave some buffer
  private readonly windowMs = 60000; // 1 minute

  canMakeRequest(): boolean {
    const now = Date.now();
    // Remove old requests outside the window
    this.requests = this.requests.filter(time => now - time < this.windowMs);
    
    if (this.requests.length >= this.maxRequests) {
      return false;
    }
    
    this.requests.push(now);
    return true;
  }

  getTimeUntilNextRequest(): number {
    if (this.requests.length < this.maxRequests) return 0;
    
    const oldestRequest = Math.min(...this.requests);
    return this.windowMs - (Date.now() - oldestRequest);
  }
}

class VpnDetectionService {
  private readonly rateLimiter = new RateLimiter();
  private readonly cache = new Map<string, { data: IpAnalysisResult; timestamp: number }>();
  private readonly cacheTimeout = 24 * 60 * 60 * 1000; // 24 hours
  private readonly baseUrl = 'http://ip-api.com/json';

  /**
   * Analyze an IP address for VPN, proxy, hosting, and geolocation data
   */
  async analyzeIp(ip: string): Promise<IpAnalysisResult> {
    try {
      // Check cache first
      const cached = this.getCachedResult(ip);
      if (cached) {
        console.log(`[VPN_DETECTION] Using cached result for IP: ${ip}`);
        return cached;
      }

      // Check rate limiting
      if (!this.rateLimiter.canMakeRequest()) {
        const waitTime = this.rateLimiter.getTimeUntilNextRequest();
        console.log(`[VPN_DETECTION] Rate limited, waiting ${waitTime}ms for IP: ${ip}`);
        
        // Return minimal result when rate limited
        return {
          status: 'fail',
          message: 'Rate limited - using cached/minimal data',
          query: ip,
          proxy: false,
          hosting: false
        };
      }

      // Request specific fields for VPN detection
      const fields = [
        'status', 'message', 'query', 'country', 'countryCode', 
        'region', 'regionName', 'city', 'zip', 'lat', 'lon',
        'timezone', 'isp', 'org', 'as', 'proxy', 'hosting',
        'mobile', 'reverse'
      ].join(',');

      const url = `${this.baseUrl}/${encodeURIComponent(ip)}?fields=${fields}`;
      
      console.log(`[VPN_DETECTION] Analyzing IP: ${ip}`);
      
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'User-Agent': 'VPN-Detection-Service/1.0',
        },
        // 10 second timeout
        signal: AbortSignal.timeout(10000)
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const data: IpAnalysisResult = await response.json();
      
      console.log(`[VPN_DETECTION] Analysis complete for ${ip}:`, {
        status: data.status,
        country: data.country,
        proxy: data.proxy,
        hosting: data.hosting,
        isp: data.isp
      });

      // Cache successful results
      if (data.status === 'success') {
        this.setCachedResult(ip, data);
      }

      return data;

    } catch (error) {
      console.error(`[VPN_DETECTION] Error analyzing IP ${ip}:`, error);
      
      // Return error result
      return {
        status: 'fail',
        message: error instanceof Error ? error.message : 'Unknown error',
        query: ip,
        proxy: false,
        hosting: false
      };
    }
  }

  /**
   * Calculate risk score based on IP analysis
   */
  calculateRiskScore(analysis: IpAnalysisResult): number {
    let score = 0;

    if (analysis.status === 'fail') {
      return 10; // Low risk for failed analysis
    }

    // VPN/Proxy detection (highest risk factor)
    if (analysis.proxy) {
      score += 70;
    }

    // Hosting/Datacenter (high risk)
    if (analysis.hosting) {
      score += 50;
    }

    // Mobile connection (lower risk)
    if (analysis.mobile) {
      score += 15;
    }

    // Unknown location data (medium risk)
    if (!analysis.country || !analysis.city) {
      score += 20;
    }

    // ISP analysis
    if (analysis.isp) {
      const isp = analysis.isp.toLowerCase();
      // Known hosting providers (additional risk)
      if (isp.includes('amazon') || isp.includes('google') || 
          isp.includes('microsoft') || isp.includes('digitalocean') ||
          isp.includes('vultr') || isp.includes('linode')) {
        score += 30;
      }
      
      // VPN-related ISPs
      if (isp.includes('vpn') || isp.includes('proxy') || 
          isp.includes('tunnel') || isp.includes('private')) {
        score += 40;
      }
    }

    // Cap at 100
    return Math.min(score, 100);
  }

  /**
   * Get enhanced analysis with risk scoring
   */
  async getEnhancedAnalysis(ip: string): Promise<{
    analysis: IpAnalysisResult;
    riskScore: number;
    riskLevel: 'low' | 'medium' | 'high' | 'critical';
    recommendations: string[];
  }> {
    const analysis = await this.analyzeIp(ip);
    const riskScore = this.calculateRiskScore(analysis);
    
    let riskLevel: 'low' | 'medium' | 'high' | 'critical';
    const recommendations: string[] = [];

    if (riskScore >= 80) {
      riskLevel = 'critical';
      recommendations.push('Immediate attention required');
      recommendations.push('Consider blocking or additional verification');
    } else if (riskScore >= 60) {
      riskLevel = 'high';
      recommendations.push('Enhanced monitoring recommended');
      recommendations.push('Consider additional verification steps');
    } else if (riskScore >= 30) {
      riskLevel = 'medium';
      recommendations.push('Standard monitoring');
    } else {
      riskLevel = 'low';
      recommendations.push('Normal user');
    }

    if (analysis.proxy) {
      recommendations.push('VPN/Proxy detected - user may be masking location');
    }

    if (analysis.hosting) {
      recommendations.push('Traffic from hosting provider - possible bot or automated system');
    }

    return {
      analysis,
      riskScore,
      riskLevel,
      recommendations
    };
  }

  /**
   * Check cache for existing IP analysis
   */
  private getCachedResult(ip: string): IpAnalysisResult | null {
    const cached = this.cache.get(ip);
    if (!cached) return null;

    // Check if cache entry is still valid
    if (Date.now() - cached.timestamp > this.cacheTimeout) {
      this.cache.delete(ip);
      return null;
    }

    return cached.data;
  }

  /**
   * Cache IP analysis result
   */
  private setCachedResult(ip: string, data: IpAnalysisResult): void {
    this.cache.set(ip, {
      data,
      timestamp: Date.now()
    });

    // Cleanup old cache entries occasionally
    if (this.cache.size > 1000) {
      this.cleanupCache();
    }
  }

  /**
   * Clean up old cache entries
   */
  private cleanupCache(): void {
    const now = Date.now();
    const entries = Array.from(this.cache.entries());
    for (const [ip, cached] of entries) {
      if (now - cached.timestamp > this.cacheTimeout) {
        this.cache.delete(ip);
      }
    }
  }

  /**
   * Get cache statistics
   */
  getCacheStats(): {
    size: number;
    maxSize: number;
    hitRate: number;
  } {
    return {
      size: this.cache.size,
      maxSize: 1000,
      hitRate: 0 // TODO: Implement hit rate tracking
    };
  }

  /**
   * Test the service with a known IP
   */
  async testService(): Promise<boolean> {
    try {
      const result = await this.analyzeIp('8.8.8.8'); // Google DNS
      return result.status === 'success';
    } catch (error) {
      console.error('[VPN_DETECTION] Service test failed:', error);
      return false;
    }
  }
}

// Export singleton instance
export const vpnDetectionService = new VpnDetectionService();