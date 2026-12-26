import { type DragEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import {
  Activity,
  AlertTriangle,
  Check,
  Eye,
  Gauge,
  LayoutGrid,
  RefreshCw,
  RotateCcw,
  Thermometer,
  Trash2,
  Wifi,
  Zap,
} from 'lucide-react';
import {
  DEFAULT_ANALYTICS_LAYOUT,
  type AlertEvent,
  type AnalyticsDashboardLayout,
  type AnalyticsPayload,
  type AnalyticsWidgetHeight,
  type AnalyticsWidgetPref,
  type AnalyticsWidgetWidth,
  type AppSettings,
  type HardwareSnapshot,
  type HistoryPoint,
  type HistoryRange,
  type HistorySummary,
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
import {
  MetricChartCard,
  type ChartStatsSummary,
} from '../analytics/MetricChartCard';
import { DraggableWidgetShell } from '../components/analytics/DraggableWidgetShell';
import {
  CompleteSensorMatrixWidget,
  CpuCoresWidget,
  DrivesNetworkDetailWidget,
  HardwareSpecsWidget,
  StorageMemoryWidget,
} from '../components/analytics/AnalyticsRichWidgets';
import { NetworkProcessesPanel } from '../components/analytics/NetworkProcessesPanel';

type LayoutView = 'overview' | 'charts' | 'sensors';
export type AnalyticsView = LayoutView | 'network';
type ChartFocusMode = 'all' | 'cpu' | 'ram' | 'gpu' | 'temp' | 'net';

const RANGE_ORDER: HistoryRange[] = [
  'one_min',
  'five_min',
  'thirty_min',
  'one_hour',
  'twenty_four_hours',
];

// Explicit static Tailwind JIT class map (never construct lg:col-span-* dynamically)
const COL_SPAN_CLASSES: Record<number, string> = {
  3: 'lg:col-span-3',
  4: 'lg:col-span-4',
  5: 'lg:col-span-5',
  6: 'lg:col-span-6',
  7: 'lg:col-span-7',
  8: 'lg:col-span-8',
  9: 'lg:col-span-9',
  10: 'lg:col-span-10',
  11: 'lg:col-span-11',
  12: 'lg:col-span-12',
};

function widthToCols(w: AnalyticsWidgetWidth): number {
  switch (w) {
    case 'third':
      return 4;
    case 'half':
      return 6;
    case 'two_thirds':
      return 8;
    case 'full':
      return 12;
  }
}

function heightToClass(id: string, h: AnalyticsWidgetHeight): string {
  switch (h) {
    case 'compact':
      return id === 'hardware_specs' ? 'min-h-[145px]' : 'min-h-[220px] max-h-[270px]';
    case 'standard':
      return 'min-h-[295px]';
    case 'tall':
      return 'min-h-[460px] lg:row-span-2';
  }
}

/**
 * Smart 12-column row auto-fill packer.
 * In edit mode, preserves exact user-chosen column widths (1/3, 1/2, 2/3, Full).
 * In view mode, expands leftover row space evenly so no row leaves awkward empty gaps.
 * Properly tracks `row-span-2` tall cards so the following row accounts for reserved columns.
 */
function computeSmartGridCols(
  items: Array<{ id: string; width: AnalyticsWidgetWidth; height: AnalyticsWidgetHeight }>,
  editing: boolean,
): Record<string, number> {
  const result: Record<string, number> = {};
  if (editing) {
    for (const item of items) {
      result[item.id] = widthToCols(item.width);
    }
    return result;
  }

  let reservedNextRow = 0;
  let rowAvailable = 12;
  let rowItems: Array<{ id: string; cols: number; tall: boolean }> = [];
  let pendingReserve = 0;

  const flushRow = () => {
    if (rowItems.length === 0) return;
    const used = rowItems.reduce((sum, x) => sum + x.cols, 0);
    const leftover = rowAvailable - used;
    if (leftover > 0) {
      const expandable = rowItems.filter((x) => !x.tall);
      const targets = expandable.length > 0 ? expandable : rowItems;
      const baseAdd = Math.floor(leftover / targets.length);
      let rem = leftover - baseAdd * targets.length;
      for (const t of targets) {
        t.cols += baseAdd + (rem > 0 ? 1 : 0);
        if (rem > 0) rem -= 1;
      }
    }
    for (const x of rowItems) {
      result[x.id] = Math.min(12, Math.max(3, x.cols));
    }
    rowItems = [];
    reservedNextRow = pendingReserve;
    pendingReserve = 0;
    rowAvailable = Math.max(4, 12 - reservedNextRow);
  };

  for (const item of items) {
    const rawCols = widthToCols(item.width);
    const tall = item.height === 'tall';
    const clampedCols = Math.min(rawCols, rowAvailable);
    const used = rowItems.reduce((sum, x) => sum + x.cols, 0);
    if (rowItems.length > 0 && used + clampedCols > rowAvailable) {
      flushRow();
    }
    const effectiveCols = Math.min(rawCols, rowAvailable);
    rowItems.push({ id: item.id, cols: effectiveCols, tall });
    if (tall && effectiveCols < 12) {
      pendingReserve += effectiveCols;
    }
  }
  flushRow();
  return result;
}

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

function normalizeList(
  saved: AnalyticsWidgetPref[] | undefined,
  defaults: AnalyticsWidgetPref[],
): AnalyticsWidgetPref[] {
  const defaultMap = new Map(defaults.map((d) => [d.id, d]));
  const result: AnalyticsWidgetPref[] = [];
  const seen = new Set<string>();
  if (saved) {
    for (const item of saved) {
      const def = defaultMap.get(item.id);
      if (def && !seen.has(item.id)) {
        result.push({
          id: item.id,
          visible: item.visible !== false,
          width: item.width ?? def.width ?? 'half',
          height: item.height ?? def.height ?? 'standard',
        });
        seen.add(item.id);
      }
    }
  }
  for (const d of defaults) {
    if (!seen.has(d.id)) {
      result.push({ ...d });
    }
  }
  return result;
}

function normalizeLayout(raw?: AnalyticsDashboardLayout): AnalyticsDashboardLayout {
  return {
    overview: normalizeList(raw?.overview, DEFAULT_ANALYTICS_LAYOUT.overview),
    charts: normalizeList(raw?.charts, DEFAULT_ANALYTICS_LAYOUT.charts),
    sensors: normalizeList(raw?.sensors, DEFAULT_ANALYTICS_LAYOUT.sensors),
  };
}

function avgFinite(values: Array<number | null | undefined>): number | null {
  let sum = 0;
  let count = 0;
  for (const v of values) {
    if (typeof v === 'number' && Number.isFinite(v)) {
      sum += v;
      count += 1;
    }
  }
  return count > 0 ? sum / count : null;
}

function maxFinite(values: Array<number | null | undefined>): number | null {
  let max: number | null = null;
  for (const v of values) {
    if (typeof v === 'number' && Number.isFinite(v)) {
      if (max === null || v > max) max = v;
    }
  }
  return max;
}

function recomputeSummary(points: HistoryPoint[]): HistorySummary {
  return {
    sample_count: points.length,
    avg_cpu_pct: avgFinite(points.map((p) => p.cpu_pct)),
    max_cpu_pct: maxFinite(points.map((p) => p.cpu_pct)),
    avg_ram_pct: avgFinite(points.map((p) => p.ram_pct)),
    max_ram_pct: maxFinite(points.map((p) => p.ram_pct)),
    avg_gpu_pct: avgFinite(points.map((p) => p.gpu_pct)),
    max_gpu_pct: maxFinite(points.map((p) => p.gpu_pct)),
    max_cpu_temp_c: maxFinite(points.map((p) => p.cpu_temp_c)),
    max_gpu_temp_c: maxFinite(points.map((p) => p.gpu_temp_c)),
    peak_net_down_bps: maxFinite(points.map((p) => p.net_down_bps)),
    peak_net_up_bps: maxFinite(points.map((p) => p.net_up_bps)),
  };
}

function computeStats(
  rows: Record<string, string | number | null>[],
  keys: string[],
  unit: string,
  labels: { min: string; avg: string; max: string },
): ChartStatsSummary | undefined {
  const nums: number[] = [];
  for (const r of rows) {
    for (const k of keys) {
      const v = r[k];
      if (typeof v === 'number' && Number.isFinite(v)) nums.push(v);
    }
  }
  if (nums.length === 0) return undefined;
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  const avg = nums.reduce((acc, v) => acc + v, 0) / nums.length;
  const digits = unit === '%' ? 0 : 1;
  return {
    minLabel: labels.min,
    avgLabel: labels.avg,
    maxLabel: labels.max,
    min: `${min.toFixed(digits)}${unit === '%' ? '%' : ` ${unit}`}`,
    avg: `${avg.toFixed(digits)}${unit === '%' ? '%' : ` ${unit}`}`,
    max: `${max.toFixed(digits)}${unit === '%' ? '%' : ` ${unit}`}`,
  };
}

interface AnalyticsTabProps {
  settings: AppSettings;
  snapshot: HardwareSnapshot | null;
  recentAlerts: AlertEvent[];
  initialPayload?: AnalyticsPayload | null;
  onUpdateSettings?: (next: AppSettings) => void;
}

export function AnalyticsTab({
  settings,
  snapshot,
  recentAlerts,
  initialPayload = null,
  onUpdateSettings,
}: AnalyticsTabProps) {
  const { t } = useI18n();
  const [view, setView] = useState<AnalyticsView>('overview');
  const [range, setRange] = useState<HistoryRange>('five_min');
  const [payload, setPayload] = useState<AnalyticsPayload | null>(initialPayload);
  const [loading, setLoading] = useState(false);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [focusedNode, setFocusedNode] = useState<TopologyNodeId>('all');
  const [chartFocus, setChartFocus] = useState<ChartFocusMode>('all');
  const [editing, setEditing] = useState(false);
  const [expandedChartId, setExpandedChartId] = useState<string | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [powerSamples, setPowerSamples] = useState<number[]>([]);
  const [localLayout, setLocalLayout] = useState<AnalyticsDashboardLayout>(() =>
    normalizeLayout(settings.analytics_layout),
  );

  // Sync local layout whenever persisted settings update from SQLite/events.
  useEffect(() => {
    setLocalLayout(normalizeLayout(settings.analytics_layout));
  }, [settings.analytics_layout]);

  const commitLayout = useCallback(
    (next: AnalyticsDashboardLayout) => {
      setLocalLayout(next);
      if (onUpdateSettings) {
        onUpdateSettings({ ...settings, analytics_layout: next });
      }
    },
    [onUpdateSettings, settings],
  );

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

  // Append fresh live history point for 1m/5m windows when parent snapshot updates.
  useEffect(() => {
    const livePower =
      snapshot?.cpu.power_watts.value ?? snapshot?.gpus[0]?.power_watts.value ?? null;
    if (typeof livePower === 'number' && Number.isFinite(livePower)) {
      setPowerSamples((prev) => [...prev, livePower].slice(-60));
    }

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
        summary: recomputeSummary(nextPoints),
      };
    });
  }, [snapshot]);

  const handleClearConfirm = useCallback(async () => {
    setConfirmingClear(false);
    setPowerSamples([]);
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

  // ===== Drag & Drop + Visibility Controls =====
  const reorderInView = useCallback(
    (targetView: LayoutView, fromId: string, toId: string) => {
      if (fromId === toId) return;
      const list = [...localLayout[targetView]];
      const fromIdx = list.findIndex((x) => x.id === fromId);
      const toIdx = list.findIndex((x) => x.id === toId);
      if (fromIdx < 0 || toIdx < 0) return;
      const [moved] = list.splice(fromIdx, 1);
      list.splice(toIdx, 0, moved);
      commitLayout({ ...localLayout, [targetView]: list });
    },
    [localLayout, commitLayout],
  );

  const moveVisibleStep = useCallback(
    (targetView: LayoutView, id: string, delta: -1 | 1) => {
      const visibleIds = localLayout[targetView].filter((w) => w.visible).map((w) => w.id);
      const pos = visibleIds.indexOf(id);
      const targetPos = pos + delta;
      if (pos < 0 || targetPos < 0 || targetPos >= visibleIds.length) return;
      reorderInView(targetView, id, visibleIds[targetPos]);
    },
    [localLayout, reorderInView],
  );

  const setWidgetVisible = useCallback(
    (targetView: LayoutView, id: string, visible: boolean) => {
      const list = localLayout[targetView].map((w) => (w.id === id ? { ...w, visible } : w));
      commitLayout({ ...localLayout, [targetView]: list });
      if (!visible && expandedChartId === id) setExpandedChartId(null);
    },
    [localLayout, commitLayout, expandedChartId],
  );

  const setWidgetWidth = useCallback(
    (targetView: LayoutView, id: string, width: AnalyticsWidgetWidth) => {
      const list = localLayout[targetView].map((w) => (w.id === id ? { ...w, width } : w));
      commitLayout({ ...localLayout, [targetView]: list });
    },
    [localLayout, commitLayout],
  );

  const setWidgetHeight = useCallback(
    (targetView: LayoutView, id: string, height: AnalyticsWidgetHeight) => {
      const list = localLayout[targetView].map((w) => (w.id === id ? { ...w, height } : w));
      commitLayout({ ...localLayout, [targetView]: list });
    },
    [localLayout, commitLayout],
  );

  const resetCurrentViewLayout = useCallback(() => {
    if (view === 'network') return;
    commitLayout({
      ...localLayout,
      [view]: DEFAULT_ANALYTICS_LAYOUT[view].map((w) => ({ ...w })),
    });
  }, [localLayout, view, commitLayout]);

  const handleDragStart = useCallback((id: string, e: DragEvent<HTMLDivElement>) => {
    setDraggedId(id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', id);
  }, []);

  const handleDragOver = useCallback((id: string, e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setDragOverId((prev) => (prev === id ? prev : id));
  }, []);

  const handleDragLeave = useCallback((id: string) => {
    setDragOverId((prev) => (prev === id ? null : prev));
  }, []);

  const handleDrop = useCallback(
    (targetId: string, e: DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      const sourceId = draggedId || e.dataTransfer.getData('text/plain');
      if (view !== 'network' && sourceId && sourceId !== targetId) {
        reorderInView(view, sourceId, targetId);
      }
      setDraggedId(null);
      setDragOverId(null);
    },
    [draggedId, reorderInView, view],
  );

  const handleDragEnd = useCallback(() => {
    setDraggedId(null);
    setDragOverId(null);
  }, []);

  // ===== Telemetry Data Prep =====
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
  const statLabels = { min: t.analytics.min, avg: t.analytics.avg, max: t.analytics.peak };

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
  const avgPowerVal = avgFinite(powerSamples);
  const avgCpuTempVal = avgFinite(points.map((p) => p.cpu_temp_c));
  const activeNetIface =
    snapshot?.network_interfaces.find((n) => n.name === settings.selected_network_interface) ??
    snapshot?.network_interfaces.find((n) => n.connected) ??
    snapshot?.network_interfaces[0];
  const liveNetDownBps = activeNetIface?.download_bps.value ?? null;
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
      startVal:
        batVal !== null ? formatPercent(batVal, 0) : formatPowerWatts(avgPowerVal ?? powerVal),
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
      startVal: formatTemperature(avgCpuTempVal ?? cpuTempVal, settings.temp_unit),
      nowVal: formatTemperature(cpuTempVal ?? gpuTempVal, settings.temp_unit),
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
      startVal: formatNetworkSpeed(
        liveNetDownBps ?? summary?.peak_net_down_bps,
        settings.network_unit,
      ),
      nowVal: pingVal !== null ? `${Math.round(pingVal)} ms` : 'N/A',
      dotColor: 'var(--ws-cyan-text)',
    },
  ];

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

  // ===== Widget Title Dictionary =====
  const widgetTitles: Record<string, string> = {
    capacity: t.analytics.capacityTitle,
    topology: t.analytics.topologyTitle,
    live_sensors: t.analytics.liveSensorsTitle,
    telemetry_chart: t.analytics.telemetryStatsTitle,
    status_alerts: t.analytics.systemAlertsTitle,
    cpu_cores: t.analytics.cpuCoresTitle,
    storage_memory: t.analytics.storageMemoryTitle,
    combined: t.analytics.telemetryStatsTitle,
    cpu: t.analytics.cpuChart,
    ram: t.analytics.ramChart,
    gpu: t.analytics.gpuChart,
    thermal: t.analytics.tempChart,
    network: t.analytics.netChart,
    hardware_specs: t.analytics.hardwareSpecsTitle,
    sensor_matrix: t.analytics.sensorMatrixTitle,
    drives_network: t.analytics.drivesNetworkTitle,
    alerts_log: t.alerts.recentTitle,
  };

  // ===== Overview Widget Renderer =====
  const renderOverviewWidget = (id: string) => {
    switch (id) {
      case 'capacity':
        return (
          <BentoCard
            title={t.analytics.capacityTitle}
            icon={<Gauge size={14} />}
            className="h-full overflow-hidden"
            bodyClassName="flex min-h-0 flex-col justify-between gap-2.5"
          >
            <TickRadialGauge
              value={overallLoad}
              statusLabel={loadStatusLabel}
              subLabel={t.workspace.systemHealth}
              size={146}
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

            <div className="space-y-1.5">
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
        );
      case 'topology':
        return (
          <HardwareTopologyCanvas
            snapshot={snapshot}
            selectedNode={focusedNode}
            onSelectNode={handleSelectTopology}
          />
        );
      case 'live_sensors':
        return (
          <BentoCard
            title={t.analytics.liveSensorsTitle}
            icon={<Activity size={14} />}
            className="h-full"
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
        );
      case 'telemetry_chart':
        return (
          <MetricChartCard
            title={focusChartConfig.title}
            data={chartData}
            series={focusChartConfig.series}
            unit={focusChartConfig.unit}
            domain={focusChartConfig.domain}
            fillHeight
            showScrubber
            stats={computeStats(
              chartData,
              focusChartConfig.series.map((s) => s.key),
              focusChartConfig.unit,
              statLabels,
            )}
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
        );
      case 'status_alerts':
        return (
          <BentoCard
            title={t.analytics.systemAlertsTitle}
            icon={<AlertTriangle size={14} />}
            className="h-full"
            bodyClassName="min-h-0"
          >
            <div className="grid h-full grid-cols-1 gap-2 sm:grid-cols-3">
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
        );
      case 'cpu_cores':
        return <CpuCoresWidget snapshot={snapshot} settings={settings} />;
      case 'storage_memory':
        return <StorageMemoryWidget snapshot={snapshot} settings={settings} />;
      default:
        return null;
    }
  };

  // ===== Charts Config Map =====
  const chartDefs: Record<
    string,
    {
      title: string;
      series: { key: string; label: string; color: string; dashed?: boolean }[];
      unit: string;
      domain?: [number | 'auto', number | 'auto'];
      showScrubber?: boolean;
      hint?: string;
    }
  > = {
    combined: {
      title: t.analytics.telemetryStatsTitle,
      series: [
        { key: 'cpu', label: t.cpu, color: settings.sensor_colors.cpu },
        { key: 'ram', label: t.ram, color: settings.sensor_colors.ram, dashed: true },
        { key: 'gpu', label: t.gpu, color: settings.sensor_colors.gpu, dashed: true },
      ],
      unit: '%',
      domain: [0, 100],
      showScrubber: true,
    },
    cpu: {
      title: t.analytics.cpuChart,
      series: [{ key: 'cpu', label: t.cpu, color: settings.sensor_colors.cpu }],
      unit: '%',
      domain: [0, 100],
    },
    ram: {
      title: t.analytics.ramChart,
      series: [{ key: 'ram', label: t.ram, color: settings.sensor_colors.ram }],
      unit: '%',
      domain: [0, 100],
    },
    gpu: {
      title: t.analytics.gpuChart,
      series: [{ key: 'gpu', label: t.gpu, color: settings.sensor_colors.gpu }],
      unit: '%',
      domain: [0, 100],
    },
    thermal: {
      title: t.analytics.tempChart,
      series: [
        { key: 'cpuTemp', label: t.analytics.cpuTemp, color: settings.sensor_colors.temperature },
        { key: 'gpuTemp', label: t.analytics.gpuTemp, color: settings.sensor_colors.gpu },
      ],
      unit: tempUnitLabel,
      hint: t.analytics.thermalHint,
    },
    network: {
      title: t.analytics.netChart,
      series: [
        { key: 'netDown', label: t.analytics.download, color: settings.sensor_colors.network },
        { key: 'netUp', label: t.analytics.upload, color: settings.sensor_colors.disk },
      ],
      unit: netUnitLabel,
      showScrubber: true,
    },
  };

  // ===== Sensors Widget Renderer =====
  const renderSensorsWidget = (id: string) => {
    switch (id) {
      case 'hardware_specs':
        return <HardwareSpecsWidget snapshot={snapshot} settings={settings} />;
      case 'sensor_matrix':
        return <CompleteSensorMatrixWidget snapshot={snapshot} settings={settings} />;
      case 'drives_network':
        return <DrivesNetworkDetailWidget snapshot={snapshot} settings={settings} />;
      case 'alerts_log':
        return (
          <BentoCard
            title={t.alerts.recentTitle}
            icon={<AlertTriangle size={14} />}
            className="h-full"
            bodyClassName="min-h-0 overflow-y-auto"
          >
            {recentAlerts.length === 0 ? (
              <p className="py-6 text-center text-xs text-[var(--ws-text-muted)]">
                {t.alerts.noAlerts}
              </p>
            ) : (
              <div className="space-y-2">
                {recentAlerts.slice(0, 12).map((ev) => (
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
        );
      default:
        return null;
    }
  };

  const activeList = view === 'network' ? [] : localLayout[view];
  const visibleItems = activeList.filter((w) => w.visible);
  const hiddenItems = activeList.filter((w) => !w.visible);

  const normalizedVisible = visibleItems.map((w) => ({
    id: w.id,
    width: w.width ?? 'half',
    height: w.height ?? 'standard',
  }));
  const smartCols = computeSmartGridCols(normalizedVisible, editing);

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
                ['network', t.analytics.networkTab],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                data-testid={`analytics-subtab-${id}`}
                aria-pressed={view === id}
                onClick={() => {
                  setView(id);
                  setExpandedChartId(null);
                  if (id === 'network') setEditing(false);
                }}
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

          {/* Customize Layout toggle (Drag & Drop mode) */}
          {view !== 'network' && (
            <button
              type="button"
              data-testid="analytics-customize-btn"
              aria-pressed={editing}
              onClick={() => setEditing((prev) => !prev)}
              className={`inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[11px] font-semibold ${
                editing
                  ? 'border-transparent bg-[var(--ws-accent)] text-[var(--ws-accent-fg)] shadow-[var(--ws-accent-glow)]'
                  : 'border-[var(--ws-border)] bg-[var(--ws-control-bg)] text-[var(--ws-text-primary)] hover:border-[var(--ws-border-strong)]'
              }`}
            >
              {editing ? <Check size={12} /> : <LayoutGrid size={12} />}
              <span>{editing ? t.analytics.doneEditing : t.analytics.customizeLayout}</span>
            </button>
          )}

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

      {/* Slim Edit Mode Bar with Reset & Restore Hidden Widgets */}
      {editing && view !== 'network' && (
        <div
          data-testid="analytics-edit-bar"
          className="ws-card flex shrink-0 flex-wrap items-center justify-between gap-2 border-[var(--ws-border-strong)] px-3.5 py-2 text-xs"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-[var(--ws-accent-bright)]">
              {t.analytics.dragToReorder}
            </span>
            {hiddenItems.length > 0 && (
              <>
                <span className="text-[var(--ws-border-strong)]">|</span>
                <span className="text-[11px] text-[var(--ws-text-muted)]">
                  {t.analytics.hiddenWidgets}:
                </span>
                {hiddenItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`restore-widget-${item.id}`}
                    onClick={() => setWidgetVisible(view, item.id, true)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[var(--ws-border-strong)] bg-[var(--ws-accent-soft)] px-2.5 py-0.5 text-[10.5px] font-semibold text-[var(--ws-accent-bright)] hover:bg-[var(--ws-accent)] hover:text-[var(--ws-accent-fg)]"
                  >
                    <Eye size={11} />
                    <span>{widgetTitles[item.id] ?? item.id}</span>
                  </button>
                ))}
              </>
            )}
          </div>
          <button
            type="button"
            data-testid="analytics-reset-layout-btn"
            onClick={resetCurrentViewLayout}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--ws-border)] bg-[var(--ws-control-bg)] px-3 py-1 text-[11px] font-semibold text-[var(--ws-text-primary)] hover:border-[var(--ws-border-strong)]"
          >
            <RotateCcw size={12} />
            <span>{t.analytics.resetLayout}</span>
          </button>
        </div>
      )}

      {/* OVERVIEW VIEW (Customizable Smart Auto-Fill Bento Grid) */}
      {view === 'network' && (
        <NetworkProcessesPanel
          settings={settings}
          demoMode={demoMode}
          onUpdateSettings={onUpdateSettings}
        />
      )}

      {view === 'overview' && (
        <div className="grid min-h-0 flex-1 grid-flow-dense content-start gap-3.5 overflow-y-auto pe-1 lg:grid-cols-12">
          {visibleItems.map((item, idx) => {
            const w = item.width ?? 'half';
            const h = item.height ?? 'standard';
            const cols = smartCols[item.id] ?? widthToCols(w);
            return (
              <DraggableWidgetShell
                key={item.id}
                id={item.id}
                title={widgetTitles[item.id] ?? item.id}
                editing={editing}
                colSpanClass={COL_SPAN_CLASSES[cols] ?? 'lg:col-span-6'}
                heightClass={heightToClass(item.id, h)}
                width={w}
                height={h}
                isDragging={draggedId === item.id}
                isDragOver={dragOverId === item.id}
                canMoveEarlier={idx > 0}
                canMoveLater={idx < visibleItems.length - 1}
                onDragStart={handleDragStart}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                onDragEnd={handleDragEnd}
                onMoveEarlier={(wid) => moveVisibleStep('overview', wid, -1)}
                onMoveLater={(wid) => moveVisibleStep('overview', wid, 1)}
                onChangeWidth={(wid, nw) => setWidgetWidth('overview', wid, nw)}
                onChangeHeight={(wid, nh) => setWidgetHeight('overview', wid, nh)}
                onHide={(wid) => setWidgetVisible('overview', wid, false)}
              >
                {renderOverviewWidget(item.id)}
              </DraggableWidgetShell>
            );
          })}
        </div>
      )}

      {/* CHARTS VIEW (Unified 12-Col Smart Auto-Fill Matrix + Min/Avg/Max + Expand Focus) */}
      {view === 'charts' && (
        <div
          className={`grid min-h-0 flex-1 gap-3 ${
            expandedChartId
              ? 'grid-cols-1'
              : 'grid-cols-1 grid-flow-dense content-start overflow-y-auto pe-1 lg:grid-cols-12'
          }`}
        >
          {(expandedChartId ? visibleItems.filter((w) => w.id === expandedChartId) : visibleItems).map(
            (item, idx, arr) => {
              const def = chartDefs[item.id];
              if (!def) return null;
              const isExpanded = expandedChartId === item.id;
              const w = item.width ?? 'third';
              const h = item.height ?? 'standard';
              const cols = isExpanded ? 12 : (smartCols[item.id] ?? widthToCols(w));
              return (
                <DraggableWidgetShell
                  key={item.id}
                  id={item.id}
                  title={def.title}
                  editing={editing && !isExpanded}
                  colSpanClass={isExpanded ? 'col-span-1 h-full' : (COL_SPAN_CLASSES[cols] ?? 'lg:col-span-4')}
                  heightClass={isExpanded ? 'h-full' : heightToClass(item.id, h)}
                  width={w}
                  height={h}
                  isDragging={draggedId === item.id}
                  isDragOver={dragOverId === item.id}
                  canMoveEarlier={idx > 0}
                  canMoveLater={idx < arr.length - 1}
                  onDragStart={handleDragStart}
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  onDragEnd={handleDragEnd}
                  onMoveEarlier={(wid) => moveVisibleStep('charts', wid, -1)}
                  onMoveLater={(wid) => moveVisibleStep('charts', wid, 1)}
                  onChangeWidth={(wid, nw) => setWidgetWidth('charts', wid, nw)}
                  onChangeHeight={(wid, nh) => setWidgetHeight('charts', wid, nh)}
                  onHide={(wid) => setWidgetVisible('charts', wid, false)}
                >
                  <MetricChartCard
                    title={def.title}
                    data={chartData}
                    series={def.series}
                    unit={def.unit}
                    domain={def.domain}
                    fillHeight
                    showScrubber={def.showScrubber || isExpanded}
                    stats={computeStats(
                      chartData,
                      def.series.map((s) => s.key),
                      def.unit,
                      statLabels,
                    )}
                    expanded={isExpanded}
                    expandLabel={t.analytics.expandChart}
                    collapseLabel={t.analytics.collapseChart}
                    onToggleExpand={() => setExpandedChartId(isExpanded ? null : item.id)}
                    emptyMessage={t.analytics.empty}
                    hintMessage={def.hint}
                  />
                </DraggableWidgetShell>
              );
            },
          )}
        </div>
      )}

      {/* SENSORS VIEW (Zero-Gap Smart Auto-Fill: Specs + Matrix + Alerts + Drives/NICs) */}
      {view === 'sensors' && (
        <div className="grid min-h-0 flex-1 grid-flow-dense content-start gap-3.5 overflow-y-auto pe-1 lg:grid-cols-12">
          {visibleItems.map((item, idx) => {
            const w = item.width ?? 'half';
            const h = item.height ?? 'standard';
            const cols = smartCols[item.id] ?? widthToCols(w);
            return (
              <DraggableWidgetShell
                key={item.id}
                id={item.id}
                title={widgetTitles[item.id] ?? item.id}
                editing={editing}
                colSpanClass={COL_SPAN_CLASSES[cols] ?? 'lg:col-span-6'}
                heightClass={heightToClass(item.id, h)}
                width={w}
                height={h}
                isDragging={draggedId === item.id}
                isDragOver={dragOverId === item.id}
                canMoveEarlier={idx > 0}
                canMoveLater={idx < visibleItems.length - 1}
                onDragStart={handleDragStart}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                onDragEnd={handleDragEnd}
                onMoveEarlier={(wid) => moveVisibleStep('sensors', wid, -1)}
                onMoveLater={(wid) => moveVisibleStep('sensors', wid, 1)}
                onChangeWidth={(wid, nw) => setWidgetWidth('sensors', wid, nw)}
                onChangeHeight={(wid, nh) => setWidgetHeight('sensors', wid, nh)}
                onHide={(wid) => setWidgetVisible('sensors', wid, false)}
              >
                {renderSensorsWidget(item.id)}
              </DraggableWidgetShell>
            );
          })}
        </div>
      )}
    </div>
  );
}
