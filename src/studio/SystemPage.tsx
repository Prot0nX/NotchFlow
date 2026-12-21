import { useState } from 'react';
import {
  Activity,
  Bell,
  BellRing,
  Check,
  Copy,
  Download,
  FileJson,
  Layers,
  Plus,
  Radio,
  ShieldCheck,
  Sliders,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AlertConfig,
  AlertEvent,
  AlertRule,
  AppSettings,
  HardwareSnapshot,
  NotchLayout,
  NotchProfile,
} from '../types';
import { useI18n } from '../i18n';
import { BentoCard, ToggleSwitch } from '../components/ui/WorkspacePrimitives';

interface SystemPageProps {
  settings: AppSettings;
  snapshot: HardwareSnapshot | null;
  activeLayout: NotchLayout;
  profiles: NotchProfile[];
  recentAlerts: AlertEvent[];
  onPatch: (partial: Partial<AppSettings>) => void;
  onApplyProfile: (id: string) => void;
  onSaveProfile: (profile: NotchProfile) => void;
  onDeleteProfile: (id: string) => void;
  onExportJson: (id: string) => Promise<string>;
  onImportJson: (rawJson: string) => Promise<NotchProfile>;
  onTestAlert: () => void;
  onClearRecentAlerts: () => void;
}

function makeProfileId(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
  return `${slug || 'profile'}-${Date.now().toString(36)}`;
}

/**
 * Unified System page merging Profiles + Alerts + Monitoring + Behavior
 * into a balanced, zero-scroll 3-column Bento workspace.
 */
