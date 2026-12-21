import { memo, useId } from 'react';
import type { TopologyNodeId } from './HardwareTopologyCanvas';

// ===== TYPES & INTERFACES =====
interface IsometricMotherboardSvgProps {
  selectedNode: TopologyNodeId;
  onToggleNode: (node: Exclude<TopologyNodeId, 'all'>) => void;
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
  cpu: { x: 328, y: 108 },
  ram: { x: 247, y: 115 },
  gpu: { x: 383, y: 127 },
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

/** Projects a realistic recessed axial fan onto the GPU's right-front shroud face (constant u). */
function IsoGpuFan({
  u,
  vc,
  zc,
  rv,
  rz,
  accent,
}: {
  u: number;
  vc: number;
  zc: number;
  rv: number;
  rz: number;
  accent: string;
}) {
  const ringSegments = 20;
  const outerRing: Array<[number, number]> = [];
  const innerHub: Array<[number, number]> = [];
  for (let i = 0; i < ringSegments; i++) {
    const a = (i / ringSegments) * Math.PI * 2;
    outerRing.push(iso(u + 0.35, vc + Math.cos(a) * rv, zc + Math.sin(a) * rz));
    innerHub.push(iso(u + 0.55, vc + Math.cos(a) * (rv * 0.28), zc + Math.sin(a) * (rz * 0.28)));
  }

  const bladeCount = 7;
  const blades: string[] = [];
  for (let i = 0; i < bladeCount; i++) {
    const a0 = (i / bladeCount) * Math.PI * 2;
    const a1 = a0 + 0.42;
    const aMid = a0 + 0.16;
    const p0 = iso(u + 0.45, vc + Math.cos(a0) * (rv * 0.26), zc + Math.sin(a0) * (rz * 0.26));
    const p1 = iso(u + 0.45, vc + Math.cos(aMid) * (rv * 0.88), zc + Math.sin(aMid) * (rz * 0.88));
    const p2 = iso(u + 0.45, vc + Math.cos(a1) * (rv * 0.86), zc + Math.sin(a1) * (rz * 0.86));
    const p3 = iso(u + 0.45, vc + Math.cos(a1 - 0.1) * (rv * 0.28), zc + Math.sin(a1 - 0.1) * (rz * 0.28));
    blades.push(pts([p0, p1, p2, p3]));
  }

  return (
    <g>
      <polygon
        points={pts(outerRing)}
        fill="var(--ws-topo-pcb-right)"
        stroke="var(--ws-topo-edge)"
        strokeWidth="0.9"
      />
      {blades.map((b, idx) => (
        <polygon
          key={idx}
          points={b}
          fill="var(--ws-topo-metal-left)"
          stroke="var(--ws-topo-edge)"
          strokeWidth="0.4"
          opacity="0.92"
        />
      ))}
      <polygon points={pts(innerHub)} fill="var(--ws-topo-metal-top)" stroke={accent} strokeWidth="0.7" />
    </g>
  );
}

/** Projects a small cylindrical solid capacitor standing vertically on the PCB. */
function IsoCapacitor({ u, v, zBase = 5, h = 4.5 }: { u: number; v: number; zBase?: number; h?: number }) {
  const [bx, by] = iso(u, v, zBase);
  const [tx, ty] = iso(u, v, zBase + h);
  return (
    <g>
      <rect
        x={tx - 2.6}
        y={ty}
        width="5.2"
        height={by - ty}
        fill="var(--ws-topo-metal-right)"
        stroke="var(--ws-topo-edge)"
        strokeWidth="0.45"
      />
      <ellipse
        cx={tx}
        cy={ty}
        rx="2.6"
        ry="1.35"
        fill="var(--ws-topo-metal-top)"
        stroke="var(--ws-topo-edge)"
        strokeWidth="0.5"
      />
      <path d={`M ${tx - 1.5} ${ty} L ${tx + 1.5} ${ty}`} stroke="var(--ws-topo-pcb-right)" strokeWidth="0.6" />
      <ellipse cx={bx} cy={by} rx="2.6" ry="1.2" fill="none" stroke="var(--ws-topo-edge)" strokeWidth="0.35" opacity="0.5" />
    </g>
  );
}

// ===== CORE COMPONENT =====
export const IsometricMotherboardSvg = memo(function IsometricMotherboardSvg({
  selectedNode,
  onToggleNode,
}: IsometricMotherboardSvgProps) {
  const uid = useId().replace(/:/g, '');
  const floorGlowId = `mb-glow-${uid}`;
  const ihsGradId = `mb-ihs-${uid}`;
  const gpuGradId = `mb-gpu-${uid}`;
  const pcbSheenId = `mb-pcb-${uid}`;

  const isSelected = (id: Exclude<TopologyNodeId, 'all'>) => selectedNode === id;
  const isDimmed = (id: Exclude<TopologyNodeId, 'all'>) => selectedNode !== 'all' && selectedNode !== id;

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

  // Realistic 45-degree routed PCB bus traces on z = 5.15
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

        <linearGradient id={ihsGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="var(--ws-topo-metal-top)" stopOpacity="1" />
          <stop offset="52%" stopColor="var(--ws-topo-metal-left)" stopOpacity="0.96" />
          <stop offset="100%" stopColor="var(--ws-topo-metal-right)" stopOpacity="1" />
        </linearGradient>

        <linearGradient id={gpuGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="var(--ws-topo-metal-top)" stopOpacity="1" />
          <stop offset="100%" stopColor="var(--ws-topo-metal-left)" stopOpacity="1" />
        </linearGradient>

        <linearGradient id={pcbSheenId} x1="15%" y1="0%" x2="85%" y2="100%">
          <stop offset="0%" stopColor="var(--ws-topo-pcb-top)" stopOpacity="1" />
          <stop offset="100%" stopColor="var(--ws-topo-pcb-left)" stopOpacity="1" />
        </linearGradient>
      </defs>

      {/* Ambient radial glow beneath motherboard */}
      <ellipse cx="320" cy="184" rx="242" ry="98" fill={`url(#${floorGlowId})`} />

      {/* Subtle architectural isometric floor grid */}
      <g stroke="var(--ws-topo-grid)" strokeWidth="0.9" opacity="0.75">
        {[-120, -60, 0, 60, 120].map((d) => (
          <line key={`ga-${d}`} x1={152 + d} y1={182 - d * 0.34} x2={342 + d} y2={266 - d * 0.34} />
        ))}
        {[-120, -60, 0, 60, 120].map((d) => (
          <line key={`gb-${d}`} x1={488 - d} y1={182 - d * 0.34} x2={298 - d} y2={266 - d * 0.34} />
        ))}
      </g>

      {/* Soft drop shadow underneath PCB */}
      <polygon
        points={pts([iso(1, 1, -7), iso(101, 1, -7), iso(101, 101, -7), iso(1, 101, -7)])}
        fill="#000000"
        opacity="0.32"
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
          strokeWidth="0.9"
          opacity="0.55"
        />

        {/* Subtle PCB silkscreen zone dividers */}
        <g stroke="var(--ws-topo-edge)" strokeWidth="0.6" opacity="0.32" fill="none">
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
                opacity="0.82"
              />
              <ellipse cx={cx} cy={cy} rx="1.2" ry="0.6" fill="var(--ws-topo-edge)" opacity="0.6" />
            </g>
          );
        })}

