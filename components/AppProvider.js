'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  DEFAULT_SETTINGS,
  sanitizeSettings,
  SETTINGS_STORAGE_KEY,
} from '@/lib/settings';

const AppContext = createContext(null);

export function AppProvider({ children }) {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [googleConfigured, setGoogleConfigured] = useState(false);
  const [adminPasswordLoginConfigured, setAdminPasswordLoginConfigured] = useState(false);
  const [demoRoleSwitchEnabled, setDemoRoleSwitchEnabled] = useState(false);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [settingsDrawerOpen, setSettingsDrawerOpen] = useState(false);

  const refreshSession = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/me', { cache: 'no-store' });
      const data = await res.json();
      setUser(data.user || null);
      setGoogleConfigured(Boolean(data.googleConfigured));
      setAdminPasswordLoginConfigured(Boolean(data.adminPasswordLoginConfigured));
      setDemoRoleSwitchEnabled(Boolean(data.demoRoleSwitchEnabled));
    } catch {
      setUser(null);
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve()
      .then(() => {
        if (cancelled) return;
        try {
          const saved = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
          if (saved) {
            const parsed = sanitizeSettings(JSON.parse(saved));
            setSettings(parsed);
            document.documentElement.classList.toggle('dark', parsed.theme === 'dark');
          }
        } catch {
          // ignore corrupted storage
        }
      });

    fetch('/api/auth/me', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        setUser(data.user || null);
        setGoogleConfigured(Boolean(data.googleConfigured));
        setAdminPasswordLoginConfigured(Boolean(data.adminPasswordLoginConfigured));
        setDemoRoleSwitchEnabled(Boolean(data.demoRoleSwitchEnabled));
      })
      .catch(() => {
        if (!cancelled) setUser(null);
      })
      .finally(() => {
        if (!cancelled) setAuthLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', settings.theme === 'dark');
  }, [settings.theme]);

  const updateSettings = useCallback((patch) => {
    setSettings((prev) => {
      const next = sanitizeSettings({ ...prev, ...patch });
      try {
        window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore quota error
      }
      document.documentElement.classList.toggle('dark', next.theme === 'dark');
      return next;
    });
  }, []);

  const toggleTheme = useCallback(() => {
    setSettings((prev) => {
      const nextTheme = prev.theme === 'dark' ? 'light' : 'dark';
      const next = { ...prev, theme: nextTheme };
      try {
        window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      document.documentElement.classList.toggle('dark', nextTheme === 'dark');
      return next;
    });
  }, []);

  const switchDemoRole = useCallback(async (role) => {
    const res = await fetch('/api/auth/demo-role', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Demo role switch failed');
    }
    setUser(data.user || null);
    return data.user;
  }, []);

  const loginAdminWithPassword = useCallback(async (email, password) => {
    const res = await fetch('/api/auth/admin-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Admin sign-in failed');
    }
    setUser(data.user || null);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    setUser(null);
  }, []);

  return (
    <AppContext.Provider
      value={{
        user,
        authLoading,
        googleConfigured,
        adminPasswordLoginConfigured,
        demoRoleSwitchEnabled,
        settings,
        updateSettings,
        toggleTheme,
        switchDemoRole,
        loginAdminWithPassword,
        logout,
        refreshSession,
        settingsDrawerOpen,
        setSettingsDrawerOpen,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