export function SystemPage({
  settings,
  snapshot,
  activeLayout,
  profiles,
  recentAlerts,
  onPatch,
  onApplyProfile,
  onSaveProfile,
  onDeleteProfile,
  onExportJson,
  onImportJson,
  onTestAlert,
  onClearRecentAlerts,
}: SystemPageProps) {
  const { t } = useI18n();
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [jsonBuffer, setJsonBuffer] = useState('');
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const handleCreateProfile = () => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    const id = makeProfileId(trimmed);
    const created: NotchProfile = {
      id,
      name: trimmed.slice(0, 60),
      description: newDesc.trim().slice(0, 200),
      preset_kind: 'custom',
      is_builtin: false,
      position: settings.position,
      layout: { ...activeLayout, id: `${id}-layout`, is_builtin: false },
      sensor_colors: settings.sensor_colors,
      appearance: settings.appearance,
      polling_interval_ms: settings.polling_interval_ms,
      ui_refresh_ms: settings.ui_refresh_ms,
      temp_unit: settings.temp_unit,
      network_unit: settings.network_unit,
      alerts: settings.alerts,
      updated_at_ms: Date.now(),
    };
    onSaveProfile(created);
    setNewName('');
    setNewDesc('');
  };

  const handleExport = async (id: string) => {
    try {
      const json = await onExportJson(id);
      setJsonBuffer(json);
      setFeedback(null);
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : t.profiles.invalidJson,
      });
    }
  };

  const handleImport = async () => {
    if (!jsonBuffer.trim()) return;
    try {
      await onImportJson(jsonBuffer);
      setFeedback({ kind: 'ok', text: t.profiles.importSuccess });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : t.profiles.invalidJson,
      });
    }
  };

  const handleCopy = async () => {
    if (!jsonBuffer) return;
    try {
      await navigator.clipboard?.writeText(jsonBuffer);
      setFeedback({ kind: 'ok', text: t.profiles.copied });
    } catch {
      // Clipboard may be unavailable in test environments.
    }
  };

  const updateAlerts = (next: AlertConfig) => onPatch({ alerts: next });
  const updateRule = (id: string, patch: Partial<AlertRule>) => {
    updateAlerts({
      ...settings.alerts,
      rules: settings.alerts.rules.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    });
  };

  const behaviorToggles = [
    ['always_on_top', t.studio.alwaysOnTop],
    ['expand_on_hover', t.studio.expandHover],
    ['expand_on_click', t.studio.expandClick],
    ['keep_expanded', t.studio.keepExpanded],
    ['auto_hide', t.studio.autoHide],
    ['click_through_mode', t.studio.clickThrough],
    ['start_with_windows', t.studio.startWindows],
  ] as const;

  const fullscreenModes = [
    ['always_show', t.studio.fullscreenAlwaysShow],
    ['auto_hide', t.studio.fullscreenAutoHide],
    ['hide', t.studio.fullscreenHide],
  ] as const;
  const activeFullscreenBehavior =
    settings.fullscreen_behavior ?? (settings.hide_on_fullscreen ? 'hide' : 'always_show');

  return (
    <div className="grid h-full min-h-0 gap-3 lg:grid-cols-12" data-testid="system-page">
      {/* Column 1: Profiles & Presets + JSON Import/Export */}
      <div className="flex min-h-0 flex-col gap-3 lg:col-span-4">
        <BentoCard
          title={t.profiles.title}
          icon={<Layers size={14} />}
          className="min-h-0 flex-1"
          bodyClassName="flex min-h-0 flex-col gap-2"
        >
          <div className="grid min-h-0 flex-1 grid-cols-2 gap-1.5 overflow-y-auto pr-0.5" data-testid="profiles-grid">
            {profiles.map((p) => {
              const isActive = settings.active_profile_id === p.id;
              return (
                <section
                  key={p.id}
                  className={`ws-tile flex flex-col justify-between gap-1.5 p-2.5 ${
                    isActive ? 'ws-glow-emerald' : ''
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-1">
                      <h3 className="truncate text-[11.5px] font-semibold text-[var(--ws-text-primary)]">
                        {p.name}
                      </h3>
                      {isActive && (
                        <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-[var(--ws-accent)] px-1.5 py-0.5 text-[8.5px] font-bold text-[var(--ws-accent-fg)]">
                          <Check size={8} />
                          {t.profiles.active}
                        </span>
                      )}
                    </div>
                    <div className="telemetry-value mt-0.5 text-[9.5px] text-[var(--ws-text-muted)]">
                      {p.layout.widgets.length}w · {p.polling_interval_ms}ms
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onApplyProfile(p.id)}
                      className="studio-control min-h-[28px] flex-1 px-2 text-[10.5px] font-semibold text-[var(--ws-accent-bright)]"
                    >
                      {t.profiles.apply}
                    </button>
                    <button
                      type="button"
                      aria-label={`${t.profiles.exportJson} ${p.name}`}
                      onClick={() => handleExport(p.id)}
                      className="studio-control flex h-[28px] w-[28px] min-h-[28px] min-w-[28px] items-center justify-center p-0"
                    >
                      <Download size={12} />
                    </button>
                    {!p.is_builtin && (
                      <button
                        type="button"
                        aria-label={`${t.profiles.delete} ${p.name}`}
                        onClick={() => onDeleteProfile(p.id)}
                        className="studio-control flex h-[28px] w-[28px] min-h-[28px] min-w-[28px] items-center justify-center p-0 text-[var(--ws-rose-text)]"
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                </section>
              );
            })}
          </div>

          <div className="grid shrink-0 grid-cols-[1fr_1fr_auto] gap-1.5 border-t border-[var(--ws-border)] pt-2">
            <input
              type="text"
              maxLength={60}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={t.profiles.namePlaceholder}
              className="studio-control min-h-[32px] w-full px-2 text-[11px]"
            />
            <input
              type="text"
              maxLength={200}
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder={t.profiles.descPlaceholder}
              className="studio-control min-h-[32px] w-full px-2 text-[11px]"
            />
            <button
              type="button"
              onClick={handleCreateProfile}
              disabled={!newName.trim()}
              className="ws-cta-btn inline-flex min-h-[32px] items-center gap-1 px-3 text-[11px] font-bold disabled:opacity-40"
            >
              <Plus size={12} />
              {t.profiles.saveBtn}
            </button>
          </div>
        </BentoCard>

        <BentoCard
          title={t.profiles.ioTitle}
          icon={<FileJson size={14} />}
          className="shrink-0"
          bodyClassName="space-y-1.5"
          action={
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleCopy}
                disabled={!jsonBuffer}
                className="studio-control inline-flex min-h-[26px] items-center gap-1 px-2 text-[10px] disabled:opacity-40"
              >
                <Copy size={11} />
                {t.profiles.copyJson}
              </button>
              <button
                type="button"
                onClick={handleImport}
                disabled={!jsonBuffer.trim()}
                className="studio-control inline-flex min-h-[26px] items-center gap-1 px-2 text-[10px] font-semibold text-[var(--ws-accent-bright)] disabled:opacity-40"
              >
                <Upload size={11} />
                {t.profiles.importBtn}
              </button>
            </div>
          }
        >
          <textarea
            dir="ltr"
            rows={4}
            value={jsonBuffer}
            onChange={(e) => setJsonBuffer(e.target.value)}
            placeholder={t.profiles.importPlaceholder}
            className="telemetry-value w-full resize-none rounded-[12px] border border-[var(--ws-border)] bg-[var(--ws-input-bg)] p-2 font-mono text-[10px] text-[var(--ws-text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--ws-accent-bright)]"
          />
          {feedback && (
            <p
              role="status"
              className={`text-[10.5px] font-semibold ${
                feedback.kind === 'ok' ? 'text-[var(--ws-emerald-text)]' : 'text-[var(--ws-rose-text)]'
              }`}
            >
              {feedback.text}
            </p>
          )}
        </BentoCard>
      </div>

      {/* Column 2: Alert Rules (6 compact cards) + Recent Alert Log */}
      <div className="flex min-h-0 flex-col gap-3 lg:col-span-4">
        <BentoCard
          title={t.tabs.alerts}
          icon={<Bell size={14} />}
          className="min-h-0 flex-1"
          bodyClassName="flex min-h-0 flex-col gap-2"
          action={
            <div className="flex items-center gap-2">
              <ToggleSwitch
                ariaLabel={t.alerts.globalEnable}
                checked={settings.alerts.global_enabled}
                onChange={(checked) => updateAlerts({ ...settings.alerts, global_enabled: checked })}
              />
              <button
                type="button"
                onClick={onTestAlert}
                className="studio-control inline-flex min-h-[28px] items-center gap-1 px-2.5 text-[10px] font-semibold text-[var(--ws-amber-text)]"
              >
                <BellRing size={12} />
                {t.alerts.testAlert}
              </button>
            </div>
          }
        >
          <div className="grid min-h-0 flex-1 gap-1.5 overflow-y-auto pr-0.5">
            {settings.alerts.rules.map((rule) => (
              <section
                key={rule.id}
                className={`ws-tile space-y-1.5 p-2.5 ${
                  rule.enabled ? 'ws-glow-cyan' : 'opacity-70'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[11px] font-semibold text-[var(--ws-text-primary)]">
                    {t.alerts.metrics[rule.metric]}
                  </span>
                  <ToggleSwitch
                    ariaLabel={t.alerts.metrics[rule.metric]}
                    checked={rule.enabled}
                    onChange={(checked) => updateRule(rule.id, { enabled: checked })}
                  />
                </div>
                <div className="grid grid-cols-4 gap-1 text-[9.5px]">
                  <input
                    type="number"
                    dir="ltr"
                    aria-label={t.alerts.warning}
                    title={t.alerts.warning}
                    value={rule.warning_threshold}
                    onChange={(e) =>
                      updateRule(rule.id, { warning_threshold: Number(e.target.value) || 0 })
                    }
                    className="studio-control telemetry-value min-h-[26px] w-full px-1.5 text-[10.5px] text-[var(--ws-amber-text)]"
                  />
                  <input
                    type="number"
                    dir="ltr"
                    aria-label={t.alerts.critical}
                    title={t.alerts.critical}
                    value={rule.critical_threshold}
                    onChange={(e) =>
                      updateRule(rule.id, { critical_threshold: Number(e.target.value) || 0 })
                    }
                    className="studio-control telemetry-value min-h-[26px] w-full px-1.5 text-[10.5px] text-[var(--ws-rose-text)]"
                  />
                  <input
                    type="number"
                    dir="ltr"
                    aria-label={t.alerts.duration}
                    title={t.alerts.duration}
                    min={2}
                    max={30}
                    value={rule.duration_secs}
                    onChange={(e) =>
                      updateRule(rule.id, { duration_secs: Number(e.target.value) || 2 })
                    }
                    className="studio-control telemetry-value min-h-[26px] w-full px-1.5 text-[10.5px]"
                  />
                  <input
                    type="number"
                    dir="ltr"
                    aria-label={t.alerts.cooldown}
                    title={t.alerts.cooldown}
                    min={5}
                    max={3600}
                    value={rule.cooldown_secs}
                    onChange={(e) =>
                      updateRule(rule.id, { cooldown_secs: Number(e.target.value) || 5 })
                    }
                    className="studio-control telemetry-value min-h-[26px] w-full px-1.5 text-[10.5px]"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5 text-[9.5px]">
                  {(
                    [
                      ['sound_enabled', t.alerts.sound],
                      ['windows_notification', t.alerts.toast],
                      ['temp_expand_notch', t.alerts.expandNotch],
                    ] as const
                  ).map(([field, label]) => (
                    <button
                      key={field}
                      type="button"
                      aria-pressed={rule[field]}
                      onClick={() => updateRule(rule.id, { [field]: !rule[field] })}
                      className={`cursor-pointer rounded-full border px-2 py-0.5 font-medium ${
                        rule[field]
                          ? 'border-[var(--ws-border-strong)] bg-[var(--ws-accent-soft)] text-[var(--ws-accent-bright)]'
                          : 'border-[var(--ws-border)] bg-[var(--ws-control-bg)] text-[var(--ws-text-muted)]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </BentoCard>

        <BentoCard
          title={t.alerts.recentTitle}
          icon={<BellRing size={14} />}
          className="shrink-0"
          bodyClassName="max-h-[120px] overflow-y-auto"
          action={
            <button
              type="button"
              onClick={onClearRecentAlerts}
              className="studio-control inline-flex min-h-[26px] items-center gap-1 px-2 text-[10px] text-[var(--ws-text-secondary)]"
            >
              <Trash2 size={11} />
              {t.alerts.clearLog}
            </button>
          }
        >
          {recentAlerts.length === 0 ? (
            <p className="py-3 text-center text-[11px] text-[var(--ws-text-muted)]">
              {t.alerts.noAlerts}
            </p>
          ) : (
            <div className="space-y-1.5" data-testid="recent-alerts-list">
              {recentAlerts.slice(0, 6).map((ev) => (
                <div
                  key={ev.id}
                  className={`ws-tile flex items-center justify-between gap-2 px-2.5 py-1.5 text-[10.5px] ${
                    ev.severity === 'critical' ? 'ws-glow-rose' : 'ws-glow-amber'
                  }`}
                >
                  <span className="truncate font-semibold text-[var(--ws-text-primary)]">
                    {ev.title}
                  </span>
                  <span className="telemetry-value shrink-0 text-[9.5px] text-[var(--ws-text-muted)]">
                    {new Date(ev.triggered_at_ms).toLocaleTimeString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </BentoCard>
      </div>

      {/* Column 3: Monitoring & Sensors + Window Behavior */}
      <div className="flex min-h-0 flex-col gap-3 lg:col-span-4">
        <BentoCard
          title={t.tabs.monitoring}
          icon={<Activity size={14} />}
          className="min-h-0 flex-1"
          bodyClassName="flex min-h-0 flex-col gap-2 overflow-y-auto"
        >
          <div
            className={`ws-tile flex min-h-[40px] items-center justify-between gap-2 px-3 text-xs font-semibold ${
              settings.demo_mode ? 'ws-glow-amber' : ''
            }`}
          >
            <span className="text-[var(--ws-text-primary)]">{t.studio.demoMode}</span>
            <ToggleSwitch
              ariaLabel={t.studio.demoMode}
              checked={settings.demo_mode}
              onChange={(checked) => onPatch({ demo_mode: checked })}
            />
          </div>

          <div className="grid grid-cols-2 gap-1.5 text-[10px]">
            <label className="space-y-0.5">
              <span className="text-[var(--ws-text-secondary)]">{t.studio.pollingInterval}</span>
              <select
                value={settings.polling_interval_ms}
                onChange={(e) =>
                  onPatch({
                    polling_interval_ms: Number(e.target.value),
                    ui_refresh_ms: Number(e.target.value),
                  })
                }
                className="studio-control min-h-[32px] w-full px-2 text-xs"
              >
                <option value={500}>500 ms</option>
                <option value={1000}>1000 ms</option>
                <option value={2000}>2000 ms</option>
                <option value={5000}>5000 ms</option>
              </select>
            </label>
            <label className="space-y-0.5">
              <span className="text-[var(--ws-text-secondary)]">{t.studio.tempUnit}</span>
              <select
                value={settings.temp_unit}
                onChange={(e) =>
                  onPatch({ temp_unit: e.target.value as AppSettings['temp_unit'] })
                }
                className="studio-control min-h-[32px] w-full px-2 text-xs"
              >
                <option value="celsius">°C</option>
                <option value="fahrenheit">°F</option>
              </select>
            </label>
            <label className="space-y-0.5">
              <span className="text-[var(--ws-text-secondary)]">{t.studio.networkUnit}</span>
              <select
                value={settings.network_unit}
                onChange={(e) =>
                  onPatch({ network_unit: e.target.value as AppSettings['network_unit'] })
                }
                className="studio-control min-h-[32px] w-full px-2 text-xs"
              >
                <option value="bytes_per_sec">MB/s</option>
                <option value="bits_per_sec">Mbps</option>
              </select>
            </label>
            <label className="space-y-0.5">
              <span className="text-[var(--ws-text-secondary)]">{t.studio.selectedGpu}</span>
              <select
                value={settings.selected_gpu_index}
                onChange={(e) => onPatch({ selected_gpu_index: Number(e.target.value) })}
                className="studio-control min-h-[32px] w-full px-2 text-xs"
              >
                {(snapshot?.gpus ?? []).map((g) => (
                  <option key={g.index} value={g.index}>
                    {g.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="ws-tile space-y-1.5 p-2.5">
            <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[var(--ws-text-primary)]">
              <span>{t.studio.historyEnable}</span>
              <ToggleSwitch
                ariaLabel={t.studio.historyEnable}
                checked={settings.history_enabled}
                onChange={(checked) => onPatch({ history_enabled: checked })}
              />
            </div>
            <select
              aria-label={t.studio.retentionWindow}
              value={settings.history_retention_hours}
              onChange={(e) => onPatch({ history_retention_hours: Number(e.target.value) })}
              className="studio-control min-h-[30px] w-full px-2 text-[11px]"
            >
              <option value={1}>1h</option>
              <option value={6}>6h</option>
              <option value={12}>12h</option>
              <option value={24}>24h</option>
              <option value={72}>72h (3d)</option>
              <option value={168}>168h (7d)</option>
            </select>
          </div>

          <div className={`ws-tile space-y-1.5 p-2.5 ${settings.ping_enabled ? 'ws-glow-cyan' : ''}`}>
            <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[var(--ws-text-primary)]">
              <span className="flex items-center gap-1.5">
                <Radio size={12} />
                {t.widgets.ping}
              </span>
              <ToggleSwitch
                ariaLabel={t.studio.pingEnable}
                checked={settings.ping_enabled}
                onChange={(checked) => onPatch({ ping_enabled: checked })}
              />
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <select
                aria-label={t.studio.pingMode}
                value={settings.ping_mode}
                onChange={(e) =>
                  onPatch({ ping_mode: e.target.value as AppSettings['ping_mode'] })
                }
                className="studio-control min-h-[30px] w-full px-2 text-[10.5px]"
              >
                <option value="auto">{t.studio.pingModeAuto}</option>
                <option value="icmp">{t.studio.pingModeIcmp}</option>
                <option value="http_proxy">{t.studio.pingModeHttp}</option>
                <option value="tcp">{t.studio.pingModeTcp}</option>
              </select>
              <input
                type="text"
                dir="ltr"
                value={settings.ping_target}
                onChange={(e) => onPatch({ ping_target: e.target.value })}
                className="studio-control telemetry-value min-h-[30px] w-full px-2 text-[10.5px]"
                placeholder="1.1.1.1:443"
              />
            </div>
          </div>

          <div className={`ws-tile space-y-1.5 p-2.5 ${settings.lhm_enabled ? 'ws-glow-emerald' : ''}`}>
            <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[var(--ws-text-primary)]">
              <span className="flex items-center gap-1.5">
                <ShieldCheck size={12} />
                LHM Bridge
              </span>
              <ToggleSwitch
                ariaLabel={t.studio.lhmEnable}
                checked={settings.lhm_enabled}
                onChange={(checked) => onPatch({ lhm_enabled: checked })}
              />
            </div>
            <input
              type="text"
              dir="ltr"
              value={settings.lhm_url}
              onChange={(e) => onPatch({ lhm_url: e.target.value })}
              disabled={!settings.lhm_enabled}
              className="studio-control telemetry-value min-h-[30px] w-full px-2 text-[10.5px] disabled:opacity-50"
              placeholder="http://127.0.0.1:8085/data.json"
            />
          </div>
        </BentoCard>

        <BentoCard
          title={t.tabs.behavior}
          icon={<Sliders size={14} />}
          className="shrink-0"
          testId="behavior-card"
        >
          <div className="space-y-1.5">
            <div className="grid grid-cols-2 gap-1.5">
              {behaviorToggles.map(([key, label]) => {
                const active = settings[key];
                return (
                  <div
                    key={key}
                    className={`ws-tile flex min-h-[38px] items-center justify-between gap-1.5 px-2.5 text-[10.5px] font-medium text-[var(--ws-text-primary)] ${
                      active ? 'ws-glow-emerald' : ''
                    }`}
                  >
                    <span className="truncate">{label}</span>
                    <ToggleSwitch
                      ariaLabel={label}
                      checked={active}
                      onChange={(checked) => onPatch({ [key]: checked })}
                    />
                  </div>
                );
              })}
            </div>
            <div
              className={`ws-tile space-y-1.5 px-2.5 py-2 ${
                activeFullscreenBehavior !== 'always_show' ? 'ws-glow-emerald' : ''
              }`}
            >
              <div className="text-[10.5px] font-medium text-[var(--ws-text-primary)]">
                {t.studio.fullscreenBehavior}
              </div>
              <div className="grid grid-cols-3 gap-1">
                {fullscreenModes.map(([mode, label]) => {
                  const selected = activeFullscreenBehavior === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={selected}
                      onClick={() =>
                        onPatch({
                          fullscreen_behavior: mode,
                          hide_on_fullscreen: mode !== 'always_show',
                        })
                      }
                      className={`rounded border px-1.5 py-1 text-[9.5px] font-semibold transition-colors ${
                        selected
                          ? 'border-[var(--ws-accent)]/60 bg-[var(--ws-accent)]/20 text-[var(--ws-text-primary)]'
                          : 'border-white/10 bg-white/[0.04] text-[var(--ws-text-secondary)] hover:bg-white/[0.08]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </BentoCard>
      </div>
    </div>
  );
}
