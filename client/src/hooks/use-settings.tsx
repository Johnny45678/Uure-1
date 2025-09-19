import { createContext, useContext, useEffect, useState, ReactNode } from "react";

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

interface SettingsContextType {
  settings: UserSettings;
  updateSetting: <K extends keyof UserSettings>(key: K, value: UserSettings[K]) => void;
  resetSettings: () => void;
  saveSettings: () => Promise<void>;
  hasChanges: boolean;
}

const SettingsContext = createContext<SettingsContextType | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<UserSettings>(defaultSettings);
  const [hasChanges, setHasChanges] = useState(false);

  // Load settings from localStorage on mount
  useEffect(() => {
    const savedSettings = localStorage.getItem('userSettings');
    if (savedSettings) {
      try {
        const parsed = JSON.parse(savedSettings);
        setSettings({ ...defaultSettings, ...parsed });
      } catch (error) {
        console.error('Failed to parse saved settings:', error);
      }
    }
  }, []);

  // Apply theme setting whenever it changes
  useEffect(() => {
    if (settings.theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else if (settings.theme === 'light') {
      document.documentElement.classList.remove('dark');
    } else {
      // System theme - check user's system preference
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      if (prefersDark) {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
    }
  }, [settings.theme]);

  const updateSetting = <K extends keyof UserSettings>(key: K, value: UserSettings[K]) => {
    setSettings(prev => ({ ...prev, [key]: value }));
    setHasChanges(true);
  };

  const resetSettings = () => {
    setSettings(defaultSettings);
    setHasChanges(true);
  };

  const saveSettings = async () => {
    try {
      localStorage.setItem('userSettings', JSON.stringify(settings));
      setHasChanges(false);
    } catch (error) {
      console.error('Failed to save settings:', error);
      throw error;
    }
  };

  return (
    <SettingsContext.Provider value={{
      settings,
      updateSetting,
      resetSettings,
      saveSettings,
      hasChanges
    }}>
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  const context = useContext(SettingsContext);
  if (!context) {
    throw new Error("useSettings must be used within a SettingsProvider");
  }
  return context;
}