import { useCallback, useEffect, useMemo, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import {
  Activity,
  AlertTriangle,
  Gauge,
  RefreshCw,
  Thermometer,
  Trash2,
  Wifi,
  Zap,
} from 'lucide-react';
import type {
  AlertEvent,
  AnalyticsPayload,
  AppSettings,
  HardwareSnapshot,
  HistoryPoint,
  HistoryRange,
} from '../types';
import {
  formatNetworkSpeed,
  formatPercent,
  formatPowerWatts,
  formatTemperature,
  isTauriRuntime,
} from '../lib/format';
import { useI18n } from '../i18n';
import {
  BentoCard,
  HatchedProgressBar,
  KpiTile,
  type GlowTone,
} from '../components/ui/WorkspacePrimitives';
import { TickRadialGauge } from '../components/ui/TickRadialGauge';
import {
  SensorRulerTable,
  type SensorRulerRow,
} from '../components/ui/SensorRulerTable';
import {
  HardwareTopologyCanvas,
  type TopologyNodeId,
} from '../components/ui/HardwareTopologyCanvas';
import { MetricChartCard } from '../analytics/MetricChartCard';

export type AnalyticsView = 'overview' | 'charts' | 'sensors';
type ChartFocusMode = 'all' | 'cpu' | 'ram' | 'gpu' | 'temp' | 'net';

const RANGE_ORDER: HistoryRange[] = [
  'one_min',
  'five_min',
  'thirty_min',
  'one_hour',
  'twenty_four_hours',
];

function formatTimeLabel(ts: number, range: HistoryRange): string {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  if (range === 'one_min' || range === 'five_min') {
    return `${hh}:${mm}:${ss}`;
  }
  return `${hh}:${mm}`;
}

function toTempUnit(c: number | null, unit: AppSettings['temp_unit']): number | null {
  if (c === null || !Number.isFinite(c)) return null;
  return unit === 'fahrenheit' ? (c * 9) / 5 + 32 : c;
}

function toNetUnit(bps: number | null, unit: AppSettings['network_unit']): number | null {
  if (bps === null || !Number.isFinite(bps)) return null;
  if (unit === 'bits_per_sec') return (bps * 8) / 1_000_000;
  return bps / 1024 ** 2;
}

interface AnalyticsTabProps {
  settings: AppSettings;
  snapshot: HardwareSnapshot | null;
  recentAlerts: AlertEvent[];
  initialPayload?: AnalyticsPayload | null;
}

export function AnalyticsTab({
  settings,
  snapshot,
  recentAlerts,
  initialPayload = null,
}: AnalyticsTabProps) {
  const { t } = useI18n();
  const [view, setView] = useState<AnalyticsView>('overview');
  const [range, setRange] = useState<HistoryRange>('five_min');
  const [payload, setPayload] = useState<AnalyticsPayload | null>(initialPayload);
  const [loading, setLoading] = useState(false);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [focusedNode, setFocusedNode] = useState<TopologyNodeId>('all');
  const [chartFocus, setChartFocus] = useState<ChartFocusMode>('all');

  const loadRange = useCallback(async (target: HistoryRange) => {
    if (!isTauriRuntime()) return;
    setLoading(true);
    try {
      const res = await invoke<AnalyticsPayload>('get_analytics_history', { range: target });
      setPayload(res);
    } catch {
      // Keep previous payload visible if refresh fails transiently.
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRange(range);
  }, [range, loadRange]);

  // Append fresh live history point for 1m/5m windows when parent snapshot updates
  useEffect(() => {
    const last = snapshot?.recent_history?.[snapshot.recent_history.length - 1];
    if (!last) return;
    setPayload((prev) => {
      if (!prev || (prev.range !== 'one_min' && prev.range !== 'five_min')) return prev;
      const prevLast = prev.points[prev.points.length - 1];
      if (prevLast && prevLast.timestamp_ms === last.timestamp_ms) return prev;
      const nextPoints: HistoryPoint[] = [...prev.points, last].slice(-300);
      return {
        ...prev,
        points: nextPoints,
        summary: {
          ...prev.summary,
          sample_count: nextPoints.length,
        },
      };
    });
  }, [snapshot]);

  const handleClearConfirm = useCallback(async () => {
    setConfirmingClear(false);
    if (isTauriRuntime()) {
      await invoke('clear_history').catch(() => {});
    }
    setPayload((prev) =>
      prev
        ? {
            ...prev,
            points: [],
            summary: {
              sample_count: 0,
              avg_cpu_pct: null,
              max_cpu_pct: null,
              avg_ram_pct: null,
              max_ram_pct: null,
              avg_gpu_pct: null,
              max_gpu_pct: null,
              max_cpu_temp_c: null,
              max_gpu_temp_c: null,
              peak_net_down_bps: null,
              peak_net_up_bps: null,
            },
          }
        : null,
    );
  }, []);

  const handleSelectTopology = useCallback((node: TopologyNodeId) => {
    setFocusedNode(node);
    if (node === 'cpu') setChartFocus('cpu');
    else if (node === 'ram') setChartFocus('ram');
    else if (node === 'gpu') setChartFocus('gpu');
    else if (node === 'network') setChartFocus('net');
    else if (node === 'power') setChartFocus('temp');
    else setChartFocus('all');
  }, []);

  const points = useMemo(() => payload?.points ?? [], [payload]);
  const summary = payload?.summary;

  const chartData = useMemo(
    () =>
      points.map((p) => ({
        label: formatTimeLabel(p.timestamp_ms, range),
        cpu: p.cpu_pct,
        ram: p.ram_pct,
        gpu: p.gpu_pct,
        cpuTemp: toTempUnit(p.cpu_temp_c, settings.temp_unit),
        gpuTemp: toTempUnit(p.gpu_temp_c, settings.temp_unit),
        netDown: toNetUnit(p.net_down_bps, settings.network_unit),
        netUp: toNetUnit(p.net_up_bps, settings.network_unit),
      })),
    [points, range, settings.temp_unit, settings.network_unit],
  );

  const demoMode = snapshot?.demo_mode ?? settings.demo_mode;
  const recording = payload?.history_enabled ?? settings.history_enabled;
  const tempUnitLabel = settings.temp_unit === 'fahrenheit' ? '°F' : '°C';
  const netUnitLabel = settings.network_unit === 'bits_per_sec' ? 'Mbps' : 'MB/s';

  const liveCpu = snapshot?.cpu.total_usage.value ?? summary?.avg_cpu_pct ?? null;
  const liveRam = snapshot?.ram.utilization.value ?? summary?.avg_ram_pct ?? null;
  const liveGpu = snapshot?.gpus[0]?.utilization.value ?? summary?.avg_gpu_pct ?? null;
  const liveDisk = snapshot?.drives[0]?.usage_pct.value ?? null;

  const loadSamples = [liveCpu, liveRam, liveGpu].filter(
    (v): v is number => typeof v === 'number' && Number.isFinite(v),
  );
  const overallLoad =
    loadSamples.length > 0
      ? loadSamples.reduce((acc, v) => acc + v, 0) / loadSamples.length
      : null;

  const loadStatusLabel =
    overallLoad === null
      ? t.na
      : overallLoad < 50
        ? t.workspace.optimal
        : overallLoad < 80
          ? t.workspace.moderate
          : t.workspace.highLoad;

  const cpuTempVal = snapshot?.cpu.temperature_c.value ?? null;
  const gpuTempVal = snapshot?.gpus[0]?.temperature_c.value ?? null;
  const pingVal = snapshot?.system.ping_ms.value ?? null;
  const fpsVal = snapshot?.system.fps.value ?? null;
  const powerVal = snapshot?.cpu.power_watts.value ?? snapshot?.gpus[0]?.power_watts.value ?? null;
  const batVal = snapshot?.system.battery_pct.value ?? null;
  const hasThermalHistory = chartData.some(
    (row) =>
      (typeof row.cpuTemp === 'number' && Number.isFinite(row.cpuTemp)) ||
      (typeof row.gpuTemp === 'number' && Number.isFinite(row.gpuTemp)),
  );

  const sensorRows: SensorRulerRow[] = [
    {
      id: 'cpu',
      label: t.analytics.cpuTemp,
      currentText: formatTemperature(cpuTempVal, settings.temp_unit),
      peakText: formatTemperature(summary?.max_cpu_temp_c ?? null, settings.temp_unit),
      ratio: cpuTempVal !== null ? Math.min(100, cpuTempVal) : 0,
      dotColor: settings.sensor_colors.temperature,
      alert: cpuTempVal !== null && cpuTempVal >= 82,
      onClick: () => handleSelectTopology(focusedNode === 'cpu' ? 'all' : 'cpu'),
    },
    {
      id: 'gpu',
      label: t.analytics.gpuTemp,
      currentText: formatTemperature(gpuTempVal, settings.temp_unit),
      peakText: formatTemperature(summary?.max_gpu_temp_c ?? null, settings.temp_unit),
      ratio: gpuTempVal !== null ? Math.min(100, gpuTempVal) : 0,
      dotColor: settings.sensor_colors.gpu,
      alert: gpuTempVal !== null && gpuTempVal >= 80,
      onClick: () => handleSelectTopology(focusedNode === 'gpu' ? 'all' : 'gpu'),
    },
    {
      id: 'network',
      label: t.widgets.ping,
      currentText: pingVal !== null ? `${Math.round(pingVal)} ms` : 'N/A',
      peakText: '200 ms',
      ratio: pingVal !== null ? Math.min(100, (pingVal / 200) * 100) : 0,
      dotColor: settings.sensor_colors.network,
      alert: pingVal !== null && pingVal >= 140,
      onClick: () => handleSelectTopology(focusedNode === 'network' ? 'all' : 'network'),
    },
    {
      id: 'power',
      label: t.power,
      currentText: formatPowerWatts(powerVal),
      peakText: batVal !== null ? formatPercent(batVal, 0) : '100 W',
      ratio: powerVal !== null ? Math.min(100, (powerVal / 100) * 100) : batVal ?? 0,
      dotColor: 'var(--ws-cyan-text)',
      onClick: () => handleSelectTopology(focusedNode === 'power' ? 'all' : 'power'),
    },
    {
      id: 'fps',
      label: t.fps,
      currentText: fpsVal !== null ? `${Math.round(fpsVal)} FPS` : 'N/A',
      peakText: '144 FPS',
      ratio: fpsVal !== null ? Math.min(100, (fpsVal / 144) * 100) : 0,
      dotColor: settings.sensor_colors.disk,
      onClick: () => handleSelectTopology(focusedNode === 'gpu' ? 'all' : 'gpu'),
    },
  ];

  const statusCards: {
    id: string;
    title: string;
    status: string;
    icon: typeof Zap;
    glow: GlowTone;
    startVal: string;
    nowVal: string;
    dotColor: string;
  }[] = [
    {
      id: 'power',
      title: t.analytics.powerCard,
      status: snapshot?.system.charging.value ? t.analytics.activeStatus : t.analytics.normalStatus,
      icon: Zap,
      glow: 'blue',
      startVal: batVal !== null ? formatPercent(batVal, 0) : 'N/A',
      nowVal: formatPowerWatts(powerVal),
      dotColor: 'var(--ws-blue-text)',
    },
    {
      id: 'thermal',
      title: t.analytics.thermalCard,
      status:
        (cpuTempVal !== null && cpuTempVal >= 82) || (gpuTempVal !== null && gpuTempVal >= 80)
          ? t.analytics.warningStatus
          : t.analytics.normalStatus,
      icon: Thermometer,
      glow:
        (cpuTempVal !== null && cpuTempVal >= 82) || (gpuTempVal !== null && gpuTempVal >= 80)
          ? 'rose'
          : 'amber',
      startVal: formatTemperature(cpuTempVal, settings.temp_unit),
      nowVal: formatTemperature(summary?.max_cpu_temp_c ?? gpuTempVal, settings.temp_unit),
      dotColor:
        (cpuTempVal !== null && cpuTempVal >= 82) || (gpuTempVal !== null && gpuTempVal >= 80)
          ? 'var(--ws-rose-text)'
          : 'var(--ws-amber-text)',
    },
    {
      id: 'network',
      title: t.analytics.networkCard,
      status: pingVal !== null && pingVal >= 140 ? t.analytics.warningStatus : t.analytics.activeStatus,
      icon: Wifi,
      glow: 'cyan',
      startVal: formatNetworkSpeed(summary?.peak_net_down_bps, settings.network_unit),
      nowVal: pingVal !== null ? `${Math.round(pingVal)} ms` : 'N/A',
      dotColor: 'var(--ws-cyan-text)',
    },
  ];

  // Dynamic chart config for overview telemetry card
  const focusChartConfig = (() => {
    switch (chartFocus) {
      case 'cpu':
        return {
          title: t.analytics.cpuChart,
          series: [{ key: 'cpu', label: t.cpu, color: settings.sensor_colors.cpu }],
          unit: '%',
          domain: [0, 100] as [number, number],
          hint: undefined,
        };
      case 'ram':
        return {
          title: t.analytics.ramChart,
          series: [{ key: 'ram', label: t.ram, color: settings.sensor_colors.ram }],
          unit: '%',
          domain: [0, 100] as [number, number],
          hint: undefined,
        };
      case 'gpu':
        return {
          title: t.analytics.gpuChart,
          series: [{ key: 'gpu', label: t.gpu, color: settings.sensor_colors.gpu }],
          unit: '%',
          domain: [0, 100] as [number, number],
          hint: undefined,
        };
      case 'temp':
        return {
          title: t.analytics.tempChart,
          series: [
            { key: 'cpuTemp', label: t.analytics.cpuTemp, color: settings.sensor_colors.temperature },
            { key: 'gpuTemp', label: t.analytics.gpuTemp, color: settings.sensor_colors.gpu },
          ],
          unit: tempUnitLabel,
          domain: ['auto', 'auto'] as ['auto', 'auto'],
          hint: t.analytics.thermalHint,
        };
      case 'net':
        return {
          title: t.analytics.netChart,
          series: [
            { key: 'netDown', label: t.analytics.download, color: settings.sensor_colors.network },
            { key: 'netUp', label: t.analytics.upload, color: settings.sensor_colors.disk },
          ],
          unit: netUnitLabel,
          domain: ['auto', 'auto'] as ['auto', 'auto'],
          hint: undefined,
        };
      default:
        return {
          title: t.analytics.telemetryStatsTitle,
          series: [
            { key: 'cpu', label: t.cpu, color: settings.sensor_colors.cpu },
            { key: 'ram', label: t.ram, color: settings.sensor_colors.ram, dashed: true },
            { key: 'gpu', label: t.gpu, color: settings.sensor_colors.gpu, dashed: true },
          ],
          unit: '%',
          domain: [0, 100] as [number, number],
          hint: undefined,
        };
    }
  })();

  const chartFocusTabs: { id: ChartFocusMode; label: string }[] = [
    { id: 'all', label: t.layoutEditor.allCategories },
    { id: 'cpu', label: t.cpu },
    { id: 'ram', label: t.ram },
    { id: 'gpu', label: t.gpu },
    { id: 'temp', label: 'Temp' },
    { id: 'net', label: t.network },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col gap-3" data-testid="analytics-tab">
      {/* Compact single-row toolbar */}
      <div className="ws-card flex shrink-0 flex-wrap items-center justify-between gap-2.5 px-3.5 py-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-sm font-bold tracking-tight text-[var(--ws-text-primary)]">
            {t.analytics.title}
          </h2>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wider ${
              demoMode
                ? 'bg-amber-500/20 text-[var(--ws-amber-text)]'
                : recording
                  ? 'bg-[var(--ws-accent-soft)] text-[var(--ws-emerald-text)]'
                  : 'bg-[var(--ws-control-bg)] text-[var(--ws-text-secondary)]'
            }`}
          >
            {demoMode ? t.demoBadge : recording ? t.analytics.live : t.analytics.paused}
          </span>
          <span className="text-[11px] text-[var(--ws-text-muted)]">
            {t.analytics.retention}:{' '}
            <span className="telemetry-value text-[var(--ws-text-secondary)]">
              {settings.history_retention_hours}h
            </span>
            {summary && (
              <>
                {' '}
                · <span className="telemetry-value text-[var(--ws-text-secondary)]">{summary.sample_count}</span>{' '}
                {t.analytics.samples}
              </>
            )}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Sub-view switcher */}
          <div className="flex items-center rounded-full border border-[var(--ws-border)] bg-[var(--ws-control-bg)] p-0.5">
            {(
              [
                ['overview', t.analytics.overviewTab],
                ['charts', t.analytics.chartsTab],
                ['sensors', t.analytics.sensorsTab],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={view === id}
                onClick={() => setView(id)}
                className={`min-h-[30px] cursor-pointer rounded-full px-2.5 text-[11px] font-semibold ${
                  view === id
                    ? 'bg-[var(--ws-nav-active-bg)] text-[var(--ws-nav-active-fg)]'
                    : 'text-[var(--ws-text-secondary)] hover:text-[var(--ws-text-primary)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* 5 time-range tabs */}
          <div
            className="flex items-center rounded-full border border-[var(--ws-border)] bg-[var(--ws-control-bg)] p-0.5"
            role="tablist"
            aria-label="Time range"
          >
            {RANGE_ORDER.map((r) => (
              <button
                key={r}
                type="button"
                role="tab"
                aria-selected={range === r}
                onClick={() => setRange(r)}
                className={`min-h-[30px] cursor-pointer rounded-full px-2.5 text-[11px] font-semibold ${
                  range === r
                    ? 'bg-[var(--ws-accent)] text-[var(--ws-accent-fg)]'
                    : 'text-[var(--ws-text-secondary)] hover:text-[var(--ws-text-primary)]'
                }`}
              >
                {t.analytics.ranges[r]}
              </button>
            ))}
          </div>

          {/* Refresh & two-step clear */}
          <button
            type="button"
            onClick={() => void loadRange(range)}
            className="studio-control inline-flex min-h-[34px] items-center gap-1 rounded-full px-3 text-[11px] font-medium"
          >
            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
            <span>{t.analytics.refresh}</span>
          </button>

          {!confirmingClear ? (
            <button
              type="button"
              onClick={() => setConfirmingClear(true)}
              className="studio-control inline-flex min-h-[34px] items-center gap-1 rounded-full px-3 text-[11px] font-medium text-[var(--ws-rose-text)]"
            >
              <Trash2 size={12} />
              <span>{t.analytics.clearHistory}</span>
            </button>
          ) : (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => void handleClearConfirm()}
                className="studio-control min-h-[34px] rounded-full border-rose-500/50 bg-rose-500/20 px-3 text-[11px] font-semibold text-[var(--ws-rose-text)]"
              >
                {t.analytics.confirmClear}
              </button>
              <button
                type="button"
                onClick={() => setConfirmingClear(false)}
                className="studio-control min-h-[34px] rounded-full px-3 text-[11px]"
              >
                {t.analytics.cancel}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Zero-scroll Overview Bento Grid */}
      {view === 'overview' && (
        <div className="grid min-h-0 flex-1 gap-3.5 lg:grid-cols-12">
          {/* Left hero column */}
          <BentoCard
            title={t.analytics.capacityTitle}
            icon={<Gauge size={14} />}
            className="lg:col-span-4"
            bodyClassName="flex min-h-0 flex-col justify-between gap-2.5"
          >
            <TickRadialGauge
              value={overallLoad}
              statusLabel={loadStatusLabel}
              subLabel={t.workspace.systemHealth}
              size={162}
            />

            <section className="grid grid-cols-2 gap-2" data-testid="analytics-summary">
              <KpiTile
                label={t.cpu}
                value={formatPercent(summary?.avg_cpu_pct, 1)}
                subValue={`${t.analytics.peak}: ${formatPercent(summary?.max_cpu_pct, 1)}`}
                glow="amber"
                accentColor={settings.sensor_colors.cpu}
              />
              <KpiTile
                label={t.ram}
                value={formatPercent(summary?.avg_ram_pct, 1)}
                subValue={`${t.analytics.peak}: ${formatPercent(summary?.max_ram_pct, 1)}`}
                glow="cyan"
                accentColor={settings.sensor_colors.ram}
              />
              <KpiTile
                label={t.gpu}
                value={formatPercent(summary?.avg_gpu_pct, 1)}
                subValue={`${t.analytics.peak}: ${formatPercent(summary?.max_gpu_pct, 1)}`}
                glow="blue"
                accentColor={settings.sensor_colors.gpu}
              />
              <KpiTile
                label={`${t.network} (${t.analytics.peak})`}
                value={`↓ ${formatNetworkSpeed(summary?.peak_net_down_bps, settings.network_unit)}`}
                subValue={`↑ ${formatNetworkSpeed(summary?.peak_net_up_bps, settings.network_unit)}`}
                glow="violet"
                accentColor={settings.sensor_colors.network}
              />
            </section>

            <div className="space-y-2">
              <HatchedProgressBar
                label={t.cpu}
                valueText={formatPercent(liveCpu, 0)}
                percent={liveCpu}
                color={settings.sensor_colors.cpu}
                onClick={() => handleSelectTopology(focusedNode === 'cpu' ? 'all' : 'cpu')}
              />
              <HatchedProgressBar
                label={t.ram}
                valueText={formatPercent(liveRam, 0)}
                percent={liveRam}
                color={settings.sensor_colors.ram}
                onClick={() => handleSelectTopology(focusedNode === 'ram' ? 'all' : 'ram')}
              />
              <HatchedProgressBar
                label={t.gpu}
                valueText={formatPercent(liveGpu, 0)}
                percent={liveGpu}
                color={settings.sensor_colors.gpu}
                onClick={() => handleSelectTopology(focusedNode === 'gpu' ? 'all' : 'gpu')}
              />
              <HatchedProgressBar
                label={t.storage}
                valueText={formatPercent(liveDisk, 0)}
                percent={liveDisk}
                color={settings.sensor_colors.disk}
                onClick={() => handleSelectTopology(focusedNode === 'storage' ? 'all' : 'storage')}
              />
            </div>

            {!hasThermalHistory && (
              <p className="truncate rounded-xl border border-[var(--ws-border)] bg-[var(--ws-tile)] px-2.5 py-1.5 text-[10px] text-[var(--ws-text-muted)]">
                {t.analytics.thermalHint}
              </p>
            )}
          </BentoCard>

          {/* Right 8-col two-row viewport grid */}
          <div className="grid min-h-0 gap-3.5 lg:col-span-8 lg:grid-rows-[minmax(0,1fr)_minmax(0,1fr)]">
            {/* Top row: Topology + Sensor ruler table */}
            <div className="grid min-h-0 gap-3.5 xl:grid-cols-12">
              <div className="min-h-0 xl:col-span-7">
                <HardwareTopologyCanvas
                  snapshot={snapshot}
                  selectedNode={focusedNode}
                  onSelectNode={handleSelectTopology}
                />
              </div>
              <BentoCard
                title={t.analytics.liveSensorsTitle}
                icon={<Activity size={14} />}
                className="min-h-0 xl:col-span-5"
                bodyClassName="flex min-h-0 flex-col justify-center overflow-y-auto"
              >
                <SensorRulerTable
                  rows={sensorRows}
                  colSensor={t.analytics.sensorCol}
                  colCurrent={t.analytics.currentCol}
                  colPeak={t.analytics.peakCol}
                  selectedId={focusedNode === 'all' ? null : focusedNode}
                />
              </BentoCard>
            </div>

            {/* Bottom row: Interactive chart + 3-col Alert/Status cards */}
            <div className="grid min-h-0 gap-3.5 xl:grid-cols-12">
              <div className="min-h-0 xl:col-span-7">
                <MetricChartCard
                  title={focusChartConfig.title}
                  data={chartData}
                  series={focusChartConfig.series}
                  unit={focusChartConfig.unit}
                  domain={focusChartConfig.domain}
                  fillHeight
                  showScrubber
                  emptyMessage={t.analytics.empty}
                  hintMessage={focusChartConfig.hint}
                  action={
                    <div className="flex flex-wrap items-center gap-0.5 rounded-full border border-[var(--ws-border)] bg-[var(--ws-control-bg)] p-0.5">
                      {chartFocusTabs.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setChartFocus(item.id)}
                          className={`min-h-[24px] cursor-pointer rounded-full px-2 text-[10px] font-semibold ${
                            chartFocus === item.id
                              ? 'bg-[var(--ws-nav-active-bg)] text-[var(--ws-nav-active-fg)]'
                              : 'text-[var(--ws-text-secondary)]'
                          }`}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  }
                />
              </div>

              <BentoCard
                title={t.analytics.systemAlertsTitle}
                icon={<AlertTriangle size={14} />}
                className="min-h-0 xl:col-span-5"
                bodyClassName="min-h-0"
              >
                <div className="grid h-full grid-cols-3 gap-2">
                  {statusCards.map((card) => {
                    const Icon = card.icon;
                    return (
                      <div
                        key={card.id}
                        className={`ws-tile flex flex-col justify-between gap-2 p-2.5 ${
                          card.glow === 'blue'
                            ? 'ws-glow-blue'
                            : card.glow === 'amber'
                              ? 'ws-glow-amber'
                              : card.glow === 'rose'
                                ? 'ws-glow-rose'
                                : 'ws-glow-cyan'
                        }`}
                      >
                        <div>
                          <div className="mb-1.5 flex h-6 w-6 items-center justify-center rounded-full border border-[var(--ws-border)] bg-[var(--ws-control-bg)] text-[var(--ws-text-primary)]">
                            <Icon size={12} />
                          </div>
                          <div className="truncate text-[10.5px] font-semibold text-[var(--ws-text-primary)]">
                            {card.title}
                          </div>
                          <div className="truncate text-[9.5px] text-[var(--ws-text-muted)]">
                            {card.status}
                          </div>
                        </div>

                        <div className="relative space-y-2 ps-2.5">
                          <span
                            className="absolute top-1.5 bottom-1.5 start-[2.5px] w-px bg-[var(--ws-border-strong)]"
                            aria-hidden="true"
                          />
                          <div className="relative">
                            <span
                              className="absolute top-1.5 -start-2.5 h-1.5 w-1.5 rounded-full"
                              style={{ backgroundColor: card.dotColor }}
                              aria-hidden="true"
                            />
                            <div className="text-[9px] text-[var(--ws-text-muted)]">
                              {t.analytics.startLabel}
                            </div>
                            <div className="telemetry-value text-[10.5px] font-semibold text-[var(--ws-text-primary)]">
                              {card.startVal}
                            </div>
                          </div>
                          <div className="relative">
                            <span
                              className="absolute top-1.5 -start-2.5 h-1.5 w-1.5 rounded-full bg-[var(--ws-text-muted)]"
                              aria-hidden="true"
                            />
                            <div className="text-[9px] text-[var(--ws-text-muted)]">
                              {t.analytics.nowLabel}
                            </div>
                            <div className="telemetry-value text-[10.5px] font-semibold text-[var(--ws-text-primary)]">
                              {card.nowVal}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </BentoCard>
            </div>
          </div>
        </div>
      )}

      {/* Zero-scroll 3x2 Charts Matrix */}
      {view === 'charts' && (
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-3 lg:grid-rows-2">
          <MetricChartCard
            title={t.analytics.telemetryStatsTitle}
            data={chartData}
            series={[
              { key: 'cpu', label: t.cpu, color: settings.sensor_colors.cpu },
              { key: 'ram', label: t.ram, color: settings.sensor_colors.ram, dashed: true },
              { key: 'gpu', label: t.gpu, color: settings.sensor_colors.gpu, dashed: true },
            ]}
            unit="%"
            domain={[0, 100]}
            fillHeight
            showScrubber
            emptyMessage={t.analytics.empty}
          />
          <MetricChartCard
            title={t.analytics.cpuChart}
            data={chartData}
            series={[{ key: 'cpu', label: t.cpu, color: settings.sensor_colors.cpu }]}
            unit="%"
            domain={[0, 100]}
            fillHeight
            emptyMessage={t.analytics.empty}
          />
          <MetricChartCard
            title={t.analytics.ramChart}
            data={chartData}
            series={[{ key: 'ram', label: t.ram, color: settings.sensor_colors.ram }]}
            unit="%"
            domain={[0, 100]}
            fillHeight
            emptyMessage={t.analytics.empty}
          />
          <MetricChartCard
            title={t.analytics.gpuChart}
            data={chartData}
            series={[{ key: 'gpu', label: t.gpu, color: settings.sensor_colors.gpu }]}
            unit="%"
            domain={[0, 100]}
            fillHeight
            emptyMessage={t.analytics.empty}
          />
          <MetricChartCard
            title={t.analytics.tempChart}
            data={chartData}
            series={[
              { key: 'cpuTemp', label: t.analytics.cpuTemp, color: settings.sensor_colors.temperature },
              { key: 'gpuTemp', label: t.analytics.gpuTemp, color: settings.sensor_colors.gpu },
            ]}
            unit={tempUnitLabel}
            fillHeight
            emptyMessage={t.analytics.empty}
            hintMessage={t.analytics.thermalHint}
          />
          <MetricChartCard
            title={t.analytics.netChart}
            data={chartData}
            series={[
              { key: 'netDown', label: t.analytics.download, color: settings.sensor_colors.network },
              { key: 'netUp', label: t.analytics.upload, color: settings.sensor_colors.disk },
            ]}
            unit={netUnitLabel}
            fillHeight
            showScrubber
            emptyMessage={t.analytics.empty}
          />
        </div>
      )}

      {/* Zero-scroll Sensors + Alerts View */}
      {view === 'sensors' && (
        <div className="grid min-h-0 flex-1 gap-3.5 lg:grid-cols-12">
          <BentoCard
            title={t.analytics.liveSensorsTitle}
            icon={<Activity size={14} />}
            className="lg:col-span-7"
            bodyClassName="min-h-0 overflow-y-auto"
          >
            <SensorRulerTable
              rows={sensorRows}
              colSensor={t.analytics.sensorCol}
              colCurrent={t.analytics.currentCol}
              colPeak={t.analytics.peakCol}
              selectedId={focusedNode === 'all' ? null : focusedNode}
            />
          </BentoCard>

          <BentoCard
            title={t.alerts.recentTitle}
            icon={<AlertTriangle size={14} />}
            className="lg:col-span-5"
            bodyClassName="min-h-0 overflow-y-auto"
          >
            {recentAlerts.length === 0 ? (
              <p className="py-6 text-center text-xs text-[var(--ws-text-muted)]">
                {t.alerts.noAlerts}
              </p>
            ) : (
              <div className="space-y-2">
                {recentAlerts.slice(0, 10).map((ev) => (
                  <div
                    key={ev.id}
                    className={`ws-tile flex items-center justify-between gap-3 px-3 py-2 text-xs ${
                      ev.severity === 'critical' ? 'ws-glow-rose' : 'ws-glow-amber'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-[var(--ws-text-primary)]">
                        {ev.title}
                      </div>
                      <div className="telemetry-value truncate text-[11px] text-[var(--ws-text-secondary)]">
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
      )}
    </div>
  );
}
