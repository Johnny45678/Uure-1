import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { Report } from "@shared/schema";

interface SocketContextType {
  connectionStatus: boolean;
  lastReport: Report | null;
}

const SocketContext = createContext<SocketContextType | null>(null);

export function SocketProvider({ children }: { children: ReactNode }) {
  const [connectionStatus, setConnectionStatus] = useState(false);
  const [lastReport, setLastReport] = useState<Report | null>(null);
  const [socket, setSocket] = useState<WebSocket | null>(null);

  useEffect(() => {
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    
    const ws = new WebSocket(wsUrl);
    
    ws.onopen = () => {
      console.log('WebSocket connected');
      setConnectionStatus(true);
    };
    
    ws.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data);
        if (message.type === 'NEW_REPORT') {
          setLastReport({
            ...message.data,
            time: new Date(message.data.time),
            createdAt: new Date(message.data.createdAt),
          });
        }
      } catch (error) {
        console.error('Error parsing WebSocket message:', error);
      }
    };
    
    ws.onclose = () => {
      console.log('WebSocket disconnected');
      setConnectionStatus(false);
    };
    
    ws.onerror = (error) => {
      console.error('WebSocket error:', error);
      setConnectionStatus(false);
    };
    
    setSocket(ws);
    
    return () => {
      ws.close();
    };
  }, []);

  return (
    <SocketContext.Provider value={{ connectionStatus, lastReport }}>
      {children}
    </SocketContext.Provider>
  );
}

export function useSocket() {
  const context = useContext(SocketContext);
  if (!context) {
    throw new Error("useSocket must be used within a SocketProvider");
  }
  return context;
}

// Update App.tsx to include SocketProvider
export default function useSocketHook() {
  return useSocket();
}