        {/* Routed 45-degree PCB copper / telemetry traces */}
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          {pcbTraces.map((tr, idx) => {
            const active = isSelected(tr.owner);
            const dim = isDimmed(tr.owner);
            const pathPts = tr.path.map(([u, v]) => iso(u, v, 5.2));
            const [endX, endY] = pathPts[pathPts.length - 1];
            return (
              <g key={`trace-${idx}`} opacity={dim ? 0.22 : active ? 1 : 0.72}>
                <polyline
                  points={pts(pathPts)}
                  stroke={active ? tr.color : 'var(--ws-topo-trace)'}
                  strokeWidth={active ? 1.8 : 1.15}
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
          z1={20}
          topFill="var(--ws-topo-metal-top)"
          leftFill="var(--ws-topo-metal-left)"
          rightFill="var(--ws-topo-metal-right)"
          stroke="var(--ws-topo-edge)"
          strokeWidth={0.8}
        />
        {/* Decorative angled cooling louvers on I/O shroud */}
        {[9, 14, 19, 24, 29, 34].map((vPos) => (
          <line
            key={`louver-${vPos}`}
            x1={iso(4, vPos, 20.2)[0]}
            y1={iso(4, vPos, 20.2)[1]}
            x2={iso(12, vPos, 20.2)[0]}
            y2={iso(12, vPos, 20.2)[1]}
            stroke="var(--ws-topo-pcb-right)"
            strokeWidth="1.2"
            opacity="0.75"
          />
        ))}
      </g>

      {/* ===== 3. TOP FINNED VRM HEATSINK & POWER CHOKES ===== */}
      <g opacity={selectedNode === 'all' || isSelected('power') || isSelected('cpu') ? 0.98 : 0.55}>
        {/* Heatsink base */}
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
            z1={17.5}
            topFill="var(--ws-topo-metal-top)"
            leftFill="var(--ws-topo-metal-left)"
            rightFill="var(--ws-topo-metal-right)"
            strokeWidth={0.55}
          />
        ))}
        {/* Square ferrite power chokes (R47) + solid capacitors between VRM & CPU */}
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

      {/* ===== 4. CPU LGA SOCKET + STEPPED BRUSHED-NICKEL IHS ===== */}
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
          strokeWidth={0.8}
          topOpacity={isSelected('cpu') ? 0.36 : 1}
        />

        {/* Stepped Brushed-Nickel Integrated Heat Spreader (IHS) */}
        <IsoBox
          u0={27.5}
          v0={23.5}
          u1={46.5}
          v1={42.5}
          z0={10}
          z1={14.8}
          topFill={`url(#${ihsGradId})`}
          leftFill="var(--ws-topo-metal-left)"
          rightFill="var(--ws-topo-metal-right)"
          stroke={isSelected('cpu') ? 'var(--accent-cpu)' : 'var(--ws-topo-edge)'}
          strokeWidth={isSelected('cpu') ? 1.7 : 0.9}
        />

        {/* Laser-etched IHS die outline & gold Pin-1 orientation triangle */}
        <polygon
          points={pts([iso(31.5, 27.5, 15.1), iso(42.5, 27.5, 15.1), iso(42.5, 38.5, 15.1), iso(31.5, 38.5, 15.1)])}
          fill={isSelected('cpu') ? 'var(--accent-cpu)' : 'none'}
          fillOpacity={isSelected('cpu') ? 0.22 : 0}
          stroke={isSelected('cpu') ? 'var(--accent-cpu)' : 'var(--ws-topo-edge)'}
          strokeWidth="0.9"
          opacity={isSelected('cpu') ? 1 : 0.65}
        />
        <polygon
          points={pts([iso(28.5, 41.2, 15.1), iso(31.2, 41.2, 15.1), iso(28.5, 38.5, 15.1)])}
          fill="var(--ws-topo-copper)"
        />
      </g>

      {/* ===== 5. 4× UPRIGHT DIMM RAM MODULES WITH HEATSPREADERS ===== */}
      <g
        className="cursor-pointer"
        onClick={() => onToggleNode('ram')}
        opacity={isDimmed('ram') ? 0.45 : 1}
      >
        {[52, 57.5, 63, 68.5].map((vStart, idx) => (
          <g key={`dimm-${idx}`}>
            {/* DIMM plastic slot base */}
            <IsoBox
              u0={13}
              v0={vStart - 0.5}
              u1={39}
              v1={vStart + 3.2}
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
              u0={14.5}
              v0={vStart}
              u1={37.5}
              v1={vStart + 2.6}
              z0={7.8}
              z1={24.5}
              topFill="var(--ws-topo-metal-top)"
              leftFill="var(--ws-topo-metal-left)"
              rightFill="var(--ws-topo-metal-right)"
              stroke={isSelected('ram') ? 'var(--accent-ram)' : 'var(--ws-topo-edge)'}
              strokeWidth={isSelected('ram') ? 1.1 : 0.6}
            />
            {/* Glowing top RGB/LED diffuser strip */}
            <polygon
              points={pts([
                iso(15, vStart + 0.3, 25.1),
                iso(37, vStart + 0.3, 25.1),
                iso(37, vStart + 2.3, 25.1),
                iso(15, vStart + 2.3, 25.1),
              ])}
              fill="var(--accent-ram)"
              opacity={isSelected('ram') ? 0.96 : 0.55}
            />
          </g>
        ))}
      </g>

      {/* ===== 6. CR2032 SILVER CMOS COIN BATTERY (Center-Lower PCB Detail) ===== */}
      <g opacity={selectedNode === 'all' ? 0.92 : 0.5}>
        {(() => {
          const [cx, cy] = iso(47, 57, 5.4);
          return (
            <>
              <ellipse cx={cx} cy={cy} rx="7.2" ry="3.8" fill="var(--ws-topo-pcb-right)" stroke="var(--ws-topo-edge)" strokeWidth="0.7" />
              <ellipse cx={cx} cy={cy - 1.2} rx="5.6" ry="2.8" fill="var(--ws-topo-metal-top)" stroke="var(--ws-topo-edge)" strokeWidth="0.6" />
              <path d={`M ${cx - 2} ${cy - 1.2} L ${cx + 2} ${cy - 1.2} M ${cx} ${cy - 2.3} L ${cx} ${cy - 0.1}`} stroke="var(--ws-topo-pcb-right)" strokeWidth="0.65" opacity="0.7" />
            </>
          );
        })()}
      </g>

      {/* ===== 7. DUAL-FAN 3D PCIe GRAPHICS CARD (GPU) ===== */}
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
          strokeWidth={isSelected('gpu') ? 1.6 : 0.9}
        />

        {/* Backplate ventilation cutout & copper heatpipes on top face */}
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
            opacity="0.7"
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
            strokeWidth="1.8"
            strokeLinecap="round"
            opacity="0.82"
          />
        ))}

        {/* Glowing GPU Light Bar along top-right bevel */}
        <line
          x1={iso(75.5, 20, 29.8)[0]}
          y1={iso(75.5, 20, 29.8)[1]}
          x2={iso(75.5, 53, 29.8)[0]}
          y2={iso(75.5, 53, 29.8)[1]}
          stroke="var(--accent-gpu)"
          strokeWidth={isSelected('gpu') ? 2.8 : 1.9}
          strokeLinecap="round"
          opacity={isSelected('gpu') ? 1 : 0.78}
        />

        {/* Two Recessed Axial Cooling Fans on Right-Front Shroud Face (u = 76) */}
        <IsoGpuFan u={76} vc={27} zc={18.5} rv={8.4} rz={7.8} accent="var(--accent-gpu)" />
        <IsoGpuFan u={76} vc={46} zc={18.5} rv={8.4} rz={7.8} accent="var(--accent-gpu)" />
      </g>

      {/* ===== 8. NETWORK NIC (SHIELDED RJ45 + DUAL WI-FI SMA MODULE) ===== */}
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
        {/* Tiny Link & Activity LEDs */}
        <circle cx={iso(26, 93.3, 14.3)[0]} cy={iso(26, 93.3, 14.3)[1]} r="1.4" fill="var(--accent-gpu)" />
        <circle cx={iso(35, 93.3, 14.3)[0]} cy={iso(35, 93.3, 14.3)[1]} r="1.4" fill="var(--accent-net)" />

        {/* Twin Gold Wi-Fi SMA Coaxial Jacks */}
        {[82, 89].map((vJack) => {
          const [jx, jy] = iso(40.5, vJack, 10.5);
          return (
            <g key={`sma-${vJack}`}>
              <IsoBox
                u0={38}
                v0={vJack - 2}
                u1={42.5}
                v1={vJack + 2}
                z0={5}
                z1={10.5}
                topFill="var(--ws-topo-copper)"
                leftFill="var(--ws-topo-copper)"
                rightFill="var(--ws-topo-metal-right)"
                strokeWidth={0.5}
              />
              <circle cx={jx} cy={jy} r="1.1" fill="var(--ws-topo-pcb-right)" />
            </g>
          );
        })}
      </g>

      {/* ===== 9. M.2 2280 NVMe SSD WITH RIBBED THERMAL HEATSINK ===== */}
      <g
        className="cursor-pointer"
        onClick={() => onToggleNode('storage')}
        opacity={isDimmed('storage') ? 0.45 : 1}
      >
        {/* M.2 Connector Header */}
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
        {/* NVMe SSD PCB + Ribbed Aluminum Thermal Shield */}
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
        {/* Longitudinal heatsink thermal grooves */}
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
        {/* M.2 Mounting Standoff Screw + Activity LED */}
        <ellipse
          cx={iso(78.5, 76, 10.8)[0]}
          cy={iso(78.5, 76, 10.8)[1]}
          rx="2.3"
          ry="1.2"
          fill="var(--ws-topo-copper)"
          stroke="var(--ws-topo-edge)"
          strokeWidth="0.5"
        />
        <line
          x1={iso(56.5, 81.8, 10.4)[0]}
          y1={iso(56.5, 81.8, 10.4)[1]}
          x2={iso(68, 81.8, 10.4)[0]}
          y2={iso(68, 81.8, 10.4)[1]}
          stroke="var(--accent-disk)"
          strokeWidth={isSelected('storage') ? 2.2 : 1.4}
          strokeLinecap="round"
        />
      </g>

      {/* ===== 10. 24-PIN ATX POWER HEADER & POWER DELIVERY STAGE ===== */}
      <g
        className="cursor-pointer"
        onClick={() => onToggleNode('power')}
        opacity={isDimmed('power') ? 0.45 : 1}
      >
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
        {/* 2×9 visible ATX pin sockets on top face */}
        {Array.from({ length: 9 }).map((_, idx) => {
          const vPin = 47.5 + idx * 2.9;
          const [p1x, p1y] = iso(88, vPin, 16.7);
          const [p2x, p2y] = iso(91.5, vPin, 16.7);
          return (
            <g key={`atx-pin-${idx}`}>
              <circle cx={p1x} cy={p1y} r="1.05" fill="var(--ws-topo-copper)" opacity="0.82" />
              <circle cx={p2x} cy={p2y} r="1.05" fill="var(--ws-topo-copper)" opacity="0.82" />
            </g>
          );
        })}
        {/* Power stage capacitors & thermal accent strip */}
        <IsoCapacitor u={81.5} v={52} />
        <IsoCapacitor u={81.5} v={60} />
        <line
          x1={iso(94.6, 48, 15.5)[0]}
          y1={iso(94.6, 48, 15.5)[1]}
          x2={iso(94.6, 71, 15.5)[0]}
          y2={iso(94.6, 71, 15.5)[1]}
          stroke="var(--accent-temp)"
          strokeWidth={isSelected('power') ? 2.4 : 1.5}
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
            {active && (
              <circle cx={pt.x} cy={pt.y} r="9" fill={color} opacity="0.22" />
            )}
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
