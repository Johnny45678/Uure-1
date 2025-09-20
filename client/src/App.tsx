import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/hooks/use-auth";
import { SocketProvider } from "@/hooks/use-socket";
import { ThemeProvider } from "@/components/theme-provider";
import { SettingsProvider } from "@/hooks/use-settings";
import { ProtectedRoute } from "./lib/protected-route";
import Dashboard from "@/pages/dashboard";
import AuthPage from "@/pages/auth-page";
import UserDetailPage from "@/pages/user-detail";
import AccessControlPage from "@/pages/access-control";
import NotFound from "@/pages/not-found";

function Router() {
  return (
    <Switch>
      <ProtectedRoute path="/" component={Dashboard} />
      <ProtectedRoute path="/user/:userId" component={UserDetailPage} />
      <Route path="/auth" component={AuthPage} />
      <Route path="/access-control" component={AccessControlPage} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <SettingsProvider>
        <ThemeProvider>
          <AuthProvider>
            <SocketProvider>
              <TooltipProvider>
                <Toaster />
                <Router />
              </TooltipProvider>
            </SocketProvider>
          </AuthProvider>
        </ThemeProvider>
      </SettingsProvider>
    </QueryClientProvider>
  );
}

export default App;
