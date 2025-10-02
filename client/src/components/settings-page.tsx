import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Slider } from "@/components/ui/slider";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@/hooks/use-toast";
import { useSettings } from "@/hooks/use-settings";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { 
  Settings, 
  Bell, 
  Database, 
  Palette, 
  Download, 
  Shield, 
  Clock, 
  Zap,
  Save,
  RotateCcw,
  Key,
  Copy,
  RefreshCw
} from "lucide-react";

interface UserSettings {
  // Display preferences
  theme: "light" | "dark" | "system";
  refreshInterval: number;
  itemsPerPage: number;
  showTooltips: boolean;
  compactMode: boolean;
  
  // Dashboard preferences
  defaultTimeRange: string;
  defaultChartType: string;
  showAdvancedMetrics: boolean;
  enableRealTimeUpdates: boolean;
  
  // Notifications
  enableNotifications: boolean;
  alertThreshold: number;
  emailNotifications: boolean;
  soundNotifications: boolean;
  
  // Data & Security
  dataRetentionDays: number;
  enableExportLimits: boolean;
  maxExportRecords: number;
  enableSecurityAlerts: boolean;
  
  // Performance
  enableCaching: boolean;
  cacheDuration: number;
  enablePreloading: boolean;
  optimizeCharts: boolean;
}

const defaultSettings: UserSettings = {
  theme: "system",
  refreshInterval: 30,
  itemsPerPage: 10,
  showTooltips: true,
  compactMode: false,
  defaultTimeRange: "7d",
  defaultChartType: "line",
  showAdvancedMetrics: true,
  enableRealTimeUpdates: true,
  enableNotifications: true,
  alertThreshold: 100,
  emailNotifications: false,
  soundNotifications: true,
  dataRetentionDays: 90,
  enableExportLimits: true,
  maxExportRecords: 10000,
  enableSecurityAlerts: true,
  enableCaching: true,
  cacheDuration: 300,
  enablePreloading: false,
  optimizeCharts: true
};

