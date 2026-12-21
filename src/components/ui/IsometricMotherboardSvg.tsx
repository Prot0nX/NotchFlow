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
// u: left-to-right across ATX top edge (0 = Rear I/O edge, 100 = ATX 24-pin edge)
// v: top-to-bottom down ATX left edge (0 = Top VRM edge, 100 = Bottom SATA/Front-Panel edge)
const ORIGIN_X = 320;
const ORIGIN_Y = 56;
const UX = 2.04;
const UY = 0.94;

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

export const HARDWARE_PIN_COORDS: Record<Exclude<TopologyNodeId, 'all'>, { x: number; y: number }> = {
  network: { x: iso(8, 28, 19)[0], y: iso(8, 28, 19)[1] },
  cpu: { x: iso(40, 24, 17)[0], y: iso(40, 24, 17)[1] },
  ram: { x: iso(71, 25, 25)[0], y: iso(71, 25, 25)[1] },
  gpu: { x: iso(34, 58, 30)[0], y: iso(34, 58, 30)[1] },
  storage: { x: iso(40, 79, 12)[0], y: iso(40, 79, 12)[1] },
  power: { x: iso(91, 28, 18)[0], y: iso(91, 28, 18)[1] },
};

// ===== GEOMETRY PRIMITIVES =====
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
 * True 3D isometric spinning axial cooling fan projected onto the GPU's front-left shroud face (v = const).
 * Parent affine basis matrix maps local 2D circle onto the +u / +z isometric plane so the rotor spins at 60 FPS.
 */
