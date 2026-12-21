import { describe, expect, it } from 'vitest';
import {
  CENTER_SNAP_THRESHOLD_PX,
  FILLET_MARGIN_PX,
  computeEdgeBoundsPx,
  computeEdgePlacementPx,
  defaultEdgeRatio,
  getEdgeSlideAxis,
  pxToEdgeRatio,
  resolveEdgeRatio,
  snapEdgePositionPx,
} from '../lib/edgePosition';

describe('edgePosition helpers', () => {
  it('classifies slide axes and default ratios correctly', () => {
    expect(getEdgeSlideAxis('right_edge')).toBe('vertical');
    expect(getEdgeSlideAxis('left_edge')).toBe('vertical');
    expect(getEdgeSlideAxis('top_left')).toBe('horizontal');
    expect(getEdgeSlideAxis('top_center')).toBe('horizontal');
    expect(getEdgeSlideAxis('top_right')).toBe('horizontal');
    expect(getEdgeSlideAxis('bottom_left')).toBe('horizontal');
    expect(getEdgeSlideAxis('bottom_center')).toBe('horizontal');
    expect(getEdgeSlideAxis('bottom_right')).toBe('horizontal');
    expect(getEdgeSlideAxis('custom_floating')).toBe('free');

    expect(defaultEdgeRatio('top_left')).toBe(0);
    expect(defaultEdgeRatio('bottom_left')).toBe(0);
    expect(defaultEdgeRatio('top_right')).toBe(1);
    expect(defaultEdgeRatio('bottom_right')).toBe(1);
    expect(defaultEdgeRatio('right_edge')).toBe(0.5);
    expect(defaultEdgeRatio('top_center')).toBe(0.5);
  });

  it('resolves and clamps stored edge_ratio values with fallback defaults', () => {
    expect(resolveEdgeRatio('right_edge', null)).toBe(0.5);
    expect(resolveEdgeRatio('top_right', { offset_x: 0, offset_y: 0, custom_x: null, custom_y: null })).toBe(1);
    expect(
      resolveEdgeRatio('right_edge', {
        offset_x: 0,
        offset_y: 0,
        custom_x: null,
        custom_y: null,
        edge_ratio: -0.4,
      }),
    ).toBe(0);
    expect(
      resolveEdgeRatio('right_edge', {
        offset_x: 0,
        offset_y: 0,
        custom_x: null,
        custom_y: null,
        edge_ratio: 1.7,
      }),
    ).toBe(1);
    expect(
      resolveEdgeRatio('left_edge', {
        offset_x: 0,
        offset_y: 0,
        custom_x: null,
        custom_y: null,
        edge_ratio: 0.25,
      }),
    ).toBe(0.25);
  });

  it('computes compact placement across full edge and clamps expanded dashboard smartly', () => {
    const viewport = 1000;
    const compactShell = 200;
    const expandedShell = 520;

    // Compact at top (0.0), center (0.5), bottom (1.0)
    expect(computeEdgePlacementPx({ viewportSpan: viewport, shellSpan: compactShell, ratio: 0 })).toBe(
      FILLET_MARGIN_PX,
    );
    expect(computeEdgePlacementPx({ viewportSpan: viewport, shellSpan: compactShell, ratio: 1 })).toBe(
      viewport - compactShell - FILLET_MARGIN_PX,
    );
    expect(computeEdgePlacementPx({ viewportSpan: viewport, shellSpan: compactShell, ratio: 0.5 })).toBe(
      (viewport - compactShell) / 2,
    );

    // Expanded anchored near top clamps to minPos (margin)
    expect(
      computeEdgePlacementPx({
        viewportSpan: viewport,
        shellSpan: expandedShell,
        ratio: 0,
        anchorCenterPx: 116,
      }),
    ).toBe(FILLET_MARGIN_PX);

    // Expanded anchored near bottom clamps to maxPos
    expect(
      computeEdgePlacementPx({
        viewportSpan: viewport,
        shellSpan: expandedShell,
        ratio: 1,
        anchorCenterPx: 920,
      }),
    ).toBe(viewport - expandedShell - FILLET_MARGIN_PX);

    // Expanded anchored in middle centers around compact center
    expect(
      computeEdgePlacementPx({
        viewportSpan: viewport,
        shellSpan: expandedShell,
        ratio: 0.5,
        anchorCenterPx: 500,
      }),
    ).toBe(240);
  });

  it('snaps gently to center within threshold and bypasses when Shift is held', () => {
    const center = 400;
    expect(snapEdgePositionPx(center + CENTER_SNAP_THRESHOLD_PX, center, false)).toEqual({
      posPx: center,
      snapped: true,
    });
    expect(snapEdgePositionPx(center - 6, center, false)).toEqual({
      posPx: center,
      snapped: true,
    });
    expect(snapEdgePositionPx(center + CENTER_SNAP_THRESHOLD_PX + 1, center, false)).toEqual({
      posPx: center + CENTER_SNAP_THRESHOLD_PX + 1,
      snapped: false,
    });
    expect(snapEdgePositionPx(center + 4, center, true)).toEqual({
      posPx: center + 4,
      snapped: false,
    });
  });

  it('round-trips pxToEdgeRatio cleanly across bounds', () => {
    const viewport = 1032;
    const shell = 212;
    const { minPos, maxPos } = computeEdgeBoundsPx(viewport, shell);
    expect(pxToEdgeRatio({ posPx: minPos, viewportSpan: viewport, shellSpan: shell })).toBeCloseTo(0);
    expect(pxToEdgeRatio({ posPx: maxPos, viewportSpan: viewport, shellSpan: shell })).toBeCloseTo(1);

    const pos = computeEdgePlacementPx({ viewportSpan: viewport, shellSpan: shell, ratio: 0.37, pixelOffset: 10 });
    expect(
      pxToEdgeRatio({ posPx: pos, viewportSpan: viewport, shellSpan: shell, pixelOffset: 10 }),
    ).toBeCloseTo(0.37);
  });
});
