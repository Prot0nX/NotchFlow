import { memo, useId } from 'react';
import type { TopologyNodeId } from './HardwareTopologyCanvas';

// ===== TYPES & INTERFACES =====
export interface TopologyLiveTelemetry {
  cpuPct: number;
  ramPct: number;
  gpuPct: number;
  diskPct: number;
  powerWatts: number;
  fanRpm: number | null;
  networkOnline: boolean;
}

interface IsometricMotherboardSvgProps {
  selectedNode: TopologyNodeId;
  onToggleNode: (node: Exclude<TopologyNodeId, 'all'>) => void;
  telemetry: TopologyLiveTelemetry;
}

interface IsoBoxProps {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  z0: number;
  z1: number;
  topFill: string;
  leftFill: string;
  rightFill: string;
  stroke?: string;
  strokeWidth?: number;
  topOpacity?: number;
}

// ===== CONFIGURATION (Exact Isometric Projection) =====
const ORIGIN_X = 320;
const ORIGIN_Y = 58;
const UX = 2.04;
const UY = 0.94;

export const HARDWARE_PIN_COORDS: Record<Exclude<TopologyNodeId, 'all'>, { x: number; y: number }> = {
  cpu: { x: 328, y: 107 },
  ram: { x: 247, y: 114 },
  gpu: { x: 383, y: 126 },
  network: { x: 212, y: 154 },
  storage: { x: 302, y: 181 },
  power: { x: 380, y: 182 },
};

// ===== HELPERS =====
function iso(u: number, v: number, z = 0): [number, number] {
  const x = ORIGIN_X + (u - v) * UX;
  const y = ORIGIN_Y + (u + v) * UY - z;
  return [Number(x.toFixed(2)), Number(y.toFixed(2))];
}

