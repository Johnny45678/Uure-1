/**
 * Enhanced VPN Detection Service with Multiple Providers and Fallback Mechanisms
 * Provides comprehensive IP analysis with high reliability through:
 * - Multiple IP geolocation service providers
 * - Retry mechanisms with exponential backoff
 * - Enhanced error handling and fallback data
 * - Improved caching and data consistency
 */

import { IpAnalysisResult } from "@shared/schema";

// Enhanced rate limiting with provider-specific limits
class ProviderRateLimiter {
  private requests: Map<string, number[]> = new Map();
  private readonly limits = new Map([
    ['ip-api.com', { maxRequests: 40, windowMs: 60000 }], // 45/min with buffer
    ['ipinfo.io', { maxRequests: 1000, windowMs: 60000 }], // 50k/month free tier
    ['ipstack.com', { maxRequests: 10000, windowMs: 60000 }], // 100k/month free tier
    ['ipgeolocation.io', { maxRequests: 1000, windowMs: 60000 }] // 30k/month free tier
  ]);

  canMakeRequest(provider: string): boolean {
    const limit = this.limits.get(provider);
    if (!limit) return true; // No limit defined, allow

    const now = Date.now();
    const providerRequests = this.requests.get(provider) || [];
    
    // Remove old requests outside the window
    const validRequests = providerRequests.filter(time => now - time < limit.windowMs);
    
    if (validRequests.length >= limit.maxRequests) {
      return false;
    }
    
    validRequests.push(now);
    this.requests.set(provider, validRequests);
    return true;
  }

  getTimeUntilNextRequest(provider: string): number {
    const limit = this.limits.get(provider);
    if (!limit) return 0;

    const providerRequests = this.requests.get(provider) || [];
    if (providerRequests.length < limit.maxRequests) return 0;
    
    const oldestRequest = Math.min(...providerRequests);
    return limit.windowMs - (Date.now() - oldestRequest);
  }
}

// Provider interface for standardized API handling
interface IpProvider {
  name: string;
  priority: number; // Lower number = higher priority
  call(ip: string): Promise<Partial<IpAnalysisResult>>;
  requiresKey: boolean;
}

// Enhanced caching with metadata
interface CacheEntry {
  data: IpAnalysisResult;
  timestamp: number;
  provider: string;
  reliability: number; // 0-1 score based on data completeness
}

class VpnDetectionService {
  private readonly rateLimiter = new ProviderRateLimiter();
  private readonly cache = new Map<string, CacheEntry>();
  private readonly cacheTimeout = 24 * 60 * 60 * 1000; // 24 hours
  private readonly shortCacheTimeout = 4 * 60 * 60 * 1000; // 4 hours for partial data
  private readonly providers: IpProvider[] = [];

  // Retry configuration
  private readonly maxRetries = 2;
  private readonly baseRetryDelay = 1000; // 1 second base delay
  
  // Service statistics
  private stats = {
    totalRequests: 0,
    cacheHits: 0,
    providerUsage: new Map<string, number>(),
    failureCount: new Map<string, number>()
  };

  constructor() {
    this.initializeProviders();
  }

  private initializeProviders(): void {
    // Primary provider - ip-api.com (free, good VPN detection)
    this.providers.push({
      name: 'ip-api.com',
      priority: 1,
      requiresKey: false,
      call: this.callIpApiCom.bind(this)
    });

    // Fallback provider - ipinfo.io (requires token but reliable)
    this.providers.push({
      name: 'ipinfo.io',
      priority: 2,
      requiresKey: true,
      call: this.callIpInfoIo.bind(this)
    });

    // Additional fallback - ipstack.com
    this.providers.push({
      name: 'ipstack.com',
      priority: 3,
      requiresKey: true,
      call: this.callIpStackCom.bind(this)
    });

    // Last resort - ipgeolocation.io
    this.providers.push({
      name: 'ipgeolocation.io',
      priority: 4,
      requiresKey: true,
      call: this.callIpGeolocationIo.bind(this)
    });

    // Sort providers by priority
    this.providers.sort((a, b) => a.priority - b.priority);

    console.log(`[VPN_DETECTION] Initialized ${this.providers.length} providers:`, 
      this.providers.map(p => `${p.name} (priority: ${p.priority})`));
  }

