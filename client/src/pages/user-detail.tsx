import { useMemo, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useParams, Link } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ArrowLeft, ExternalLink, MapPin, User, Calendar, Clock, Gamepad2 } from "lucide-react";
import { Report } from "@shared/schema";
import { formatDateTimeTZ } from "@/lib/time";
import { queryClient } from "@/lib/queryClient";

export default function UserDetailPage() {
  const params = useParams();
  const userId = params.userId;

  const { data: allReports, isLoading, error } = useQuery<Report[]>({
    queryKey: ["/api/reports"],
    refetchInterval: 5000,
  });

  // Listen for WebSocket events to trigger real-time updates
  useEffect(() => {
    const handleWebSocketMessage = (event: CustomEvent) => {
      const message = event.detail;
      
      // Invalidate reports cache when new reports come in
      if (message.type === 'NEW_REPORT' || message.type === 'DATA_CLEARED') {
        console.log('WebSocket update received, refreshing user detail...');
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

  const userReports = useMemo(() => {
    if (!allReports || !userId) {
      return [];
    }
    
    // Normalize userId parameter for robust comparison
    const normalizedUserId = String(userId).trim();
    const filtered = allReports.filter(report => {
      const reportUserId = String(report.userId).trim();
      // Try multiple matching strategies
      return reportUserId === normalizedUserId || 
             reportUserId === userId ||  // Direct comparison without normalization
             String(report.userId) === String(userId); // Type coercion comparison
    });
    
    return filtered.sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime());
  }, [allReports, userId]);

  const userInfo = useMemo(() => {
    if (userReports.length === 0) return null;
    const latestReport = userReports[0];
    const uniquePlaces = new Set(userReports.map(r => r.placeName));
    const uniqueExecutors = new Set(userReports.map(r => r.executor));
    const totalExecutions = userReports.reduce((sum, r) => sum + r.executionCount, 0);
    
    return {
      playerName: latestReport.playerName,
      userId: latestReport.userId,
      publicIp: latestReport.publicIp,
      totalReports: userReports.length,
      totalExecutions,
      uniquePlaces: uniquePlaces.size,
      uniqueExecutors: Array.from(uniqueExecutors),
      firstSeen: userReports[userReports.length - 1]?.time,
      lastSeen: latestReport.time,
    };
  }, [userReports]);

  const generateServerURL = (placeId: string, jobId: string, placeName: string) => {
    const urlSafePlaceName = placeName.replace(/[^a-zA-Z0-9]+/g, '-');
    return `https://www.roblox.com/games/${placeId}/${urlSafePlaceName}?serverJobId=${jobId}`;
  };

  const openIPLocationMap = async (ipAddress: string) => {
    if (ipAddress === "Unknown" || !ipAddress) {
      alert("Cannot show location for unknown IP address");
      return;
    }
    
    try {
      const response = await fetch(`https://ipapi.co/${ipAddress}/json/`);
      const data = await response.json();
      
      if (data.latitude && data.longitude) {
        const mapsUrl = `https://www.google.com/maps?q=${data.latitude},${data.longitude}&z=10`;
        window.open(mapsUrl, '_blank');
      } else {
        const fallbackUrl = `https://www.google.com/maps/search/${encodeURIComponent(ipAddress + ' location')}`;
        window.open(fallbackUrl, '_blank');
      }
    } catch (error) {
      console.error('Error getting IP location:', error);
      const fallbackUrl = `https://www.google.com/maps/search/${encodeURIComponent(ipAddress + ' location')}`;
      window.open(fallbackUrl, '_blank');
    }
  };

  const getExecutorColor = (executor: string) => {
    const colors: Record<string, string> = {
      "Synapse X": "bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-100",
      "KRNL": "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-100",
      "Script-Ware": "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-100",
      "Oxygen U": "bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-100",
    };
    return colors[executor] || "bg-gray-100 text-gray-800 dark:bg-gray-900 dark:text-gray-100";
  };

  if (isLoading) {
    return (
      <div className="container mx-auto p-6 space-y-6">
        <div className="animate-pulse">
          <div className="h-8 bg-gray-200 dark:bg-gray-700 rounded w-1/4 mb-4"></div>
          <div className="h-32 bg-gray-200 dark:bg-gray-700 rounded mb-6"></div>
          <div className="h-64 bg-gray-200 dark:bg-gray-700 rounded"></div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="container mx-auto p-6">
        <Button variant="outline" className="mb-6" asChild data-testid="button-back">
          <Link href="/">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to Dashboard
          </Link>
        </Button>
        <Card>
          <CardContent className="flex items-center justify-center py-16">
            <div className="text-center">
              <User className="mx-auto h-12 w-12 text-red-500 mb-4" />
              <h3 className="text-lg font-semibold">Authentication Error</h3>
              <p className="text-muted-foreground mb-4">Unable to load user reports. Please log in again.</p>
              <Button asChild>
                <Link href="/auth">Go to Login</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!userInfo) {
    return (
      <div className="container mx-auto p-6">
        <Button variant="outline" className="mb-6" asChild data-testid="button-back">
          <Link href="/">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to Dashboard
          </Link>
        </Button>
        <Card>
          <CardContent className="flex items-center justify-center py-16">
            <div className="text-center">
              <User className="mx-auto h-12 w-12 text-muted-foreground mb-4" />
              <h3 className="text-lg font-semibold">User Not Found</h3>
              <p className="text-muted-foreground">No reports found for this user ID.</p>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="container mx-auto p-6 space-y-6">
      {/* Header */}
      <Button variant="outline" asChild data-testid="button-back">
        <Link href="/">
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back to Dashboard
        </Link>
      </Button>

      {/* User Info Card */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between">
            <div className="flex items-center space-x-3">
              <div className="w-12 h-12 bg-primary/10 rounded-full flex items-center justify-center">
                <User className="h-6 w-6 text-primary" />
              </div>
              <div>
                <h1 className="text-2xl font-bold">{userInfo.playerName}</h1>
                <p className="text-muted-foreground font-mono">{userInfo.userId}</p>
              </div>
            </div>
            <Button
              asChild
              variant="default"
              size="default"
              data-testid="button-roblox-profile"
            >
              <a
                href={`https://www.roblox.com/users/${userInfo.userId}/profile`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center space-x-2"
              >
                <ExternalLink className="h-4 w-4" />
                <span>View Roblox Profile</span>
              </a>
            </Button>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="text-center p-4 bg-accent/20 rounded-lg">
              <div className="text-2xl font-bold text-primary">{userInfo.totalReports}</div>
              <div className="text-sm text-muted-foreground">Total Reports</div>
            </div>
            <div className="text-center p-4 bg-accent/20 rounded-lg">
              <div className="text-2xl font-bold text-primary">{userInfo.totalExecutions}</div>
              <div className="text-sm text-muted-foreground">Total Executions</div>
            </div>
            <div className="text-center p-4 bg-accent/20 rounded-lg">
              <div className="text-2xl font-bold text-primary">{userInfo.uniquePlaces}</div>
              <div className="text-sm text-muted-foreground">Games Played</div>
            </div>
            <div className="text-center p-4 bg-accent/20 rounded-lg">
              <div className="text-2xl font-bold text-primary">{userInfo.uniqueExecutors.length}</div>
              <div className="text-sm text-muted-foreground">Executors Used</div>
            </div>
          </div>
          
          <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
            <div className="flex items-center space-x-2">
              <Calendar className="h-4 w-4 text-muted-foreground" />
              <span className="text-muted-foreground">First Seen:</span>
              <span>{formatDateTimeTZ(userInfo.firstSeen)}</span>
            </div>
            <div className="flex items-center space-x-2">
              <Clock className="h-4 w-4 text-muted-foreground" />
              <span className="text-muted-foreground">Last Seen:</span>
              <span>{formatDateTimeTZ(userInfo.lastSeen)}</span>
            </div>
            <div className="flex items-center space-x-2">
              <MapPin className="h-4 w-4 text-muted-foreground" />
              <span className="text-muted-foreground">Public IP:</span>
              <span className="font-mono">{userInfo.publicIp}</span>
              {userInfo.publicIp !== "Unknown" && (
                <button
                  onClick={() => openIPLocationMap(userInfo.publicIp)}
                  className="inline-flex items-center justify-center w-5 h-5 text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded transition-colors"
                  title="Show location on map"
                  data-testid="button-map"
                >
                  <MapPin className="h-3 w-3" />
                </button>
              )}
            </div>
            <div className="flex items-center space-x-2">
              <MapPin className="h-4 w-4 text-muted-foreground" />
              <span className="text-muted-foreground">Private IP:</span>
              <span className="font-mono">{userReports[0]?.privateIp || "N/A"}</span>
            </div>
          </div>

          <div className="mt-4">
            <div className="text-sm text-muted-foreground mb-2">Executors Used:</div>
            <div className="flex flex-wrap gap-2">
              {userInfo.uniqueExecutors.map(executor => (
                <Badge key={executor} variant="secondary" className={getExecutorColor(executor)}>
                  {executor}
                </Badge>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Reports History */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center space-x-2">
            <Gamepad2 className="h-5 w-5" />
            <span>Activity History ({userReports.length} reports)</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Game</TableHead>
                  <TableHead>Place ID</TableHead>
                  <TableHead>Job ID</TableHead>
                  <TableHead>Server Link</TableHead>
                  <TableHead>Executor</TableHead>
                  <TableHead>Executions</TableHead>
                  <TableHead>Time</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {userReports.map((report) => (
                  <TableRow key={report.id} data-testid={`report-row-${report.id}`}>
                    <TableCell>
                      <div>
                        <span className="font-medium">{report.placeName}</span>
                        <br />
                        <span className="text-xs text-muted-foreground">Roblox Game</span>
                      </div>
                    </TableCell>
                    <TableCell className="font-mono text-sm">{report.placeId}</TableCell>
                    <TableCell className="font-mono text-xs">{report.jobId}</TableCell>
                    <TableCell>
                      <a 
                        href={generateServerURL(report.placeId, report.jobId, report.placeName)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center space-x-1 text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300 transition-colors"
                        data-testid="server-link"
                      >
                        <ExternalLink className="h-4 w-4" />
                        <span>Join Server</span>
                      </a>
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary" className={getExecutorColor(report.executor)}>
                        {report.executor}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge 
                        variant="outline"
                        className={report.executionCount > 1 ? "bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-100" : ""}
                      >
                        x{report.executionCount}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-sm">
                      {new Date(report.time).toLocaleString()}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}