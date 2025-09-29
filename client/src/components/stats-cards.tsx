import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { FileText, Users, Code, Gamepad2, TrendingUp } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { ReportStats } from "@shared/schema";
import { queryClient } from "@/lib/queryClient";

export function StatsCards() {
  const { data: stats, isLoading } = useQuery<ReportStats>({
    queryKey: ["/api/stats"],
    refetchInterval: 30000, // Refresh every 30 seconds
  });

  // Listen for WebSocket events to trigger real-time updates
  useEffect(() => {
    const handleWebSocketMessage = (event: CustomEvent) => {
      const message = event.detail;
      
      // Invalidate stats cache when new reports come in
      if (message.type === 'NEW_REPORT' || message.type === 'DATA_CLEARED') {
        console.log('WebSocket update received, refreshing stats...');
        queryClient.invalidateQueries({ queryKey: ["/api/stats"] });
      }
    };

    // Add event listener for WebSocket messages
    window.addEventListener('websocket-message', handleWebSocketMessage as EventListener);

    // Cleanup on unmount
    return () => {
      window.removeEventListener('websocket-message', handleWebSocketMessage as EventListener);
    };
  }, []);

  if (isLoading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {Array.from({ length: 4 }).map((_, i) => (
          <Card key={i}>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div className="space-y-2">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-8 w-16" />
                </div>
                <Skeleton className="h-12 w-12 rounded-full" />
              </div>
              <Skeleton className="h-3 w-32 mt-2" />
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
      <Card data-testid="stat-card-total-reports">
        <CardContent className="p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-muted-foreground">Total Reports</p>
              <p className="text-2xl font-bold text-foreground" data-testid="total-reports">
                {stats?.totalReports.toLocaleString() || 0}
              </p>
            </div>
            <div className="w-12 h-12 bg-primary/10 rounded-full flex items-center justify-center">
              <FileText className="h-6 w-6 text-primary" />
            </div>
          </div>
          <p className="text-xs text-green-600 mt-2 flex items-center">
            <TrendingUp className="h-3 w-3 mr-1" />
            Live monitoring active
          </p>
        </CardContent>
      </Card>

      <Card data-testid="stat-card-unique-players">
        <CardContent className="p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-muted-foreground">Unique Players</p>
              <p className="text-2xl font-bold text-foreground" data-testid="unique-players">
                {stats?.uniquePlayers.toLocaleString() || 0}
              </p>
            </div>
            <div className="w-12 h-12 bg-blue-500/10 rounded-full flex items-center justify-center">
              <Users className="h-6 w-6 text-blue-500" />
            </div>
          </div>
          <p className="text-xs text-green-600 mt-2 flex items-center">
            <TrendingUp className="h-3 w-3 mr-1" />
            Active user base
          </p>
        </CardContent>
      </Card>

      <Card data-testid="stat-card-top-executor">
        <CardContent className="p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-muted-foreground">Top Executor</p>
              <p className="text-2xl font-bold text-foreground truncate" data-testid="top-executor">
                {stats?.topExecutor || "None"}
              </p>
            </div>
            <div className="w-12 h-12 bg-purple-500/10 rounded-full flex items-center justify-center">
              <Code className="h-6 w-6 text-purple-500" />
            </div>
          </div>
          <p className="text-xs text-muted-foreground mt-2">
            Most common executor
          </p>
        </CardContent>
      </Card>

      <Card data-testid="stat-card-recent-place">
        <CardContent className="p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-muted-foreground">Recent Place</p>
              <p className="text-lg font-bold text-foreground truncate" data-testid="recent-place" title={stats?.recentPlace}>
                {stats?.recentPlace || "None"}
              </p>
            </div>
            <div className="w-12 h-12 bg-green-500/10 rounded-full flex items-center justify-center">
              <Gamepad2 className="h-6 w-6 text-green-500" />
            </div>
          </div>
          <p className="text-xs text-muted-foreground mt-2">
            Latest reported game
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
