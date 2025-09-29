import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { Report } from "@shared/schema";
import { useAuth } from "./use-auth";

interface SocketContextType {
  connectionStatus: boolean;
  lastReport: Report | null;
}

const SocketContext = createContext<SocketContextType | null>(null);

export function SocketProvider({ children }: { children: ReactNode }) {
  const [connectionStatus, setConnectionStatus] = useState(false);
  const [lastReport, setLastReport] = useState<Report | null>(null);
  const [socket, setSocket] = useState<WebSocket | null>(null);
  const { user } = useAuth();

  useEffect(() => {
    // Only connect WebSocket if user is authenticated
    if (!user) {
      setConnectionStatus(false);
      if (socket) {
        socket.close();
        setSocket(null);
      }
      return;
    }

    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    
    // Get session cookie for WebSocket authentication
    const getSessionToken = () => {
      console.log('All cookies:', document.cookie);
      const cookies = document.cookie.split(';');
      for (let cookie of cookies) {
        const [name, value] = cookie.trim().split('=');
        console.log('Cookie:', name, '=', value);
        if (name === 'connect.sid') {
          const decodedValue = decodeURIComponent(value);
          console.log('Found session token:', decodedValue);
          return decodedValue;
        }
      }
      console.log('No connect.sid cookie found');
      return null;
    };

    const sessionToken = getSessionToken();
    if (!sessionToken) {
      console.error('No session token found for WebSocket authentication');
      setConnectionStatus(false);
      return;
    }

    // Use current page's host and port for WebSocket connection
    const wsUrl = `${protocol}//${window.location.host}/ws?sessionToken=${encodeURIComponent(sessionToken)}`;
    
    console.log('Attempting WebSocket connection to:', wsUrl.replace(/sessionToken=[^&]+/, 'sessionToken=***'));
    console.log('Session token found:', sessionToken ? 'YES' : 'NO');
    console.log('Current host:', window.location.host);
    console.log('Full WebSocket URL:', wsUrl.replace(/sessionToken=([^&]+)/, 'sessionToken=***'));
    
    const ws = new WebSocket(wsUrl);
    
    ws.onopen = () => {
      console.log('WebSocket connected with authentication');
      setConnectionStatus(true);
    };
    
    ws.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data);
        
        // Dispatch custom event for all WebSocket messages so components can subscribe
        window.dispatchEvent(new CustomEvent('websocket-message', { detail: message }));
        
        // Handle specific message types for existing functionality
        if (message.type === 'NEW_REPORT') {
          setLastReport({
            ...message.data,
            time: new Date(message.data.time),
            createdAt: new Date(message.data.createdAt),
          });
        } else if (message.type === 'DATA_CLEARED') {
          setLastReport(null);
          console.log('Data cleared event received');
        }
      } catch (error) {
        console.error('Error parsing WebSocket message:', error);
      }
    };
    
    ws.onclose = (event) => {
      console.log('WebSocket disconnected:', event.code, event.reason);
      setConnectionStatus(false);
      
      if (event.code === 1008) {
        console.error('WebSocket authentication failed');
      }
    };
    
    ws.onerror = (error) => {
      console.error('WebSocket error:', error);
      setConnectionStatus(false);
    };
    
    setSocket(ws);
    
    return () => {
      ws.close();
    };
  }, [user]); // Re-run effect when user authentication status changes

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
