import { useState, useMemo, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Link } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Search, ArrowUpDown, ChevronLeft, ChevronRight, User, ExternalLink, MapPin, Download, Save, Bookmark, Trash2, Edit, Mic } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Report, SavedFilter, FilterCriteria } from "@shared/schema";
import { formatDateTimeTZ, dateKeyTZ, matchesDateKeyTZ } from "@/lib/time";
import { exportToCSV } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";

type SortField = 'time' | 'executionCount' | 'playerName' | 'executor' | 'riskScore';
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

  // Saved filter state
  const [selectedSavedFilter, setSelectedSavedFilter] = useState("__none__");
  const [saveFilterDialog, setSaveFilterDialog] = useState(false);
  const [saveFilterName, setSaveFilterName] = useState("");
  const [saveFilterDescription, setSaveFilterDescription] = useState("");

  // Send Announcement dialog state
  const [announcementDialog, setAnnouncementDialog] = useState(false);
  const [selectedUser, setSelectedUser] = useState<{userId: string; playerName: string} | null>(null);
  const [announcementTitle, setAnnouncementTitle] = useState("");
  const [announcementMessage, setAnnouncementMessage] = useState("");

  const { data: reports, isLoading } = useQuery<Report[]>({
    queryKey: ["/api/reports"],
    refetchInterval: 5000, // Refresh every 5 seconds
  });

  // Listen for WebSocket events to trigger real-time updates
  useEffect(() => {
    const handleWebSocketMessage = (event: CustomEvent) => {
      const message = event.detail;
      
      // Invalidate reports cache when new reports come in
      if (message.type === 'NEW_REPORT' || message.type === 'DATA_CLEARED') {
        console.log('WebSocket update received, refreshing reports table...');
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

  // Saved filters query
  const { data: savedFilters, isLoading: savedFiltersLoading } = useQuery<SavedFilter[]>({
    queryKey: ["/api/saved-filters"],
  });

  // Create saved filter mutation
  const createSavedFilterMutation = useMutation({
    mutationFn: async (data: { name: string; description?: string; filters: FilterCriteria }) => {
      return apiRequest("POST", "/api/saved-filters", data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/saved-filters"] });
      toast({
        title: "Filter Saved",
        description: "Your filter preset has been saved successfully.",
      });
      setSaveFilterDialog(false);
      setSaveFilterName("");
      setSaveFilterDescription("");
    },
    onError: (error) => {
      toast({
        title: "Save Failed", 
        description: "Failed to save filter preset. Please try again.",
        variant: "destructive",
      });
    },
  });

  // Delete saved filter mutation  
  const deleteSavedFilterMutation = useMutation({
    mutationFn: async (id: string) => {
      return apiRequest("DELETE", `/api/saved-filters/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/saved-filters"] });
      toast({
        title: "Filter Deleted",
        description: "Filter preset has been deleted successfully.",
      });
      setSelectedSavedFilter("__none__");
    },
    onError: (error) => {
      toast({
        title: "Delete Failed",
        description: "Failed to delete filter preset. Please try again.",
        variant: "destructive",
      });
    },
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
      if (sortField === "time") {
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

  // Helper function to get current filter state
  const getCurrentFilterState = (): FilterCriteria => {
    return {
      search: search || undefined,
      executor: executorFilter !== "__all__" ? executorFilter : undefined,
      placeName: placeFilter !== "__all__" ? placeFilter : undefined,  
      dateFrom: dateFilter || undefined,
      dateTo: dateFilter || undefined, // For now, same as dateFrom (single date filter)
      sortBy: sortField,
      sortOrder: sortDirection,
    };
  };

  // Helper function to apply saved filter
  const applySavedFilter = (filter: SavedFilter) => {
    const criteria = filter.filters as FilterCriteria;
    
    setSearch(criteria.search || "");
    setExecutorFilter(criteria.executor || "__all__");
    setPlaceFilter(criteria.placeName || "__all__");
    setDateFilter(criteria.dateFrom || "");
    
    // Add fallback handling for unsupported sortBy values
    const validSortFields: SortField[] = ['time', 'executionCount', 'playerName', 'executor', 'riskScore'];
    const sortBy = criteria.sortBy && validSortFields.includes(criteria.sortBy as SortField) 
      ? (criteria.sortBy as SortField) 
      : 'time';
    const sortOrder = (criteria.sortOrder === 'asc' || criteria.sortOrder === 'desc') 
      ? criteria.sortOrder 
      : 'desc';
    
    setSortField(sortBy);
    setSortDirection(sortOrder);
    setCurrentPage(1); // Reset to first page
    setSelectedSavedFilter(filter.id);
  };

  // Helper function to clear all filters
  const clearAllFilters = () => {
    setSearch("");
    setExecutorFilter("__all__");
    setPlaceFilter("__all__");
    setDateFilter("");
    setSortField("time");
    setSortDirection("desc");
    setCurrentPage(1);
    setSelectedSavedFilter("__none__");
  };

  // Handle saving current filter state
  const handleSaveCurrentFilter = () => {
    if (!saveFilterName.trim()) {
      toast({
        title: "Name Required",
        description: "Please enter a name for your filter preset.",
        variant: "destructive",
      });
      return;
    }

    const currentFilters = getCurrentFilterState();
    const hasActiveFilters = Object.values(currentFilters).some(value => 
      value !== undefined && value !== "time" && value !== "desc"
    );

    if (!hasActiveFilters) {
      toast({
        title: "No Filters Applied",
        description: "Please apply some filters before saving.",
        variant: "destructive",
      });
      return;
    }

    createSavedFilterMutation.mutate({
      name: saveFilterName.trim(),
      description: saveFilterDescription.trim() || undefined,
      filters: currentFilters,
    });
  };

  // Handle saved filter selection
  const handleSavedFilterChange = (filterId: string) => {
    if (filterId === "__none__") {
      clearAllFilters();
      return;
    }

    const filter = savedFilters?.find(f => f.id === filterId);
    if (filter) {
      applySavedFilter(filter);
    }
  };

  // Handle deleting saved filter
  const handleDeleteSavedFilter = (filterId: string) => {
    deleteSavedFilterMutation.mutate(filterId);
  };

  // Send targeted announcement mutation
  const sendAnnouncementMutation = useMutation({
    mutationFn: async (data: { userId: string; playerName: string; title: string; message: string }) => {
      return apiRequest("POST", "/api/announcements/targeted", data);
    },
    onSuccess: (data, variables) => {
      toast({
        title: "Announcement Sent",
        description: `Announcement "${variables.title}" sent to ${variables.playerName}`,
      });
      setAnnouncementDialog(false);
      setAnnouncementTitle("");
      setAnnouncementMessage("");
      setSelectedUser(null);
      // Optionally invalidate any relevant queries if needed
      // queryClient.invalidateQueries({ queryKey: ["/api/announcements"] });
    },
    onError: (error: any) => {
      toast({
        title: "Failed to Send Announcement",
        description: error.message || "An error occurred while sending the announcement. Please try again.",
        variant: "destructive",
      });
    },
  });

  // Handle opening send announcement dialog
  const handleSendAnnouncement = (userId: string, playerName: string) => {
    setSelectedUser({ userId, playerName });
    setAnnouncementDialog(true);
  };

  // Handle sending the announcement
  const handleSubmitAnnouncement = () => {
    if (!selectedUser) return;
    
    const title = announcementTitle.trim();
    const message = announcementMessage.trim();
    
    if (!title) {
      toast({
        title: "Title Required",
        description: "Please enter an announcement title.",
        variant: "destructive",
      });
      return;
    }
    
    if (!message) {
      toast({
        title: "Message Required",
        description: "Please enter an announcement message.",
        variant: "destructive",
      });
      return;
    }
    
    sendAnnouncementMutation.mutate({
      userId: selectedUser.userId,
      playerName: selectedUser.playerName,
      title,
      message,
    });
  };

  // Handle dialog close with cleanup
  const handleCloseAnnouncementDialog = () => {
    setAnnouncementDialog(false);
    setAnnouncementTitle("");
    setAnnouncementMessage("");
    setSelectedUser(null);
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
      "Public IP": report.publicIp,
      "Private IP": report.privateIp || "N/A",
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
          {/* Saved Filters Row */}
          <div className="flex items-center justify-between mb-4 pb-4 border-b">
            <div className="flex items-center space-x-4">
              <Label htmlFor="saved-filter-select" className="text-sm font-medium">
                Saved Filters:
              </Label>
              <Select 
                value={selectedSavedFilter} 
                onValueChange={handleSavedFilterChange}
                disabled={savedFiltersLoading}
              >
                <SelectTrigger className="w-48" data-testid="select-saved-filter">
                  <SelectValue placeholder="Choose preset..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">None (Clear all)</SelectItem>
                  {savedFilters?.map(filter => (
                    <SelectItem key={filter.id} value={filter.id}>
                      <div className="flex items-center justify-between w-full">
                        <span>{filter.name}</span>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              
              {selectedSavedFilter !== "__none__" && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleDeleteSavedFilter(selectedSavedFilter)}
                  disabled={deleteSavedFilterMutation.isPending}
                  data-testid="button-delete-saved-filter"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </div>
            
            <div className="flex items-center space-x-2">
              <Dialog open={saveFilterDialog} onOpenChange={setSaveFilterDialog}>
                <DialogTrigger asChild>
                  <Button variant="outline" size="sm" data-testid="button-save-filter">
                    <Save className="h-4 w-4 mr-2" />
                    Save Current Filter
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Save Filter Preset</DialogTitle>
                  </DialogHeader>
                  <div className="space-y-4">
                    <div>
                      <Label htmlFor="filter-name">Name *</Label>
                      <Input
                        id="filter-name"
                        value={saveFilterName}
                        onChange={(e) => setSaveFilterName(e.target.value)}
                        placeholder="e.g., High Activity Users"
                        data-testid="input-filter-name"
                      />
                    </div>
                    <div>
                      <Label htmlFor="filter-description">Description</Label>
                      <Textarea
                        id="filter-description"
                        value={saveFilterDescription}
                        onChange={(e) => setSaveFilterDescription(e.target.value)}
                        placeholder="Optional description of this filter preset..."
                        rows={3}
                        data-testid="input-filter-description"
                      />
                    </div>
                    <div className="flex justify-end space-x-2">
                      <Button
                        variant="outline"
                        onClick={() => setSaveFilterDialog(false)}
                        data-testid="button-cancel-save"
                      >
                        Cancel
                      </Button>
                      <Button
                        onClick={handleSaveCurrentFilter}
                        disabled={createSavedFilterMutation.isPending}
                        data-testid="button-confirm-save"
                      >
                        {createSavedFilterMutation.isPending ? "Saving..." : "Save Filter"}
                      </Button>
                    </div>
                  </div>
                </DialogContent>
              </Dialog>
              
              <Button
                variant="outline"
                size="sm"
                onClick={clearAllFilters}
                data-testid="button-clear-filters"
              >
                Clear All
              </Button>
            </div>
          </div>
          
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
                  <TableHead data-testid="header-user-id">
                    User ID
                  </TableHead>
                  <TableHead data-testid="header-place">
                    Place
                  </TableHead>
                  <TableHead>Place ID</TableHead>
                  <TableHead>Job ID</TableHead>
                  <TableHead>Server Link</TableHead>
                  <TableHead>IP Addresses</TableHead>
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
                  <TableHead>Actions</TableHead>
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
                    <TableCell className="text-muted-foreground font-mono text-sm" data-testid="ip-addresses">
                      <div className="space-y-1">
                        <div className="flex items-center space-x-2">
                          <span className="text-xs text-muted-foreground">Public:</span>
                          <span>{report.publicIp}</span>
                          {report.publicIp !== "Unknown" && (
                            <button
                              onClick={() => openIPLocationMap(report.publicIp)}
                              className="inline-flex items-center justify-center w-5 h-5 text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded transition-colors"
                              title="Show location on map"
                              data-testid="button-map"
                            >
                              <MapPin className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                        <div className="flex items-center space-x-2">
                          <span className="text-xs text-muted-foreground">Private:</span>
                          <span>{report.privateIp || "N/A"}</span>
                        </div>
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
                    <TableCell>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleSendAnnouncement(report.userId, report.playerName)}
                        className="inline-flex items-center space-x-1"
                        data-testid={`button-send-announcement-${report.userId}`}
                      >
                        <Mic className="h-4 w-4" />
                        <span className="hidden sm:inline">Send Announcement</span>
                      </Button>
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

      {/* Send Announcement Dialog */}
      <Dialog open={announcementDialog} onOpenChange={handleCloseAnnouncementDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Send Announcement</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            {selectedUser && (
              <div className="bg-accent/20 p-4 rounded-lg">
                <h4 className="font-medium text-foreground mb-2">Target User</h4>
                <div className="space-y-1">
                  <p className="text-sm">
                    <span className="font-medium">Player Name:</span> {selectedUser.playerName}
                  </p>
                  <p className="text-sm">
                    <span className="font-medium">User ID:</span> {selectedUser.userId}
                  </p>
                </div>
              </div>
            )}
            <div>
              <Label htmlFor="announcement-title">Announcement Title *</Label>
              <Input
                id="announcement-title"
                value={announcementTitle}
                onChange={(e) => setAnnouncementTitle(e.target.value)}
                placeholder="Enter announcement title..."
                data-testid="input-announcement-title"
                disabled={sendAnnouncementMutation.isPending}
              />
            </div>
            <div>
              <Label htmlFor="announcement-message">Message *</Label>
              <Textarea
                id="announcement-message"
                value={announcementMessage}
                onChange={(e) => setAnnouncementMessage(e.target.value)}
                placeholder="Enter your announcement message..."
                rows={4}
                data-testid="input-announcement-message"
                disabled={sendAnnouncementMutation.isPending}
              />
            </div>
            <div className="flex justify-end space-x-2">
              <Button
                variant="outline"
                onClick={handleCloseAnnouncementDialog}
                disabled={sendAnnouncementMutation.isPending}
                data-testid="button-cancel-announcement"
              >
                Cancel
              </Button>
              <Button
                onClick={handleSubmitAnnouncement}
                disabled={sendAnnouncementMutation.isPending || !announcementTitle.trim() || !announcementMessage.trim()}
                data-testid="button-send-announcement"
              >
                <Mic className="h-4 w-4 mr-2" />
                {sendAnnouncementMutation.isPending ? "Sending..." : "Send Announcement"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
