import { useCallback, useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { BarChart3, Check, Layers, Palette, Sliders } from 'lucide-react';
import {
  DEFAULT_LAYOUTS,
  DEFAULT_PROFILES,
  DEFAULT_SETTINGS,
  type AlertEvent,
  type AppSettings,
  type HardwareSnapshot,
  type MonitorInfo,
  type NotchLayout,
  type NotchProfile,
} from '../types';
import { isTauriRuntime } from '../lib/format';
import { I18nProvider, useI18n } from '../i18n';
import { TopPillNav, type TopNavItem } from '../components/ui/TopPillNav';
import { CarbonAnalyticsView } from '../components/carbon/CarbonAnalyticsView';
import { CarbonShell } from '../components/carbon/CarbonShell';
import { AnalyticsTab } from './AnalyticsTab';
import { DesignPage } from './DesignPage';
import { SystemPage } from './SystemPage';

type StudioPage = 'analytics' | 'design' | 'system';

function normalizePage(raw: string | null | undefined): StudioPage {
  switch (raw) {
    case 'design':
    case 'layout':
    case 'appearance':
    case 'position':
      return 'design';
    case 'system':
    case 'profiles':
    case 'alerts':
    case 'monitoring':
    case 'behavior':
      return 'system';
    default:
      return 'analytics';
  }
}

function readInitialPage(): StudioPage {
  if (typeof window === 'undefined') return 'analytics';
  return normalizePage(new URLSearchParams(window.location.search).get('tab'));
}

function resolveWorkspaceTheme(mode: AppSettings['studio_theme']): 'dark' | 'light' {
  if (mode === 'system') {
    return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  return mode;
}

function StudioContent({
  settings,
  monitors,
  snapshot,
  layouts,
  profiles,
  recentAlerts,
  statusMsg,
  onSave,
  onResetPosition,
  onSelectLayout,
  onSaveLayout,
  onDeleteLayout,
  onApplyProfile,
  onSaveProfile,
  onDeleteProfile,
  onExportProfileJson,
  onImportProfileJson,
  onTestAlert,
  onClearRecentAlerts,
}: {
  settings: AppSettings;
  monitors: MonitorInfo[];
  snapshot: HardwareSnapshot | null;
  layouts: NotchLayout[];
  profiles: NotchProfile[];
  recentAlerts: AlertEvent[];
  statusMsg: { kind: 'ok' | 'err'; text: string } | null;
  onSave: (next: AppSettings) => void;
  onResetPosition: () => void;
  onSelectLayout: (id: string) => void;
  onSaveLayout: (layout: NotchLayout) => void;
  onDeleteLayout: (id: string) => void;
  onApplyProfile: (id: string) => void;
  onSaveProfile: (profile: NotchProfile) => void;
  onDeleteProfile: (id: string) => void;
  onExportProfileJson: (id: string) => Promise<string>;
  onImportProfileJson: (raw: string) => Promise<NotchProfile>;
  onTestAlert: () => void;
  onClearRecentAlerts: () => void;
}) {
  const { t, dir } = useI18n();
  const [page, setPage] = useState<StudioPage>(readInitialPage);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    const unlistenNav = listen<string>('studio://navigate', (ev) => {
      setPage(normalizePage(ev.payload));
    });
    return () => {
      unlistenNav.then((fn) => fn());
    };
  }, []);

  const patch = (partial: Partial<AppSettings>) => {
    onSave({ ...settings, ...partial });
  };

  const activeLayout =
    layouts.find((l) => l.id === settings.active_layout_id) ?? layouts[0] ?? DEFAULT_LAYOUTS[0];

  const navItems: TopNavItem<StudioPage>[] = [
    { id: 'analytics', label: t.tabs.analytics, icon: BarChart3 },
    { id: 'design', label: t.tabs.design, icon: Palette },
    { id: 'system', label: t.tabs.system, icon: Sliders },
  ];

  const effectiveTheme = resolveWorkspaceTheme(settings.studio_theme);
  const skin = settings.studio_skin ?? 'syntrix';

  const designContent = (
    <DesignPage
      settings={settings}
      monitors={monitors}
      snapshot={snapshot}
      layouts={layouts}
      activeLayout={activeLayout}
      onPatch={patch}
      onResetPosition={onResetPosition}
      onSelectLayout={onSelectLayout}
      onSaveLayout={onSaveLayout}
      onDeleteLayout={onDeleteLayout}
    />
  );

  const systemContent = (
    <SystemPage
      settings={settings}
      snapshot={snapshot}
      activeLayout={activeLayout}
      profiles={profiles}
      recentAlerts={recentAlerts}
      onPatch={patch}
      onApplyProfile={onApplyProfile}
      onSaveProfile={onSaveProfile}
      onDeleteProfile={onDeleteProfile}
      onExportJson={onExportProfileJson}
      onImportJson={onImportProfileJson}
      onTestAlert={onTestAlert}
      onClearRecentAlerts={onClearRecentAlerts}
    />
  );

  if (skin === 'carbon') {
    return (
      <CarbonShell
        page={page}
        onSelectPage={setPage}
        settings={settings}
        snapshot={snapshot}
        effectiveTheme={effectiveTheme}
        statusMsg={statusMsg}
        onToggleSkin={(next) => patch({ studio_skin: next })}
        onToggleTheme={(next) => patch({ studio_theme: next })}
        onToggleLanguage={(lang) => patch({ language: lang })}
      >
        {page === 'analytics' && (
          <CarbonAnalyticsView
            settings={settings}
            snapshot={snapshot}
            onPatch={patch}
            onApplyProfile={onApplyProfile}
          />
        )}
        {page === 'design' && designContent}
        {page === 'system' && systemContent}
      </CarbonShell>
    );
  }

  return (
    <div dir={dir} className={`${effectiveTheme} ws-shell flex flex-col lg:h-screen lg:overflow-hidden`}>
      <TopPillNav
        brandTitle={t.studioTitle}
        brandSubtitle={t.studio.subtitle}
        navLabel="Studio navigation"
        items={navItems}
        activeId={page}
        onSelect={setPage}
        themeMode={effectiveTheme}
        onThemeChange={(next) => patch({ studio_theme: next })}
        language={settings.language}
        onLanguageChange={(lang) => patch({ language: lang })}
        actions={
          <div className="flex items-center gap-2">
            {statusMsg && (
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-semibold ${
                  statusMsg.kind === 'ok'
                    ? 'border-emerald-500/30 bg-[var(--ws-accent-soft)] text-[var(--ws-emerald-text)]'
                    : 'border-rose-500/35 bg-rose-500/15 text-[var(--ws-rose-text)]'
                }`}
              >
                {statusMsg.kind === 'ok' && <Check size={12} />}
                {statusMsg.text}
              </span>
            )}
            <button
              type="button"
              data-testid="skin-switcher-btn"
              onClick={() => patch({ studio_skin: 'carbon' })}
              title={t.carbon.switchSkin}
              className="ws-pill-btn inline-flex min-h-[36px] items-center gap-1.5 border border-[var(--ws-border)] bg-[var(--ws-control-bg)] px-3 text-xs font-semibold text-[var(--ws-text-primary)]"
            >
              <Layers size={13} />
              <span>{t.carbon.skinCarbon}</span>
            </button>
          </div>
        }
      />

      {/* Full-width zero-scroll 3-page workspace */}
      <main className="mx-auto flex min-h-0 w-full max-w-[1720px] flex-1 flex-col px-4 pb-3.5 lg:px-5">
        {page === 'analytics' && (
          <AnalyticsTab
            settings={settings}
            snapshot={snapshot}
            recentAlerts={recentAlerts}
            onUpdateSettings={onSave}
          />
        )}

        {page === 'design' && designContent}

        {page === 'system' && systemContent}
      </main>
    </div>
  );
}

export function StudioApp() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [monitors, setMonitors] = useState<MonitorInfo[]>([]);
  const [snapshot, setSnapshot] = useState<HardwareSnapshot | null>(null);
  const [layouts, setLayouts] = useState<NotchLayout[]>(DEFAULT_LAYOUTS);
  const [profiles, setProfiles] = useState<NotchProfile[]>(DEFAULT_PROFILES);
  const [recentAlerts, setRecentAlerts] = useState<AlertEvent[]>([]);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const flashSaved = useCallback((lang: AppSettings['language']) => {
    setStatusMsg({ kind: 'ok', text: lang === 'fa' ? 'ذخیره شد' : 'Saved' });
    window.setTimeout(() => setStatusMsg(null), 1800);
  }, []);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    Promise.all([
      invoke<AppSettings>('get_settings'),
      invoke<MonitorInfo[]>('get_monitors'),
      invoke<HardwareSnapshot | null>('get_snapshot'),
      invoke<NotchLayout[]>('list_layouts'),
      invoke<NotchProfile[]>('list_profiles'),
      invoke<AlertEvent[]>('get_recent_alerts'),
    ])
      .then(([s, m, snap, list, profs, alerts]) => {
        setSettings(s);
        setMonitors(m);
        if (snap) setSnapshot(snap);
        if (list && list.length > 0) setLayouts(list);
        if (profs && profs.length > 0) setProfiles(profs);
        if (alerts) setRecentAlerts(alerts);
      })
      .catch(() => {});

    const unlistenCfg = listen<AppSettings>('settings://updated', (ev) => {
      setSettings(ev.payload);
    });
    const unlistenSnap = listen<HardwareSnapshot>('hardware://snapshot', (ev) => {
      setSnapshot(ev.payload);
    });
    const unlistenLayouts = listen<NotchLayout[]>('layouts://updated', (ev) => {
      if (ev.payload.length > 0) setLayouts(ev.payload);
    });
    const unlistenProfiles = listen<NotchProfile[]>('profiles://updated', (ev) => {
      if (ev.payload.length > 0) setProfiles(ev.payload);
    });
    const unlistenAlerts = listen<AlertEvent>('alerts://triggered', (ev) => {
      setRecentAlerts((prev) => [ev.payload, ...prev].slice(0, 50));
    });
    return () => {
      unlistenCfg.then((fn) => fn());
      unlistenSnap.then((fn) => fn());
      unlistenLayouts.then((fn) => fn());
      unlistenProfiles.then((fn) => fn());
      unlistenAlerts.then((fn) => fn());
    };
  }, []);

  const handleSave = useCallback(
    async (next: AppSettings) => {
      setSettings(next);
      if (!isTauriRuntime()) return;
      try {
        const saved = await invoke<AppSettings>('update_settings', { settings: next });
        setSettings(saved);
        flashSaved(saved.language);
      } catch (err) {
        setStatusMsg({
          kind: 'err',
          text: err instanceof Error ? err.message : String(err),
        });
      }
    },
    [flashSaved],
  );

  const handleSelectLayout = useCallback(async (id: string) => {
    setSettings((prev) => ({ ...prev, active_layout_id: id }));
    if (!isTauriRuntime()) return;
    try {
      const saved = await invoke<AppSettings>('set_active_layout', { id });
      setSettings(saved);
    } catch (err) {
      setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    }
  }, []);

  const handleSaveLayout = useCallback(
    async (layout: NotchLayout) => {
      setLayouts((prev) => {
        const exists = prev.some((l) => l.id === layout.id);
        return exists ? prev.map((l) => (l.id === layout.id ? layout : l)) : [...prev, layout];
      });
      if (!isTauriRuntime()) return;
      try {
        const list = await invoke<NotchLayout[]>('save_layout', { layout });
        setLayouts(list);
        flashSaved(settings.language);
      } catch (err) {
        setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
      }
    },
    [flashSaved, settings.language],
  );

  const handleDeleteLayout = useCallback(async (id: string) => {
    if (id === 'default') return;
    setLayouts((prev) => prev.filter((l) => l.id !== id));
    setSettings((prev) =>
      prev.active_layout_id === id ? { ...prev, active_layout_id: 'default' } : prev,
    );
    if (!isTauriRuntime()) return;
    try {
      const list = await invoke<NotchLayout[]>('delete_layout', { id });
      setLayouts(list);
    } catch (err) {
      setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    }
  }, []);

  const handleReset = useCallback(async () => {
    if (!isTauriRuntime()) return;
    try {
      const saved = await invoke<AppSettings>('reset_position');
      setSettings(saved);
    } catch {
      // Handled via status banner on save path
    }
  }, []);

  const handleApplyProfile = useCallback(
    async (id: string) => {
      const local = profiles.find((p) => p.id === id);
      if (local) {
        setSettings((prev) => ({
          ...prev,
          active_profile_id: local.id,
          active_layout_id: local.layout.id,
          position: local.position,
        }));
      }
      if (!isTauriRuntime()) return;
      try {
        const saved = await invoke<AppSettings>('apply_profile', { id });
        setSettings(saved);
        flashSaved(saved.language);
      } catch (err) {
        setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
      }
    },
    [profiles, flashSaved],
  );

  const handleSaveProfile = useCallback(
    async (profile: NotchProfile) => {
      setProfiles((prev) => [...prev.filter((p) => p.id !== profile.id), profile]);
      if (!isTauriRuntime()) return;
      try {
        const list = await invoke<NotchProfile[]>('save_profile', { profile });
        setProfiles(list);
        flashSaved(settings.language);
      } catch (err) {
        setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
      }
    },
    [flashSaved, settings.language],
  );

  const handleDeleteProfile = useCallback(async (id: string) => {
    setProfiles((prev) => prev.filter((p) => p.id !== id));
    if (!isTauriRuntime()) return;
    try {
      const list = await invoke<NotchProfile[]>('delete_profile', { id });
      setProfiles(list);
    } catch (err) {
      setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    }
  }, []);

  const handleExportProfileJson = useCallback(
    async (id: string): Promise<string> => {
      if (isTauriRuntime()) {
        return invoke<string>('export_profile_json', { id });
      }
      const p = profiles.find((x) => x.id === id);
      if (!p) throw new Error('Profile not found');
      return JSON.stringify({ schema_version: 1, exported_at_ms: Date.now(), profile: p }, null, 2);
    },
    [profiles],
  );

  const handleImportProfileJson = useCallback(async (rawJson: string): Promise<NotchProfile> => {
    if (isTauriRuntime()) {
      return invoke<NotchProfile>('import_profile_json', { rawJson });
    }
    const parsed = JSON.parse(rawJson);
    if (parsed?.schema_version !== 1 || !parsed?.profile?.name) {
      throw new Error('Invalid profile JSON schema');
    }
    const imported: NotchProfile = { ...parsed.profile, is_builtin: false };
    setProfiles((prev) => [...prev.filter((p) => p.id !== imported.id), imported]);
    return imported;
  }, []);

  const handleTestAlert = useCallback(async () => {
    if (isTauriRuntime()) {
      await invoke('trigger_test_alert').catch(() => {});
      return;
    }
    const ev: AlertEvent = {
      id: `test-${Date.now()}`,
      rule_id: 'rule-cpu-temp',
      metric: 'cpu_temp',
      severity: 'warning',
      current_value: 83,
      threshold: 80,
      unit: '°C',
      title: 'NotchFlow Warning: Test Alert',
      message: 'Alert pipeline verified.',
      temp_expand_notch: true,
      duration_secs: 6,
      triggered_at_ms: Date.now(),
    };
    setRecentAlerts((prev) => [ev, ...prev]);
  }, []);

  const handleClearRecentAlerts = useCallback(async () => {
    setRecentAlerts([]);
    if (isTauriRuntime()) {
      await invoke('clear_recent_alerts').catch(() => {});
    }
  }, []);

  return (
    <I18nProvider language={settings.language} applyDocumentDir>
      <StudioContent
        settings={settings}
        monitors={monitors}
        snapshot={snapshot}
        layouts={layouts}
        profiles={profiles}
        recentAlerts={recentAlerts}
        statusMsg={statusMsg}
        onSave={handleSave}
        onResetPosition={handleReset}
        onSelectLayout={handleSelectLayout}
        onSaveLayout={handleSaveLayout}
        onDeleteLayout={handleDeleteLayout}
        onApplyProfile={handleApplyProfile}
        onSaveProfile={handleSaveProfile}
        onDeleteProfile={handleDeleteProfile}
        onExportProfileJson={handleExportProfileJson}
        onImportProfileJson={handleImportProfileJson}
        onTestAlert={handleTestAlert}
        onClearRecentAlerts={handleClearRecentAlerts}
      />
    </I18nProvider>
  );
}
