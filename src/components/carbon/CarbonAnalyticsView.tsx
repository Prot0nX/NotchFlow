import { useState } from 'react';
import {
  Activity,
  BatteryCharging,
  Cpu,
  Database,
  HardDrive,
  MemoryStick,
  Minus,
  Monitor,
  Pin,
  Plus,
  Radio,
  RotateCcw,
  ShieldCheck,
  Thermometer,
  Wifi,
  Zap,
} from 'lucide-react';
import type { AppSettings, HardwareSnapshot } from '../../types';
import {
  formatBytes,
  formatNetworkSpeed,
  formatPercent,
  formatPowerWatts,
  formatTemperature,
} from '../../lib/format';
import { useI18n } from '../../i18n';
import { SegmentedPill, ToggleSwitch } from '../ui/WorkspacePrimitives';
import {
  HardwareTopologyCanvas,
  type TopologyNodeId,
} from '../ui/HardwareTopologyCanvas';
import { AmberTickArcGauge } from './AmberTickArcGauge';
import { SubsystemDeviceCard } from './SubsystemDeviceCard';
import { NotchAiCard } from './NotchAiCard';
import { NetworkProcessesPanel } from '../analytics/NetworkProcessesPanel';

interface CarbonAnalyticsViewProps {
  settings: AppSettings;
  snapshot: HardwareSnapshot | null;
  onPatch: (partial: Partial<AppSettings>) => void;
  onApplyProfile: (id: string) => void;
}

type RangePill = '1m' | '5m' | '1h';
type SubsystemFilter = 'all' | 'core' | 'io' | 'power';

/**
 * Second Skin (Carbon Amber) main Analytics view mirroring the uploaded
 * Smart Home reference layout:
 * - Top Row: Power & Telemetry summary (2x3) | Isometric Topology + Floating Inspector
 * - Bottom Row: Your Subsystems (3 upright cards) | Thermal Control Dial | NotchAI
 */