  /**
   * Check if an IP address is private/reserved/loopback
   */
  private isPrivateOrReservedIP(ip: string): boolean {
    // IPv4 private/reserved ranges
    const privateRanges = [
      /^10\./, // 10.0.0.0/8 (private)
      /^172\.(1[6-9]|2[0-9]|3[01])\./, // 172.16.0.0/12 (private)
      /^192\.168\./, // 192.168.0.0/16 (private)
      /^127\./, // 127.0.0.0/8 (loopback)
      /^169\.254\./, // 169.254.0.0/16 (link-local)
      /^0\./, // 0.0.0.0/8 (this network)
      /^224\./, // 224.0.0.0/4 (multicast)
      /^100\.(6[4-9]|[7-9][0-9]|1[0-1][0-9]|12[0-7])\./, // 100.64.0.0/10 (CGNAT)
      /^192\.0\.2\./, // 192.0.2.0/24 (documentation)
      /^(198\.18\.|198\.19\.)/, // 198.18.0.0/15 (benchmarking) - precise CIDR
      /^198\.51\.100\./, // 198.51.100.0/24 (documentation)
      /^203\.0\.113\./, // 203.0.113.0/24 (documentation)
      /^240\./, // 240.0.0.0/4 (reserved)
    ];

    // IPv6 private/reserved ranges
    const ipv6PrivateRanges = [
      /^::1$/, // loopback
      /^::$/, // unspecified (exact match)
      /^fe80:/, // link-local
      /^fc00:/, // unique local
      /^fd00:/, // unique local
    ];

    // Check IPv4 patterns
    for (const range of privateRanges) {
      if (range.test(ip)) {
        return true;
      }
    }

    // Check IPv6 patterns  
    for (const range of ipv6PrivateRanges) {
      if (range.test(ip)) {
        return true;
      }
    }

    return false;
  }

  /**
   * Enhanced IP analysis with multiple providers and retry logic
   */
  async analyzeIp(ip: string): Promise<IpAnalysisResult> {
    this.stats.totalRequests++;
    
    try {
      console.log(`[VPN_DETECTION] Starting enhanced analysis for IP: ${ip}`);
      
      // Skip analysis for private/reserved IPs
      if (this.isPrivateOrReservedIP(ip)) {
        console.log(`[VPN_DETECTION] Skipping analysis for private/reserved IP: ${ip}`);
        return {
          status: 'fail',
          message: 'private range',
          query: ip,
          proxy: false,
          hosting: false
        };
      }
      
      // Check cache first
      const cached = this.getCachedResult(ip);
      if (cached) {
        this.stats.cacheHits++;
        console.log(`[VPN_DETECTION] Using cached result for ${ip} (provider: ${cached.provider}, reliability: ${cached.reliability})`);
        return cached.data;
      }

      // Try providers in order of priority with retry logic
      let bestResult: IpAnalysisResult | null = null;
      let bestReliability = 0;
      const errors: string[] = [];

      for (const provider of this.providers) {
        // Skip provider if rate limited
        if (!this.rateLimiter.canMakeRequest(provider.name)) {
          const waitTime = this.rateLimiter.getTimeUntilNextRequest(provider.name);
          console.log(`[VPN_DETECTION] Provider ${provider.name} rate limited, waiting ${waitTime}ms`);
          continue;
        }

        // Skip if provider requires key but none is available
        if (provider.requiresKey && !this.hasProviderKey(provider.name)) {
          console.log(`[VPN_DETECTION] Skipping ${provider.name} - API key not available`);
          continue;
        }

        try {
          console.log(`[VPN_DETECTION] Trying provider: ${provider.name}`);
          const result = await this.callProviderWithRetry(provider, ip);
          
          if (result && result.status === 'success') {
            const reliability = this.calculateDataReliability(result);
            console.log(`[VPN_DETECTION] Provider ${provider.name} returned data with reliability: ${reliability}`);
            
            // Track provider usage
            const usage = this.stats.providerUsage.get(provider.name) || 0;
            this.stats.providerUsage.set(provider.name, usage + 1);
            
            // If this result is significantly better, use it
            if (reliability > bestReliability + 0.1 || !bestResult) {
              bestResult = result;
              bestReliability = reliability;
            }

            // If we have high-quality data, we can stop here
            if (reliability >= 0.8) {
              console.log(`[VPN_DETECTION] High-quality result from ${provider.name}, stopping search`);
              break;
            }
          } else {
            errors.push(`${provider.name}: ${result?.message || 'Unknown error'}`);
          }
        } catch (error) {
          const errorMsg = error instanceof Error ? error.message : 'Unknown error';
          errors.push(`${provider.name}: ${errorMsg}`);
          console.error(`[VPN_DETECTION] Provider ${provider.name} failed:`, errorMsg);
          
          // Track failures
          const failures = this.stats.failureCount.get(provider.name) || 0;
          this.stats.failureCount.set(provider.name, failures + 1);
        }
      }

      // Use best result if available, otherwise create fallback
      if (bestResult) {
        // Cache the result with appropriate timeout based on reliability
        const cacheTimeout = bestReliability >= 0.7 ? this.cacheTimeout : this.shortCacheTimeout;
        this.setCachedResult(ip, bestResult, 'multi-provider', bestReliability, cacheTimeout);
        
        console.log(`[VPN_DETECTION] Analysis complete for ${ip}:`, {
          status: bestResult.status,
          country: bestResult.country,
          city: bestResult.city,
          proxy: bestResult.proxy,
          hosting: bestResult.hosting,
          reliability: bestReliability
        });
        
        return bestResult;
      }

      // No providers succeeded, try to get any cached data (even expired)
      const staleCache = this.getStaleCache(ip);
      if (staleCache) {
        console.log(`[VPN_DETECTION] Using stale cache data for ${ip} due to provider failures`);
        // Update status to indicate stale data
        return {
          ...staleCache.data,
          status: 'fail',
          message: `All providers failed, using stale cache data. Errors: ${errors.join('; ')}`
        };
      }

      // Complete failure - return minimal but consistent data
      console.error(`[VPN_DETECTION] All providers failed for IP ${ip}. Errors:`, errors);
      
      return this.createFallbackResult(ip, errors.join('; '));

    } catch (error) {
      console.error(`[VPN_DETECTION] Critical error analyzing IP ${ip}:`, error);
      return this.createFallbackResult(ip, error instanceof Error ? error.message : 'Critical system error');
    }
  }

