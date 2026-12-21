import { Bell, BellRing, Trash2 } from 'lucide-react';
import type { AlertConfig, AlertEvent, AlertRule } from '../types';
import { useI18n } from '../i18n';
import { BentoCard } from '../components/ui/WorkspacePrimitives';

interface AlertsTabProps {
  alerts: AlertConfig;
  recentAlerts: AlertEvent[];
  onChange: (next: AlertConfig) => void;
  onTestAlert: () => void;
  onClearRecent: () => void;
}

export function AlertsTab({
  alerts,
  recentAlerts,
  onChange,
  onTestAlert,
  onClearRecent,
}: AlertsTabProps) {
  const { t } = useI18n();

  const updateRule = (id: string, patch: Partial<AlertRule>) => {
    onChange({
      ...alerts,
      rules: alerts.rules.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    });
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-3" data-testid="alerts-tab">
      {/* Compact global toggle strip */}
      <div
        className={`ws-card flex shrink-0 flex-wrap items-center justify-between gap-3 px-4 py-2.5 ${
          alerts.global_enabled ? 'ws-glow-amber' : ''
        }`}
      >
        <label className="flex cursor-pointer items-center gap-2.5">
          <input
            type="checkbox"
            checked={alerts.global_enabled}
            onChange={(e) => onChange({ ...alerts, global_enabled: e.target.checked })}
            className="h-4 w-4 accent-emerald-500"
          />
          <div>
            <div className="text-xs font-semibold text-[var(--ws-text-primary)]">
              {t.alerts.globalEnable}
            </div>
            <div className="text-[10.5px] text-[var(--ws-text-secondary)]">{t.alerts.globalDesc}</div>
          </div>
        </label>

        <button
          type="button"
          onClick={onTestAlert}
          className="studio-control inline-flex min-h-[34px] items-center gap-1.5 px-3.5 text-xs font-semibold text-[var(--ws-amber-text)]"
        >
          <BellRing size={13} />
          {t.alerts.testAlert}
        </button>
      </div>

      {/* Zero-scroll 2-column grid: 6 rules + full-height alert log */}
      <div className="grid min-h-0 flex-1 gap-3.5 lg:grid-cols-12">
        <div className="grid min-h-0 gap-2.5 sm:grid-cols-2 lg:col-span-8 lg:grid-rows-3">
          {alerts.rules.map((rule) => (
            <section
              key={rule.id}
              className={`ws-card flex min-h-0 flex-col justify-between gap-2 p-3 ${
                rule.enabled ? 'ws-glow-cyan' : 'opacity-75'
              }`}
            >
              <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[var(--ws-text-primary)]">
                <input
                  type="checkbox"
                  aria-label={t.alerts.metrics[rule.metric]}
                  checked={rule.enabled}
                  onChange={(e) => updateRule(rule.id, { enabled: e.target.checked })}
                  className="h-3.5 w-3.5 accent-emerald-500"
                />
                <span className="truncate">{t.alerts.metrics[rule.metric]}</span>
              </label>

              <div className="grid grid-cols-4 gap-1.5 text-[10px]">
                <label className="space-y-0.5">
                  <span className="font-medium text-[var(--ws-amber-text)]">{t.alerts.warning}</span>
                  <input
                    type="number"
                    dir="ltr"
                    value={rule.warning_threshold}
                    onChange={(e) =>
                      updateRule(rule.id, { warning_threshold: Number(e.target.value) || 0 })
                    }
                    className="studio-control telemetry-value min-h-[32px] w-full px-1.5 text-[11px]"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="font-medium text-[var(--ws-rose-text)]">{t.alerts.critical}</span>
                  <input
                    type="number"
                    dir="ltr"
                    value={rule.critical_threshold}
                    onChange={(e) =>
                      updateRule(rule.id, { critical_threshold: Number(e.target.value) || 0 })
                    }
                    className="studio-control telemetry-value min-h-[32px] w-full px-1.5 text-[11px]"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[var(--ws-text-secondary)]">{t.alerts.duration}</span>
                  <input
                    type="number"
                    dir="ltr"
                    min={2}
                    max={30}
                    value={rule.duration_secs}
                    onChange={(e) =>
                      updateRule(rule.id, { duration_secs: Number(e.target.value) || 2 })
                    }
                    className="studio-control telemetry-value min-h-[32px] w-full px-1.5 text-[11px]"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[var(--ws-text-secondary)]">{t.alerts.cooldown}</span>
                  <input
                    type="number"
                    dir="ltr"
                    min={5}
                    max={3600}
                    value={rule.cooldown_secs}
                    onChange={(e) =>
                      updateRule(rule.id, { cooldown_secs: Number(e.target.value) || 5 })
                    }
                    className="studio-control telemetry-value min-h-[32px] w-full px-1.5 text-[11px]"
                  />
                </label>
              </div>

              <div className="flex flex-wrap gap-1.5 text-[10.5px]">
                {(
                  [
                    ['sound_enabled', t.alerts.sound],
                    ['windows_notification', t.alerts.toast],
                    ['temp_expand_notch', t.alerts.expandNotch],
                  ] as const
                ).map(([field, label]) => (
                  <label
                    key={field}
                    className="ws-tile flex min-h-[28px] cursor-pointer items-center gap-1.5 px-2 text-[var(--ws-text-primary)]"
                  >
                    <input
                      type="checkbox"
                      checked={rule[field]}
                      onChange={(e) => updateRule(rule.id, { [field]: e.target.checked })}
                      className="h-3 w-3 accent-emerald-500"
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </section>
          ))}
        </div>

        <BentoCard
          title={t.alerts.recentTitle}
          icon={<Bell size={14} />}
          className="min-h-0 lg:col-span-4"
          bodyClassName="min-h-0 overflow-y-auto"
          action={
            <button
              type="button"
              onClick={onClearRecent}
              className="studio-control inline-flex min-h-[30px] items-center gap-1 px-2.5 text-[11px] text-[var(--ws-text-secondary)]"
            >
              <Trash2 size={12} />
              {t.alerts.clearLog}
            </button>
          }
        >
          {recentAlerts.length === 0 ? (
            <p className="py-8 text-center text-xs text-[var(--ws-text-muted)]">
              {t.alerts.noAlerts}
            </p>
          ) : (
            <div className="space-y-2" data-testid="recent-alerts-list">
              {recentAlerts.slice(0, 12).map((ev) => (
                <div
                  key={ev.id}
                  className={`ws-tile flex items-center justify-between gap-2.5 px-3 py-2 text-xs ${
                    ev.severity === 'critical' ? 'ws-glow-rose' : 'ws-glow-amber'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-semibold text-[var(--ws-text-primary)]">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${
                          ev.severity === 'critical' ? 'bg-rose-400' : 'bg-amber-400'
                        }`}
                      />
                      <span className="truncate">{ev.title}</span>
                    </div>
                    <div className="telemetry-value truncate text-[10.5px] text-[var(--ws-text-secondary)]">
                      {ev.message}
                    </div>
                  </div>
                  <span className="telemetry-value shrink-0 text-[10px] text-[var(--ws-text-muted)]">
                    {new Date(ev.triggered_at_ms).toLocaleTimeString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </BentoCard>
      </div>
    </div>
  );
}
