import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Report } from "@shared/schema";
import { useMemo, useRef, useEffect, useState } from "react";
import { TrendingUp, TrendingDown, Activity, Users, Shield, Download } from "lucide-react";
import { useSettings } from "@/hooks/use-settings";

declare global {
  interface Window {
    Chart: any;
  }
}

interface AnalyticsData {
  trends: {
    daily: { date: string; count: number }[];
    weekly: { week: string; count: number }[];
    monthly: { month: string; count: number }[];
  };
  patterns: {
    peakHours: number[];
    peakDays: string[];
    averageDaily: number;
    growth: number;
  };
  security: {
    suspiciousIPs: { ip: string; count: number; risk: 'low' | 'medium' | 'high' }[];
    frequentPlayers: { player: string; count: number; lastSeen: string }[];
    anomalies: { type: string; description: string; severity: 'info' | 'warning' | 'critical' }[];
  };
  geographic: {
    regions: { region: string; count: number; percentage: number }[];
    uniqueIPs: number;
  };
}

export function EnhancedAnalytics() {
  const { settings } = useSettings();
  const [timeRange, setTimeRange] = useState(settings.defaultTimeRange);
  const [activeTab, setActiveTab] = useState("trends");
  
  const { data: reports, isLoading } = useQuery<Report[]>({
    queryKey: ["/api/reports"],
    refetchInterval: settings.enableRealTimeUpdates ? settings.refreshInterval * 1000 : false,
  });

  const trendChartRef = useRef<HTMLCanvasElement>(null);
  const heatmapChartRef = useRef<HTMLCanvasElement>(null);
  const [chartInstances, setChartInstances] = useState<any[]>([]);

  const analyticsData: AnalyticsData = useMemo(() => {
    if (!reports) return {
      trends: { daily: [], weekly: [], monthly: [] },
      patterns: { peakHours: [], peakDays: [], averageDaily: 0, growth: 0 },
      security: { suspiciousIPs: [], frequentPlayers: [], anomalies: [] },
      geographic: { regions: [], uniqueIPs: 0 }
    };

    const now = new Date();
    const daysAgo = timeRange === "1d" ? 1 : timeRange === "7d" ? 7 : timeRange === "30d" ? 30 : 90;
    const cutoffDate = new Date(now.getTime() - daysAgo * 24 * 60 * 60 * 1000);
    const filteredReports = reports.filter(r => new Date(r.createdAt) >= cutoffDate);

    // Trends Analysis
    const daily = Array.from({ length: daysAgo }, (_, i) => {
      const date = new Date(now.getTime() - (daysAgo - 1 - i) * 24 * 60 * 60 * 1000);
      const dayStart = new Date(date.setHours(0, 0, 0, 0));
      const dayEnd = new Date(date.setHours(23, 59, 59, 999));
      
      const count = filteredReports.filter(r => {
        const reportDate = new Date(r.createdAt);
        return reportDate >= dayStart && reportDate <= dayEnd;
      }).length;
      
      return {
        date: dayStart.toISOString().split('T')[0],
        count
      };
    });

    // Weekly trends (based on selected time range)
    const weeksToShow = Math.min(12, Math.ceil(daysAgo / 7));
    const weekly = Array.from({ length: weeksToShow }, (_, i) => {
      const weekStart = new Date(now.getTime() - (weeksToShow - 1 - i) * 7 * 24 * 60 * 60 * 1000);
      weekStart.setHours(0, 0, 0, 0);
      weekStart.setDate(weekStart.getDate() - weekStart.getDay()); // Start of week
      
      const weekEnd = new Date(weekStart.getTime() + 7 * 24 * 60 * 60 * 1000);
      
      const count = filteredReports.filter(r => {
        const reportDate = new Date(r.createdAt);
        return reportDate >= weekStart && reportDate < weekEnd;
      }).length;
      
      return {
        week: `Week ${i + 1}`,
        count
      };
    });

    // Patterns Analysis
    const hourCounts = Array(24).fill(0);
    const dayCounts = Array(7).fill(0);
    const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    
    filteredReports.forEach(report => {
      const date = new Date(report.createdAt);
      hourCounts[date.getHours()]++;
      dayCounts[date.getDay()]++;
    });
    
    const peakHours = hourCounts
      .map((count, hour) => ({ hour, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 3)
      .map(item => item.hour);

    const peakDays = dayCounts
      .map((count, day) => ({ day: dayNames[day], count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 3)
      .map(item => item.day);

    const averageDaily = Math.round(filteredReports.length / daysAgo);
    
    // Growth calculation (comparing first half vs second half of period)
    const midPoint = Math.floor(daysAgo / 2);
    const firstHalf = daily.slice(0, midPoint).reduce((sum, day) => sum + day.count, 0);
    const secondHalf = daily.slice(midPoint).reduce((sum, day) => sum + day.count, 0);
    const growth = firstHalf > 0 ? Math.round(((secondHalf - firstHalf) / firstHalf) * 100) : 0;

    // Security Analysis
    const ipCounts = filteredReports.reduce((acc, report) => {
      acc[report.publicIp] = (acc[report.publicIp] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    const suspiciousIPs = Object.entries(ipCounts)
      .filter(([_, count]) => count > 10) // IPs with more than 10 reports
      .map(([ip, count]) => ({
        ip,
        count,
        risk: count > 50 ? 'high' as const : count > 25 ? 'medium' as const : 'low' as const
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    const playerCounts = filteredReports.reduce((acc, report) => {
      if (!acc[report.playerName]) {
        acc[report.playerName] = { count: 0, lastSeen: report.createdAt.toString() };
      }
      acc[report.playerName].count++;
      if (new Date(report.createdAt) > new Date(acc[report.playerName].lastSeen)) {
        acc[report.playerName].lastSeen = report.createdAt.toString();
      }
      return acc;
    }, {} as Record<string, { count: number; lastSeen: string }>);

    const frequentPlayers = Object.entries(playerCounts)
      .map(([player, data]) => ({
        player,
        count: data.count,
        lastSeen: new Date(data.lastSeen).toLocaleDateString()
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    // Anomaly detection
    const anomalies = [];
    
    // Check for unusual spikes
    const avgDailyCount = daily.reduce((sum, day) => sum + day.count, 0) / daily.length;
    const spikeDays = daily.filter(day => day.count > avgDailyCount * 3);
    if (spikeDays.length > 0) {
      anomalies.push({
        type: 'Activity Spike',
        description: `Detected ${spikeDays.length} days with unusually high activity`,
        severity: 'warning' as const
      });
    }

    // Check for repeated executor usage
    const executorCounts = filteredReports.reduce((acc, r) => {
      acc[r.executor] = (acc[r.executor] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);
    
    const dominantExecutor = Object.entries(executorCounts)
      .sort(([,a], [,b]) => b - a)[0];
    
    if (dominantExecutor && dominantExecutor[1] > filteredReports.length * 0.6) {
      anomalies.push({
        type: 'Executor Dominance',
        description: `${dominantExecutor[0]} accounts for ${Math.round((dominantExecutor[1] / filteredReports.length) * 100)}% of reports`,
        severity: 'info' as const
      });
    }

    // Geographic Analysis (mock data based on IP patterns)
    const uniqueIPs = new Set(filteredReports.map(r => r.publicIp)).size;
    const ipRegions = filteredReports.reduce((acc, report) => {
      // Mock region detection based on IP patterns
      const ip = report.publicIp;
      let region = 'Unknown';
      if (ip.startsWith('192.168') || ip.startsWith('10.') || ip.startsWith('172.')) {
        region = 'Local Network';
      } else if (ip.startsWith('203') || ip.startsWith('202')) {
        region = 'Asia Pacific';
      } else if (ip.startsWith('85') || ip.startsWith('213')) {
        region = 'Europe';
      } else if (ip.startsWith('24') || ip.startsWith('96')) {
        region = 'North America';
      } else {
        region = 'Other';
      }
      
      acc[region] = (acc[region] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    const totalRegionReports = Object.values(ipRegions).reduce((sum, count) => sum + count, 0);
    const regions = Object.entries(ipRegions)
      .map(([region, count]) => ({
        region,
        count,
        percentage: Math.round((count / totalRegionReports) * 100)
      }))
      .sort((a, b) => b.count - a.count);

    return {
      trends: { daily, weekly, monthly: [] },
      patterns: { peakHours, peakDays, averageDaily, growth },
      security: { suspiciousIPs, frequentPlayers, anomalies },
      geographic: { regions, uniqueIPs }
    };
  }, [reports, timeRange]);

  useEffect(() => {
    // Load Chart.js dynamically
    if (typeof window !== 'undefined' && !window.Chart) {
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/chart.js';
      script.onload = () => {
        // Charts will be created when this effect runs again
      };
      document.head.appendChild(script);
      return;
    }

    if (!window.Chart) return;

    // Destroy existing charts
    chartInstances.forEach(chart => chart?.destroy());
    setChartInstances([]);

    const newInstances: any[] = [];

    // Trend Chart
    if (trendChartRef.current && analyticsData.trends.daily.length > 0) {
      const trendChart = new window.Chart(trendChartRef.current, {
        type: 'line',
        data: {
          labels: analyticsData.trends.daily.map(d => new Date(d.date).toLocaleDateString()),
          datasets: [{
            label: 'Daily Reports',
            data: analyticsData.trends.daily.map(d => d.count),
            borderColor: '#3B82F6',
            backgroundColor: 'rgba(59, 130, 246, 0.1)',
            tension: 0.4,
            fill: true,
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: { y: { beginAtZero: true } }
        }
      });
      newInstances.push(trendChart);
    }

    // Heatmap Chart (Hour vs Day)
    if (heatmapChartRef.current && reports) {
      const now = new Date();
      const daysAgo = timeRange === "1d" ? 1 : timeRange === "7d" ? 7 : timeRange === "30d" ? 30 : 90;
      const cutoffDate = new Date(now.getTime() - daysAgo * 24 * 60 * 60 * 1000);
      const timeFilteredReports = reports.filter(r => new Date(r.createdAt) >= cutoffDate);
      
      const heatmapData = Array(7).fill(0).map(() => Array(24).fill(0));
      
      timeFilteredReports.forEach((report: Report) => {
        const date = new Date(report.createdAt);
        heatmapData[date.getDay()][date.getHours()]++;
      });

      const maxValue = Math.max(...heatmapData.flat());
      const flatData = [];
      
      for (let day = 0; day < 7; day++) {
        for (let hour = 0; hour < 24; hour++) {
          flatData.push({
            x: hour,
            y: day,
            v: heatmapData[day][hour]
          });
        }
      }

      const heatmapChart = new window.Chart(heatmapChartRef.current, {
        type: 'scatter',
        data: {
          datasets: [{
            label: 'Activity Heatmap',
            data: flatData,
            backgroundColor: (ctx: any) => {
              const value = ctx.raw.v;
              const alpha = maxValue > 0 ? value / maxValue : 0;
              return `rgba(59, 130, 246, ${Math.max(0.1, alpha)})`;
            },
            pointRadius: 8,
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: {
              type: 'linear',
              position: 'bottom',
              min: 0,
              max: 23,
              title: { display: true, text: 'Hour of Day' }
            },
            y: {
              type: 'linear',
              min: 0,
              max: 6,
              title: { display: true, text: 'Day of Week' },
              ticks: {
                callback: function(value: any) {
                  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
                  return days[value];
                }
              }
            }
          }
        }
      });
      newInstances.push(heatmapChart);
    }

    setChartInstances(newInstances);

    return () => {
      newInstances.forEach(chart => chart?.destroy());
    };
  }, [analyticsData, reports]);

  const handleExport = () => {
    const topExecutor = analyticsData.security.frequentPlayers[0]?.player || 'N/A';
    const topExecutorCount = analyticsData.security.frequentPlayers[0]?.count || 0;
    
    const csvContent = [
      ['Metric', 'Value'],
      ['Export Date', new Date().toISOString().split('T')[0]],
      ['Time Range', timeRange],
      ['Total Reports', analyticsData.trends.daily.reduce((sum, d) => sum + d.count, 0).toString()],
      ['Daily Average', analyticsData.patterns.averageDaily.toString()],
      ['Growth Rate', `${analyticsData.patterns.growth}%`],
      ['Peak Hours', analyticsData.patterns.peakHours.join(', ')],
      ['Peak Days', analyticsData.patterns.peakDays.join(', ')],
      ['Top Player', `${topExecutor} (${topExecutorCount} reports)`],
      ['Unique IPs', analyticsData.geographic.uniqueIPs.toString()],
      ['Security Anomalies', analyticsData.security.anomalies.length.toString()],
      [],
      ['Daily Breakdown', ''],
      ['Date', 'Reports'],
      ...analyticsData.trends.daily.map(day => [day.date, day.count.toString()])
    ].map(row => row.join(',')).join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `roblox-analytics-${timeRange}-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="flex justify-between items-center">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-10 w-32" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
        <Skeleton className="h-96" />
      </div>
    );
  }

  return (
    <div className="space-y-6" data-testid="enhanced-analytics">
      {/* Header */}
      <div className="flex justify-between items-center">
        <h2 className="text-2xl font-bold text-foreground">Enhanced Analytics</h2>
        <div className="flex space-x-2">
          <Select value={timeRange} onValueChange={setTimeRange}>
            <SelectTrigger className="w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="1d">Last 24 hours</SelectItem>
              <SelectItem value="7d">Last 7 days</SelectItem>
              <SelectItem value="30d">Last 30 days</SelectItem>
              <SelectItem value="90d">Last 90 days</SelectItem>
            </SelectContent>
          </Select>
          <Button variant="outline" onClick={handleExport} data-testid="button-export">
            <Download className="h-4 w-4 mr-2" />
            Export
          </Button>
        </div>
      </div>

      {/* Key Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Daily Average</p>
                <p className="text-2xl font-bold">{analyticsData.patterns.averageDaily}</p>
              </div>
              <Activity className="h-8 w-8 text-blue-500" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Growth Rate</p>
                <p className="text-2xl font-bold flex items-center">
                  {analyticsData.patterns.growth}%
                  {analyticsData.patterns.growth >= 0 ? (
                    <TrendingUp className="h-4 w-4 text-green-500 ml-1" />
                  ) : (
                    <TrendingDown className="h-4 w-4 text-red-500 ml-1" />
                  )}
                </p>
              </div>
              <div className={`h-8 w-8 rounded-full flex items-center justify-center ${
                analyticsData.patterns.growth >= 0 ? 'bg-green-100' : 'bg-red-100'
              }`}>
                {analyticsData.patterns.growth >= 0 ? (
                  <TrendingUp className="h-4 w-4 text-green-600" />
                ) : (
                  <TrendingDown className="h-4 w-4 text-red-600" />
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Unique IPs</p>
                <p className="text-2xl font-bold">{analyticsData.geographic.uniqueIPs}</p>
              </div>
              <Users className="h-8 w-8 text-purple-500" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Security Alerts</p>
                <p className="text-2xl font-bold">{analyticsData.security.anomalies.length}</p>
              </div>
              <Shield className="h-8 w-8 text-orange-500" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Tabs for different analytics views */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger value="trends" data-testid="tab-trends">Trends</TabsTrigger>
          <TabsTrigger value="patterns" data-testid="tab-patterns">Patterns</TabsTrigger>
          <TabsTrigger value="security" data-testid="tab-security">Security</TabsTrigger>
        </TabsList>

        <TabsContent value="trends" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Activity Trends</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="h-64">
                <canvas ref={trendChartRef}></canvas>
              </div>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card>
              <CardHeader>
                <CardTitle>Peak Hours</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {analyticsData.patterns.peakHours.map((hour, idx) => (
                    <div key={hour} className="flex justify-between items-center">
                      <span>#{idx + 1} Peak Hour</span>
                      <Badge variant="secondary">{hour}:00 - {hour + 1}:00</Badge>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Peak Days</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {analyticsData.patterns.peakDays.map((day, idx) => (
                    <div key={day} className="flex justify-between items-center">
                      <span>#{idx + 1} Peak Day</span>
                      <Badge variant="secondary">{day}</Badge>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="patterns" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Activity Heatmap (Hour vs Day)</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="h-64">
                <canvas ref={heatmapChartRef}></canvas>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Most Active Players</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {analyticsData.security.frequentPlayers.slice(0, 5).map((player, idx) => (
                  <div key={player.player} className="flex justify-between items-center">
                    <span className="truncate">{player.player}</span>
                    <div className="flex items-center space-x-2">
                      <Badge variant="outline">{player.count} reports</Badge>
                      <span className="text-sm text-muted-foreground">{player.lastSeen}</span>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="security" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Security Anomalies</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {analyticsData.security.anomalies.length === 0 ? (
                  <p className="text-muted-foreground">No anomalies detected</p>
                ) : (
                  analyticsData.security.anomalies.map((anomaly, idx) => (
                    <div key={idx} className="flex items-start space-x-3 p-3 rounded-lg border">
                      <div className={`w-2 h-2 rounded-full mt-2 ${
                        anomaly.severity === 'critical' ? 'bg-red-500' :
                        anomaly.severity === 'warning' ? 'bg-yellow-500' : 'bg-blue-500'
                      }`}></div>
                      <div>
                        <p className="font-medium">{anomaly.type}</p>
                        <p className="text-sm text-muted-foreground">{anomaly.description}</p>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Suspicious IP Addresses</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {analyticsData.security.suspiciousIPs.slice(0, 5).map((item, idx) => (
                  <div key={item.ip} className="flex justify-between items-center">
                    <span className="font-mono">{item.ip}</span>
                    <div className="flex items-center space-x-2">
                      <Badge variant="outline">{item.count} reports</Badge>
                      <Badge variant={
                        item.risk === 'high' ? 'destructive' :
                        item.risk === 'medium' ? 'default' : 'secondary'
                      }>
                        {item.risk} risk
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

      </Tabs>
    </div>
  );
}