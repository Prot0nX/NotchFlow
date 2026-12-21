import type { EdgeOffset, NotchPosition } from '../types';

export const FILLET_MARGIN_PX = 16;
export const CENTER_SNAP_THRESHOLD_PX = 12;
export const DRAG_THRESHOLD_PX = 5;
export const HOVER_EXPAND_DELAY_MS = 200;

export type EdgeSlideAxis = 'vertical' | 'horizontal' | 'free';

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

export function getEdgeSlideAxis(position: NotchPosition): EdgeSlideAxis {
  if (position === 'left_edge' || position === 'right_edge') return 'vertical';
  if (position === 'custom_floating') return 'free';
  return 'horizontal';
}

export function defaultEdgeRatio(position: NotchPosition): number {
  if (position === 'top_left' || position === 'bottom_left') return 0.0;
  if (position === 'top_right' || position === 'bottom_right') return 1.0;
  return 0.5;
}

export function resolveEdgeRatio(position: NotchPosition, offset?: EdgeOffset | null): number {
  const ratio = offset?.edge_ratio;
  if (typeof ratio === 'number' && Number.isFinite(ratio)) {
    return clamp01(ratio);
  }
  return defaultEdgeRatio(position);
}

export function computeEdgeBoundsPx(
  viewportSpan: number,
  shellSpan: number,
  margin: number = FILLET_MARGIN_PX,
): { minPos: number; maxPos: number; centerPos: number } {
  const safeViewport = Math.max(0, viewportSpan);
  const safeShell = Math.max(0, shellSpan);
  const minPos = Math.min(margin, Math.max(0, (safeViewport - safeShell) / 2));
  const maxPos = Math.max(minPos, safeViewport - safeShell - minPos);
  const centerPos = (minPos + maxPos) / 2;
  return { minPos, maxPos, centerPos };
}

export interface EdgePlacementParams {
  viewportSpan: number;
  shellSpan: number;
  ratio: number;
  pixelOffset?: number;
  margin?: number;
  anchorCenterPx?: number | null;
}

export function computeEdgePlacementPx({
  viewportSpan,
  shellSpan,
  ratio,
  pixelOffset = 0,
  margin = FILLET_MARGIN_PX,
  anchorCenterPx = null,
}: EdgePlacementParams): number {
  const { minPos, maxPos } = computeEdgeBoundsPx(viewportSpan, shellSpan, margin);

  if (anchorCenterPx !== null && Number.isFinite(anchorCenterPx)) {
    return clamp(anchorCenterPx - shellSpan / 2, minPos, maxPos);
  }

  const base = minPos + clamp01(ratio) * (maxPos - minPos);
  const safeOffset = Number.isFinite(pixelOffset) ? pixelOffset : 0;
  return clamp(base + safeOffset, minPos, maxPos);
}

export function snapEdgePositionPx(
  rawPosPx: number,
  centerPosPx: number,
  bypassSnap: boolean,
  thresholdPx: number = CENTER_SNAP_THRESHOLD_PX,
): { posPx: number; snapped: boolean } {
  if (!bypassSnap && Math.abs(rawPosPx - centerPosPx) <= thresholdPx) {
    return { posPx: centerPosPx, snapped: true };
  }
  return { posPx: rawPosPx, snapped: false };
}

export interface PxToEdgeRatioParams {
  posPx: number;
  viewportSpan: number;
  shellSpan: number;
  pixelOffset?: number;
  margin?: number;
}

export function pxToEdgeRatio({
  posPx,
  viewportSpan,
  shellSpan,
  pixelOffset = 0,
  margin = FILLET_MARGIN_PX,
}: PxToEdgeRatioParams): number {
  const { minPos, maxPos } = computeEdgeBoundsPx(viewportSpan, shellSpan, margin);
  const travel = maxPos - minPos;
  if (travel <= 0) return 0.5;
  const safeOffset = Number.isFinite(pixelOffset) ? pixelOffset : 0;
  return clamp01((posPx - safeOffset - minPos) / travel);
}
