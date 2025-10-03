import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Report } from "@shared/schema";
import { useMemo, useRef, useEffect } from "react";
import { dateHourKeyTZ, getLast24HourKeysTZ } from "@/lib/time";
import { queryClient } from "@/lib/queryClient";

declare global {
  interface Window {
    Chart: any;
  }
}

export function Charts() {
  const { data: reports, isLoading } = useQuery<Report[]>({
    queryKey: ["/api/reports"],
    refetchInterval: 30000,
  });

  // Listen for WebSocket events to trigger real-time updates
  useEffect(() => {
    const handleWebSocketMessage = (event: CustomEvent) => {
      const message = event.detail;
      
      // Invalidate reports cache when new reports come in
      if (message.type === 'NEW_REPORT' || message.type === 'DATA_CLEARED') {
        console.log('WebSocket update received, refreshing charts...');
        queryClient.invalidateQueries({ queryKey: ["/api/reports"] });
      }
    };

    // Add event listener for WebSocket messages
    window.addEventListener('websocket-message', handleWebSocketMessage as EventListener);

    // Cleanup on unmount
    return () => {
      window.removeEventListener('websocket-message', handleWebSocketMessage as EventListener);
    };
  }, []);

  const executorChartRef = useRef<HTMLCanvasElement>(null);
  const hourlyChartRef = useRef<HTMLCanvasElement>(null);
  const dailyChartRef = useRef<HTMLCanvasElement>(null);
  const executorChartInstance = useRef<any>(null);
  const hourlyChartInstance = useRef<any>(null);
  const dailyChartInstance = useRef<any>(null);

  const executorData = useMemo(() => {
    if (!reports) return { labels: [], data: [], colors: [] };

    const executorCounts = reports.reduce((acc, report) => {
      acc[report.executor] = (acc[report.executor] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    const sorted = Object.entries(executorCounts)
      .sort(([,a], [,b]) => b - a)
      .slice(0, 8); // Top 8 executors

    const colors = [
      '#8B5CF6', '#10B981', '#3B82F6', '#F59E0B',
      '#EF4444', '#6366F1', '#EC4899', '#14B8A6'
    ];

    return {
      labels: sorted.map(([name]) => name),
      data: sorted.map(([,count]) => count),
      colors: colors.slice(0, sorted.length),
    };
  }, [reports]);

  const hourlyData = useMemo(() => {
    if (!reports) return { labels: [], data: [] };

    // Get last 24 UK hour keys (DST-safe)
    const hourKeys = getLast24HourKeysTZ();
    
    // Count reports by hour key
    const hourlyCounts = hourKeys.map(hourKey => {
      return reports.filter(report => {
        return dateHourKeyTZ(report.time) === hourKey;
      }).length;
    });
    
    // Generate labels from hour keys
    const labels = hourKeys.map(hourKey => {
      const [datePart, hourPart] = hourKey.split(' ');
      const hour = parseInt(hourPart, 10);
      return new Intl.DateTimeFormat('en-US', {
        hour: 'numeric',
        hour12: true
      }).format(new Date(2000, 0, 1, hour)); // Use sample date for formatting
    });

    return {
      labels,
      data: hourlyCounts,
    };
  }, [reports]);

  const dailyData = useMemo(() => {
    if (!reports) return { labels: [], data: [] };

    // Get last 7 days
    const days: string[] = [];
    const today = new Date();
    for (let i = 6; i >= 0; i--) {
      const date = new Date(today);
      date.setDate(date.getDate() - i);
      days.push(date.toISOString().split('T')[0]);
    }

    // Count reports by day
    const dailyCounts = days.map(day => {
      return reports.filter(report => {
        const reportDate = new Date(report.time).toISOString().split('T')[0];
        return reportDate === day;
      }).length;
    });

    // Generate labels
    const labels = days.map(day => {
      const date = new Date(day);
      return new Intl.DateTimeFormat('en-US', {
        month: 'short',
        day: 'numeric'
      }).format(date);
    });

    return {
      labels,
      data: dailyCounts,
    };
  }, [reports]);

  // Load Chart.js dynamically - separate effect
  useEffect(() => {
    if (typeof window !== 'undefined' && !window.Chart) {
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/chart.js';
      document.head.appendChild(script);
    }
  }, []);

  useEffect(() => {
    if (!window.Chart || !executorChartRef.current || !hourlyChartRef.current || !dailyChartRef.current) return;

    // Destroy existing charts
    if (executorChartInstance.current) {
      executorChartInstance.current.destroy();
    }
    if (hourlyChartInstance.current) {
      hourlyChartInstance.current.destroy();
    }
    if (dailyChartInstance.current) {
      dailyChartInstance.current.destroy();
    }

    // Create executor pie chart
    if (executorData.labels.length > 0) {
      executorChartInstance.current = new window.Chart(executorChartRef.current, {
        type: 'doughnut',
        data: {
          labels: executorData.labels,
          datasets: [{
            data: executorData.data,
            backgroundColor: executorData.colors,
            borderWidth: 0,
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              display: false,
            },
          },
        }
      });
    }

    // Create hourly line chart
    if (hourlyData.labels.length > 0) {
      hourlyChartInstance.current = new window.Chart(hourlyChartRef.current, {
        type: 'line',
        data: {
          labels: hourlyData.labels,
          datasets: [{
            label: 'Reports',
            data: hourlyData.data,
            borderColor: '#3B82F6',
            backgroundColor: 'rgba(59, 130, 246, 0.1)',
            tension: 0.4,
            fill: true,
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              display: false,
            },
          },
          scales: {
            y: {
              beginAtZero: true,
              ticks: {
                stepSize: 1,
              },
            },
          },
        }
      });
    }

    // Create daily bar chart
    if (dailyData.labels.length > 0) {
      dailyChartInstance.current = new window.Chart(dailyChartRef.current, {
        type: 'bar',
        data: {
          labels: dailyData.labels,
          datasets: [{
            label: 'Reports',
            data: dailyData.data,
            backgroundColor: '#10B981',
            borderRadius: 4,
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              display: false,
            },
          },
          scales: {
            y: {
              beginAtZero: true,
              ticks: {
                stepSize: 1,
              },
            },
          },
        }
      });
    }

    return () => {
      if (executorChartInstance.current) {
        executorChartInstance.current.destroy();
      }
      if (hourlyChartInstance.current) {
        hourlyChartInstance.current.destroy();
      }
      if (dailyChartInstance.current) {
        dailyChartInstance.current.destroy();
      }
    };
  }, [executorData, hourlyData, dailyData]);

  if (isLoading) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Executor Distribution</CardTitle>
          </CardHeader>
          <CardContent>
            <Skeleton className="h-64 w-full" />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Reports per Hour (Last 24h)</CardTitle>
          </CardHeader>
          <CardContent>
            <Skeleton className="h-64 w-full" />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Reports per Day (Last 7 Days)</CardTitle>
          </CardHeader>
          <CardContent>
            <Skeleton className="h-64 w-full" />
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* Executor Chart */}
      <Card data-testid="executor-chart">
        <CardHeader>
          <CardTitle>Executor Distribution</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="relative h-64 mb-4">
            <canvas ref={executorChartRef}></canvas>
          </div>
          <div className="grid grid-cols-2 gap-4">
            {executorData.labels.slice(0, 4).map((label, index) => {
              const percentage = Math.round((executorData.data[index] / executorData.data.reduce((a, b) => a + b, 0)) * 100);
              return (
                <div key={label} className="flex items-center space-x-2" data-testid={`executor-legend-${index}`}>
                  <div 
                    className="w-3 h-3 rounded-full" 
                    style={{ backgroundColor: executorData.colors[index] }}
                  ></div>
                  <span className="text-sm text-muted-foreground">
                    {label} ({percentage}%)
                  </span>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Hourly Chart */}
      <Card data-testid="hourly-chart">
        <CardHeader>
          <CardTitle>Reports per Hour (Last 24h)</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="relative h-64 mb-4">
            <canvas ref={hourlyChartRef}></canvas>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">
              Peak: {Math.max(...hourlyData.data)} reports
            </span>
            <span className="text-muted-foreground">
              Average: {Math.round(hourlyData.data.reduce((a, b) => a + b, 0) / 24)} reports/hour
            </span>
          </div>
        </CardContent>
      </Card>

      {/* Daily Chart */}
      <Card data-testid="daily-chart">
        <CardHeader>
          <CardTitle>Reports per Day (Last 7 Days)</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="relative h-64 mb-4">
            <canvas ref={dailyChartRef}></canvas>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">
              Total: {dailyData.data.reduce((a, b) => a + b, 0)} reports
            </span>
            <span className="text-muted-foreground">
              Average: {Math.round(dailyData.data.reduce((a, b) => a + b, 0) / 7)} reports/day
            </span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