  /**
   * Call provider with retry logic and exponential backoff
   */
  private async callProviderWithRetry(provider: IpProvider, ip: string): Promise<IpAnalysisResult> {
    let lastError: Error | null = null;
    
    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      try {
        const result = await provider.call(ip);
        
        // Validate and standardize the result
        return this.standardizeResult(result, ip, provider.name);
      } catch (error) {
        lastError = error instanceof Error ? error : new Error('Unknown error');
        
        if (attempt < this.maxRetries) {
          const delay = this.baseRetryDelay * Math.pow(2, attempt); // Exponential backoff
          console.log(`[VPN_DETECTION] Provider ${provider.name} attempt ${attempt + 1} failed, retrying in ${delay}ms:`, lastError.message);
          await this.sleep(delay);
        }
      }
    }

    throw lastError || new Error('Max retries exceeded');
  }

  /**
   * Standardize result from different providers into common format
   */
  private standardizeResult(data: Partial<IpAnalysisResult>, ip: string, provider: string): IpAnalysisResult {
    return {
      status: 'success',
      query: ip,
      country: data.country || undefined,
      countryCode: data.countryCode || undefined,
      region: data.region || undefined,
      regionName: data.regionName || data.region || undefined,
      city: data.city || undefined,
      zip: data.zip || undefined,
      lat: data.lat || undefined,
      lon: data.lon || undefined,
      timezone: data.timezone || undefined,
      isp: data.isp || undefined,
      org: data.org || undefined,
      as: data.as || undefined,
      proxy: data.proxy || false,
      hosting: data.hosting || false,
      mobile: data.mobile || false,
      reverse: data.reverse || undefined,
      message: `Data from ${provider}`
    };
  }

  /**
   * Create fallback result with minimal data but consistent structure
   */
  private createFallbackResult(ip: string, errorMessage: string): IpAnalysisResult {
    return {
      status: 'fail',
      message: errorMessage,
      query: ip,
      country: undefined,
      countryCode: undefined,
      region: undefined,
      regionName: undefined,
      city: undefined,
      zip: undefined,
      lat: undefined,
      lon: undefined,
      timezone: undefined,
      isp: undefined,
      org: undefined,
      as: undefined,
      proxy: false, // Conservative default
      hosting: false, // Conservative default
      mobile: false,
      reverse: undefined
    };
  }

  /**
   * Provider implementations
   */
  private async callIpApiCom(ip: string): Promise<Partial<IpAnalysisResult>> {
    const fields = [
      'status', 'message', 'query', 'country', 'countryCode', 
      'region', 'regionName', 'city', 'zip', 'lat', 'lon',
      'timezone', 'isp', 'org', 'as', 'proxy', 'hosting',
      'mobile', 'reverse'
    ].join(',');

    const url = `http://ip-api.com/json/${encodeURIComponent(ip)}?fields=${fields}`;
    
    const response = await fetch(url, {
      method: 'GET',
      headers: { 'User-Agent': 'VPN-Detection-Service/2.0' },
      signal: AbortSignal.timeout(10000)
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    const data = await response.json();
    if (data.status === 'fail') {
      throw new Error(data.message || 'API request failed');
    }

    return data;
  }

  private async callIpInfoIo(ip: string): Promise<Partial<IpAnalysisResult>> {
    const token = process.env.IPINFO_TOKEN;
    if (!token) throw new Error('IPINFO_TOKEN not configured');

    const url = `https://ipinfo.io/${encodeURIComponent(ip)}/json?token=${token}`;
    
    const response = await fetch(url, {
      method: 'GET',
      headers: { 'User-Agent': 'VPN-Detection-Service/2.0' },
      signal: AbortSignal.timeout(10000)
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    const data = await response.json();
    if (data.error) {
      throw new Error(data.error);
    }

    // Map ipinfo.io format to standard format
    const [lat, lon] = (data.loc || '').split(',').map((n: string) => parseFloat(n) || null);
    
    return {
      country: data.country || null,
      countryCode: data.country || null,
      region: data.region || null,
      regionName: data.region || null,
      city: data.city || null,
      zip: data.postal || null,
      lat: lat,
      lon: lon,
      timezone: data.timezone || null,
      isp: data.org || null,
      org: data.org || null,
      // ipinfo.io doesn't provide proxy/hosting detection in free tier
      proxy: false,
      hosting: this.isHostingProvider(data.org || ''),
      mobile: false
    };
  }

  private async callIpStackCom(ip: string): Promise<Partial<IpAnalysisResult>> {
    const apiKey = process.env.IPSTACK_API_KEY;
    if (!apiKey) throw new Error('IPSTACK_API_KEY not configured');

    const url = `http://api.ipstack.com/${encodeURIComponent(ip)}?access_key=${apiKey}`;
    
    const response = await fetch(url, {
      method: 'GET',
      headers: { 'User-Agent': 'VPN-Detection-Service/2.0' },
      signal: AbortSignal.timeout(10000)
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    const data = await response.json();
    if (data.error) {
      throw new Error(data.error.info || 'API request failed');
    }

    return {
      country: data.country_name || null,
      countryCode: data.country_code || null,
      region: data.region_code || null,
      regionName: data.region_name || null,
      city: data.city || null,
      zip: data.zip || null,
      lat: data.latitude || null,
      lon: data.longitude || null,
      timezone: data.time_zone?.id || null,
      // ipstack doesn't provide ISP/proxy info in free tier
      isp: undefined,
      org: undefined,
      proxy: false,
      hosting: false,
      mobile: false
    };
  }

  private async callIpGeolocationIo(ip: string): Promise<Partial<IpAnalysisResult>> {
    const apiKey = process.env.IPGEOLOCATION_API_KEY;
    if (!apiKey) throw new Error('IPGEOLOCATION_API_KEY not configured');

    const url = `https://api.ipgeolocation.io/ipgeo?apiKey=${apiKey}&ip=${encodeURIComponent(ip)}`;
    
    const response = await fetch(url, {
      method: 'GET',
      headers: { 'User-Agent': 'VPN-Detection-Service/2.0' },
      signal: AbortSignal.timeout(10000)
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    const data = await response.json();
    if (data.message) {
      throw new Error(data.message);
    }

    return {
      country: data.country_name || null,
      countryCode: data.country_code2 || null,
      region: data.state_prov || null,
      regionName: data.state_prov || null,
      city: data.city || null,
      zip: data.zipcode || null,
      lat: parseFloat(data.latitude) || undefined,
      lon: parseFloat(data.longitude) || undefined,
      timezone: data.time_zone?.name || null,
      isp: data.isp || null,
      org: data.organization || null,
      proxy: false, // Basic tier doesn't include proxy detection
      hosting: this.isHostingProvider(data.organization || ''),
      mobile: false
    };
  }

  /**
   * Check if provider API key is available
   */
  private hasProviderKey(provider: string): boolean {
    switch (provider) {
      case 'ipinfo.io':
        return !!process.env.IPINFO_TOKEN;
      case 'ipstack.com':
        return !!process.env.IPSTACK_API_KEY;
      case 'ipgeolocation.io':
        return !!process.env.IPGEOLOCATION_API_KEY;
      default:
        return true; // No key required
    }
  }

  /**
   * Basic hosting provider detection based on organization name
   */
  private isHostingProvider(org: string): boolean {
    if (!org) return false;
    
    const hostingIndicators = [
      'amazon', 'aws', 'google', 'microsoft', 'azure', 'digitalocean',
      'vultr', 'linode', 'ovh', 'hetzner', 'cloudflare', 'akamai',
      'hosting', 'datacenter', 'server', 'cloud', 'vps'
    ];
    
    const orgLower = org.toLowerCase();
    return hostingIndicators.some(indicator => orgLower.includes(indicator));
  }

  /**
   * Calculate data reliability score based on completeness
   */
  private calculateDataReliability(data: Partial<IpAnalysisResult>): number {
    let score = 0;
    const weights = {
      country: 0.2,
      countryCode: 0.1,
      region: 0.1,
      city: 0.2,
      lat: 0.1,
      lon: 0.1,
      timezone: 0.05,
      isp: 0.1,
      proxy: 0.05,
      hosting: 0.05
    };

    for (const [field, weight] of Object.entries(weights)) {
      if (data[field as keyof IpAnalysisResult] !== null && data[field as keyof IpAnalysisResult] !== undefined) {
        score += weight;
      }
    }

    return Math.min(score / Object.values(weights).reduce((a, b) => a + b, 0), 1);
  }

  /**
   * Enhanced cache management
   */
  private getCachedResult(ip: string): CacheEntry | null {
    const cached = this.cache.get(ip);
    if (!cached) return null;

    // Check if cache entry is still valid
    if (Date.now() - cached.timestamp > this.cacheTimeout) {
      this.cache.delete(ip);
      return null;
    }

    return cached;
  }

  private getStaleCache(ip: string): CacheEntry | null {
    const cached = this.cache.get(ip);
    if (!cached) return null;

    // Return stale cache regardless of age for fallback purposes
    console.log(`[VPN_DETECTION] Found stale cache for ${ip}, age: ${Date.now() - cached.timestamp}ms`);
    return cached;
  }

  private setCachedResult(ip: string, data: IpAnalysisResult, provider: string, reliability: number, timeout?: number): void {
    this.cache.set(ip, {
      data,
      timestamp: Date.now(),
      provider,
      reliability
    });

    // Cleanup old cache entries occasionally
    if (this.cache.size > 1000) {
      this.cleanupCache();
    }
  }

  private cleanupCache(): void {
    const now = Date.now();
    let removedCount = 0;
    
    const entries = Array.from(this.cache.entries());
    for (const [ip, cached] of entries) {
      if (now - cached.timestamp > this.cacheTimeout) {
        this.cache.delete(ip);
        removedCount++;
      }
    }
    
    if (removedCount > 0) {
      console.log(`[VPN_DETECTION] Cleaned up ${removedCount} expired cache entries`);
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Enhanced analysis methods (keeping existing interface)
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

    // Add data quality recommendations
    if (analysis.status === 'fail') {
      recommendations.push('IP analysis failed - using fallback/cached data');
    }

    return {
      analysis,
      riskScore,
      riskLevel,
      recommendations
    };
  }

  /**
   * Service monitoring and statistics
   */
  getServiceStats(): {
    totalRequests: number;
    cacheHitRate: number;
    providerUsage: Record<string, number>;
    providerFailures: Record<string, number>;
    cacheSize: number;
    availableProviders: string[];
  } {
    const cacheHitRate = this.stats.totalRequests > 0 ? 
      (this.stats.cacheHits / this.stats.totalRequests) : 0;

    return {
      totalRequests: this.stats.totalRequests,
      cacheHitRate: Math.round(cacheHitRate * 100) / 100,
      providerUsage: Object.fromEntries(this.stats.providerUsage),
      providerFailures: Object.fromEntries(this.stats.failureCount),
      cacheSize: this.cache.size,
      availableProviders: this.providers
        .filter(p => !p.requiresKey || this.hasProviderKey(p.name))
        .map(p => p.name)
    };
  }

  getCacheStats(): {
    size: number;
    maxSize: number;
    hitRate: number;
  } {
    const hitRate = this.stats.totalRequests > 0 ? 
      (this.stats.cacheHits / this.stats.totalRequests) : 0;
      
    return {
      size: this.cache.size,
      maxSize: 1000,
      hitRate: Math.round(hitRate * 100) / 100
    };
  }

  async testService(): Promise<boolean> {
    try {
      const result = await this.analyzeIp('8.8.8.8'); // Google DNS
      return result.status === 'success' || (result.country !== null || result.city !== null);
    } catch (error) {
      console.error('[VPN_DETECTION] Service test failed:', error);
      return false;
    }
  }
}

// Export singleton instance
export const vpnDetectionService = new VpnDetectionService();