import { memo, useMemo } from 'react';
import {
  Activity,
  Cpu,
  HardDrive,
  MemoryStick,
  MonitorUp,
  Wifi,
  Zap,
} from 'lucide-react';
import type { HardwareSnapshot } from '../../types';
import { formatPercent, formatPowerWatts } from '../../lib/format';
import { useI18n } from '../../i18n';
import { IsometricMotherboardSvg, type TopologyLiveTelemetry } from './IsometricMotherboardSvg';

export type TopologyNodeId = 'all' | 'cpu' | 'ram' | 'gpu' | 'network' | 'storage' | 'power';

interface HardwareTopologyCanvasProps {
  snapshot: HardwareSnapshot | null;
  selectedNode: TopologyNodeId;
  onSelectNode: (node: TopologyNodeId) => void;
}

interface NodePin {
  id: Exclude<TopologyNodeId, 'all'>;
  label: string;
  value: string;
  color: string;
  xPct: number;
  yPct: number;
  Icon: typeof Cpu;
}

export const HardwareTopologyCanvas = memo(function HardwareTopologyCanvas({
  snapshot,
  selectedNode,
  onSelectNode,
}: HardwareTopologyCanvasProps) {
  const { t } = useI18n();

  const cpuVal = snapshot?.cpu.total_usage.value ?? null;
  const ramVal = snapshot?.ram.utilization.value ?? null;
  const gpuVal = snapshot?.gpus[0]?.utilization.value ?? null;
  const pingVal = snapshot?.system.ping_ms.value ?? null;
  const diskVal = snapshot?.drives[0]?.usage_pct.value ?? null;
  const powerVal = snapshot?.cpu.power_watts.value ?? snapshot?.gpus[0]?.power_watts.value ?? null;
  const batVal = snapshot?.system.battery_pct.value ?? null;
  const fanRpmVal = snapshot?.system.fan_speed_rpm.value ?? null;

  const telemetry = useMemo<TopologyLiveTelemetry>(
    () => ({
      cpuPct: cpuVal ?? 0,
      ramPct: ramVal ?? 0,
      gpuPct: gpuVal ?? 0,
      diskPct: snapshot?.drives[0]?.activity_pct.value ?? 0,
      powerWatts: powerVal ?? 0,
      fanRpm: fanRpmVal,
      networkOnline: pingVal !== null,
    }),
    [cpuVal, ramVal, gpuVal, powerVal, fanRpmVal, pingVal, snapshot],
  );

  const nodes: NodePin[] = [
    {
      id: 'cpu',
      label: t.cpu,
      value: formatPercent(cpuVal, 0),
      color: 'var(--accent-cpu)',
      xPct: 50,
      yPct: 11,
      Icon: Cpu,
    },
    {
      id: 'ram',
      label: t.ram,
      value: formatPercent(ramVal, 0),
      color: 'var(--accent-ram)',
      xPct: 86,
      yPct: 22,
      Icon: MemoryStick,
    },
    {
      id: 'gpu',
      label: t.gpu,
      value: formatPercent(gpuVal, 0),
      color: 'var(--accent-gpu)',
      xPct: 14,
      yPct: 68,
      Icon: MonitorUp,
    },
    {
      id: 'network',
      label: t.network,
      value: pingVal !== null ? `${Math.round(pingVal)}ms` : 'N/A',
      color: 'var(--accent-net)',
      xPct: 14,
      yPct: 24,
      Icon: Wifi,
    },
    {
      id: 'storage',
      label: t.storage,
      value: formatPercent(diskVal, 0),
      color: 'var(--accent-disk)',
      xPct: 50,
      yPct: 89,
      Icon: HardDrive,
    },
    {
      id: 'power',
      label: t.power,
      value:
        powerVal !== null
          ? formatPowerWatts(powerVal)
          : batVal !== null
            ? formatPercent(batVal, 0)
            : 'N/A',
      color: 'var(--accent-temp)',
      xPct: 86,
      yPct: 68,
      Icon: Zap,
    },
  ];

  const handleToggle = (id: Exclude<TopologyNodeId, 'all'>) => {
    onSelectNode(selectedNode === id ? 'all' : id);
  };

  return (
    <div
      className="ws-card relative flex h-full min-h-[200px] w-full flex-col justify-between overflow-hidden p-3"
      data-testid="hardware-topology-canvas"
    >
      {/* Top status bar inside topology canvas */}
      <div className="relative z-10 flex shrink-0 flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2">
          <Activity size={14} className="text-[var(--ws-accent-bright)]" />
          <span className="text-xs font-semibold text-[var(--ws-text-primary)]">
            {t.analytics.topologyTitle}
          </span>
        </div>
        {selectedNode !== 'all' ? (
          <button
            type="button"
            onClick={() => onSelectNode('all')}
            className="cursor-pointer rounded-full border border-[var(--ws-border-strong)] bg-[var(--ws-accent-soft)] px-2.5 py-0.5 text-[10px] font-semibold text-[var(--ws-accent-bright)]"
          >
            {t.analytics.allSystems}
          </button>
        ) : (
          <span className="text-[10px] text-[var(--ws-text-muted)]">
            {t.analytics.topologySubtitle}
          </span>
        )}
      </div>

      {/* Realistic 3D isometric motherboard & components SVG */}
      <div className="relative mt-1 min-h-0 flex-1 w-full" dir="ltr">
        <IsometricMotherboardSvg
          selectedNode={selectedNode}
          onToggleNode={handleToggle}
          telemetry={telemetry}
        />

        {/* Interactive floating node pills */}
        {nodes.map((node) => {
          const Icon = node.Icon;
          const active = selectedNode === node.id;
          return (
            <button
              key={node.id}
              type="button"
              data-testid={`topology-node-${node.id}`}
              aria-pressed={active}
              onClick={() => handleToggle(node.id)}
              style={{
                left: `${node.xPct}%`,
                top: `${node.yPct}%`,
                transform: 'translate(-50%, -50%)',
                borderColor: active ? node.color : 'var(--ws-border)',
                transitionProperty: 'transform, border-color, background-color, box-shadow',
                transitionDuration: '150ms',
              }}
              className={`absolute flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs shadow-[var(--ws-shadow-pill)] backdrop-blur-md ${
                active
                  ? 'bg-[var(--ws-nav-active-bg)] text-[var(--ws-nav-active-fg)]'
                  : 'bg-[var(--ws-nav-bg)] text-[var(--ws-text-primary)] hover:border-[var(--ws-border-strong)]'
              }`}
            >
              <span
                className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full"
                style={{ backgroundColor: `${node.color}22`, color: node.color }}
              >
                <Icon size={12} />
              </span>
              <span className="font-semibold whitespace-nowrap">{node.label}</span>
              <span className="telemetry-value whitespace-nowrap font-bold" style={{ color: node.color }}>
                {node.value}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
});