export function CarbonAnalyticsView({
  settings,
  snapshot,
  onPatch,
  onApplyProfile,
}: CarbonAnalyticsViewProps) {
  const { t } = useI18n();
  const [rangePill, setRangePill] = useState<RangePill>('5m');
  const [carbonView, setCarbonView] = useState<'telemetry' | 'network'>('telemetry');
  const [subFilter, setSubFilter] = useState<SubsystemFilter>('all');
  const [selectedNode, setSelectedNode] = useState<TopologyNodeId>('all');
  const [topoZoom, setTopoZoom] = useState(1);
  const [thermalTarget, setThermalTarget] = useState(65);

  const cpuVal = snapshot?.cpu.total_usage.value ?? null;
  const ramVal = snapshot?.ram.utilization.value ?? null;
  const gpuVal = snapshot?.gpus[0]?.utilization.value ?? null;
  const diskVal = snapshot?.drives[0]?.usage_pct.value ?? null;
  const netDown = snapshot?.network_interfaces[0]?.download_bps.value ?? null;
  const pingVal = snapshot?.system.ping_ms.value ?? null;
  const cpuTemp = snapshot?.cpu.temperature_c.value ?? null;
  const gpuTemp = snapshot?.gpus[0]?.temperature_c.value ?? null;
  const cpuPower = snapshot?.cpu.power_watts.value ?? null;
  const gpuPower = snapshot?.gpus[0]?.power_watts.value ?? null;
  const totalPower =
    cpuPower !== null || gpuPower !== null ? (cpuPower ?? 0) + (gpuPower ?? 0) : null;
  const batPct = snapshot?.system.battery_pct.value ?? null;
  const fpsVal = snapshot?.system.fps.value ?? null;

  const loadSamples = [cpuVal, ramVal, gpuVal].filter(
    (v): v is number => typeof v === 'number' && Number.isFinite(v),
  );
  const avgLoad =
    loadSamples.length > 0
      ? loadSamples.reduce((a, b) => a + b, 0) / loadSamples.length
      : null;

  const peakTemp =
    cpuTemp !== null || gpuTemp !== null ? Math.max(cpuTemp ?? 0, gpuTemp ?? 0) : null;

  const history = snapshot?.recent_history ?? [];

  const metricTiles = [
    {
      id: 'cpu',
      label: t.cpu,
      sub: `${snapshot?.cpu.physical_cores ?? '--'} Cores`,
      val: formatPercent(cpuVal, 0),
      color: 'var(--ws-cyan-text)',
      icon: Cpu,
    },
    {
      id: 'ram',
      label: t.ram,
      sub: formatBytes(snapshot?.ram.used_bytes ?? null),
      val: formatPercent(ramVal, 0),
      color: 'var(--ws-violet-text)',
      icon: MemoryStick,
    },
    {
      id: 'gpu',
      label: t.gpu,
      sub: fpsVal !== null ? `${Math.round(fpsVal)} FPS` : 'Display',
      val: formatPercent(gpuVal, 0),
      color: 'var(--ws-emerald-text)',
      icon: Monitor,
    },
    {
      id: 'network',
      label: t.network,
      sub: pingVal !== null ? `${Math.round(pingVal)}ms` : 'Latency',
      val: formatNetworkSpeed(netDown, settings.network_unit),
      color: 'var(--ws-amber-text)',
      icon: Wifi,
    },
    {
      id: 'storage',
      label: t.storage,
      sub: snapshot?.drives[0]?.mount_point ?? 'NVMe',
      val: formatPercent(diskVal, 0),
      color: 'var(--ws-blue-text)',
      icon: HardDrive,
    },
    {
      id: 'power',
      label: t.power,
      sub: batPct !== null ? `${Math.round(batPct)}% ${t.battery}` : 'AC',
      val: formatPowerWatts(totalPower),
      color: 'var(--ws-accent-bright)',
      icon: Zap,
    },
  ];

  // Upright device cards (Your Subsystems) — 3 visible per filter
  const allCards = [
    {
      id: 'cpu-card',
      group: 'core',
      title: t.cpu,
      subtitle: snapshot?.cpu.model ?? 'Processor',
      metricValue: formatTemperature(cpuTemp, settings.temp_unit),
      badgeText: formatPercent(cpuVal, 0),
      badgeColor: '#fbbf24',
      accentColor: '#f5a623',
      icon: <Cpu size={24} />,
      active: (cpuVal ?? 0) > 0 || settings.demo_mode,
      onToggle: () => onPatch({ demo_mode: !settings.demo_mode }),
      sparkValues: history.map((p) => p.cpu_pct),
    },
    {
      id: 'ram-card',
      group: 'core',
      title: t.ram,
      subtitle: formatBytes(snapshot?.ram.total_bytes ?? null),
      metricValue: formatBytes(snapshot?.ram.used_bytes ?? null),
      badgeText: formatPercent(ramVal, 0),
      badgeColor: '#2dd4bf',
      accentColor: '#2dd4bf',
      icon: <MemoryStick size={24} />,
      active: true,
      onToggle: () => onPatch({ history_enabled: !settings.history_enabled }),
      sparkValues: history.map((p) => p.ram_pct),
    },
    {
      id: 'gpu-card',
      group: 'core',
      title: t.gpu,
      subtitle: snapshot?.gpus[0]?.name ?? 'Graphics',
      metricValue: fpsVal !== null ? `${Math.round(fpsVal)} FPS` : formatPercent(gpuVal, 0),
      badgeText: formatPercent(gpuVal, 0),
      badgeColor: '#4ade80',
      accentColor: '#4ade80',
      icon: <Monitor size={24} />,
      active: (gpuVal ?? 0) > 0 || settings.demo_mode,
      onToggle: () => onPatch({ always_on_top: !settings.always_on_top }),
      sparkValues: history.map((p) => p.gpu_pct),
    },
    {
      id: 'net-card',
      group: 'io',
      title: t.network,
      subtitle: snapshot?.network_interfaces[0]?.name ?? 'Adapter',
      metricValue: formatNetworkSpeed(netDown, settings.network_unit),
      badgeText: pingVal !== null ? `${Math.round(pingVal)}ms` : 'N/A',
      badgeColor: '#fbbf24',
      accentColor: '#fbbf24',
      icon: <Wifi size={24} />,
      active: settings.ping_enabled,
      onToggle: () => onPatch({ ping_enabled: !settings.ping_enabled }),
      sparkValues: history.map((p) => p.net_down_bps),
    },
    {
      id: 'disk-card',
      group: 'io',
      title: t.storage,
      subtitle: snapshot?.drives[0]?.mount_point ?? 'C:\\',
      metricValue: formatBytes(snapshot?.drives[0]?.free_bytes ?? null),
      badgeText: formatPercent(diskVal, 0),
      badgeColor: '#60a5fa',
      accentColor: '#60a5fa',
      icon: <HardDrive size={24} />,
      active: true,
      onToggle: () => onPatch({ history_enabled: !settings.history_enabled }),
      sparkValues: history.map((p) => p.cpu_pct),
    },
    {
      id: 'bat-card',
      group: 'power',
      title: t.battery,
      subtitle: snapshot?.system.power_mode ?? 'AC Power',
      metricValue: formatPowerWatts(totalPower),
      badgeText: formatPercent(batPct, 0),
      badgeColor: '#4ade80',
      accentColor: '#4ade80',
      icon: <BatteryCharging size={24} />,
      active: Boolean(snapshot?.system.charging.value),
      onToggle: () => onPatch({ demo_mode: !settings.demo_mode }),
      sparkValues: history.map((p) => p.cpu_temp_c),
    },
  ];

  const visibleCards =
    subFilter === 'all'
      ? allCards.slice(0, 3)
      : subFilter === 'core'
        ? allCards.slice(0, 3)
        : subFilter === 'io'
          ? [allCards[3], allCards[4], allCards[0]]
          : [allCards[5], allCards[0], allCards[2]];

  const quickControls = [
    {
      id: 'demo',
      label: t.carbon.demoQuick,
      value: settings.demo_mode ? t.carbon.statusOn : t.carbon.statusOff,
      active: settings.demo_mode,
      Icon: Activity,
      onClick: () => onPatch({ demo_mode: !settings.demo_mode }),
    },
    {
      id: 'ping',
      label: t.carbon.pingQuick,
      value: settings.ping_enabled ? t.carbon.statusOn : t.carbon.statusOff,
      active: settings.ping_enabled,
      Icon: Radio,
      onClick: () => onPatch({ ping_enabled: !settings.ping_enabled }),
    },
    {
      id: 'topmost',
      label: t.carbon.topmostQuick,
      value: settings.always_on_top ? t.carbon.statusOn : t.carbon.statusOff,
      active: settings.always_on_top,
      Icon: Pin,
      onClick: () => onPatch({ always_on_top: !settings.always_on_top }),
    },
    {
      id: 'unit',
      label: t.carbon.unitQuick,
      value: settings.temp_unit === 'celsius' ? '°C' : '°F',
      active: settings.temp_unit === 'fahrenheit',
      Icon: Thermometer,
      onClick: () =>
        onPatch({ temp_unit: settings.temp_unit === 'celsius' ? 'fahrenheit' : 'celsius' }),
    },
    {
      id: 'history',
      label: t.carbon.historyQuick,
      value: settings.history_enabled ? t.carbon.statusOn : t.carbon.statusOff,
      active: settings.history_enabled,
      Icon: Database,
      onClick: () => onPatch({ history_enabled: !settings.history_enabled }),
    },
    {
      id: 'lhm',
      label: t.carbon.lhmQuick,
      value: settings.lhm_enabled ? t.carbon.statusOn : t.carbon.statusOff,
      active: settings.lhm_enabled,
      Icon: ShieldCheck,
      onClick: () => onPatch({ lhm_enabled: !settings.lhm_enabled }),
    },
  ];

  const floatingLabel = selectedNode === 'all' ? t.cpu : selectedNode.toUpperCase();
  const floatingValue =
    selectedNode === 'ram'
      ? formatPercent(ramVal, 0)
      : selectedNode === 'gpu'
        ? formatPercent(gpuVal, 0)
        : selectedNode === 'network'
          ? formatNetworkSpeed(netDown, settings.network_unit)
          : selectedNode === 'storage'
            ? formatPercent(diskVal, 0)
            : selectedNode === 'power'
              ? formatPowerWatts(totalPower)
              : formatPercent(cpuVal, 0);

  if (carbonView === 'network') {
    return (
      <div className="flex h-full min-h-0 flex-col gap-3" data-testid="carbon-analytics-view">
        <div className="ws-card flex shrink-0 items-center justify-between gap-2 px-4 py-2.5">
          <h2 className="text-sm font-bold tracking-tight text-[var(--ws-text-primary)]">
            {t.netProcesses.title}
          </h2>
          <SegmentedPill
            value={carbonView}
            onChange={setCarbonView}
            options={[
              { value: 'telemetry', label: t.netProcesses.telemetryTab },
              { value: 'network', label: t.analytics.networkTab },
            ]}
          />
        </div>
        <NetworkProcessesPanel
          settings={settings}
          demoMode={Boolean(snapshot?.demo_mode || settings.demo_mode)}
          onUpdateSettings={(next) =>
            onPatch({ persist_network_blocks: next.persist_network_blocks })
          }
        />
      </div>
    );
  }

  return (
    <div
      className="grid h-full min-h-0 grid-rows-[minmax(0,1fr)_minmax(0,1.02fr)] gap-3"
      data-testid="carbon-analytics-view"
    >
      {/* Top Row: Power & Telemetry summary (6) + Topology with Floating Inspector (6) */}
      <div className="grid min-h-0 gap-3 lg:grid-cols-12">
        <section className="ws-card flex min-h-0 flex-col justify-between gap-2.5 p-4 lg:col-span-6">
          <div className="flex shrink-0 items-center justify-between gap-2">
            <h2 className="text-sm font-bold tracking-tight text-[var(--ws-text-primary)]">
              {t.carbon.powerTitle}
            </h2>
            <div className="flex items-center gap-2">
              <SegmentedPill
                value={carbonView}
                onChange={setCarbonView}
                options={[
                  { value: 'telemetry', label: t.netProcesses.telemetryTab },
                  { value: 'network', label: t.analytics.networkTab },
                ]}
              />
              <SegmentedPill
                value={rangePill}
                onChange={setRangePill}
                options={[
                  { value: '1m', label: '1m' },
                  { value: '5m', label: '5m' },
                  { value: '1h', label: '1h' },
                ]}
              />
            </div>
          </div>

          {/* 3-column headline KPI strip */}
          <div className="grid shrink-0 grid-cols-3 divide-x divide-[var(--ws-border)] rounded-[14px] border border-[var(--ws-border)] bg-[var(--ws-tile)] py-2.5 rtl:divide-x-reverse">
            <div className="px-3">
              <div className="text-[10px] text-[var(--ws-text-muted)]">{t.carbon.totalPower}</div>
              <div className="telemetry-value mt-0.5 text-lg font-bold text-[var(--ws-text-primary)]">
                {formatPowerWatts(totalPower)}
              </div>
            </div>
            <div className="px-3">
              <div className="text-[10px] text-[var(--ws-text-muted)]">{t.carbon.avgLoad}</div>
              <div className="telemetry-value mt-0.5 flex items-baseline gap-1.5 text-lg font-bold text-[var(--ws-text-primary)]">
                <span>{formatPercent(avgLoad, 0)}</span>
                <span className="text-[10px] font-semibold text-[var(--ws-emerald-text)]">
                  ● {t.analytics.live}
                </span>
              </div>
            </div>
            <div className="px-3">
              <div className="text-[10px] text-[var(--ws-text-muted)]">{t.carbon.peakTemp}</div>
              <div className="telemetry-value mt-0.5 flex items-baseline gap-1.5 text-lg font-bold text-[var(--ws-text-primary)]">
                <span>{formatTemperature(peakTemp, settings.temp_unit)}</span>
                <span className="text-[10px] font-semibold text-[var(--ws-amber-text)]">
                  / {thermalTarget}°
                </span>
              </div>
            </div>
          </div>

          {/* 2x3 Hardware breakdown list */}
          <div className="grid min-h-0 flex-1 grid-cols-2 gap-x-4 gap-y-1">
            {metricTiles.map((item) => {
              const Icon = item.icon;
              const isSelected = selectedNode === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() =>
                    setSelectedNode((cur) =>
                      cur === item.id ? 'all' : (item.id as TopologyNodeId),
                    )
                  }
                  className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl border-b border-[var(--ws-border)] px-2 py-1.5 text-start hover:bg-[var(--ws-tile)] ${
                    isSelected ? 'bg-[var(--ws-accent-soft)]' : ''
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--ws-border)] bg-[var(--ws-control-bg)]"
                      style={{ color: item.color }}
                    >
                      <Icon size={14} />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-xs font-semibold text-[var(--ws-text-primary)]">
                        {item.label}
                      </span>
                      <span className="telemetry-value block truncate text-[10px] text-[var(--ws-text-muted)]">
                        {item.sub}
                      </span>
                    </span>
                  </span>
                  <span className="telemetry-value shrink-0 text-xs font-bold text-[var(--ws-text-primary)]">
                    {item.val}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Right: Isometric Topology + Floating Inspector Card + Zoom Controls */}
        <div className="relative min-h-0 overflow-hidden rounded-[24px] lg:col-span-6">
          <div
            className="h-full w-full"
            style={{
              transform: `scale(${topoZoom})`,
              transformOrigin: 'center center',
              transitionProperty: 'transform',
              transitionDuration: '180ms',
            }}
          >
            <HardwareTopologyCanvas
              snapshot={snapshot}
              selectedNode={selectedNode}
              onSelectNode={setSelectedNode}
            />
          </div>

          {/* Floating inspector pill matching the "Lamps" overlay in reference */}
          <div className="pointer-events-auto absolute top-11 start-3 flex w-[184px] flex-col gap-1.5 rounded-2xl border border-[var(--ws-border-strong)] bg-[var(--ws-card-elevated)]/92 p-2.5 shadow-[var(--ws-shadow-pill)] backdrop-blur-md">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-[11px] font-bold text-[var(--ws-text-primary)]">
                  {floatingLabel}
                </div>
                <div className="telemetry-value text-[10px] font-semibold text-[var(--ws-accent-bright)]">
                  {floatingValue}
                </div>
              </div>
              <ToggleSwitch
                ariaLabel={floatingLabel}
                checked={selectedNode !== 'all'}
                onChange={(on) => setSelectedNode(on ? 'cpu' : 'all')}
              />
            </div>
          </div>

          {/* Floating zoom controls */}
          <div className="absolute bottom-3 end-3 flex flex-col gap-1 rounded-full border border-[var(--ws-border)] bg-[var(--ws-card-elevated)]/92 p-1 shadow-[var(--ws-shadow-pill)]">
            <button
              type="button"
              aria-label="Reset zoom"
              onClick={() => setTopoZoom(1)}
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[var(--ws-text-secondary)] hover:bg-[var(--ws-control-hover)] hover:text-[var(--ws-text-primary)]"
            >
              <RotateCcw size={12} />
            </button>
            <button
              type="button"
              aria-label="Zoom in"
              onClick={() => setTopoZoom((z) => Math.min(1.25, Number((z + 0.1).toFixed(2))))}
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[var(--ws-text-secondary)] hover:bg-[var(--ws-control-hover)] hover:text-[var(--ws-text-primary)]"
            >
              <Plus size={12} />
            </button>
            <button
              type="button"
              aria-label="Zoom out"
              onClick={() => setTopoZoom((z) => Math.max(0.85, Number((z - 0.1).toFixed(2))))}
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[var(--ws-text-secondary)] hover:bg-[var(--ws-control-hover)] hover:text-[var(--ws-text-primary)]"
            >
              <Minus size={12} />
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Row: Your Subsystems (6) + Thermal Control Dial (3.5->3) + NotchAI (2.5->3) */}
      <div className="grid min-h-0 gap-3 lg:grid-cols-12">
        <section className="ws-card flex min-h-0 flex-col gap-2.5 p-4 lg:col-span-6">
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold tracking-tight text-[var(--ws-text-primary)]">
              {t.carbon.subsystemsTitle}
            </h2>
            <SegmentedPill
              value={subFilter}
              onChange={setSubFilter}
              options={[
                { value: 'all', label: t.layoutEditor.allCategories },
                { value: 'core', label: 'Core' },
                { value: 'io', label: 'I/O' },
                { value: 'power', label: t.power },
              ]}
            />
          </div>
          <div className="grid min-h-0 flex-1 grid-cols-3 gap-2.5">
            {visibleCards.map((card) => (
              <SubsystemDeviceCard
                key={card.id}
                title={card.title}
                subtitle={card.subtitle}
                metricValue={card.metricValue}
                badgeText={card.badgeText}
                badgeColor={card.badgeColor}
                icon={card.icon}
                accentColor={card.accentColor}
                active={card.active}
                onToggle={card.onToggle}
                sparkValues={card.sparkValues}
              />
            ))}
          </div>
        </section>

        {/* Center: Thermal Control Dial + 2x3 quick action grid */}
        <section className="ws-card flex min-h-0 flex-col justify-between gap-2 p-4 lg:col-span-3">
          <div className="flex shrink-0 items-center justify-between gap-2">
            <h2 className="truncate text-sm font-bold tracking-tight text-[var(--ws-text-primary)]">
              {t.carbon.thermalControl}
            </h2>
            <ToggleSwitch
              ariaLabel={t.carbon.pingQuick}
              checked={settings.ping_enabled}
              onChange={(checked) => onPatch({ ping_enabled: checked })}
            />
          </div>

          <AmberTickArcGauge
            value={peakTemp ?? avgLoad}
            unit={peakTemp !== null ? (settings.temp_unit === 'fahrenheit' ? '°F' : '°C') : '%'}
            label={peakTemp !== null ? t.carbon.peakTemp : t.carbon.avgLoad}
            size={162}
            onStepDown={() => setThermalTarget((v) => Math.max(45, v - 5))}
            onStepUp={() => setThermalTarget((v) => Math.min(95, v + 5))}
          />

          <div className="grid shrink-0 grid-cols-3 gap-1.5">
            {quickControls.map((ctrl) => {
              const Icon = ctrl.Icon;
              return (
                <button
                  key={ctrl.id}
                  type="button"
                  aria-pressed={ctrl.active}
                  onClick={ctrl.onClick}
                  className={`ws-tile flex min-h-[48px] cursor-pointer flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-center ${
                    ctrl.active ? 'border-[var(--ws-border-strong)] bg-[var(--ws-accent-soft)]' : ''
                  }`}
                >
                  <Icon
                    size={13}
                    className={ctrl.active ? 'text-[var(--ws-accent-bright)]' : 'text-[var(--ws-text-muted)]'}
                  />
                  <span className="truncate text-[9.5px] font-semibold text-[var(--ws-text-primary)]">
                    {ctrl.label}
                  </span>
                  <span className="text-[8.5px] text-[var(--ws-text-muted)]">{ctrl.value}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Right: NotchAI Assistant Card */}
        <div className="min-h-0 lg:col-span-3">
          <NotchAiCard
            snapshot={snapshot}
            demoMode={settings.demo_mode}
            onToggleDemo={() => onPatch({ demo_mode: !settings.demo_mode })}
            onApplySuggestedProfile={onApplyProfile}
          />
        </div>
      </div>
    </div>
  );
}
