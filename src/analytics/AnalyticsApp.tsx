import { useCallback, useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { BarChart3, Settings } from 'lucide-react';
import {
  DEFAULT_SETTINGS,
  type AlertEvent,
  type AnalyticsPayload,
  type AppSettings,
  type HardwareSnapshot,
} from '../types';
import { isTauriRuntime } from '../lib/format';
import { I18nProvider, useI18n } from '../i18n';
import { TopPillNav } from '../components/ui/TopPillNav';
import { AnalyticsTab } from '../studio/AnalyticsTab';

function resolveWorkspaceTheme(mode: AppSettings['studio_theme']): 'dark' | 'light' {
  if (mode === 'system') {
    return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  return mode;
}

export interface AnalyticsAppProps {
  initialSettings?: AppSettings;
  initialPayload?: AnalyticsPayload | null;
  initialSnapshot?: HardwareSnapshot | null;
}

function StandaloneAnalyticsShell({
  settings,
  snapshot,
  recentAlerts,
  initialPayload,
  onToggleLanguage,
  onToggleTheme,
  onUpdateSettings,
}: {
  settings: AppSettings;
  snapshot: HardwareSnapshot | null;
  recentAlerts: AlertEvent[];
  initialPayload: AnalyticsPayload | null;
  onToggleLanguage: (lang: 'en' | 'fa') => void;
  onToggleTheme: (next: 'dark' | 'light') => void;
  onUpdateSettings: (next: AppSettings) => void;
}) {
  const { t, dir } = useI18n();
  const effectiveTheme = resolveWorkspaceTheme(settings.studio_theme);

  return (
    <div dir={dir} className={`${effectiveTheme} ws-shell flex h-screen flex-col overflow-hidden`}>
      <TopPillNav
        brandTitle={t.appName}
        brandSubtitle={t.analytics.subtitle}
        navLabel="Analytics navigation"
        items={[{ id: 'analytics', label: t.analytics.overviewTab, icon: BarChart3 }]}
        activeId="analytics"
        onSelect={() => {}}
        themeMode={effectiveTheme}
        onThemeChange={onToggleTheme}
        language={settings.language}
        onLanguageChange={onToggleLanguage}
        cta={{
          label: t.openStudio,
          icon: Settings,
          onClick: () => {
            if (isTauriRuntime()) invoke('open_studio').catch(() => {});
          },
        }}
      />
      <main className="mx-auto flex min-h-0 w-full max-w-[1600px] flex-1 flex-col px-4 pb-3.5 lg:px-5">
        <AnalyticsTab
          settings={settings}
          snapshot={snapshot}
          recentAlerts={recentAlerts}
          initialPayload={initialPayload}
          onUpdateSettings={onUpdateSettings}
        />
      </main>
    </div>
  );
}

export function AnalyticsApp({
  initialSettings = DEFAULT_SETTINGS,
  initialPayload = null,
  initialSnapshot = null,
}: AnalyticsAppProps = {}) {
  const [settings, setSettings] = useState<AppSettings>(initialSettings);
  const [snapshot, setSnapshot] = useState<HardwareSnapshot | null>(initialSnapshot);
  const [recentAlerts, setRecentAlerts] = useState<AlertEvent[]>([]);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    Promise.all([
      invoke<AppSettings>('get_settings'),
      invoke<HardwareSnapshot | null>('get_snapshot'),
      invoke<AlertEvent[]>('get_recent_alerts'),
    ])
      .then(([s, snap, alerts]) => {
        setSettings(s);
        if (snap) setSnapshot(snap);
        if (alerts) setRecentAlerts(alerts);
      })
      .catch(() => {});

    const unlistenCfg = listen<AppSettings>('settings://updated', (ev) => setSettings(ev.payload));
    const unlistenSnap = listen<HardwareSnapshot>('hardware://snapshot', (ev) =>
      setSnapshot(ev.payload),
    );
    const unlistenAlerts = listen<AlertEvent>('alerts://triggered', (ev) =>
      setRecentAlerts((prev) => [ev.payload, ...prev].slice(0, 50)),
    );
    return () => {
      unlistenCfg.then((fn) => fn());
      unlistenSnap.then((fn) => fn());
      unlistenAlerts.then((fn) => fn());
    };
  }, []);

  const persist = useCallback(async (next: AppSettings) => {
    setSettings(next);
    if (isTauriRuntime()) {
      try {
        const saved = await invoke<AppSettings>('update_settings', { settings: next });
        setSettings(saved);
      } catch {
        // Keep local UI responsive.
      }
    }
  }, []);

  return (
    <I18nProvider language={settings.language} applyDocumentDir>
      <StandaloneAnalyticsShell
        settings={settings}
        snapshot={snapshot}
        recentAlerts={recentAlerts}
        initialPayload={initialPayload}
        onToggleLanguage={(lang) => void persist({ ...settings, language: lang })}
        onToggleTheme={(next) => void persist({ ...settings, studio_theme: next })}
        onUpdateSettings={(next) => void persist(next)}
      />
    </I18nProvider>
  );
}
