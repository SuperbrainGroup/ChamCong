import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { platformApi, PlatformSettings } from '../api/client';
import { getSidebarTheme } from '../utils/sidebarTheme';

interface PlatformContextType {
  settings: PlatformSettings;
  loading: boolean;
  refreshSettings: () => Promise<void>;
  updateSettings: (newSettings: PlatformSettings) => Promise<void>;
}

const defaultSettings: PlatformSettings = {
  siteTitle: 'Hệ Thống Chấm Công Thông Minh',
  siteSubtitle: 'Nền tảng Quản trị Chấm công & Nhân sự Doanh nghiệp',
  logoUrl: '',
  faviconUrl: '',
  copyrightText: '© 2026 Bản quyền thuộc về Nền tảng Chấm công Doanh nghiệp.',
  brandColor: '#3B82F6',
  sidebarColor: '#FFFFFF'
};

const PlatformContext = createContext<PlatformContextType>({
  settings: defaultSettings,
  loading: true,
  refreshSettings: async () => {},
  updateSettings: async () => {}
});

export const PlatformProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [settings, setSettings] = useState<PlatformSettings>(() => {
    try {
      const cached = localStorage.getItem('platform_settings');
      if (cached) return JSON.parse(cached);
    } catch {
      // ignore
    }
    return defaultSettings;
  });
  const [loading, setLoading] = useState<boolean>(true);

  const applyPlatformMeta = useCallback((data: PlatformSettings) => {
    if (data.siteTitle) {
      document.title = data.siteTitle;
    }
    if (data.faviconUrl) {
      let link: HTMLLinkElement | null = document.querySelector("link[rel*='icon']");
      if (!link) {
        link = document.createElement('link');
        link.rel = 'shortcut icon';
        document.getElementsByTagName('head')[0].appendChild(link);
      }
      link.href = data.faviconUrl;
    }
    if (data.brandColor) {
      document.documentElement.style.setProperty('--primary-brand', data.brandColor);
    }
    const sbTheme = getSidebarTheme(data.sidebarColor, data.brandColor);
    document.documentElement.style.setProperty('--sidebar-bg', sbTheme.bg);
    document.documentElement.style.setProperty('--sidebar-color', sbTheme.itemColor);
    document.documentElement.style.setProperty('--sidebar-scroll-thumb', sbTheme.scrollThumb);
    document.documentElement.style.setProperty('--sidebar-scroll-thumb-hover', sbTheme.scrollThumbHover);
    document.documentElement.style.setProperty('--sidebar-scroll-track', sbTheme.scrollTrack);
  }, []);

  const refreshSettings = useCallback(async () => {
    try {
      const data = await platformApi.getSettings();
      setSettings(data);
      localStorage.setItem('platform_settings', JSON.stringify(data));
      applyPlatformMeta(data);
    } catch (err) {
      console.warn('Không thể tải platform settings từ server, dùng cache hoặc mặc định:', err);
    } finally {
      setLoading(false);
    }
  }, [applyPlatformMeta]);

  const updateSettings = useCallback(async (newSettings: PlatformSettings) => {
    const updated = await platformApi.updateSettings(newSettings);
    setSettings(updated);
    localStorage.setItem('platform_settings', JSON.stringify(updated));
    applyPlatformMeta(updated);
  }, [applyPlatformMeta]);

  useEffect(() => {
    applyPlatformMeta(settings);
    refreshSettings();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const contextValue = useMemo<PlatformContextType>(
    () => ({ settings, loading, refreshSettings, updateSettings }),
    [settings, loading, refreshSettings, updateSettings]
  );

  return (
    <PlatformContext.Provider value={contextValue}>
      {children}
    </PlatformContext.Provider>
  );
};

export const usePlatform = () => useContext(PlatformContext);
