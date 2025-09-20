import { useEffect, useState } from "react";
import { useSocket } from "@/hooks/use-socket";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { AlertTriangle, X } from "lucide-react";
import { Report } from "@shared/schema";
import { formatTimeTZ } from "@/lib/time";

interface ToastData {
  id: string;
  report: Report;
  timestamp: Date;
}

export function ToastNotification() {
  const { lastReport } = useSocket();
  const [toasts, setToasts] = useState<ToastData[]>([]);

  useEffect(() => {
    if (lastReport) {
      const newToast: ToastData = {
        id: Math.random().toString(36).substr(2, 9),
        report: lastReport,
        timestamp: new Date(),
      };
      
      setToasts(prev => [newToast, ...prev.slice(0, 4)]); // Keep max 5 toasts
      
      // Auto dismiss after 5 seconds
      setTimeout(() => {
        setToasts(prev => prev.filter(toast => toast.id !== newToast.id));
      }, 5000);
    }
  }, [lastReport]);

  const dismissToast = (id: string) => {
    setToasts(prev => prev.filter(toast => toast.id !== id));
  };

  if (toasts.length === 0) return null;

  return (
    <div className="fixed top-4 right-4 space-y-2 z-50" data-testid="toast-container">
      {toasts.map((toast) => (
        <Card
          key={toast.id}
          className="p-4 max-w-sm bg-card border border-border shadow-lg animate-in slide-in-from-right-full"
          data-testid={`toast-${toast.id}`}
        >
          <div className="flex items-start space-x-3">
            <div className="flex-shrink-0">
              <div className="w-8 h-8 bg-green-500 rounded-full flex items-center justify-center">
                <AlertTriangle className="h-4 w-4 text-white" />
              </div>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-foreground">New Report Detected</p>
              <p className="text-xs text-muted-foreground mt-1">
                <span className="font-medium" data-testid="toast-player-name">
                  {toast.report.playerName}
                </span> using{" "}
                <span className="font-medium" data-testid="toast-executor">
                  {toast.report.executor}
                </span>
              </p>
              <p className="text-xs text-muted-foreground">
                IP: <span className="font-mono" data-testid="toast-ip">
                  {toast.report.publicIp}
                </span> •{" "}
                <span data-testid="toast-time">
                  {formatTimeTZ(toast.timestamp)}
                </span>
              </p>
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="flex-shrink-0 h-6 w-6 text-muted-foreground hover:text-foreground"
              onClick={() => dismissToast(toast.id)}
              data-testid={`button-dismiss-${toast.id}`}
            >
              <X className="h-3 w-3" />
            </Button>
          </div>
        </Card>
      ))}
    </div>
  );
}
