import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Search, ArrowUpDown, ChevronLeft, ChevronRight, User, ExternalLink, MapPin, Download } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Report } from "@shared/schema";
import { formatDateTimeTZ, dateKeyTZ, matchesDateKeyTZ } from "@/lib/time";
import { exportToCSV } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";

type SortField = keyof Report;
type SortDirection = "asc" | "desc";

export function ReportsTable() {
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [executorFilter, setExecutorFilter] = useState("__all__");
  const [placeFilter, setPlaceFilter] = useState("__all__");
  const [dateFilter, setDateFilter] = useState("");
  const [sortField, setSortField] = useState<SortField>("time");
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc");
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  const { data: reports, isLoading } = useQuery<Report[]>({
    queryKey: ["/api/reports"],
    refetchInterval: 5000, // Refresh every 5 seconds
  });

  const filteredAndSortedReports = useMemo(() => {
    if (!reports) return [];

    let filtered = reports.filter(report => {
      const searchMatch = search === "" || 
        report.playerName.toLowerCase().includes(search.toLowerCase()) ||
        report.publicIp.includes(search);
      
      const executorMatch = executorFilter === "__all__" || report.executor === executorFilter;
      const placeMatch = placeFilter === "__all__" || report.placeName === placeFilter;
      
      let dateMatch = true;
      if (dateFilter) {
        // Convert filter date to UK timezone key format (YYYY-MM-DD)
        const filterDateKey = dateFilter; // Already in YYYY-MM-DD format from input
        dateMatch = matchesDateKeyTZ(report.time, filterDateKey);
      }

      return searchMatch && executorMatch && placeMatch && dateMatch;
    });

    // Deduplicate by userId - keep the most recent report for each user
    const userReportsMap = new Map<string, Report>();
    filtered.forEach(report => {
      const existing = userReportsMap.get(report.userId);
      if (!existing || new Date(report.time).getTime() > new Date(existing.time).getTime()) {
        userReportsMap.set(report.userId, report);
      }
    });
    
    const deduplicatedReports = Array.from(userReportsMap.values());

    // Sort deduplicated reports
    deduplicatedReports.sort((a, b) => {
      let aVal: any = a[sortField];
      let bVal: any = b[sortField];

      // Handle date fields properly (they might be strings after fetch)
      if (sortField === "time" || sortField === "createdAt") {
        aVal = new Date(aVal).getTime();
        bVal = new Date(bVal).getTime();
      } else if (aVal instanceof Date) {
        aVal = aVal.getTime();
      } else if (bVal instanceof Date) {
        bVal = bVal.getTime();
      }

      if (typeof aVal === "string") aVal = aVal.toLowerCase();
      if (typeof bVal === "string") bVal = bVal.toLowerCase();

      if (sortDirection === "asc") {
        return aVal < bVal ? -1 : aVal > bVal ? 1 : 0;
      } else {
        return aVal > bVal ? -1 : aVal < bVal ? 1 : 0;
      }
    });

    return deduplicatedReports;
  }, [reports, search, executorFilter, placeFilter, dateFilter, sortField, sortDirection]);

  const paginatedReports = useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    return filteredAndSortedReports.slice(startIndex, startIndex + itemsPerPage);
  }, [filteredAndSortedReports, currentPage]);

  const totalPages = Math.ceil(filteredAndSortedReports.length / itemsPerPage);

  const uniqueExecutors = useMemo(() => {
    if (!reports) return [];
    return Array.from(new Set(reports.map(r => r.executor))).sort();
  }, [reports]);

  const uniquePlaces = useMemo(() => {
    if (!reports) return [];
    return Array.from(new Set(reports.map(r => r.placeName))).sort();
  }, [reports]);

  const handleSort = (field: SortField) => {
    if (field === sortField) {
      setSortDirection(prev => prev === "asc" ? "desc" : "asc");
    } else {
      setSortField(field);
      setSortDirection("desc");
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

  const generateServerURL = (placeId: string, jobId: string) => {
    return `https://www.roblox.com/games/${placeId}?gameInstanceId=${jobId}`;
  };

  const openIPLocationMap = async (ipAddress: string) => {
    if (ipAddress === "Unknown" || !ipAddress) {
      toast({
        title: "Location Not Available",
        description: "Cannot show location for unknown IP address",
        variant: "destructive"
      });
      return;
    }
    
    try {
      // Use a free IP geolocation service
      const response = await fetch(`https://ipapi.co/${ipAddress}/json/`);
      const data = await response.json();
      
      if (data.latitude && data.longitude) {
        // Open Google Maps with the coordinates
        const mapsUrl = `https://www.google.com/maps?q=${data.latitude},${data.longitude}&z=10`;
        window.open(mapsUrl, '_blank');
      } else {
        // Fallback: search for the IP location on Google Maps
        const fallbackUrl = `https://www.google.com/maps/search/${encodeURIComponent(ipAddress + ' location')}`;
        window.open(fallbackUrl, '_blank');
      }
    } catch (error) {
      console.error('Error getting IP location:', error);
      // Fallback: search for the IP location on Google Maps
      const fallbackUrl = `https://www.google.com/maps/search/${encodeURIComponent(ipAddress + ' location')}`;
      window.open(fallbackUrl, '_blank');
    }
  };

  const handleExportReports = () => {
    // Format data for export with user-friendly column names
    const exportData = filteredAndSortedReports.map(report => ({
      "Player Name": report.playerName,
      "User ID": report.userId,
      "Place Name": report.placeName,
      "Place ID": report.placeId,
      "Job ID": report.jobId,
      "IP Address": report.publicIp,
      "Executor": report.executor,
      "Execution Count": report.executionCount,
      "Report Time": formatDateTimeTZ(report.time),
      "Created At": formatDateTimeTZ(report.createdAt)
    }));

    // Create filename with current date and applied filters
    const filterInfo = [];
    if (search) filterInfo.push(`search_${search.slice(0, 20)}`); // Limit length
    if (executorFilter !== "__all__") filterInfo.push(`executor_${executorFilter}`);
    if (placeFilter !== "__all__") filterInfo.push(`place_${placeFilter.slice(0, 20)}`); // Limit length
    if (dateFilter) filterInfo.push(`date_${dateFilter}`);
    
    const filterSuffix = filterInfo.length > 0 ? `_${filterInfo.join('_')}` : '';
    const filename = `roblox_reports_${new Date().toISOString().split('T')[0]}${filterSuffix}.csv`;
    
    exportToCSV(
      exportData, 
      filename,
      (error) => toast({ 
        title: "Export Failed", 
        description: error, 
        variant: "destructive" 
      }),
      (success) => toast({ 
        title: "Export Successful", 
        description: success 
      })
    );
  };

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Filters & Search</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-10" />
              ))}
            </div>
          </CardContent>
        </Card>
        
        <Card>
          <CardHeader>
            <CardTitle>Reports</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-16" />
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Filters */}
      <Card>
        <CardHeader>
          <CardTitle>Filters & Search</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="relative">
              <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search player name or IP..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-10"
                data-testid="input-search"
              />
            </div>

            <Select value={executorFilter} onValueChange={setExecutorFilter}>
              <SelectTrigger data-testid="select-executor">
                <SelectValue placeholder="All Executors" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">All Executors</SelectItem>
                {uniqueExecutors.map(executor => (
                  <SelectItem key={executor} value={executor}>{executor}</SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={placeFilter} onValueChange={setPlaceFilter}>
              <SelectTrigger data-testid="select-place">
                <SelectValue placeholder="All Places" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">All Places</SelectItem>
                {uniquePlaces.map(place => (
                  <SelectItem key={place} value={place}>{place}</SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              data-testid="input-date"
            />
          </div>
        </CardContent>
      </Card>

      {/* Reports Table */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle>Unique Users ({filteredAndSortedReports.length})</CardTitle>
            <div className="flex items-center space-x-4">
              <Button
                variant="outline"
                size="sm"
                onClick={handleExportReports}
                disabled={!filteredAndSortedReports.length}
                data-testid="button-export-reports"
              >
                <Download className="h-4 w-4 mr-2" />
                Export CSV
              </Button>
              <div className="flex items-center space-x-2 text-sm text-muted-foreground">
                <span>Auto-refresh:</span>
                <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></div>
                <span>ON</span>
              </div>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead 
                    className="cursor-pointer hover:text-foreground transition-colors"
                    onClick={() => handleSort("playerName")}
                    data-testid="header-player-name"
                  >
                    Player Name <ArrowUpDown className="ml-1 h-4 w-4 inline" />
                  </TableHead>
                  <TableHead 
                    className="cursor-pointer hover:text-foreground transition-colors"
                    onClick={() => handleSort("userId")}
                    data-testid="header-user-id"
                  >
                    User ID <ArrowUpDown className="ml-1 h-4 w-4 inline" />
                  </TableHead>
                  <TableHead 
                    className="cursor-pointer hover:text-foreground transition-colors"
                    onClick={() => handleSort("placeName")}
                    data-testid="header-place"
                  >
                    Place <ArrowUpDown className="ml-1 h-4 w-4 inline" />
                  </TableHead>
                  <TableHead>Place ID</TableHead>
                  <TableHead>Job ID</TableHead>
                  <TableHead>Server Link</TableHead>
                  <TableHead>IP Address</TableHead>
                  <TableHead 
                    className="cursor-pointer hover:text-foreground transition-colors"
                    onClick={() => handleSort("executor")}
                    data-testid="header-executor"
                  >
                    Executor <ArrowUpDown className="ml-1 h-4 w-4 inline" />
                  </TableHead>
                  <TableHead 
                    className="cursor-pointer hover:text-foreground transition-colors"
                    onClick={() => handleSort("time")}
                    data-testid="header-time"
                  >
                    Time <ArrowUpDown className="ml-1 h-4 w-4 inline" />
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedReports.map((report) => (
                  <TableRow 
                    key={report.id} 
                    className="hover:bg-accent/50 transition-colors"
                    data-testid={`report-row-${report.id}`}
                  >
                    <TableCell>
                      <div className="flex items-center space-x-3">
                        <div className="w-8 h-8 bg-primary/10 rounded-full flex items-center justify-center">
                          <User className="h-4 w-4 text-primary" />
                        </div>
                        <div className="flex items-center space-x-2">
                          <Link 
                            href={`/user/${report.userId}`}
                            className="font-medium text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300 transition-colors cursor-pointer"
                            data-testid="player-name"
                          >
                            {report.playerName}
                          </Link>
                          {report.executionCount > 1 && (
                            <Badge 
                              variant="outline" 
                              className="text-xs px-1.5 py-0.5 bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-100"
                              data-testid={`execution-count-${report.id}`}
                            >
                              x{report.executionCount}
                            </Badge>
                          )}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground font-mono text-sm" data-testid="user-id">
                      {report.userId}
                    </TableCell>
                    <TableCell>
                      <div>
                        <span className="text-foreground" data-testid="place-name">{report.placeName}</span>
                        <br />
                        <span className="text-xs text-muted-foreground">Roblox Game</span>
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground font-mono text-sm" data-testid="place-id">
                      {report.placeId}
                    </TableCell>
                    <TableCell className="text-muted-foreground font-mono text-xs" data-testid="job-id">
                      {report.jobId}
                    </TableCell>
                    <TableCell>
                      <a 
                        href={generateServerURL(report.placeId, report.jobId)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center space-x-1 text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300 transition-colors"
                        data-testid="server-link"
                      >
                        <ExternalLink className="h-4 w-4" />
                        <span>Join Server</span>
                      </a>
                    </TableCell>
                    <TableCell className="text-muted-foreground font-mono text-sm" data-testid="public-ip">
                      <div className="flex items-center space-x-2">
                        <span>{report.publicIp}</span>
                        {report.publicIp !== "Unknown" && (
                          <button
                            onClick={() => openIPLocationMap(report.publicIp)}
                            className="inline-flex items-center justify-center w-6 h-6 text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded transition-colors"
                            title="Show location on map"
                            data-testid="button-map"
                          >
                            <MapPin className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge 
                        variant="secondary" 
                        className={getExecutorColor(report.executor)}
                        data-testid="executor"
                      >
                        {report.executor}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground text-sm" data-testid="time">
                      {formatDateTimeTZ(report.time)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between mt-4 pt-4 border-t border-border">
            <div className="text-sm text-muted-foreground">
              Showing{" "}
              <span className="font-medium text-foreground">
                {Math.min((currentPage - 1) * itemsPerPage + 1, filteredAndSortedReports.length)}
              </span>
              {" "}-{" "}
              <span className="font-medium text-foreground">
                {Math.min(currentPage * itemsPerPage, filteredAndSortedReports.length)}
              </span>
              {" "}of{" "}
              <span className="font-medium text-foreground">
                {filteredAndSortedReports.length}
              </span>
              {" "}reports
            </div>
            <div className="flex items-center space-x-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                disabled={currentPage === 1}
                data-testid="button-previous-page"
              >
                <ChevronLeft className="h-4 w-4 mr-1" />
                Previous
              </Button>
              
              <span className="text-sm text-muted-foreground">
                Page {currentPage} of {totalPages}
              </span>
              
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
                disabled={currentPage === totalPages}
                data-testid="button-next-page"
              >
                Next
                <ChevronRight className="h-4 w-4 ml-1" />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