function pts(coords: Array<[number, number]>): string {
  return coords.map(([x, y]) => `${x},${y}`).join(' ');
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function IsoBox({
  u0,
  v0,
  u1,
  v1,
  z0,
  z1,
  topFill,
  leftFill,
  rightFill,
  stroke = 'var(--ws-topo-edge)',
  strokeWidth = 0.75,
  topOpacity = 1,
}: IsoBoxProps) {
  const top = pts([iso(u0, v0, z1), iso(u1, v0, z1), iso(u1, v1, z1), iso(u0, v1, z1)]);
  const left = pts([iso(u0, v1, z1), iso(u1, v1, z1), iso(u1, v1, z0), iso(u0, v1, z0)]);
  const right = pts([iso(u1, v0, z1), iso(u1, v1, z1), iso(u1, v1, z0), iso(u1, v0, z0)]);

  return (
    <g>
      <polygon points={left} fill={leftFill} stroke={stroke} strokeWidth={strokeWidth} strokeLinejoin="round" />
      <polygon points={right} fill={rightFill} stroke={stroke} strokeWidth={strokeWidth} strokeLinejoin="round" />
      <polygon
        points={top}
        fill={topFill}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
        opacity={topOpacity}
      />
    </g>
  );
}

/**
 * True 3D isometric spinning axial cooling fan projected onto the GPU's right-front shroud face (u = const).
 * Uses an exact affine isometric plane basis matrix on the parent group so the inner 2D rotor spins smoothly at 60 FPS on GPU.
 */
function IsoSpinningGpuFan({
  u,
  vc,
  zc,
  radius = 8.4,
  spinDurationSec,
  accent,
  active,
}: {
  u: number;
  vc: number;
  zc: number;
  radius?: number;
  spinDurationSec: number;
  accent: string;
  active: boolean;
}) {
  const [cx, cy] = iso(u + 0.35, vc, zc);
  const bladeCount = 9;
  const blades: string[] = [];

  for (let i = 0; i < bladeCount; i++) {
    const a0 = (i / bladeCount) * Math.PI * 2;
    const aTip = a0 + 0.44;
    const aMid = a0 + 0.14;
    const rIn = radius * 0.28;
    const rOut = radius * 0.89;
    const x0 = Math.cos(a0) * rIn;
    const y0 = Math.sin(a0) * rIn;
    const x1 = Math.cos(aMid) * rOut;
    const y1 = Math.sin(aMid) * rOut;
    const x2 = Math.cos(aTip) * rOut;
    const y2 = Math.sin(aTip) * rOut;
    const x3 = Math.cos(aTip - 0.16) * rIn;
    const y3 = Math.sin(aTip - 0.16) * rIn;
    blades.push(
      `M ${x0.toFixed(2)} ${y0.toFixed(2)} Q ${x1.toFixed(2)} ${y1.toFixed(2)} ${x2.toFixed(2)} ${y2.toFixed(2)} L ${x3.toFixed(2)} ${y3.toFixed(2)} Z`,
    );
  }

  return (
    <g transform={`translate(${cx} ${cy}) matrix(-1.28 0.59 0 -1 0 0)`}>
      {/* Recessed shroud housing ring */}
      <circle
        cx="0"
        cy="0"
        r={radius}
        fill="var(--ws-topo-pcb-right)"
        stroke={active ? accent : 'var(--ws-topo-edge)'}
        strokeWidth={active ? 1.15 : 0.85}
      />
      <circle
        cx="0"
        cy="0"
        r={radius * 0.92}
        fill="none"
        stroke={accent}
        strokeWidth="0.45"
        opacity={active ? 0.55 : 0.22}
      />

      {/* Spinning aerodynamic rotor */}
      <g
        className="mb-fan-rotor"
        style={{ animationDuration: `${spinDurationSec.toFixed(2)}s` }}
      >
        {blades.map((d, idx) => (
          <path
            key={idx}
            d={d}
            fill="var(--ws-topo-metal-left)"
            stroke="var(--ws-topo-metal-top)"
            strokeWidth="0.32"
            opacity="0.94"
          />
        ))}
        {/* Brushed metallic hub cap with directional highlight */}
        <circle
          cx="0"
          cy="0"
          r={radius * 0.29}
          fill="var(--ws-topo-metal-top)"
          stroke={accent}
          strokeWidth="0.65"
        />
        <line
          x1={-radius * 0.16}
          y1="0"
          x2={radius * 0.16}
          y2="0"
          stroke={accent}
          strokeWidth="0.55"
          opacity="0.85"
        />
      </g>
    </g>
  );
}

/** Projects a small cylindrical solid capacitor standing vertically on the PCB. */
function IsoCapacitor({ u, v, zBase = 5, h = 4.6 }: { u: number; v: number; zBase?: number; h?: number }) {
  const [, by] = iso(u, v, zBase);
  const [tx, ty] = iso(u, v, zBase + h);
  return (
    <g>
      <rect
        x={tx - 2.5}
        y={ty}
        width="5"
        height={by - ty}
        fill="var(--ws-topo-metal-right)"
        stroke="var(--ws-topo-edge)"
        strokeWidth="0.45"
      />
      <ellipse
        cx={tx}
        cy={ty}
        rx="2.5"
        ry="1.3"
        fill="var(--ws-topo-metal-top)"
        stroke="var(--ws-topo-edge)"
        strokeWidth="0.5"
      />
      <path d={`M ${tx - 1.4} ${ty} L ${tx + 1.4} ${ty}`} stroke="var(--ws-topo-pcb-right)" strokeWidth="0.55" />
    </g>
  );
}

// ===== CORE COMPONENT =====
export const IsometricMotherboardSvg = memo(function IsometricMotherboardSvg({
  selectedNode,
  onToggleNode,
  telemetry,
}: IsometricMotherboardSvgProps) {
  const uid = useId().replace(/:/g, '');
  const floorGlowId = `mb-glow-${uid}`;
  const ihsGradId = `mb-ihs-${uid}`;
  const gpuGradId = `mb-gpu-${uid}`;
  const pcbSheenId = `mb-pcb-${uid}`;
  const cpuCoreGlowId = `mb-cpu-core-${uid}`;

  const isSelected = (id: Exclude<TopologyNodeId, 'all'>) => selectedNode === id;
  const isDimmed = (id: Exclude<TopologyNodeId, 'all'>) => selectedNode !== 'all' && selectedNode !== id;

  // Dynamic live animation speeds derived from actual telemetry
  const gpuLoad = clamp(telemetry.gpuPct, 0, 100);
  const cpuLoad = clamp(telemetry.cpuPct, 0, 100);
  const ramLoad = clamp(telemetry.ramPct, 0, 100);
  const fanRpmBoost = telemetry.fanRpm ? clamp(telemetry.fanRpm / 3200, 0.15, 1) : gpuLoad / 100;
  const fanSpinSec = clamp(1.55 - Math.max(gpuLoad / 100, fanRpmBoost) * 1.12, 0.38, 1.55);
  const cpuPulseSec = clamp(2.6 - (cpuLoad / 100) * 1.55, 0.85, 2.6);
  const traceFlowSec = clamp(2.4 - (cpuLoad / 100) * 1.25, 0.9, 2.4);
  const netPulseSec = telemetry.networkOnline ? 1.35 : 3.2;

  const mountingHoles: Array<[number, number]> = [
    [4, 4],
    [50, 4],
    [96, 4],
    [4, 50],
    [96, 50],
    [4, 96],
    [50, 96],
    [96, 96],
  ];

  // Realistic 45-degree routed PCB bus traces on z = 5.2
  const pcbTraces: Array<{ owner: Exclude<TopologyNodeId, 'all'>; color: string; path: Array<[number, number]> }> = [
    // CPU <-> RAM bus
    { owner: 'ram', color: 'var(--accent-ram)', path: [[32, 46], [32, 50], [26, 54]] },
    { owner: 'ram', color: 'var(--accent-ram)', path: [[36, 46], [36, 51], [31, 55]] },
    // CPU <-> GPU PCIe x16 lanes
    { owner: 'gpu', color: 'var(--accent-gpu)', path: [[50, 30], [56, 30], [60, 34]] },
    { owner: 'gpu', color: 'var(--accent-gpu)', path: [[50, 34], [55, 34], [60, 39]] },
    { owner: 'gpu', color: 'var(--accent-gpu)', path: [[50, 38], [54, 38], [60, 44]] },
    // CPU <-> M.2 NVMe PCIe lanes
    { owner: 'storage', color: 'var(--accent-disk)', path: [[44, 46], [44, 62], [56, 74]] },
    { owner: 'storage', color: 'var(--accent-disk)', path: [[48, 46], [48, 60], [60, 72]] },
    // CPU <-> Network NIC bus
    { owner: 'network', color: 'var(--accent-net)', path: [[38, 46], [38, 72], [34, 78]] },
    // Power 24-pin ATX <-> CPU / VRM power rails
    { owner: 'power', color: 'var(--accent-temp)', path: [[84, 56], [79, 56], [79, 14], [50, 14]] },
    { owner: 'power', color: 'var(--accent-temp)', path: [[84, 62], [78, 62], [78, 68]] },
  ];

  // Braided Cat6A Ethernet cable path curving from RJ45 boot out to bottom-left
  const [rjBootX, rjBootY] = iso(30.5, 100.8, 10.2);
  const netCablePath = `M ${rjBootX} ${rjBootY} C ${rjBootX - 24} ${rjBootY + 12}, ${rjBootX - 42} ${rjBootY + 34}, ${rjBootX - 72} ${rjBootY + 46}`;
  const netCableShadowPath = `M ${rjBootX} ${rjBootY + 7} C ${rjBootX - 24} ${rjBootY + 19}, ${rjBootX - 42} ${rjBootY + 41}, ${rjBootX - 72} ${rjBootY + 53}`;

  // Braided 24-pin ATX power harness curving out to bottom-right
  const [atxX, atxY] = iso(94.8, 59, 13.8);
  const atxCablePath = `M ${atxX} ${atxY} C ${atxX + 26} ${atxY + 10}, ${atxX + 44} ${atxY + 26}, ${atxX + 74} ${atxY + 34}`;
  const atxCableShadowPath = `M ${atxX} ${atxY + 8} C ${atxX + 26} ${atxY + 18}, ${atxX + 44} ${atxY + 34}, ${atxX + 74} ${atxY + 42}`;

  return (
    <svg
      viewBox="0 0 640 310"
      className="h-full w-full"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={floorGlowId} cx="50%" cy="54%" r="48%">
          <stop offset="0%" stopColor="var(--ws-accent)" stopOpacity="0.22" />
          <stop offset="100%" stopColor="var(--ws-accent)" stopOpacity="0" />
        </radialGradient>

        <radialGradient id={cpuCoreGlowId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="var(--accent-cpu)" stopOpacity="0.72" />
          <stop offset="65%" stopColor="var(--accent-cpu)" stopOpacity="0.18" />
          <stop offset="100%" stopColor="var(--accent-cpu)" stopOpacity="0" />
        </radialGradient>

        <linearGradient id={ihsGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="var(--ws-topo-metal-top)" stopOpacity="1" />
          <stop offset="50%" stopColor="var(--ws-topo-metal-left)" stopOpacity="0.96" />
          <stop offset="100%" stopColor="var(--ws-topo-metal-right)" stopOpacity="1" />
        </linearGradient>

        <linearGradient id={gpuGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="var(--ws-topo-metal-top)" stopOpacity="1" />
          <stop offset="100%" stopColor="var(--ws-topo-metal-left)" stopOpacity="1" />
        </linearGradient>

        <linearGradient id={pcbSheenId} x1="12%" y1="0%" x2="88%" y2="100%">
          <stop offset="0%" stopColor="var(--ws-topo-pcb-top)" stopOpacity="1" />
          <stop offset="100%" stopColor="var(--ws-topo-pcb-left)" stopOpacity="1" />
        </linearGradient>
      </defs>

      {/* Ambient radial glow beneath motherboard */}
      <ellipse cx="320" cy="184" rx="244" ry="98" fill={`url(#${floorGlowId})`} />

      {/* Subtle architectural isometric floor grid */}
      <g stroke="var(--ws-topo-grid)" strokeWidth="0.9" opacity="0.72">
        {[-120, -60, 0, 60, 120].map((d) => (
          <line key={`ga-${d}`} x1={152 + d} y1={182 - d * 0.34} x2={342 + d} y2={266 - d * 0.34} />
        ))}
        {[-120, -60, 0, 60, 120].map((d) => (
          <line key={`gb-${d}`} x1={488 - d} y1={182 - d * 0.34} x2={298 - d} y2={266 - d * 0.34} />
        ))}
      </g>

      {/* Soft grounded drop shadow underneath PCB */}
      <polygon
        points={pts([iso(1.5, 1.5, -7.5), iso(101.5, 1.5, -7.5), iso(101.5, 101.5, -7.5), iso(1.5, 101.5, -7.5)])}
        fill="#000000"
        opacity="0.28"
      />

      {/* ===== 1. MULTI-LAYER ATX MOTHERBOARD PCB ===== */}
      <g>
        <IsoBox
          u0={0}
          v0={0}
          u1={100}
          v1={100}
          z0={0}
          z1={5}
          topFill={`url(#${pcbSheenId})`}
          leftFill="var(--ws-topo-pcb-left)"
          rightFill="var(--ws-topo-pcb-right)"
          stroke="var(--ws-topo-edge)"
          strokeWidth={1.15}
        />

        {/* Internal copper strata line along both PCB front edges */}
        <polyline
          points={pts([iso(0, 100, 2.4), iso(100, 100, 2.4), iso(100, 0, 2.4)])}
          fill="none"
          stroke="var(--ws-topo-copper)"
          strokeWidth="0.95"
          opacity="0.6"
        />

        {/* Subtle PCB silkscreen zone borders */}
        <g stroke="var(--ws-topo-edge)" strokeWidth="0.6" opacity="0.34" fill="none">
          <polygon points={pts([iso(21, 17, 5.1), iso(53, 17, 5.1), iso(53, 49, 5.1), iso(21, 49, 5.1)])} />
          <polygon points={pts([iso(11, 49, 5.1), iso(41, 49, 5.1), iso(41, 74, 5.1), iso(11, 74, 5.1)])} />
          <polygon points={pts([iso(52, 66, 5.1), iso(82, 66, 5.1), iso(82, 86, 5.1), iso(52, 86, 5.1)])} />
        </g>

        {/* 8 Metallic ATX mounting standoffs / screw pads */}
        {mountingHoles.map(([u, v], idx) => {
          const [cx, cy] = iso(u, v, 5.15);
          return (
            <g key={`hole-${idx}`}>
              <ellipse
                cx={cx}
                cy={cy}
                rx="3.2"
                ry="1.65"
                fill="var(--ws-topo-pcb-right)"
                stroke="var(--ws-topo-copper)"
                strokeWidth="0.85"
                opacity="0.85"
              />
              <ellipse cx={cx} cy={cy} rx="1.2" ry="0.6" fill="var(--ws-topo-edge)" opacity="0.65" />
            </g>
          );
        })}

        {/* Routed 45-degree PCB copper traces + LIVE traveling telemetry data pulses */}
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          {pcbTraces.map((tr, idx) => {
            const active = isSelected(tr.owner);
            const dim = isDimmed(tr.owner);
            const pathPts = tr.path.map(([u, v]) => iso(u, v, 5.2));
            const polyStr = pts(pathPts);
            const [endX, endY] = pathPts[pathPts.length - 1];
            return (
              <g key={`trace-${idx}`} opacity={dim ? 0.2 : active ? 1 : 0.78}>
                <polyline
                  points={polyStr}
                  stroke={active ? tr.color : 'var(--ws-topo-trace)'}
                  strokeWidth={active ? 1.65 : 1.1}
                />
                {/* Live traveling data packet pulse */}
                <polyline
                  points={polyStr}
                  stroke={tr.color}
                  strokeWidth={active ? 2.2 : 1.5}
                  className="mb-trace-pulse"
                  style={{
                    animationDuration: `${(traceFlowSec + (idx % 3) * 0.25).toFixed(2)}s`,
                    animationDelay: `${-(idx * 0.22).toFixed(2)}s`,
                  }}
                />
                <circle cx={endX} cy={endY} r={active ? 2.1 : 1.3} fill={tr.color} />
              </g>
            );
          })}
        </g>
      </g>

      {/* ===== 2. REAR I/O METALLIC ARMOR SHROUD (Top-Left Edge) ===== */}
      <g opacity={selectedNode === 'all' ? 0.96 : 0.65}>
        <IsoBox
          u0={2}
          v0={4}
          u1={14}
          v1={38}
          z0={5}
          z1={20.5}
          topFill="var(--ws-topo-metal-top)"
          leftFill="var(--ws-topo-metal-left)"
          rightFill="var(--ws-topo-metal-right)"
          stroke="var(--ws-topo-edge)"
          strokeWidth={0.8}
        />
        {/* Recessed cooling louvers & subtle accent strip on I/O armor */}
        {[9, 14, 19, 24, 29, 34].map((vPos) => (
          <line
            key={`louver-${vPos}`}
            x1={iso(4, vPos, 20.7)[0]}
            y1={iso(4, vPos, 20.7)[1]}
            x2={iso(12, vPos, 20.7)[0]}
            y2={iso(12, vPos, 20.7)[1]}
            stroke="var(--ws-topo-pcb-right)"
            strokeWidth="1.25"
            opacity="0.72"
          />
        ))}
        <line
          x1={iso(13.8, 7, 19.6)[0]}
          y1={iso(13.8, 7, 19.6)[1]}
          x2={iso(13.8, 35, 19.6)[0]}
          y2={iso(13.8, 35, 19.6)[1]}
          stroke="var(--ws-accent-bright)"
          strokeWidth="1.2"
          opacity="0.55"
        />
      </g>

      {/* ===== 3. TOP FINNED VRM HEATSINK & POWER CHOKES ===== */}
      <g opacity={selectedNode === 'all' || isSelected('power') || isSelected('cpu') ? 0.98 : 0.55}>
        <IsoBox
          u0={19}
          v0={3}
          u1={50}
          v1={12}
          z0={5}
          z1={11}
          topFill="var(--ws-topo-metal-left)"
          leftFill="var(--ws-topo-metal-left)"
          rightFill="var(--ws-topo-metal-right)"
          strokeWidth={0.65}
        />
        {/* 7 machined vertical aluminum cooling fins */}
        {[20.5, 25, 29.5, 34, 38.5, 43, 47.5].map((uPos, idx) => (
          <IsoBox
            key={`vrm-fin-${idx}`}
            u0={uPos}
            v0={3.4}
            u1={uPos + 2.2}
            v1={11.6}
            z0={11}
            z1={17.8}
            topFill="var(--ws-topo-metal-top)"
            leftFill="var(--ws-topo-metal-left)"
            rightFill="var(--ws-topo-metal-right)"
            strokeWidth={0.55}
          />
        ))}
        {/* Square ferrite chokes + cylindrical solid capacitors */}
        {[22, 28, 34, 40, 46].map((uPos, idx) => (
          <IsoBox
            key={`choke-${idx}`}
            u0={uPos}
            v0={13.5}
            u1={uPos + 3.4}
            v1={16.5}
            z0={5}
            z1={8.5}
            topFill="var(--ws-topo-pcb-left)"
            leftFill="var(--ws-topo-pcb-right)"
            rightFill="var(--ws-topo-pcb-right)"
            stroke="var(--ws-topo-edge)"
            strokeWidth={0.5}
          />
        ))}
        <IsoCapacitor u={18} v={15} />
        <IsoCapacitor u={18} v={22} />
        <IsoCapacitor u={18} v={29} />
      </g>

      {/* ===== 4. CPU LGA SOCKET + BRUSHED-NICKEL IHS + LIVE CORE TELEMETRY RING ===== */}
      <g
        className="cursor-pointer"
        onClick={() => onToggleNode('cpu')}
        opacity={isDimmed('cpu') ? 0.48 : 1}
      >
        {/* LGA Retention Bracket Frame */}
        <IsoBox
          u0={23}
          v0={19}
          u1={51}
          v1={47}
          z0={5}
          z1={7.5}
          topFill="var(--ws-topo-metal-right)"
          leftFill="var(--ws-topo-pcb-right)"
          rightFill="var(--ws-topo-pcb-right)"
          stroke={isSelected('cpu') ? 'var(--accent-cpu)' : 'var(--ws-topo-edge)'}
          strokeWidth={isSelected('cpu') ? 1.4 : 0.8}
        />

        {/* Metallic Socket Retention Lever Arm */}
        <polyline
          points={pts([iso(52.2, 21, 7.2), iso(52.2, 46, 7.2), iso(50, 47.5, 7.2)])}
          fill="none"
          stroke="var(--ws-topo-metal-top)"
          strokeWidth="1.5"
          strokeLinecap="round"
        />

        {/* CPU Fiberglass Substrate Layer */}
        <IsoBox
          u0={25.5}
          v0={21.5}
          u1={48.5}
          v1={44.5}
          z0={7.5}
          z1={10}
          topFill={isSelected('cpu') ? 'var(--accent-cpu)' : 'var(--ws-topo-pcb-top)'}
          leftFill="var(--ws-topo-pcb-left)"
          rightFill="var(--ws-topo-pcb-right)"
          stroke={isSelected('cpu') ? 'var(--accent-cpu)' : 'var(--ws-topo-copper)'}
          strokeWidth={0.85}
          topOpacity={isSelected('cpu') ? 0.36 : 1}
        />

        {/* Stepped Brushed-Nickel Integrated Heat Spreader (IHS) */}
        <IsoBox
          u0={27.5}
          v0={23.5}
          u1={46.5}
          v1={42.5}
          z0={10}
          z1={15}
          topFill={`url(#${ihsGradId})`}
          leftFill="var(--ws-topo-metal-left)"
          rightFill="var(--ws-topo-metal-right)"
          stroke={isSelected('cpu') ? 'var(--accent-cpu)' : 'var(--ws-topo-edge)'}
          strokeWidth={isSelected('cpu') ? 1.7 : 0.9}
        />

        {/* Live breathing CPU thermal/load core indicator on IHS top */}
        {(() => {
          const [cx, cy] = iso(37, 33, 15.25);
          return (
            <g className="mb-core-glow" style={{ animationDuration: `${cpuPulseSec.toFixed(2)}s` }}>
              <ellipse cx={cx} cy={cy} rx="14" ry="7.2" fill={`url(#${cpuCoreGlowId})`} />
              <ellipse
                cx={cx}
                cy={cy}
                rx="9.5"
                ry="4.8"
                fill="none"
                stroke="var(--accent-cpu)"
                strokeWidth={isSelected('cpu') ? 1.5 : 1.1}
              />
            </g>
          );
        })()}

        {/* Etched die outline + gold Pin-1 orientation marker */}
        <polygon
          points={pts([iso(31.5, 27.5, 15.2), iso(42.5, 27.5, 15.2), iso(42.5, 38.5, 15.2), iso(31.5, 38.5, 15.2)])}
          fill="none"
          stroke={isSelected('cpu') ? 'var(--accent-cpu)' : 'var(--ws-topo-edge)'}
          strokeWidth="0.85"
          opacity={isSelected('cpu') ? 1 : 0.55}
        />
        <polygon
          points={pts([iso(28.5, 41.2, 15.2), iso(31.2, 41.2, 15.2), iso(28.5, 38.5, 15.2)])}
          fill="var(--ws-topo-copper)"
        />
      </g>

      {/* ===== 5. 4× UPRIGHT DDR5 DIMM RAM MODULES WITH LIVE DIFFUSER BARS ===== */}
      <g
        className="cursor-pointer"
        onClick={() => onToggleNode('ram')}
        opacity={isDimmed('ram') ? 0.45 : 1}
      >
        {[52, 57.5, 63, 68.5].map((vStart, idx) => {
          // Light intensity scales with live RAM usage across the 4 sticks
          const stickActive = ramLoad >= idx * 22;
          return (
            <g key={`dimm-${idx}`}>
              {/* DIMM plastic slot base + retention clips */}
              <IsoBox
                u0={12.8}
                v0={vStart - 0.5}
                u1={39.2}
                v1={vStart + 3.1}
                z0={5}
                z1={7.8}
                topFill="var(--ws-topo-pcb-right)"
                leftFill="var(--ws-topo-pcb-right)"
                rightFill="var(--ws-topo-pcb-right)"
                stroke="var(--ws-topo-edge)"
                strokeWidth={0.5}
              />
              {/* Upright anodized aluminum heatspreader */}
              <IsoBox
                u0={14.5}
                v0={vStart}
                u1={37.5}
                v1={vStart + 2.6}
                z0={7.8}
                z1={24.6}
                topFill="var(--ws-topo-metal-top)"
                leftFill="var(--ws-topo-metal-left)"
                rightFill="var(--ws-topo-metal-right)"
                stroke={isSelected('ram') ? 'var(--accent-ram)' : 'var(--ws-topo-edge)'}
                strokeWidth={isSelected('ram') ? 1.15 : 0.6}
              />
              {/* Glowing top RGB/LED diffuser bar with staggered live breathing */}
              <polygon
                points={pts([
                  iso(15, vStart + 0.3, 25.1),
                  iso(37, vStart + 0.3, 25.1),
                  iso(37, vStart + 2.3, 25.1),
                  iso(15, vStart + 2.3, 25.1),
                ])}
                fill="var(--accent-ram)"
                className={stickActive ? 'mb-core-glow' : undefined}
                style={
                  stickActive
                    ? {
                        animationDuration: '2.4s',
                        animationDelay: `${(idx * 0.28).toFixed(2)}s`,
                      }
                    : undefined
                }
                opacity={isSelected('ram') ? 0.98 : stickActive ? 0.72 : 0.28}
              />
            </g>
          );
        })}
      </g>

      {/* ===== 6. PCH CHIPSET ARMOR HEATSINK & CR2032 SILVER CMOS BATTERY ===== */}
      <g opacity={selectedNode === 'all' ? 0.94 : 0.52}>
        {/* Silver CMOS coin cell */}
        {(() => {
          const [cx, cy] = iso(46, 56, 5.4);
          return (
            <>
              <ellipse cx={cx} cy={cy} rx="6.6" ry="3.5" fill="var(--ws-topo-pcb-right)" stroke="var(--ws-topo-edge)" strokeWidth="0.7" />
              <ellipse cx={cx} cy={cy - 1.1} rx="5.1" ry="2.6" fill="var(--ws-topo-metal-top)" stroke="var(--ws-topo-edge)" strokeWidth="0.55" />
              <path d={`M ${cx - 1.8} ${cy - 1.1} L ${cx + 1.8} ${cy - 1.1} M ${cx} ${cy - 2.1} L ${cx} ${cy - 0.1}`} stroke="var(--ws-topo-pcb-right)" strokeWidth="0.6" opacity="0.7" />
            </>
          );
        })()}
      </g>

      {/* ===== 7. FLAGSHIP DUAL-FAN 3D PCIe GRAPHICS CARD (GPU) WITH SPINNING FANS ===== */}
      <g
        className="cursor-pointer"
        onClick={() => onToggleNode('gpu')}
        opacity={isDimmed('gpu') ? 0.48 : 1}
      >
        {/* Steel-reinforced PCIe x16 Slot */}
        <IsoBox
          u0={65}
          v0={18}
          u1={71}
          v1={55}
          z0={5}
          z1={8}
          topFill="var(--ws-topo-metal-top)"
          leftFill="var(--ws-topo-metal-left)"
          rightFill="var(--ws-topo-metal-right)"
          strokeWidth={0.6}
        />

        {/* Dual-slot GPU Cooler Shroud & Brushed Metal Backplate */}
        <IsoBox
          u0={60}
          v0={15}
          u1={76}
          v1={58}
          z0={7.5}
          z1={30}
          topFill={`url(#${gpuGradId})`}
          leftFill="var(--ws-topo-metal-left)"
          rightFill="var(--ws-topo-metal-right)"
          stroke={isSelected('gpu') ? 'var(--accent-gpu)' : 'var(--ws-topo-edge)'}
          strokeWidth={isSelected('gpu') ? 1.65 : 0.9}
        />

        {/* Backplate flow-through vent cutout */}
        <polygon
          points={pts([iso(62.5, 19, 30.3), iso(73.5, 19, 30.3), iso(73.5, 31, 30.3), iso(62.5, 31, 30.3)])}
          fill="var(--ws-topo-pcb-right)"
          stroke="var(--ws-topo-edge)"
          strokeWidth="0.55"
        />
        {[22, 25, 28].map((vLine) => (
          <line
            key={`gpu-vent-${vLine}`}
            x1={iso(63.5, vLine, 30.4)[0]}
            y1={iso(63.5, vLine, 30.4)[1]}
            x2={iso(72.5, vLine, 30.4)[0]}
            y2={iso(72.5, vLine, 30.4)[1]}
            stroke="var(--ws-topo-metal-top)"
            strokeWidth="0.9"
            opacity="0.72"
          />
        ))}

        {/* Visible copper heatpipes along GPU front end (v = 58) */}
        {[14, 21].map((zPipe) => (
          <line
            key={`gpu-pipe-${zPipe}`}
            x1={iso(62, 58.2, zPipe)[0]}
            y1={iso(62, 58.2, zPipe)[1]}
            x2={iso(74, 58.2, zPipe)[0]}
            y2={iso(74, 58.2, zPipe)[1]}
            stroke="var(--ws-topo-copper)"
            strokeWidth="1.9"
            strokeLinecap="round"
            opacity="0.86"
          />
        ))}

        {/* Glowing GPU Edge Light Bar */}
        <line
          x1={iso(75.5, 20, 29.8)[0]}
          y1={iso(75.5, 20, 29.8)[1]}
          x2={iso(75.5, 53, 29.8)[0]}
          y2={iso(75.5, 53, 29.8)[1]}
          stroke="var(--accent-gpu)"
          strokeWidth={isSelected('gpu') ? 2.8 : 2}
          strokeLinecap="round"
          className="mb-core-glow"
          style={{ animationDuration: `${(fanSpinSec * 1.8).toFixed(2)}s` }}
        />

        {/* TWO TRUE 3D ISOMETRIC SPINNING AXIAL FANS */}
        <IsoSpinningGpuFan
          u={76}
          vc={26.8}
          zc={18.8}
          radius={8.4}
          spinDurationSec={fanSpinSec}
          accent="var(--accent-gpu)"
          active={isSelected('gpu')}
        />
        <IsoSpinningGpuFan
          u={76}
          vc={46.2}
          zc={18.8}
          radius={8.4}
          spinDurationSec={fanSpinSec * 1.04}
          accent="var(--accent-gpu)"
          active={isSelected('gpu')}
        />
      </g>

      {/* ===== 8. NETWORK NIC (SHIELDED RJ45 + BRAIDED CAT6A CABLE + DUAL WI-FI ANTENNAS) ===== */}
      <g
        className="cursor-pointer"
        onClick={() => onToggleNode('network')}
        opacity={isDimmed('network') ? 0.45 : 1}
      >
        {/* Shielded RJ45 Ethernet Housing */}
        <IsoBox
          u0={24}
          v0={78}
          u1={37}
          v1={93}
          z0={5}
          z1={15.5}
          topFill="var(--ws-topo-metal-top)"
          leftFill="var(--ws-topo-metal-left)"
          rightFill="var(--ws-topo-metal-right)"
          stroke={isSelected('network') ? 'var(--accent-net)' : 'var(--ws-topo-edge)'}
          strokeWidth={isSelected('network') ? 1.5 : 0.85}
        />

        {/* Recessed RJ45 port opening on left-front face */}
        <polygon
          points={pts([iso(26.5, 93.2, 13.2), iso(34.5, 93.2, 13.2), iso(34.5, 93.2, 7.2), iso(26.5, 93.2, 7.2)])}
          fill="var(--ws-topo-pcb-right)"
          stroke="var(--ws-topo-edge)"
          strokeWidth="0.6"
        />

        {/* Live blinking RJ45 Link (green) & Activity (amber) LEDs */}
        <circle
          cx={iso(26, 93.3, 14.3)[0]}
          cy={iso(26, 93.3, 14.3)[1]}
          r="1.5"
          fill="var(--accent-gpu)"
          opacity={telemetry.networkOnline ? 0.95 : 0.25}
        />
        <circle
          cx={iso(35, 93.3, 14.3)[0]}
          cy={iso(35, 93.3, 14.3)[1]}
          r="1.5"
          fill="var(--accent-net)"
          className={telemetry.networkOnline ? 'mb-led-active' : undefined}
          style={telemetry.networkOnline ? { animationDuration: '0.85s' } : undefined}
        />

        {/* Plugged-in RJ45 Modular Connector + Strain-Relief Boot */}
        <IsoBox
          u0={27.8}
          v0={93}
          u1={33.2}
          v1={97.2}
          z0={7.8}
          z1={12.4}
          topFill="var(--ws-topo-pcb-left)"
          leftFill="var(--ws-topo-pcb-right)"
          rightFill="var(--ws-topo-pcb-right)"
          stroke="var(--ws-topo-edge)"
          strokeWidth={0.55}
        />
        <IsoBox
          u0={28.8}
          v0={97.2}
          u1={32.2}
          v1={101}
          z0={8.4}
          z1={11.8}
          topFill="var(--ws-topo-metal-left)"
          leftFill="var(--ws-topo-metal-right)"
          rightFill="var(--ws-topo-pcb-right)"
          stroke="var(--ws-topo-edge)"
          strokeWidth={0.5}
        />

        {/* Curved Braided Cat6A Network Cable + Live Packet Flow Pulse */}
        <path
          d={netCableShadowPath}
          fill="none"
          stroke="#000000"
          strokeWidth="5.5"
          strokeLinecap="round"
          opacity="0.22"
        />
        <path
          d={netCablePath}
          fill="none"
          stroke="var(--ws-topo-pcb-right)"
          strokeWidth="5.4"
          strokeLinecap="round"
        />
        <path
          d={netCablePath}
          fill="none"
          stroke="var(--ws-topo-metal-top)"
          strokeWidth="2.1"
          strokeLinecap="round"
          opacity="0.42"
        />
        <path
          d={netCablePath}
          fill="none"
          stroke="var(--accent-net)"
          strokeWidth={isSelected('network') ? 2.4 : 1.7}
          strokeLinecap="round"
          className="mb-cable-pulse"
          style={{ animationDuration: `${netPulseSec}s` }}
          opacity={telemetry.networkOnline ? 0.95 : 0.3}
        />

        {/* Twin Gold SMA Coaxial Connectors + Dual-Band Stub Wi-Fi Antennas */}
        {[82, 89].map((vJack) => {
          const [jx, jy] = iso(40.5, vJack, 10.5);
          return (
            <g key={`sma-${vJack}`}>
              <IsoBox
                u0={38}
                v0={vJack - 1.9}
                u1={42.4}
                v1={vJack + 1.9}
                z0={5}
                z1={10.5}
                topFill="var(--ws-topo-copper)"
                leftFill="var(--ws-topo-copper)"
                rightFill="var(--ws-topo-metal-right)"
                strokeWidth={0.5}
              />
              {/* Compact vertical matte stub antenna */}
              <line
                x1={jx}
                y1={jy}
                x2={jx - 3.5}
                y2={jy - 13}
                stroke="var(--ws-topo-pcb-right)"
                strokeWidth="3.2"
                strokeLinecap="round"
              />
              <line
                x1={jx}
                y1={jy}
                x2={jx - 3.5}
                y2={jy - 13}
                stroke="var(--ws-topo-metal-top)"
                strokeWidth="0.9"
                strokeLinecap="round"
                opacity="0.45"
              />
            </g>
          );
        })}
      </g>

      {/* ===== 9. M.2 2280 NVMe SSD WITH RIBBED THERMAL HEATSINK & ACTIVITY LED ===== */}
      <g
        className="cursor-pointer"
        onClick={() => onToggleNode('storage')}
        opacity={isDimmed('storage') ? 0.45 : 1}
      >
        <IsoBox
          u0={52}
          v0={69}
          u1={55.5}
          v1={83}
          z0={5}
          z1={9.2}
          topFill="var(--ws-topo-pcb-right)"
          leftFill="var(--ws-topo-pcb-right)"
          rightFill="var(--ws-topo-pcb-right)"
          strokeWidth={0.6}
        />
        <IsoBox
          u0={55.5}
          v0={70}
          u1={80}
          v1={82}
          z0={5.5}
          z1={10.5}
          topFill="var(--ws-topo-metal-top)"
          leftFill="var(--ws-topo-metal-left)"
          rightFill="var(--ws-topo-metal-right)"
          stroke={isSelected('storage') ? 'var(--accent-disk)' : 'var(--ws-topo-edge)'}
          strokeWidth={isSelected('storage') ? 1.5 : 0.85}
        />
        {[72.5, 75, 77.5, 79.8].map((vRib) => (
          <line
            key={`m2-rib-${vRib}`}
            x1={iso(57, vRib, 10.7)[0]}
            y1={iso(57, vRib, 10.7)[1]}
            x2={iso(76.5, vRib, 10.7)[0]}
            y2={iso(76.5, vRib, 10.7)[1]}
            stroke="var(--ws-topo-pcb-right)"
            strokeWidth="1"
            opacity="0.65"
          />
        ))}
        <ellipse
          cx={iso(78.5, 76, 10.8)[0]}
          cy={iso(78.5, 76, 10.8)[1]}
          rx="2.3"
          ry="1.2"
          fill="var(--ws-topo-copper)"
          stroke="var(--ws-topo-edge)"
          strokeWidth="0.5"
        />
        {/* Live NVMe read/write accent strip + blinking activity LED */}
        <line
          x1={iso(56.5, 81.8, 10.4)[0]}
          y1={iso(56.5, 81.8, 10.4)[1]}
          x2={iso(68, 81.8, 10.4)[0]}
          y2={iso(68, 81.8, 10.4)[1]}
          stroke="var(--accent-disk)"
          strokeWidth={isSelected('storage') ? 2.2 : 1.5}
          strokeLinecap="round"
        />
        <circle
          cx={iso(57.2, 71.2, 10.8)[0]}
          cy={iso(57.2, 71.2, 10.8)[1]}
          r="1.5"
          fill="var(--accent-disk)"
          className="mb-led-active"
          style={{ animationDuration: telemetry.diskPct > 75 ? '0.6s' : '1.3s' }}
        />
      </g>

      {/* ===== 10. 24-PIN ATX POWER HEADER & BRAIDED POWER CABLE HARNESS ===== */}
      <g
        className="cursor-pointer"
        onClick={() => onToggleNode('power')}
        opacity={isDimmed('power') ? 0.45 : 1}
      >
        {/* Curved braided ATX 24-pin power cable harness */}
        <path
          d={atxCableShadowPath}
          fill="none"
          stroke="#000000"
          strokeWidth="7.2"
          strokeLinecap="round"
          opacity="0.2"
        />
        <path
          d={atxCablePath}
          fill="none"
          stroke="var(--ws-topo-pcb-right)"
          strokeWidth="7"
          strokeLinecap="round"
        />
        <path
          d={atxCablePath}
          fill="none"
          stroke="var(--ws-topo-metal-top)"
          strokeWidth="2.4"
          strokeLinecap="round"
          opacity="0.35"
        />
        <path
          d={atxCablePath}
          fill="none"
          stroke="var(--accent-temp)"
          strokeWidth={isSelected('power') ? 2.4 : 1.6}
          strokeLinecap="round"
          className="mb-cable-pulse"
          style={{
            animationDuration: `${clamp(2.2 - (telemetry.powerWatts / 120) * 1.1, 0.85, 2.2).toFixed(2)}s`,
          }}
        />

        <IsoBox
          u0={85}
          v0={45}
          u1={94.5}
          v1={74}
          z0={5}
          z1={16.5}
          topFill="var(--ws-topo-pcb-left)"
          leftFill="var(--ws-topo-pcb-left)"
          rightFill="var(--ws-topo-pcb-right)"
          stroke={isSelected('power') ? 'var(--accent-temp)' : 'var(--ws-topo-edge)'}
          strokeWidth={isSelected('power') ? 1.5 : 0.85}
        />
        {/* 2×9 visible ATX copper pin sockets */}
        {Array.from({ length: 9 }).map((_, idx) => {
          const vPin = 47.5 + idx * 2.9;
          const [p1x, p1y] = iso(88, vPin, 16.7);
          const [p2x, p2y] = iso(91.5, vPin, 16.7);
          return (
            <g key={`atx-pin-${idx}`}>
              <circle cx={p1x} cy={p1y} r="1.05" fill="var(--ws-topo-copper)" opacity="0.85" />
              <circle cx={p2x} cy={p2y} r="1.05" fill="var(--ws-topo-copper)" opacity="0.85" />
            </g>
          );
        })}
        <IsoCapacitor u={81.5} v={52} />
        <IsoCapacitor u={81.5} v={60} />
        <line
          x1={iso(94.6, 48, 15.5)[0]}
          y1={iso(94.6, 48, 15.5)[1]}
          x2={iso(94.6, 71, 15.5)[0]}
          y2={iso(94.6, 71, 15.5)[1]}
          stroke="var(--accent-temp)"
          strokeWidth={isSelected('power') ? 2.4 : 1.6}
          strokeLinecap="round"
        />
      </g>

      {/* ===== 11. LEADER PIN MARKERS (Synced with Floating Telemetry Pills) ===== */}
      {(
        [
          ['cpu', 'var(--accent-cpu)'],
          ['ram', 'var(--accent-ram)'],
          ['gpu', 'var(--accent-gpu)'],
          ['network', 'var(--accent-net)'],
          ['storage', 'var(--accent-disk)'],
          ['power', 'var(--accent-temp)'],
        ] as Array<[Exclude<TopologyNodeId, 'all'>, string]>
      ).map(([id, color]) => {
        const pt = HARDWARE_PIN_COORDS[id];
        const active = isSelected(id);
        return (
          <g key={`pin-${id}`} pointerEvents="none">
            {active && <circle cx={pt.x} cy={pt.y} r="9" fill={color} opacity="0.22" />}
            <circle
              cx={pt.x}
              cy={pt.y}
              r={active ? 4.5 : 3.2}
              fill={color}
              stroke="var(--ws-topo-pcb-right)"
              strokeWidth="1.2"
            />
          </g>
        );
      })}
    </svg>
  );
});