function IsoSpinningGpuFan({
  uc,
  v,
  zc,
  radius = 8.4,
  spinDurationSec,
  accent,
  active,
}: {
  uc: number;
  v: number;
  zc: number;
  radius?: number;
  spinDurationSec: number;
  accent: string;
  active: boolean;
}) {
  const [cx, cy] = iso(uc, v + 0.35, zc);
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
    <g transform={`translate(${cx} ${cy}) matrix(1.28 0.59 0 -1 0 0)`}>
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
        opacity={active ? 0.55 : 0.24}
      />
      <g className="mb-fan-rotor" style={{ animationDuration: `${spinDurationSec.toFixed(2)}s` }}>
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
        x={tx - 2.4}
        y={ty}
        width="4.8"
        height={by - ty}
        fill="var(--ws-topo-metal-right)"
        stroke="var(--ws-topo-edge)"
        strokeWidth="0.45"
      />
      <ellipse
        cx={tx}
        cy={ty}
        rx="2.4"
        ry="1.25"
        fill="var(--ws-topo-metal-top)"
        stroke="var(--ws-topo-edge)"
        strokeWidth="0.5"
      />
      <path d={`M ${tx - 1.3} ${ty} L ${tx + 1.3} ${ty}`} stroke="var(--ws-topo-pcb-right)" strokeWidth="0.55" />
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

  // Quantized coarse speed tiers prevent CSS keyframe phase-jumps on every 1s telemetry tick
  const gpuLoad = clamp(telemetry.gpuPct, 0, 100);
  const ramLoad = clamp(telemetry.ramPct, 0, 100);
  const fanRpmBoost = telemetry.fanRpm ? clamp(telemetry.fanRpm / 3200, 0.15, 1) : gpuLoad / 100;
  const fanIntensity = Math.max(gpuLoad / 100, fanRpmBoost);
  const fanSpinSec = fanIntensity > 0.65 ? 0.55 : fanIntensity > 0.3 ? 0.85 : 1.25;
  const cpuPulseSec = clamp(telemetry.cpuPct, 0, 100) > 60 ? 1.4 : 2.2;
  const traceFlowSec = 1.35;
  const netPulseSec = telemetry.networkOnline ? 0.95 : 2.6;
  const powerPulseSec = telemetry.powerWatts > 65 ? 0.85 : 1.15;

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

  // Anatomically accurate 45-degree ATX PCB bus traces on z = 5.2
  const pcbTraces: Array<{ owner: Exclude<TopologyNodeId, 'all'>; color: string; path: Array<[number, number]> }> = [
    // CPU <-> 4× DIMM RAM memory channels (horizontal right)
    { owner: 'ram', color: 'var(--accent-ram)', path: [[54, 18], [58, 18], [61, 20]] },
    { owner: 'ram', color: 'var(--accent-ram)', path: [[54, 24], [58, 24], [61, 26]] },
    { owner: 'ram', color: 'var(--accent-ram)', path: [[54, 30], [58, 30], [61, 32]] },
    // CPU <-> Primary PCIe x16 GPU lanes (straight down)
    { owner: 'gpu', color: 'var(--accent-gpu)', path: [[34, 38], [34, 46], [30, 50]] },
    { owner: 'gpu', color: 'var(--accent-gpu)', path: [[40, 38], [40, 46], [40, 50]] },
    // CPU <-> Rear I/O Network NIC (left)
    { owner: 'network', color: 'var(--accent-net)', path: [[26, 26], [20, 26], [15, 28]] },
    { owner: 'network', color: 'var(--accent-net)', path: [[26, 32], [19, 32], [15, 34]] },
    // CPU / Chipset <-> M.2 NVMe & Bottom SATA Storage
    { owner: 'storage', color: 'var(--accent-disk)', path: [[66, 66], [60, 72], [54, 77]] },
    { owner: 'storage', color: 'var(--accent-disk)', path: [[72, 74], [72, 84], [68, 88]] },
    // 24-Pin ATX Main Power -> VRM & Chipset power rails
    { owner: 'power', color: 'var(--accent-temp)', path: [[87, 18], [84, 12], [56, 6]] },
    { owner: 'power', color: 'var(--accent-temp)', path: [[87, 36], [84, 46], [76, 54]] },
  ];

  // Braided Cat6A Ethernet cable exiting from Rear I/O RJ45 port out to the upper-left
  const [rjBootX, rjBootY] = iso(-3.2, 29, 11.2);
  const netCablePath = `M ${rjBootX} ${rjBootY} C ${rjBootX - 28} ${rjBootY - 8}, ${rjBootX - 54} ${rjBootY + 6}, ${rjBootX - 84} ${rjBootY + 18}`;
  const netCableShadowPath = `M ${rjBootX} ${rjBootY + 7} C ${rjBootX - 28} ${rjBootY - 1}, ${rjBootX - 54} ${rjBootY + 13}, ${rjBootX - 84} ${rjBootY + 25}`;

  // Braided 24-pin ATX main power harness exiting from right edge out to the right
  const [atxX, atxY] = iso(95.2, 28, 13.8);
  const atxCablePath = `M ${atxX} ${atxY} C ${atxX + 28} ${atxY + 6}, ${atxX + 48} ${atxY + 22}, ${atxX + 76} ${atxY + 34}`;
  const atxCableShadowPath = `M ${atxX} ${atxY + 8} C ${atxX + 28} ${atxY + 14}, ${atxX + 48} ${atxY + 30}, ${atxX + 76} ${atxY + 42}`;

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
      <ellipse cx="320" cy="182" rx="246" ry="98" fill={`url(#${floorGlowId})`} />

      {/* Subtle architectural isometric floor grid */}
      <g stroke="var(--ws-topo-grid)" strokeWidth="0.9" opacity="0.72">
        {[-120, -60, 0, 60, 120].map((d) => (
          <line key={`ga-${d}`} x1={152 + d} y1={180 - d * 0.34} x2={342 + d} y2={264 - d * 0.34} />
        ))}
        {[-120, -60, 0, 60, 120].map((d) => (
          <line key={`gb-${d}`} x1={488 - d} y1={180 - d * 0.34} x2={298 - d} y2={264 - d * 0.34} />
        ))}
      </g>

      {/* Soft grounded drop shadow underneath PCB */}
      <polygon
        points={pts([iso(1.5, 1.5, -7.5), iso(101.5, 1.5, -7.5), iso(101.5, 101.5, -7.5), iso(1.5, 101.5, -7.5)])}
        fill="#000000"
        opacity="0.28"
      />

      {/* ===== 1. MULTI-LAYER STANDARD ATX MOTHERBOARD PCB ===== */}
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

        {/* Subtle ATX silkscreen zone boundaries */}
        <g stroke="var(--ws-topo-edge)" strokeWidth="0.6" opacity="0.34" fill="none">
          <polygon points={pts([iso(24, 10, 5.1), iso(56, 10, 5.1), iso(56, 40, 5.1), iso(24, 40, 5.1)])} />
          <polygon points={pts([iso(59, 6, 5.1), iso(84, 6, 5.1), iso(84, 46, 5.1), iso(59, 46, 5.1)])} />
          <polygon points={pts([iso(8, 49, 5.1), iso(62, 49, 5.1), iso(62, 95, 5.1), iso(8, 95, 5.1)])} />
        </g>

        {/* 8 Metallic ATX mounting standoffs */}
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

        {/* Routed 45-degree PCB copper traces + LIVE traveling telemetry pulses */}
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

      {/* ===== 2. REAR I/O PANEL + NETWORK RJ45 + BRAIDED CAT6A CABLE (Upper-Left Edge) ===== */}
      <g
        className="cursor-pointer"
        onClick={() => onToggleNode('network')}
        opacity={isDimmed('network') ? 0.45 : 1}
      >
        {/* Curved Braided Cat6A Ethernet Cable exiting Rear I/O to upper-left */}
        <path
          d={netCableShadowPath}
          fill="none"
          stroke="#000000"
          strokeWidth="5.4"
          strokeLinecap="round"
          opacity="0.22"
        />
        <path
          d={netCablePath}
          fill="none"
          stroke="var(--ws-topo-pcb-right)"
          strokeWidth="5.2"
          strokeLinecap="round"
        />
        <path
          d={netCablePath}
          fill="none"
          stroke="var(--ws-topo-metal-top)"
          strokeWidth="2"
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

        {/* Plugged-in RJ45 Connector + Strain-Relief Boot on outer left edge */}
        <IsoBox
          u0={-3.5}
          v0={26.5}
          u1={2}
          v1={31.5}
          z0={8.2}
          z1={13.2}
          topFill="var(--ws-topo-metal-left)"
          leftFill="var(--ws-topo-metal-right)"
          rightFill="var(--ws-topo-pcb-right)"
          stroke="var(--ws-topo-edge)"
          strokeWidth={0.55}
        />

        {/* Rear I/O Metallic Armor Shroud (USB / Audio / Display / RJ45 Tower) */}
        <IsoBox
          u0={1.5}
          v0={6}
          u1={14.5}
          v1={43}
          z0={5}
          z1={20.5}
          topFill="var(--ws-topo-metal-top)"
          leftFill="var(--ws-topo-metal-left)"
          rightFill="var(--ws-topo-metal-right)"
          stroke={isSelected('network') ? 'var(--accent-net)' : 'var(--ws-topo-edge)'}
          strokeWidth={isSelected('network') ? 1.55 : 0.85}
        />

        {/* Cooling louvers on Rear I/O top armor */}
        {[10, 14.5, 19, 23.5, 36, 40].map((vPos) => (
          <line
            key={`louver-${vPos}`}
            x1={iso(3.5, vPos, 20.7)[0]}
            y1={iso(3.5, vPos, 20.7)[1]}
            x2={iso(12.2, vPos, 20.7)[0]}
            y2={iso(12.2, vPos, 20.7)[1]}
            stroke="var(--ws-topo-pcb-right)"
            strokeWidth="1.2"
            opacity="0.68"
          />
        ))}

        {/* Shielded RJ45 Ethernet Port Indicator Strip & Live Link/Activity LEDs */}
        <line
          x1={iso(14.3, 25, 19.6)[0]}
          y1={iso(14.3, 25, 19.6)[1]}
          x2={iso(14.3, 33, 19.6)[0]}
          y2={iso(14.3, 33, 19.6)[1]}
          stroke="var(--accent-net)"
          strokeWidth={isSelected('network') ? 2.4 : 1.7}
          strokeLinecap="round"
        />
        <circle
          cx={iso(4, 27, 20.8)[0]}
          cy={iso(4, 27, 20.8)[1]}
          r="1.5"
          fill="var(--accent-gpu)"
          opacity={telemetry.networkOnline ? 0.95 : 0.25}
        />
        <circle
          cx={iso(4, 31, 20.8)[0]}
          cy={iso(4, 31, 20.8)[1]}
          r="1.5"
          fill="var(--accent-net)"
          className={telemetry.networkOnline ? 'mb-led-active' : undefined}
          style={telemetry.networkOnline ? { animationDuration: '0.85s' } : undefined}
        />

        {/* Dual Gold Wi-Fi SMA Coaxial Jacks + Stub Antennas at lower end of Rear I/O */}
        {[38, 42].map((vJack) => {
          const [jx, jy] = iso(0.5, vJack, 14);
          return (
            <g key={`sma-${vJack}`}>
              <circle cx={jx} cy={jy} r="1.9" fill="var(--ws-topo-copper)" stroke="var(--ws-topo-edge)" strokeWidth="0.45" />
              <line
                x1={jx}
                y1={jy}
                x2={jx - 4.5}
                y2={jy - 12}
                stroke="var(--ws-topo-pcb-right)"
                strokeWidth="2.8"
                strokeLinecap="round"
              />
              <line
                x1={jx}
                y1={jy}
                x2={jx - 4.5}
                y2={jy - 12}
                stroke="var(--ws-topo-metal-top)"
                strokeWidth="0.8"
                strokeLinecap="round"
                opacity="0.45"
              />
            </g>
          );
        })}
      </g>

      {/* ===== 3. TOP & LEFT VRM HEATSINKS + POWER CHOKES + CAPACITORS ===== */}
      <g opacity={selectedNode === 'all' || isSelected('power') || isSelected('cpu') ? 0.98 : 0.52}>
        {/* Top VRM Finned Aluminum Heatsink */}
        <IsoBox
          u0={25}
          v0={2}
          u1={55}
          v1={9}
          z0={5}
          z1={10.5}
          topFill="var(--ws-topo-metal-left)"
          leftFill="var(--ws-topo-metal-left)"
          rightFill="var(--ws-topo-metal-right)"
          strokeWidth={0.6}
        />
        {[26.5, 31, 35.5, 40, 44.5, 49, 53].map((uPos, idx) => (
          <IsoBox
            key={`vrm-fin-${idx}`}
            u0={uPos}
            v0={2.4}
            u1={uPos + 2}
            v1={8.6}
            z0={10.5}
            z1={16.5}
            topFill="var(--ws-topo-metal-top)"
            leftFill="var(--ws-topo-metal-left)"
            rightFill="var(--ws-topo-metal-right)"
            strokeWidth={0.5}
          />
        ))}
        {/* Square Ferrite Power Chokes + Solid Capacitors between Rear I/O & CPU */}
        {[15, 21, 27, 33].map((vPos, idx) => (
          <IsoBox
            key={`choke-${idx}`}
            u0={18.5}
            v0={vPos}
            u1={21.8}
            v1={vPos + 3.2}
            z0={5}
            z1={8.6}
            topFill="var(--ws-topo-pcb-left)"
            leftFill="var(--ws-topo-pcb-right)"
            rightFill="var(--ws-topo-pcb-right)"
            stroke="var(--ws-topo-edge)"
            strokeWidth={0.5}
          />
        ))}
        <IsoCapacitor u={22} v={11} />
        <IsoCapacitor u={16.5} v={18} />
        <IsoCapacitor u={16.5} v={25} />
        <IsoCapacitor u={16.5} v={32} />
      </g>

      {/* ===== 4. CPU LGA SOCKET + BRUSHED-NICKEL IHS (Top-Center ATX Position) ===== */}
      <g
        className="cursor-pointer"
        onClick={() => onToggleNode('cpu')}
        opacity={isDimmed('cpu') ? 0.48 : 1}
      >
        {/* LGA Retention Bracket Frame */}
        <IsoBox
          u0={26}
          v0={12}
          u1={54}
          v1={38}
          z0={5}
          z1={7.5}
          topFill="var(--ws-topo-metal-right)"
          leftFill="var(--ws-topo-pcb-right)"
          rightFill="var(--ws-topo-pcb-right)"
          stroke={isSelected('cpu') ? 'var(--accent-cpu)' : 'var(--ws-topo-edge)'}
          strokeWidth={isSelected('cpu') ? 1.45 : 0.8}
        />

        {/* Metallic Socket Retention Lever Arm */}
        <polyline
          points={pts([iso(55.2, 14, 7.2), iso(55.2, 37, 7.2), iso(53, 38.5, 7.2)])}
          fill="none"
          stroke="var(--ws-topo-metal-top)"
          strokeWidth="1.5"
          strokeLinecap="round"
        />

        {/* CPU Fiberglass Substrate */}
        <IsoBox
          u0={28.5}
          v0={14.2}
          u1={51.5}
          v1={35.8}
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
          u0={30.5}
          v0={16.2}
          u1={49.5}
          v1={33.8}
          z0={10}
          z1={15.2}
          topFill={`url(#${ihsGradId})`}
          leftFill="var(--ws-topo-metal-left)"
          rightFill="var(--ws-topo-metal-right)"
          stroke={isSelected('cpu') ? 'var(--accent-cpu)' : 'var(--ws-topo-edge)'}
          strokeWidth={isSelected('cpu') ? 1.7 : 0.9}
        />

        {/* Live breathing CPU thermal/load core indicator */}
        {(() => {
          const [cx, cy] = iso(40, 25, 15.45);
          return (
            <g className="mb-core-glow" style={{ animationDuration: `${cpuPulseSec.toFixed(2)}s` }}>
              <ellipse cx={cx} cy={cy} rx="13.5" ry="7" fill={`url(#${cpuCoreGlowId})`} />
              <ellipse
                cx={cx}
                cy={cy}
                rx="9.2"
                ry="4.6"
                fill="none"
                stroke="var(--accent-cpu)"
                strokeWidth={isSelected('cpu') ? 1.5 : 1.1}
              />
            </g>
          );
        })()}

        {/* Etched die outline + gold Pin-1 triangle */}
        <polygon
          points={pts([iso(34.5, 19.5, 15.4), iso(45.5, 19.5, 15.4), iso(45.5, 30.5, 15.4), iso(34.5, 30.5, 15.4)])}
          fill="none"
          stroke={isSelected('cpu') ? 'var(--accent-cpu)' : 'var(--ws-topo-edge)'}
          strokeWidth="0.85"
          opacity={isSelected('cpu') ? 1 : 0.55}
        />
        <polygon
          points={pts([iso(31.5, 32.6, 15.4), iso(34.2, 32.6, 15.4), iso(31.5, 30, 15.4)])}
          fill="var(--ws-topo-copper)"
        />
      </g>

      {/* ===== 5. 4× VERTICAL DDR5 DIMM RAM SLOTS (Right of CPU — Standard ATX) ===== */}
      <g
        className="cursor-pointer"
        onClick={() => onToggleNode('ram')}
        opacity={isDimmed('ram') ? 0.45 : 1}
      >
        {[61, 66.5, 72, 77.5].map((uStart, idx) => {
          const stickActive = ramLoad >= idx * 22;
          return (
            <g key={`dimm-${idx}`}>
              {/* Vertical DIMM plastic slot base */}
              <IsoBox
                u0={uStart - 0.5}
                v0={8}
                u1={uStart + 3.1}
                v1={43.5}
                z0={5}
                z1={7.8}
                topFill="var(--ws-topo-pcb-right)"
                leftFill="var(--ws-topo-pcb-right)"
                rightFill="var(--ws-topo-pcb-right)"
                stroke="var(--ws-topo-edge)"
                strokeWidth={0.5}
              />
              {/* Upright anodized aluminum RAM heatspreader */}
              <IsoBox
                u0={uStart}
                v0={9.5}
                u1={uStart + 2.6}
                v1={42}
                z0={7.8}
                z1={24.5}
                topFill="var(--ws-topo-metal-top)"
                leftFill="var(--ws-topo-metal-left)"
                rightFill="var(--ws-topo-metal-right)"
                stroke={isSelected('ram') ? 'var(--accent-ram)' : 'var(--ws-topo-edge)'}
                strokeWidth={isSelected('ram') ? 1.15 : 0.6}
              />
              {/* Glowing top RGB diffuser bar scaling with live RAM load */}
              <polygon
                points={pts([
                  iso(uStart + 0.3, 10, 25),
                  iso(uStart + 2.3, 10, 25),
                  iso(uStart + 2.3, 41.5, 25),
                  iso(uStart + 0.3, 41.5, 25),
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

      {/* ===== 6. 24-PIN ATX MAIN POWER CONNECTOR & BRAIDED HARNESS (Right Edge) ===== */}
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
          strokeWidth="6.8"
          strokeLinecap="round"
        />
        <path
          d={atxCablePath}
          fill="none"
          stroke="var(--ws-topo-metal-top)"
          strokeWidth="2.3"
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
            animationDuration: `${powerPulseSec}s`,
          }}
        />

        <IsoBox
          u0={87}
          v0={15}
          u1={95}
          v1={42}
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
          const vPin = 17.5 + idx * 2.75;
          const [p1x, p1y] = iso(89.5, vPin, 16.7);
          const [p2x, p2y] = iso(92.5, vPin, 16.7);
          return (
            <g key={`atx-pin-${idx}`}>
              <circle cx={p1x} cy={p1y} r="1.05" fill="var(--ws-topo-copper)" opacity="0.85" />
              <circle cx={p2x} cy={p2y} r="1.05" fill="var(--ws-topo-copper)" opacity="0.85" />
            </g>
          );
        })}
        <line
          x1={iso(95.1, 17, 15.5)[0]}
          y1={iso(95.1, 17, 15.5)[1]}
          x2={iso(95.1, 40, 15.5)[0]}
          y2={iso(95.1, 40, 15.5)[1]}
          stroke="var(--accent-temp)"
          strokeWidth={isSelected('power') ? 2.4 : 1.6}
          strokeLinecap="round"
        />
      </g>

      {/* ===== 7. DUAL-FAN HORIZONTAL PCIe x16 GRAPHICS CARD (Center-Left Foreground) ===== */}
      <g
        className="cursor-pointer"
        onClick={() => onToggleNode('gpu')}
        opacity={isDimmed('gpu') ? 0.48 : 1}
      >
        {/* Steel-reinforced horizontal PCIe x16 Slot */}
        <IsoBox
          u0={12}
          v0={53}
          u1={55}
          v1={59}
          z0={5}
          z1={8}
          topFill="var(--ws-topo-metal-top)"
          leftFill="var(--ws-topo-metal-left)"
          rightFill="var(--ws-topo-metal-right)"
          strokeWidth={0.6}
        />

        {/* Dual-slot Horizontal GPU Cooler Shroud & Brushed Metal Backplate */}
        <IsoBox
          u0={8}
          v0={50}
          u1={59}
          v1={66}
          z0={7.5}
          z1={29.5}
          topFill={`url(#${gpuGradId})`}
          leftFill="var(--ws-topo-metal-left)"
          rightFill="var(--ws-topo-metal-right)"
          stroke={isSelected('gpu') ? 'var(--accent-gpu)' : 'var(--ws-topo-edge)'}
          strokeWidth={isSelected('gpu') ? 1.65 : 0.9}
        />

        {/* Backplate flow-through vent cutout on GPU top face */}
        <polygon
          points={pts([iso(43, 52.5, 29.8), iso(56, 52.5, 29.8), iso(56, 63.5, 29.8), iso(43, 63.5, 29.8)])}
          fill="var(--ws-topo-pcb-right)"
          stroke="var(--ws-topo-edge)"
          strokeWidth="0.55"
        />
        {[46, 49.5, 53].map((uLine) => (
          <line
            key={`gpu-vent-${uLine}`}
            x1={iso(uLine, 53.5, 29.9)[0]}
            y1={iso(uLine, 53.5, 29.9)[1]}
            x2={iso(uLine, 62.5, 29.9)[0]}
            y2={iso(uLine, 62.5, 29.9)[1]}
            stroke="var(--ws-topo-metal-top)"
            strokeWidth="0.9"
            opacity="0.72"
          />
        ))}

        {/* Visible copper heatpipes on GPU right end (u = 59) */}
        {[14, 21].map((zPipe) => (
          <line
            key={`gpu-pipe-${zPipe}`}
            x1={iso(59.2, 52, zPipe)[0]}
            y1={iso(59.2, 52, zPipe)[1]}
            x2={iso(59.2, 64, zPipe)[0]}
            y2={iso(59.2, 64, zPipe)[1]}
            stroke="var(--ws-topo-copper)"
            strokeWidth="1.9"
            strokeLinecap="round"
            opacity="0.86"
          />
        ))}

        {/* Glowing GPU Edge Light Bar along top-front bevel */}
        <line
          x1={iso(12, 65.5, 29.3)[0]}
          y1={iso(12, 65.5, 29.3)[1]}
          x2={iso(55, 65.5, 29.3)[0]}
          y2={iso(55, 65.5, 29.3)[1]}
          stroke="var(--accent-gpu)"
          strokeWidth={isSelected('gpu') ? 2.8 : 2}
          strokeLinecap="round"
          className="mb-core-glow"
          style={{ animationDuration: `${(fanSpinSec * 1.8).toFixed(2)}s` }}
        />

        {/* TWO TRUE 3D ISOMETRIC SPINNING AXIAL FANS on front-left face (v = 66) */}
        <IsoSpinningGpuFan
          uc={22.5}
          v={66}
          zc={18.5}
          radius={8.4}
          spinDurationSec={fanSpinSec}
          accent="var(--accent-gpu)"
          active={isSelected('gpu')}
        />
        <IsoSpinningGpuFan
          uc={44.5}
          v={66}
          zc={18.5}
          radius={8.4}
          spinDurationSec={fanSpinSec * 1.04}
          accent="var(--accent-gpu)"
          active={isSelected('gpu')}
        />
      </g>

      {/* ===== 8. CHIPSET (SOUTHBRIDGE) HEATSINK + CR2032 CMOS BATTERY (Lower-Right) ===== */}
      <g opacity={selectedNode === 'all' ? 0.95 : 0.52}>
        {/* Brushed-metal PCH / Southbridge Heatsink */}
        <IsoBox
          u0={67}
          v0={55}
          u1={84}
          v1={73}
          z0={5}
          z1={11.5}
          topFill="var(--ws-topo-metal-top)"
          leftFill="var(--ws-topo-metal-left)"
          rightFill="var(--ws-topo-metal-right)"
          stroke="var(--ws-topo-edge)"
          strokeWidth={0.8}
        />
        {/* Machined diagonal grooves on Chipset heatsink */}
        {[59, 64, 69].map((vGroove) => (
          <line
            key={`pch-${vGroove}`}
            x1={iso(69.5, vGroove, 11.7)[0]}
            y1={iso(69.5, vGroove, 11.7)[1]}
            x2={iso(81.5, vGroove, 11.7)[0]}
            y2={iso(81.5, vGroove, 11.7)[1]}
            stroke="var(--ws-topo-pcb-right)"
            strokeWidth="1.1"
            opacity="0.65"
          />
        ))}
        {/* Silver CR2032 CMOS Coin Battery right next to Southbridge (Exact ATX Position) */}
        {(() => {
          const [cx, cy] = iso(90.5, 56, 5.4);
          return (
            <>
              <ellipse cx={cx} cy={cy} rx="6.6" ry="3.5" fill="var(--ws-topo-pcb-right)" stroke="var(--ws-topo-edge)" strokeWidth="0.7" />
              <ellipse cx={cx} cy={cy - 1.1} rx="5.1" ry="2.6" fill="var(--ws-topo-metal-top)" stroke="var(--ws-topo-edge)" strokeWidth="0.55" />
              <path d={`M ${cx - 1.8} ${cy - 1.1} L ${cx + 1.8} ${cy - 1.1} M ${cx} ${cy - 2.1} L ${cx} ${cy - 0.1}`} stroke="var(--ws-topo-pcb-right)" strokeWidth="0.6" opacity="0.7" />
            </>
          );
        })()}
        <IsoCapacitor u={90} v={67} />
        <IsoCapacitor u={90} v={73} />
      </g>

      {/* ===== 9. M.2 2280 NVMe SSD + BOTTOM SATA PORTS (Storage Subsystem) ===== */}
      <g
        className="cursor-pointer"
        onClick={() => onToggleNode('storage')}
        opacity={isDimmed('storage') ? 0.45 : 1}
      >
        {/* M.2 Connector Header (positioned horizontally below primary PCIe x16) */}
        <IsoBox
          u0={24}
          v0={73}
          u1={27.5}
          v1={84.5}
          z0={5}
          z1={9.2}
          topFill="var(--ws-topo-pcb-right)"
          leftFill="var(--ws-topo-pcb-right)"
          rightFill="var(--ws-topo-pcb-right)"
          strokeWidth={0.6}
        />
        {/* M.2 2280 NVMe Ribbed Aluminum Thermal Shield */}
        <IsoBox
          u0={27.5}
          v0={74}
          u1={54.5}
          v1={83.5}
          z0={5.5}
          z1={10.5}
          topFill="var(--ws-topo-metal-top)"
          leftFill="var(--ws-topo-metal-left)"
          rightFill="var(--ws-topo-metal-right)"
          stroke={isSelected('storage') ? 'var(--accent-disk)' : 'var(--ws-topo-edge)'}
          strokeWidth={isSelected('storage') ? 1.55 : 0.85}
        />
        {[76.2, 78.7, 81.2].map((vRib) => (
          <line
            key={`m2-rib-${vRib}`}
            x1={iso(29, vRib, 10.7)[0]}
            y1={iso(29, vRib, 10.7)[1]}
            x2={iso(51, vRib, 10.7)[0]}
            y2={iso(51, vRib, 10.7)[1]}
            stroke="var(--ws-topo-pcb-right)"
            strokeWidth="1"
            opacity="0.65"
          />
        ))}
        {/* M.2 Mounting Screw & Live NVMe Activity LED */}
        <ellipse
          cx={iso(52.8, 78.7, 10.8)[0]}
          cy={iso(52.8, 78.7, 10.8)[1]}
          rx="2.2"
          ry="1.15"
          fill="var(--ws-topo-copper)"
          stroke="var(--ws-topo-edge)"
          strokeWidth="0.5"
        />
        <line
          x1={iso(28.5, 83.2, 10.4)[0]}
          y1={iso(28.5, 83.2, 10.4)[1]}
          x2={iso(43, 83.2, 10.4)[0]}
          y2={iso(43, 83.2, 10.4)[1]}
          stroke="var(--accent-disk)"
          strokeWidth={isSelected('storage') ? 2.2 : 1.5}
          strokeLinecap="round"
        />
        <circle
          cx={iso(29.2, 75.2, 10.8)[0]}
          cy={iso(29.2, 75.2, 10.8)[1]}
          r="1.5"
          fill="var(--accent-disk)"
          className="mb-led-active"
          style={{ animationDuration: telemetry.diskPct > 75 ? '0.6s' : '1.3s' }}
        />

        {/* Dual Serial ATA (SATA) Ports along bottom edge (matching ATX diagram) */}
        {[58, 66].map((uSata) => (
          <IsoBox
            key={`sata-${uSata}`}
            u0={uSata}
            v0={89}
            u1={uSata + 6.2}
            v1={95.5}
            z0={5}
            z1={9.8}
            topFill="var(--ws-topo-pcb-left)"
            leftFill="var(--ws-topo-pcb-right)"
            rightFill="var(--ws-topo-pcb-right)"
            stroke={isSelected('storage') ? 'var(--accent-disk)' : 'var(--ws-topo-edge)'}
            strokeWidth={0.65}
          />
        ))}
      </g>

      {/* ===== 10. SECONDARY PCIe EXPANSION SLOTS & FRONT PANEL HEADER PINS ===== */}
      <g opacity={selectedNode === 'all' ? 0.9 : 0.48}>
        {/* Secondary Horizontal Expansion Slots (Lower-Left) */}
        {[88, 93.5].map((vSlot, idx) => (
          <IsoBox
            key={`pci-slot-${idx}`}
            u0={12}
            v0={vSlot}
            u1={idx === 0 ? 48 : 38}
            v1={vSlot + 3}
            z0={5}
            z1={7.8}
            topFill="var(--ws-topo-metal-left)"
            leftFill="var(--ws-topo-pcb-right)"
            rightFill="var(--ws-topo-pcb-right)"
            stroke="var(--ws-topo-edge)"
            strokeWidth={0.55}
          />
        ))}

        {/* Front Panel Header Pins & USB Headers (Bottom-Right Corner) */}
        <IsoBox
          u0={77}
          v0={89}
          u1={92}
          v1={95}
          z0={5}
          z1={8.2}
          topFill="var(--ws-topo-pcb-right)"
          leftFill="var(--ws-topo-pcb-right)"
          rightFill="var(--ws-topo-pcb-right)"
          stroke="var(--ws-topo-edge)"
          strokeWidth={0.5}
        />
        {[79.5, 83, 86.5, 90].map((uPin) => (
          <circle
            key={`fp-${uPin}`}
            cx={iso(uPin, 92, 8.5)[0]}
            cy={iso(uPin, 92, 8.5)[1]}
            r="1.05"
            fill="var(--ws-topo-copper)"
            opacity="0.85"
          />
        ))}
      </g>

      {/* ===== 11. LEADER PIN MARKERS (Synced with Floating Telemetry Pills) ===== */}
      {(
        [
          ['network', 'var(--accent-net)'],
          ['cpu', 'var(--accent-cpu)'],
          ['ram', 'var(--accent-ram)'],
          ['gpu', 'var(--accent-gpu)'],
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