export function SettingsPage() {
  const { settings, updateSetting, saveSettings, resetSettings, hasChanges } = useSettings();
  const [isLoading, setIsLoading] = useState(false);
  const [generatedToken, setGeneratedToken] = useState<string>("");
  const [isPermanentToken, setIsPermanentToken] = useState(false);
  const { toast } = useToast();

  // Query to get token info
  const { data: tokenInfo } = useQuery<{
    activeTokens: number;
    tokenLifetime: string;
    rateLimitWindow: string;
    rateLimitMaxRequests: number;
  }>({
    queryKey: ["/api/auth/token/info"],
  });

  // Mutation to generate new token
  const generateTokenMutation = useMutation({
    mutationFn: async () => {
      const response = await apiRequest("POST", "/api/auth/token/generate", {
        permanent: isPermanentToken
      });
      return response.json();
    },
    onSuccess: (data) => {
      setGeneratedToken(data.token);
      queryClient.invalidateQueries({ queryKey: ["/api/auth/token/info"] });
      toast({
        title: "Token generated",
        description: data.permanent 
          ? "Permanent API token has been generated successfully."
          : "New API token has been generated successfully.",
      });
    },
    onError: (error) => {
      toast({
        title: "Error",
        description: "Failed to generate token. Please try again.",
        variant: "destructive"
      });
    }
  });

  const handleCopyToken = async () => {
    if (generatedToken) {
      try {
        await navigator.clipboard.writeText(generatedToken);
        toast({
          title: "Token copied",
          description: "API token has been copied to clipboard.",
        });
      } catch (error) {
        toast({
          title: "Error",
          description: "Failed to copy token. Please copy manually.",
          variant: "destructive"
        });
      }
    }
  };

  const handleSaveSettings = async () => {
    setIsLoading(true);
    try {
      await saveSettings();
      toast({
        title: "Settings saved",
        description: "Your preferences have been updated successfully.",
      });
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to save settings. Please try again.",
        variant: "destructive"
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleResetSettings = () => {
    resetSettings();
    toast({
      title: "Settings reset",
      description: "All settings have been restored to default values.",
    });
  };

  return (
    <div className="space-y-6" data-testid="settings-page">
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-2xl font-bold text-foreground">Settings</h2>
          <p className="text-muted-foreground">Customize your monitoring dashboard experience</p>
        </div>
        <div className="flex space-x-2">
          <Button 
            variant="outline" 
            onClick={handleResetSettings}
            data-testid="button-reset-settings"
          >
            <RotateCcw className="h-4 w-4 mr-2" />
            Reset to Defaults
          </Button>
          <Button 
            onClick={handleSaveSettings} 
            disabled={!hasChanges || isLoading}
            data-testid="button-save-settings"
          >
            <Save className="h-4 w-4 mr-2" />
            {isLoading ? 'Saving...' : 'Save Changes'}
          </Button>
        </div>
      </div>

      {hasChanges && (
        <div className="bg-blue-50 dark:bg-blue-950 border border-blue-200 dark:border-blue-800 rounded-lg p-3">
          <p className="text-blue-700 dark:text-blue-300 text-sm">
            You have unsaved changes. Click "Save Changes" to apply them.
          </p>
        </div>
      )}

      <Tabs defaultValue="display" className="space-y-4">
        <TabsList className="grid w-full grid-cols-5">
          <TabsTrigger value="display" className="flex items-center space-x-2">
            <Palette className="h-4 w-4" />
            <span>Display</span>
          </TabsTrigger>
          <TabsTrigger value="dashboard" className="flex items-center space-x-2">
            <Settings className="h-4 w-4" />
            <span>Dashboard</span>
          </TabsTrigger>
          <TabsTrigger value="notifications" className="flex items-center space-x-2">
            <Bell className="h-4 w-4" />
            <span>Notifications</span>
          </TabsTrigger>
          <TabsTrigger value="data" className="flex items-center space-x-2">
            <Database className="h-4 w-4" />
            <span>Data & Security</span>
          </TabsTrigger>
          <TabsTrigger value="performance" className="flex items-center space-x-2">
            <Zap className="h-4 w-4" />
            <span>Performance</span>
          </TabsTrigger>
        </TabsList>

        {/* Display Settings */}
        <TabsContent value="display" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center space-x-2">
                <Palette className="h-5 w-5" />
                <span>Appearance</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-2">
                <Label htmlFor="theme">Theme</Label>
                <Select 
                  value={settings.theme} 
                  onValueChange={(value: "light" | "dark" | "system") => updateSetting('theme', value)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="light">Light</SelectItem>
                    <SelectItem value="dark">Dark</SelectItem>
                    <SelectItem value="system">System</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-center justify-between">
                <Label htmlFor="compact-mode">Compact Mode</Label>
                <Switch
                  id="compact-mode"
                  checked={settings.compactMode}
                  onCheckedChange={(checked) => updateSetting('compactMode', checked)}
                />
              </div>

              <div className="flex items-center justify-between">
                <Label htmlFor="show-tooltips">Show Tooltips</Label>
                <Switch
                  id="show-tooltips"
                  checked={settings.showTooltips}
                  onCheckedChange={(checked) => updateSetting('showTooltips', checked)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="items-per-page">Items per Page</Label>
                <Select 
                  value={settings.itemsPerPage.toString()} 
                  onValueChange={(value) => updateSetting('itemsPerPage', parseInt(value))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="5">5</SelectItem>
                    <SelectItem value="10">10</SelectItem>
                    <SelectItem value="25">25</SelectItem>
                    <SelectItem value="50">50</SelectItem>
                    <SelectItem value="100">100</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Dashboard Settings */}
        <TabsContent value="dashboard" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center space-x-2">
                <Settings className="h-5 w-5" />
                <span>Dashboard Preferences</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-2">
                <Label htmlFor="default-time-range">Default Time Range</Label>
                <Select 
                  value={settings.defaultTimeRange} 
                  onValueChange={(value) => updateSetting('defaultTimeRange', value)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1d">Last 24 hours</SelectItem>
                    <SelectItem value="7d">Last 7 days</SelectItem>
                    <SelectItem value="30d">Last 30 days</SelectItem>
                    <SelectItem value="90d">Last 90 days</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="refresh-interval">Auto-refresh Interval (seconds)</Label>
                <div className="space-y-2">
                  <Slider
                    value={[settings.refreshInterval]}
                    onValueChange={([value]) => updateSetting('refreshInterval', value)}
                    max={300}
                    min={5}
                    step={5}
                    className="w-full"
                  />
                  <div className="text-sm text-muted-foreground">
                    Current: {settings.refreshInterval} seconds
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between">
                <Label htmlFor="real-time-updates">Enable Real-time Updates</Label>
                <Switch
                  id="real-time-updates"
                  checked={settings.enableRealTimeUpdates}
                  onCheckedChange={(checked) => updateSetting('enableRealTimeUpdates', checked)}
                />
              </div>

              <div className="flex items-center justify-between">
                <Label htmlFor="advanced-metrics">Show Advanced Metrics</Label>
                <Switch
                  id="advanced-metrics"
                  checked={settings.showAdvancedMetrics}
                  onCheckedChange={(checked) => updateSetting('showAdvancedMetrics', checked)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="default-chart-type">Default Chart Type</Label>
                <Select 
                  value={settings.defaultChartType} 
                  onValueChange={(value) => updateSetting('defaultChartType', value)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="line">Line Chart</SelectItem>
                    <SelectItem value="bar">Bar Chart</SelectItem>
                    <SelectItem value="doughnut">Doughnut Chart</SelectItem>
                    <SelectItem value="area">Area Chart</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Notifications Settings */}
        <TabsContent value="notifications" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center space-x-2">
                <Bell className="h-5 w-5" />
                <span>Notification Preferences</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-center justify-between">
                <Label htmlFor="enable-notifications">Enable Notifications</Label>
                <Switch
                  id="enable-notifications"
                  checked={settings.enableNotifications}
                  onCheckedChange={(checked) => updateSetting('enableNotifications', checked)}
                />
              </div>

              {settings.enableNotifications && (
                <>
                  <Separator />
                  
                  <div className="space-y-2">
                    <Label htmlFor="alert-threshold">Alert Threshold (reports per hour)</Label>
                    <div className="space-y-2">
                      <Slider
                        value={[settings.alertThreshold]}
                        onValueChange={([value]) => updateSetting('alertThreshold', value)}
                        max={500}
                        min={10}
                        step={10}
                        className="w-full"
                      />
                      <div className="text-sm text-muted-foreground">
                        Alert when reports exceed {settings.alertThreshold} per hour
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <Label htmlFor="sound-notifications">Sound Notifications</Label>
                    <Switch
                      id="sound-notifications"
                      checked={settings.soundNotifications}
                      onCheckedChange={(checked) => updateSetting('soundNotifications', checked)}
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <div>
                      <Label htmlFor="email-notifications">Email Notifications</Label>
                      <p className="text-sm text-muted-foreground">Coming soon</p>
                    </div>
                    <Switch
                      id="email-notifications"
                      checked={settings.emailNotifications}
                      onCheckedChange={(checked) => updateSetting('emailNotifications', checked)}
                      disabled
                    />
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Data & Security Settings */}
        <TabsContent value="data" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center space-x-2">
                <Database className="h-5 w-5" />
                <span>Data Management</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-2">
                <Label htmlFor="data-retention">Data Retention (days)</Label>
                <div className="space-y-2">
                  <Slider
                    value={[settings.dataRetentionDays]}
                    onValueChange={([value]) => updateSetting('dataRetentionDays', value)}
                    max={365}
                    min={7}
                    step={7}
                    className="w-full"
                  />
                  <div className="text-sm text-muted-foreground">
                    Keep data for {settings.dataRetentionDays} days
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between">
                <Label htmlFor="enable-export-limits">Enable Export Limits</Label>
                <Switch
                  id="enable-export-limits"
                  checked={settings.enableExportLimits}
                  onCheckedChange={(checked) => updateSetting('enableExportLimits', checked)}
                />
              </div>

              {settings.enableExportLimits && (
                <div className="space-y-2">
                  <Label htmlFor="max-export-records">Maximum Export Records</Label>
                  <Select 
                    value={settings.maxExportRecords.toString()} 
                    onValueChange={(value) => updateSetting('maxExportRecords', parseInt(value))}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="1000">1,000</SelectItem>
                      <SelectItem value="5000">5,000</SelectItem>
                      <SelectItem value="10000">10,000</SelectItem>
                      <SelectItem value="50000">50,000</SelectItem>
                      <SelectItem value="100000">100,000</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center space-x-2">
                <Shield className="h-5 w-5" />
                <span>Security</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <Label htmlFor="security-alerts">Security Alerts</Label>
                  <p className="text-sm text-muted-foreground">
                    Get notified about suspicious activity patterns
                  </p>
                </div>
                <Switch
                  id="security-alerts"
                  checked={settings.enableSecurityAlerts}
                  onCheckedChange={(checked) => updateSetting('enableSecurityAlerts', checked)}
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center space-x-2">
                <Key className="h-5 w-5" />
                <span>API Token Management</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-2">
                <Label>Script Authentication</Label>
                <p className="text-sm text-muted-foreground">
                  Generate API tokens for your scripts to authenticate with the reporting endpoint.
                </p>
              </div>

              {tokenInfo && (
                <div className="bg-muted p-3 rounded-lg">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium">Active Tokens</p>
                      <p className="text-sm text-muted-foreground">{tokenInfo.activeTokens} tokens active</p>
                    </div>
                    <Badge variant="outline">{tokenInfo.tokenLifetime}</Badge>
                  </div>
                </div>
              )}

              <div className="space-y-4">
                <div className="flex items-center space-x-2 p-3 bg-muted rounded-lg">
                  <Checkbox
                    id="permanent-token"
                    checked={isPermanentToken}
                    onCheckedChange={(checked) => setIsPermanentToken(checked as boolean)}
                    data-testid="checkbox-permanent-token"
                  />
                  <div className="flex-1">
                    <Label htmlFor="permanent-token" className="cursor-pointer">
                      Generate permanent token
                    </Label>
                    <p className="text-xs text-muted-foreground">
                      Permanent tokens never expire (recommended for production scripts)
                    </p>
                  </div>
                </div>

                <Button 
                  onClick={() => generateTokenMutation.mutate()}
                  disabled={generateTokenMutation.isPending}
                  data-testid="button-generate-token"
                  className="w-full"
                >
                  {generateTokenMutation.isPending ? (
                    <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <Key className="h-4 w-4 mr-2" />
                  )}
                  {generateTokenMutation.isPending ? 'Generating...' : 'Generate New Token'}
                </Button>

                {generatedToken && (
                  <div className="space-y-2">
                    <Label htmlFor="generated-token">Generated Token</Label>
                    <div className="flex space-x-2">
                      <Input
                        id="generated-token"
                        value={generatedToken}
                        readOnly
                        className="font-mono text-xs"
                        data-testid="input-generated-token"
                      />
                      <Button
                        onClick={handleCopyToken}
                        variant="outline"
                        size="icon"
                        data-testid="button-copy-token"
                      >
                        <Copy className="h-4 w-4" />
                      </Button>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      ⚠️ Copy this token immediately. For security reasons, it won't be shown again.
                    </p>
                  </div>
                )}

                <div className="bg-yellow-50 dark:bg-yellow-950 border border-yellow-200 dark:border-yellow-800 rounded-lg p-3">
                  <p className="text-yellow-700 dark:text-yellow-300 text-sm">
                    <strong>Usage:</strong> Include the token in your script requests as the <code>X-Auth-Token</code> header.
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Performance Settings */}
        <TabsContent value="performance" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center space-x-2">
                <Zap className="h-5 w-5" />
                <span>Performance Optimization</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <Label htmlFor="enable-caching">Enable Caching</Label>
                  <p className="text-sm text-muted-foreground">
                    Cache data locally to improve performance
                  </p>
                </div>
                <Switch
                  id="enable-caching"
                  checked={settings.enableCaching}
                  onCheckedChange={(checked) => updateSetting('enableCaching', checked)}
                />
              </div>

              {settings.enableCaching && (
                <div className="space-y-2">
                  <Label htmlFor="cache-duration">Cache Duration (seconds)</Label>
                  <div className="space-y-2">
                    <Slider
                      value={[settings.cacheDuration]}
                      onValueChange={([value]) => updateSetting('cacheDuration', value)}
                      max={3600}
                      min={60}
                      step={60}
                      className="w-full"
                    />
                    <div className="text-sm text-muted-foreground">
                      Cache data for {Math.round(settings.cacheDuration / 60)} minutes
                    </div>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between">
                <div>
                  <Label htmlFor="optimize-charts">Optimize Charts</Label>
                  <p className="text-sm text-muted-foreground">
                    Reduce chart animations for better performance
                  </p>
                </div>
                <Switch
                  id="optimize-charts"
                  checked={settings.optimizeCharts}
                  onCheckedChange={(checked) => updateSetting('optimizeCharts', checked)}
                />
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <Label htmlFor="enable-preloading">Enable Preloading</Label>
                  <p className="text-sm text-muted-foreground">
                    Preload data in background (uses more bandwidth)
                  </p>
                </div>
                <Switch
                  id="enable-preloading"
                  checked={settings.enablePreloading}
                  onCheckedChange={(checked) => updateSetting('enablePreloading', checked)}
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Current Performance Status</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-4">
                <div className="text-center">
                  <p className="text-2xl font-bold text-green-600">98%</p>
                  <p className="text-sm text-muted-foreground">Uptime</p>
                </div>
                <div className="text-center">
                  <p className="text-2xl font-bold text-blue-600">1.2s</p>
                  <p className="text-sm text-muted-foreground">Avg Load Time</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}