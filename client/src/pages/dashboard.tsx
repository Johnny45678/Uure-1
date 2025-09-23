import { useState } from "react";
import { useAuth } from "@/hooks/use-auth";
import { useSocket } from "@/hooks/use-socket";
import { useTheme } from "@/components/theme-provider";
import { Button } from "@/components/ui/button";
import { Sidebar, SidebarContent, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Sun, Moon, LogOut, Code, BarChart3, Table, Menu, TrendingUp, Settings, Gamepad2, FileText } from "lucide-react";
import { StatsCards } from "@/components/stats-cards";
import { ReportsTable } from "@/components/reports-table";
import { Charts } from "@/components/charts";
import { EnhancedAnalytics } from "@/components/enhanced-analytics";
import { SettingsPage } from "@/components/settings-page";
import { EnhancedClickerGame } from "@/components/enhanced-clicker-game";
import { Scripts } from "@/components/scripts";
import { ToastNotification } from "@/components/toast-notification";

export default function Dashboard() {
  const { user, logoutMutation } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { connectionStatus } = useSocket();
  const [activeSection, setActiveSection] = useState("dashboard");

  const handleLogout = () => {
    logoutMutation.mutate();
  };

  return (
    <SidebarProvider>
      <div className="min-h-screen bg-background flex w-full">
        {/* Sidebar */}
        <Sidebar className="border-r border-border">
          <SidebarContent>
            <div className="p-4">
              <div className="flex items-center space-x-2 mb-8">
                <div className="w-8 h-8 bg-primary rounded-full flex items-center justify-center">
                  <Code className="h-4 w-4 text-primary-foreground" />
                </div>
                <h1 className="text-xl font-bold text-foreground">Roblox Reporter</h1>
              </div>
              
              <nav className="space-y-2">
                <button
                  onClick={() => setActiveSection("dashboard")}
                  className={`flex items-center space-x-3 px-3 py-2 w-full text-left rounded-md transition-colors ${
                    activeSection === "dashboard" 
                      ? "bg-accent text-foreground" 
                      : "text-muted-foreground hover:text-foreground hover:bg-accent"
                  }`}
                  data-testid="nav-dashboard"
                >
                  <BarChart3 className="h-4 w-4" />
                  <span>Dashboard</span>
                </button>
                <button
                  onClick={() => setActiveSection("analytics")}
                  className={`flex items-center space-x-3 px-3 py-2 w-full text-left rounded-md transition-colors ${
                    activeSection === "analytics" 
                      ? "bg-accent text-foreground" 
                      : "text-muted-foreground hover:text-foreground hover:bg-accent"
                  }`}
                  data-testid="nav-analytics"
                >
                  <TrendingUp className="h-4 w-4" />
                  <span>Analytics</span>
                </button>
                <button
                  onClick={() => setActiveSection("reports")}
                  className={`flex items-center space-x-3 px-3 py-2 w-full text-left rounded-md transition-colors ${
                    activeSection === "reports" 
                      ? "bg-accent text-foreground" 
                      : "text-muted-foreground hover:text-foreground hover:bg-accent"
                  }`}
                  data-testid="nav-reports"
                >
                  <Table className="h-4 w-4" />
                  <span>Reports</span>
                </button>
                <button
                  onClick={() => setActiveSection("settings")}
                  className={`flex items-center space-x-3 px-3 py-2 w-full text-left rounded-md transition-colors ${
                    activeSection === "settings" 
                      ? "bg-accent text-foreground" 
                      : "text-muted-foreground hover:text-foreground hover:bg-accent"
                  }`}
                  data-testid="nav-settings"
                >
                  <Settings className="h-4 w-4" />
                  <span>Settings</span>
                </button>
                <button
                  onClick={() => setActiveSection("scripts")}
                  className={`flex items-center space-x-3 px-3 py-2 w-full text-left rounded-md transition-colors ${
                    activeSection === "scripts" 
                      ? "bg-accent text-foreground" 
                      : "text-muted-foreground hover:text-foreground hover:bg-accent"
                  }`}
                  data-testid="nav-scripts"
                >
                  <FileText className="h-4 w-4" />
                  <span>Scripts</span>
                </button>
                <button
                  onClick={() => setActiveSection("games")}
                  className={`flex items-center space-x-3 px-3 py-2 w-full text-left rounded-md transition-colors ${
                    activeSection === "games" 
                      ? "bg-accent text-foreground" 
                      : "text-muted-foreground hover:text-foreground hover:bg-accent"
                  }`}
                  data-testid="nav-games"
                >
                  <Gamepad2 className="h-4 w-4" />
                  <span>Games</span>
                </button>
              </nav>
            </div>
          </SidebarContent>
        </Sidebar>

        {/* Main Content */}
        <div className="flex-1 flex flex-col">
          {/* Header */}
          <header className="bg-card border-b border-border sticky top-0 z-40">
            <div className="px-4 sm:px-6 lg:px-8">
              <div className="flex items-center justify-between h-16">
                <div className="flex items-center space-x-4">
                  <SidebarTrigger>
                    <Menu className="h-5 w-5" />
                  </SidebarTrigger>
                  
                  <div className="flex items-center space-x-2 text-sm">
                    <div className={`w-2 h-2 rounded-full ${connectionStatus ? 'bg-green-500 animate-pulse' : 'bg-red-500'}`}></div>
                    <span className="text-muted-foreground" data-testid="connection-status">
                      {connectionStatus ? 'Live' : 'Disconnected'}
                    </span>
                  </div>
                </div>
                
                <div className="flex items-center space-x-4">
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={toggleTheme}
                    className="text-muted-foreground hover:text-foreground"
                    data-testid="button-theme-toggle"
                  >
                    {theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
                  </Button>
                  
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={handleLogout}
                    className="text-muted-foreground hover:text-foreground"
                    data-testid="button-logout"
                  >
                    <LogOut className="h-5 w-5" />
                  </Button>
                </div>
              </div>
            </div>
          </header>

          {/* Main Content */}
          <main className="flex-1 p-6">
            {activeSection === "dashboard" && (
              <div className="space-y-8">
                <StatsCards />
                <Charts />
              </div>
            )}
            
            {activeSection === "analytics" && (
              <EnhancedAnalytics />
            )}
            
            {activeSection === "reports" && (
              <ReportsTable />
            )}
            
            {activeSection === "settings" && (
              <SettingsPage />
            )}
            
            {activeSection === "scripts" && (
              <Scripts />
            )}
            
            {activeSection === "games" && (
              <EnhancedClickerGame />
            )}
          </main>
        </div>
      </div>
      
      <ToastNotification />
    </SidebarProvider>
  );
}
