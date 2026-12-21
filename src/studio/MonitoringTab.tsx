import { Activity, Database, Radio, ShieldCheck } from 'lucide-react';
import type { AppSettings, HardwareSnapshot } from '../types';
import { useI18n } from '../i18n';
import { BentoCard, ToggleSwitch } from '../components/ui/WorkspacePrimitives';

interface MonitoringTabProps {
  settings: AppSettings;
  snapshot: HardwareSnapshot | null;
  onPatch: (partial: Partial<AppSettings>) => void;
}

export function MonitoringTab({ settings, snapshot, onPatch }: MonitoringTabProps) {
  const { t } = useI18n();

  return (
    <div className="grid h-full min-h-0 gap-3.5 xl:grid-cols-12" data-testid="monitoring-tab">
      <div className="flex min-h-0 flex-col gap-3.5 xl:col-span-6">
        <BentoCard
          title={t.studio.demoMode}
          subtitle={t.studio.demoDesc}
          icon={<Activity size={14} />}
          glow={settings.demo_mode ? 'amber' : 'none'}
          className="shrink-0"
        >
          <div className="ws-tile flex min-h-[46px] items-center justify-between gap-3 px-4 text-sm font-semibold text-[var(--ws-text-primary)]">
            <span>{t.studio.demoMode}</span>
            <ToggleSwitch
              ariaLabel={t.studio.demoMode}
              checked={settings.demo_mode}
              onChange={(checked) => onPatch({ demo_mode: checked })}
            />
          </div>
        </BentoCard>

        <BentoCard title={t.tabs.monitoring} icon={<Database size={14} />} className="min-h-0 flex-1">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1.5 text-xs">
              <span className="text-[var(--ws-text-secondary)]">{t.studio.pollingInterval}</span>
              <select
                value={settings.polling_interval_ms}
                onChange={(e) =>
                  onPatch({
                    polling_interval_ms: Number(e.target.value),
                    ui_refresh_ms: Number(e.target.value),
                  })
                }
                className="studio-control w-full px-3 text-sm"
              >
                <option value={500}>500 ms</option>
                <option value={1000}>1000 ms</option>
                <option value={2000}>2000 ms</option>
                <option value={5000}>5000 ms</option>
              </select>
            </label>

            <label className="space-y-1.5 text-xs">
              <span className="text-[var(--ws-text-secondary)]">{t.studio.tempUnit}</span>
              <select
                value={settings.temp_unit}
                onChange={(e) =>
                  onPatch({ temp_unit: e.target.value as AppSettings['temp_unit'] })
                }
                className="studio-control w-full px-3 text-sm"
              >
                <option value="celsius">°C (Celsius)</option>
                <option value="fahrenheit">°F (Fahrenheit)</option>
              </select>
            </label>

            <label className="space-y-1.5 text-xs">
              <span className="text-[var(--ws-text-secondary)]">{t.studio.networkUnit}</span>
              <select
                value={settings.network_unit}
                onChange={(e) =>
                  onPatch({ network_unit: e.target.value as AppSettings['network_unit'] })
                }
                className="studio-control w-full px-3 text-sm"
              >
                <option value="bytes_per_sec">MB/s</option>
                <option value="bits_per_sec">Mbps</option>
              </select>
            </label>

            <label className="space-y-1.5 text-xs">
              <span className="text-[var(--ws-text-secondary)]">{t.studio.selectedGpu}</span>
              <select
                value={settings.selected_gpu_index}
                onChange={(e) => onPatch({ selected_gpu_index: Number(e.target.value) })}
                className="studio-control w-full px-3 text-sm"
              >
                {(snapshot?.gpus ?? []).map((g) => (
                  <option key={g.index} value={g.index}>
                    {g.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="ws-tile mt-3.5 space-y-2.5 p-3.5">
            <div className="flex min-h-[34px] items-center justify-between gap-3 text-sm font-semibold text-[var(--ws-text-primary)]">
              <span>{t.studio.historyEnable}</span>
              <ToggleSwitch
                ariaLabel={t.studio.historyEnable}
                checked={settings.history_enabled}
                onChange={(checked) => onPatch({ history_enabled: checked })}
              />
            </div>
            <p className="text-xs text-[var(--ws-text-secondary)]">{t.studio.historyDesc}</p>
            <label className="block space-y-1 text-xs">
              <span className="text-[var(--ws-text-secondary)]">{t.studio.retentionWindow}</span>
              <select
                value={settings.history_retention_hours}
                onChange={(e) => onPatch({ history_retention_hours: Number(e.target.value) })}
                className="studio-control w-full px-3 text-sm"
              >
                <option value={1}>1h</option>
                <option value={6}>6h</option>
                <option value={12}>12h</option>
                <option value={24}>24h</option>
                <option value={72}>72h (3d)</option>
                <option value={168}>168h (7d)</option>
              </select>
            </label>
          </div>
        </BentoCard>
      </div>

      <div className="space-y-5 xl:col-span-6">
        <BentoCard
          title={t.studio.pingEnable}
          subtitle={t.studio.pingDesc}
          icon={<Radio size={15} />}
          glow={settings.ping_enabled ? 'cyan' : 'none'}
        >
          <div className="space-y-3">
            <div className="ws-tile flex min-h-[46px] items-center justify-between gap-3 px-4 text-sm font-semibold text-[var(--ws-text-primary)]">
              <span>{t.studio.pingEnable}</span>
              <ToggleSwitch
                ariaLabel={t.studio.pingEnable}
                checked={settings.ping_enabled}
                onChange={(checked) => onPatch({ ping_enabled: checked })}
              />
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <select
                aria-label={t.studio.pingMode}
                value={settings.ping_mode}
                onChange={(e) =>
                  onPatch({ ping_mode: e.target.value as AppSettings['ping_mode'] })
                }
                className="studio-control w-full px-3 text-xs"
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
                className="studio-control telemetry-value w-full px-3 text-xs"
                placeholder="1.1.1.1:443"
              />
            </div>
          </div>
        </BentoCard>

        <BentoCard
          title={t.studio.lhmBridge}
          subtitle={t.studio.lhmDesc}
          icon={<ShieldCheck size={15} />}
          glow={settings.lhm_enabled ? 'emerald' : 'none'}
        >
          <div className="space-y-3">
            <div className="ws-tile flex min-h-[46px] items-center justify-between gap-3 px-4 text-sm font-semibold text-[var(--ws-text-primary)]">
              <span>{t.studio.lhmEnable}</span>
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
              className="studio-control telemetry-value w-full px-3 text-xs disabled:opacity-50"
              placeholder="http://127.0.0.1:8085/data.json"
            />
          </div>
        </BentoCard>
      </div>
    </div>
  );
}
