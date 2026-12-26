import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  DEFAULT_LAYOUTS,
  DEFAULT_SETTINGS,
  type AlertEvent,
  type AppSettings,
  type EdgeOffset,
  type HardwareSnapshot,
  type NetworkPopoverDirection,
  type NotchLayout,
  type NotchPosition,
  type RamCleanResult,
} from '../types';
import {
  DRAG_THRESHOLD_PX,
  FILLET_MARGIN_PX,
  HOVER_EXPAND_DELAY_MS,
  computeEdgeBoundsPx,
  computeEdgePlacementPx,
  getEdgeSlideAxis,
  pxToEdgeRatio,
  resolveEdgeRatio,
  snapEdgePositionPx,
} from '../lib/edgePosition';
import { isTauriRuntime } from '../lib/format';
import { I18nProvider } from '../i18n';
import { CompactNotch } from './CompactNotch';
import { ExpandedDashboard } from './ExpandedDashboard';
import { InverseFillets } from './InverseFillets';
import { NetworkProcessPopover, type PopoverHitRect } from './NetworkProcessPopover';

function getAlignmentClass(position: NotchPosition): string {
  switch (position) {
    case 'right_edge':
      return 'items-center justify-end';
    case 'left_edge':
      return 'items-center justify-start';
    case 'top_left':
      return 'items-start justify-start';
    case 'top_right':
      return 'items-start justify-end';
    case 'top_center':
      return 'items-start justify-center';
    case 'bottom_left':
      return 'items-end justify-start';
    case 'bottom_right':
      return 'items-end justify-end';
    case 'bottom_center':
      return 'items-end justify-center';
    case 'custom_floating':
      return 'items-center justify-center';
  }
}

function offsetKey(monitorName: string | null, pos: NotchPosition): string {
  return `${monitorName ?? 'primary'}::${pos}`;
}

function getShellRadiusClass(position: NotchPosition): string {
  if (position === 'custom_floating') {
    return 'rounded-[var(--radius-outer)] border border-[var(--border-subtle)]';
  }
  if (position === 'right_edge') return 'rounded-l-[var(--radius-outer)] border-y border-l border-[var(--border-subtle)]';
  if (position === 'left_edge') return 'rounded-r-[var(--radius-outer)] border-y border-r border-[var(--border-subtle)]';
  if (position.startsWith('top_')) return 'rounded-b-[var(--radius-outer)] border-x border-b border-[var(--border-subtle)]';
  return 'rounded-t-[var(--radius-outer)] border-x border-t border-[var(--border-subtle)]';
}

function getTransformOrigin(position: NotchPosition): string {
  if (position === 'right_edge') return 'right center';
  if (position === 'left_edge') return 'left center';
  if (position.startsWith('top_')) return 'top center';
  if (position.startsWith('bottom_')) return 'bottom center';
  return 'center center';
}

interface ActiveDragState {
  pointerId: number;
  startClientX: number;
  startClientY: number;
  startPosPx: number;
  axis: 'vertical' | 'horizontal' | 'free';
  dragging: boolean;
  viewportSpan: number;
  shellSpan: number;
  pixelOffset: number;
  latestRatio: number;
  key: string;
}

export function NotchApp() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [layouts, setLayouts] = useState<NotchLayout[]>(DEFAULT_LAYOUTS);
  const [snapshot, setSnapshot] = useState<HardwareSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hovered, setHovered] = useState(false);
  const [netPopoverDir, setNetPopoverDir] = useState<NetworkPopoverDirection | null>(null);
  const [anchorRect, setAnchorRect] = useState<{
    left: number;
    top: number;
    right: number;
    bottom: number;
    width: number;
    height: number;
  } | null>(null);
  const [cursorInZone, setCursorInZone] = useState(false);
  const [clickedOpen, setClickedOpen] = useState(false);
  const [fullscreenActive, setFullscreenActive] = useState(false);
  const [activeAlert, setActiveAlert] = useState<AlertEvent | null>(null);
  const [alertExpandActive, setAlertExpandActive] = useState(false);
  const [cleaningRam, setCleaningRam] = useState(false);
  const [ramCooldownActive, setRamCooldownActive] = useState(false);
  const [ramCleanFeedback, setRamCleanFeedback] = useState<RamCleanResult | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [dragRatio, setDragRatio] = useState<number | null>(null);
  const [viewportSize, setViewportSize] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 520,
    height: typeof window !== 'undefined' ? window.innerHeight : 640,
  }));
  const [shellSize, setShellSize] = useState({ width: 0, height: 0 });

  const shellRef = useRef<HTMLDivElement | null>(null);
  const alertTimerRef = useRef<number | null>(null);
  const hoverTimerRef = useRef<number | null>(null);
  const netPopoverCloseTimerRef = useRef<number | null>(null);
  const netWidgetHoveredRef = useRef(false);
  const netPopoverHoveredRef = useRef(false);
  const ramFeedbackTimerRef = useRef<number | null>(null);
  const ramCooldownTimerRef = useRef<number | null>(null);
  const dragStateRef = useRef<ActiveDragState | null>(null);
  const suppressClickRef = useRef(false);
  const compactCenterRef = useRef<number | null>(null);
  const pointerDownRef = useRef(false);

  const fullscreenBehavior =
    settings.fullscreen_behavior ?? (settings.hide_on_fullscreen ? 'hide' : 'always_show');
  const fullscreenHide = fullscreenActive && fullscreenBehavior === 'hide';
  const fullscreenAutoHide = fullscreenActive && fullscreenBehavior === 'auto_hide';
  const effectiveKeepExpanded = settings.keep_expanded && !fullscreenAutoHide && !fullscreenHide;

  const isExpanded =
    !fullscreenHide &&
    (effectiveKeepExpanded ||
      alertExpandActive ||
      clickedOpen ||
      (settings.expand_on_hover && hovered));

  const isAutoHidden =
    fullscreenHide ||
    ((settings.auto_hide || fullscreenAutoHide) &&
      !cursorInZone &&
      !hovered &&
      netPopoverDir === null &&
      !clickedOpen &&
      !effectiveKeepExpanded &&
      !alertExpandActive &&
      !isDragging);

  const axis = getEdgeSlideAxis(settings.position);
  const currentOffsetKey = offsetKey(settings.monitor_name, settings.position);
  const currentOffset: EdgeOffset = settings.position_offsets[currentOffsetKey] ?? {
    offset_x: 0,
    offset_y: 0,
    custom_x: null,
    custom_y: null,
    edge_ratio: null,
  };
  const activeRatio = dragRatio ?? resolveEdgeRatio(settings.position, currentOffset);
  const pixelOffset = axis === 'vertical' ? currentOffset.offset_y : currentOffset.offset_x;
  const viewportSpan = axis === 'vertical' ? viewportSize.height : viewportSize.width;
  const shellSpan = axis === 'vertical' ? shellSize.height : shellSize.width;

  const placedPx =
    axis === 'free'
      ? 0
      : computeEdgePlacementPx({
          viewportSpan,
          shellSpan,
          ratio: activeRatio,
          pixelOffset,
          margin: FILLET_MARGIN_PX,
          anchorCenterPx: isExpanded ? compactCenterRef.current : null,
        });

  if (!isExpanded && axis !== 'free' && shellSpan > 0) {
    compactCenterRef.current = placedPx + shellSpan / 2;
  }

  const clearHoverTimer = useCallback(() => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
  }, []);

  const clearNetPopoverCloseTimer = useCallback(() => {
    if (netPopoverCloseTimerRef.current !== null) {
      window.clearTimeout(netPopoverCloseTimerRef.current);
      netPopoverCloseTimerRef.current = null;
    }
  }, []);

  const scheduleCloseNetPopover = useCallback(() => {
    clearNetPopoverCloseTimer();
    netPopoverCloseTimerRef.current = window.setTimeout(() => {
      netPopoverCloseTimerRef.current = null;
      if (!netWidgetHoveredRef.current && !netPopoverHoveredRef.current) {
        setNetPopoverDir(null);
      }
    }, 220);
  }, [clearNetPopoverCloseTimer]);

  const syncPopoverHitRect = useCallback((rect: PopoverHitRect | null) => {
    if (!isTauriRuntime()) return;
    invoke('update_popover_hit_rect', { rect }).catch(() => {});
  }, []);

  const handleNetWidgetHover = useCallback(
    (direction: NetworkPopoverDirection | null) => {
      if (direction !== null) {
        if (isExpanded || isDragging || fullscreenHide) return;
        netWidgetHoveredRef.current = true;
        clearNetPopoverCloseTimer();
        clearHoverTimer();
        setHovered(false);
        const el = shellRef.current;
        if (el) {
          const rect = el.getBoundingClientRect();
          setAnchorRect({
            left: rect.left,
            top: rect.top,
            right: rect.right,
            bottom: rect.bottom,
            width: rect.width,
            height: rect.height,
          });
        }
        setNetPopoverDir(direction);
      } else {
        netWidgetHoveredRef.current = false;
        scheduleCloseNetPopover();
      }
    },
    [clearHoverTimer, clearNetPopoverCloseTimer, fullscreenHide, isDragging, isExpanded, scheduleCloseNetPopover],
  );

  const handleNetPopoverMouseEnter = useCallback(() => {
    netPopoverHoveredRef.current = true;
    clearNetPopoverCloseTimer();
    clearHoverTimer();
  }, [clearHoverTimer, clearNetPopoverCloseTimer]);

  const handleNetPopoverMouseLeave = useCallback(() => {
    netPopoverHoveredRef.current = false;
    scheduleCloseNetPopover();
  }, [scheduleCloseNetPopover]);

  const syncHitRect = useCallback(() => {
    const el = shellRef.current;
    if (!el || !isTauriRuntime()) return;
    const rect = el.getBoundingClientRect();
    invoke('update_hit_rect', {
      rect: {
        x: rect.left,
        y: rect.top,
        width: rect.width,
        height: rect.height,
        dpr: window.devicePixelRatio || 1,
      },
    }).catch(() => {});
  }, []);

  const measureShell = useCallback(() => {
    const el = shellRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setShellSize((prev) =>
      Math.abs(prev.width - rect.width) < 0.5 && Math.abs(prev.height - rect.height) < 0.5
        ? prev
        : { width: rect.width, height: rect.height },
    );
    setAnchorRect({
      left: rect.left,
      top: rect.top,
      right: rect.right,
      bottom: rect.bottom,
      width: rect.width,
      height: rect.height,
    });
  }, []);

  const showRamCleanFeedback = useCallback((result: RamCleanResult) => {
    setRamCleanFeedback(result);
    if (ramFeedbackTimerRef.current !== null) {
      window.clearTimeout(ramFeedbackTimerRef.current);
    }
    ramFeedbackTimerRef.current = window.setTimeout(() => {
      setRamCleanFeedback(null);
      ramFeedbackTimerRef.current = null;
    }, 3000);
  }, []);

  const startRamCooldown = useCallback(() => {
    setRamCooldownActive(true);
    if (ramCooldownTimerRef.current !== null) {
      window.clearTimeout(ramCooldownTimerRef.current);
    }
    ramCooldownTimerRef.current = window.setTimeout(() => {
      setRamCooldownActive(false);
      ramCooldownTimerRef.current = null;
    }, 5000);
  }, []);

  const handleCleanRam = useCallback(async () => {
    if (cleaningRam || ramCooldownActive) return;
    setCleaningRam(true);
    try {
      if (isTauriRuntime()) {
        const result = await invoke<RamCleanResult>('clean_ram');
        showRamCleanFeedback(result);
        startRamCooldown();
      } else {
        const previewResult: RamCleanResult = {
          before_used_bytes: 8_589_934_592,
          after_used_bytes: 7_301_444_404,
          freed_bytes: 1_288_490_188,
          trimmed_processes: 16,
          standby_purged: false,
          elevated: false,
          duration_ms: 120,
          triggered_by: 'manual',
          timestamp_ms: Date.now(),
        };
        showRamCleanFeedback(previewResult);
        startRamCooldown();
      }
    } catch {
      // Backend cooldown/concurrency guard errors are safely ignored in the UI.
    } finally {
      setCleaningRam(false);
    }
  }, [cleaningRam, ramCooldownActive, showRamCleanFeedback, startRamCooldown]);

  const fetchInitial = useCallback(async () => {
    if (!isTauriRuntime()) return;
    try {
      setError(null);
      const [s, snap, list] = await Promise.all([
        invoke<AppSettings>('get_settings'),
        invoke<HardwareSnapshot | null>('get_snapshot'),
        invoke<NotchLayout[]>('list_layouts'),
      ]);
      setSettings(s);
      if (snap) setSnapshot(snap);
      if (list && list.length > 0) setLayouts(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    fetchInitial();
    if (!isTauriRuntime()) return;

    const unlistenSnap = listen<HardwareSnapshot>('hardware://snapshot', (ev) => {
      setError(null);
      setSnapshot(ev.payload);
    });
    const unlistenCfg = listen<AppSettings>('settings://updated', (ev) => {
      setSettings(ev.payload);
    });
    const unlistenLayouts = listen<NotchLayout[]>('layouts://updated', (ev) => {
      if (ev.payload.length > 0) setLayouts(ev.payload);
    });
    const unlistenFs = listen<boolean>('window://fullscreen', (ev) => {
      setFullscreenActive(ev.payload);
    });
    const unlistenHover = listen<boolean>('window://notch-hover', (ev) => {
      setCursorInZone(ev.payload);
    });
    const unlistenAlert = listen<AlertEvent>('alerts://triggered', (ev) => {
      setActiveAlert(ev.payload);
      if (alertTimerRef.current !== null) {
        window.clearTimeout(alertTimerRef.current);
      }
      if (ev.payload.temp_expand_notch) {
        setAlertExpandActive(true);
      }
      alertTimerRef.current = window.setTimeout(() => {
        setAlertExpandActive(false);
        setActiveAlert(null);
        alertTimerRef.current = null;
      }, Math.max(2, ev.payload.duration_secs) * 1000);
    });

    const unlistenRamCleaned = listen<RamCleanResult>('ram://cleaned', (ev) => {
      showRamCleanFeedback(ev.payload);
      if (ev.payload.triggered_by === 'manual') {
        startRamCooldown();
      }
    });

    return () => {
      clearHoverTimer();
      clearNetPopoverCloseTimer();
      if (alertTimerRef.current !== null) {
        window.clearTimeout(alertTimerRef.current);
      }
      if (ramFeedbackTimerRef.current !== null) {
        window.clearTimeout(ramFeedbackTimerRef.current);
      }
      if (ramCooldownTimerRef.current !== null) {
        window.clearTimeout(ramCooldownTimerRef.current);
      }
      unlistenSnap.then((fn) => fn());
      unlistenCfg.then((fn) => fn());
      unlistenLayouts.then((fn) => fn());
      unlistenFs.then((fn) => fn());
      unlistenHover.then((fn) => fn());
      unlistenAlert.then((fn) => fn());
      unlistenRamCleaned.then((fn) => fn());
    };
  }, [clearHoverTimer, clearNetPopoverCloseTimer, fetchInitial, showRamCleanFeedback, startRamCooldown]);

  useEffect(() => {
    const onResize = () => {
      setViewportSize({ width: window.innerWidth, height: window.innerHeight });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useLayoutEffect(() => {
    measureShell();
    syncHitRect();
  }, [isExpanded, settings.position, settings.scale, placedPx, measureShell, syncHitRect]);

  useEffect(() => {
    const el = shellRef.current;
    if (!el) return;
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      measureShell();
      syncHitRect();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [isExpanded, settings.position, settings.scale, measureShell, syncHitRect]);

  useEffect(() => {
    if (fullscreenAutoHide) {
      clearHoverTimer();
      setClickedOpen(false);
      setHovered(false);
    }
  }, [clearHoverTimer, fullscreenAutoHide]);

  useEffect(() => {
    compactCenterRef.current = null;
  }, [settings.position, settings.monitor_name]);

  const finishDockedDrag = useCallback((el: HTMLDivElement | null, commit: boolean) => {
    const state = dragStateRef.current;
    dragStateRef.current = null;
    pointerDownRef.current = false;
    if (!state) return;

    if (el && el.hasPointerCapture?.(state.pointerId)) {
      try {
        el.releasePointerCapture(state.pointerId);
      } catch {
        // Ignore capture release errors on detached elements.
      }
    }

    if (!state.dragging) return;

    setIsDragging(false);
    setDragRatio(null);

    if (state.axis !== 'free') {
      if (isTauriRuntime()) {
        invoke('set_notch_dragging', { dragging: false }).catch(() => {});
      }
      if (commit) {
        const finalRatio = state.latestRatio;
        setSettings((prev) => {
          const prevOffset = prev.position_offsets[state.key] ?? {
            offset_x: 0,
            offset_y: 0,
            custom_x: null,
            custom_y: null,
            edge_ratio: null,
          };
          return {
            ...prev,
            position_offsets: {
              ...prev.position_offsets,
              [state.key]: { ...prevOffset, edge_ratio: finalRatio },
            },
          };
        });
        if (isTauriRuntime()) {
          invoke('set_edge_ratio', { ratio: finalRatio }).catch(() => {});
        }
      }
    }
  }, []);

  useEffect(() => {
    const handleWindowBlur = () => {
      finishDockedDrag(shellRef.current, false);
    };
    window.addEventListener('blur', handleWindowBlur);
    return () => window.removeEventListener('blur', handleWindowBlur);
  }, [finishDockedDrag]);

  useEffect(() => {
    if (isExpanded || isDragging || fullscreenHide) {
      clearNetPopoverCloseTimer();
      netWidgetHoveredRef.current = false;
      netPopoverHoveredRef.current = false;
      setNetPopoverDir(null);
      syncPopoverHitRect(null);
    }
  }, [clearNetPopoverCloseTimer, fullscreenHide, isDragging, isExpanded, syncPopoverHitRect]);

  const handleMouseEnter = useCallback(() => {
    clearHoverTimer();
    if (
      pointerDownRef.current ||
      dragStateRef.current?.dragging ||
      isExpanded ||
      netWidgetHoveredRef.current ||
      netPopoverHoveredRef.current ||
      netPopoverDir !== null
    ) {
      return;
    }
    if (!settings.expand_on_hover) return;
    hoverTimerRef.current = window.setTimeout(() => {
      hoverTimerRef.current = null;
      if (
        !pointerDownRef.current &&
        !dragStateRef.current?.dragging &&
        !netWidgetHoveredRef.current &&
        !netPopoverHoveredRef.current
      ) {
        setHovered(true);
      }
    }, HOVER_EXPAND_DELAY_MS);
  }, [clearHoverTimer, isExpanded, netPopoverDir, settings.expand_on_hover]);

  const handleMouseLeave = useCallback(() => {
    clearHoverTimer();
    setHovered(false);
  }, [clearHoverTimer]);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 || isExpanded || settings.lock_position) return;
      clearHoverTimer();
      pointerDownRef.current = true;
      suppressClickRef.current = false;

      const el = shellRef.current;
      const rect = el?.getBoundingClientRect();
      const measuredSpan =
        axis === 'vertical'
          ? rect && rect.height > 0
            ? rect.height
            : shellSize.height
          : rect && rect.width > 0
            ? rect.width
            : shellSize.width;

      dragStateRef.current = {
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPosPx: placedPx,
        axis,
        dragging: false,
        viewportSpan,
        shellSpan: measuredSpan,
        pixelOffset,
        latestRatio: activeRatio,
        key: currentOffsetKey,
      };
    },
    [
      activeRatio,
      axis,
      clearHoverTimer,
      currentOffsetKey,
      isExpanded,
      pixelOffset,
      placedPx,
      settings.lock_position,
      shellSize.height,
      shellSize.width,
      viewportSpan,
    ],
  );

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const state = dragStateRef.current;
    if (!state || state.pointerId !== e.pointerId) return;

    const dx = e.clientX - state.startClientX;
    const dy = e.clientY - state.startClientY;

    if (!state.dragging) {
      const dist =
        state.axis === 'vertical'
          ? Math.abs(dy)
          : state.axis === 'horizontal'
            ? Math.abs(dx)
            : Math.hypot(dx, dy);
      if (dist < DRAG_THRESHOLD_PX) return;

      state.dragging = true;
      suppressClickRef.current = true;
      setIsDragging(true);

      if (state.axis === 'free') {
        dragStateRef.current = null;
        pointerDownRef.current = false;
        setIsDragging(false);
        if (isTauriRuntime()) {
          const win = getCurrentWindow();
          win
            .startDragging()
            .then(() => win.outerPosition())
            .then((pos) => invoke('set_custom_position', { x: pos.x, y: pos.y }))
            .catch(() => {});
        }
        return;
      }

      try {
        e.currentTarget.setPointerCapture?.(e.pointerId);
      } catch {
        // Synthetic test events may not have an active pointer id.
      }
      if (isTauriRuntime()) {
        invoke('set_notch_dragging', { dragging: true }).catch(() => {});
      }
    }

    if (state.axis === 'free') return;

    const delta = state.axis === 'vertical' ? dy : dx;
    const { minPos, maxPos, centerPos } = computeEdgeBoundsPx(
      state.viewportSpan,
      state.shellSpan,
      FILLET_MARGIN_PX,
    );
    const rawPos = state.startPosPx + delta;
    const { posPx: snappedPos } = snapEdgePositionPx(rawPos, centerPos, e.shiftKey);
    const clampedPos = Math.min(Math.max(snappedPos, minPos), maxPos);
    const nextRatio = pxToEdgeRatio({
      posPx: clampedPos,
      viewportSpan: state.viewportSpan,
      shellSpan: state.shellSpan,
      pixelOffset: state.pixelOffset,
      margin: FILLET_MARGIN_PX,
    });
    state.latestRatio = nextRatio;
    setDragRatio(nextRatio);
  }, []);

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (dragStateRef.current?.pointerId === e.pointerId) {
        finishDockedDrag(e.currentTarget, true);
      } else {
        pointerDownRef.current = false;
      }
    },
    [finishDockedDrag],
  );

  const handlePointerCancel = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (dragStateRef.current?.pointerId === e.pointerId) {
        finishDockedDrag(e.currentTarget, false);
      } else {
        pointerDownRef.current = false;
      }
    },
    [finishDockedDrag],
  );

  const handleClickCapture = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (suppressClickRef.current) {
      e.stopPropagation();
      e.preventDefault();
      suppressClickRef.current = false;
    }
  }, []);

  const effectiveTheme =
    settings.theme === 'system'
      ? window.matchMedia?.('(prefers-color-scheme: light)').matches
        ? 'light'
        : 'dark'
      : settings.theme;

  const canDragCompact = !isExpanded && !settings.lock_position;

  const activeLayout =
    layouts.find((l) => l.id === settings.active_layout_id) ?? layouts[0] ?? DEFAULT_LAYOUTS[0];

  const ap = settings.appearance;
  const shadowAlpha = Math.max(0, Math.min(1, ap.shadow_intensity));
  const surfaceBg = ap.custom_bg_color ?? undefined;
  const innerRadius = Math.max(4, ap.border_radius - ap.padding);
  const ramCleanState = {
    cleaning: cleaningRam,
    cooldownActive: ramCooldownActive,
    lastResult: ramCleanFeedback,
  };

  const positionStyle: React.CSSProperties =
    settings.position === 'right_edge'
      ? { position: 'absolute', right: 0, top: `${placedPx}px` }
      : settings.position === 'left_edge'
        ? { position: 'absolute', left: 0, top: `${placedPx}px` }
        : settings.position.startsWith('top_')
          ? { position: 'absolute', top: 0, left: `${placedPx}px` }
          : settings.position.startsWith('bottom_')
            ? { position: 'absolute', bottom: 0, left: `${placedPx}px` }
            : {};

  return (
    <I18nProvider language={settings.language}>
      <div
        className={`${effectiveTheme} relative flex h-screen w-screen overflow-hidden p-0 ${getAlignmentClass(settings.position)}`}
      >
        <div
          ref={shellRef}
          onMouseEnter={handleMouseEnter}
          onMouseLeave={handleMouseLeave}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
          onClickCapture={handleClickCapture}
          data-testid="notch-shell"
          data-dragging={isDragging ? 'true' : 'false'}
          data-auto-hidden={isAutoHidden ? 'true' : 'false'}
          data-edge-ratio={axis === 'free' ? undefined : activeRatio.toFixed(4)}
          style={
            {
              ...positionStyle,
              opacity: isAutoHidden ? 0 : settings.opacity,
              pointerEvents: isAutoHidden ? 'none' : 'auto',
              backgroundColor: surfaceBg,
              backdropFilter: ap.blur_intensity > 0 ? `blur(${ap.blur_intensity}px)` : undefined,
              boxShadow: isAutoHidden
                ? 'none'
                : `0 18px 42px rgba(0, 0, 0, ${shadowAlpha.toFixed(2)})`,
              transitionDuration: isDragging ? '0ms' : `${ap.animation_duration_ms}ms`,
              cursor: isDragging ? 'grabbing' : canDragCompact ? 'grab' : undefined,
              ['--radius-outer' as string]: `${ap.border_radius}px`,
              ['--radius-inner' as string]: `${innerRadius}px`,
              transform: `scale(${isAutoHidden ? settings.scale * 0.94 : settings.scale})`,
              transformOrigin: getTransformOrigin(settings.position),
            }
          }
          className={`notch-shell ${axis === 'free' ? 'relative' : ''} ${getShellRadiusClass(settings.position)}`}
        >
          <InverseFillets position={settings.position} fill={surfaceBg ?? 'var(--surface-notch)'} />

          {isExpanded ? (
            <ExpandedDashboard
              settings={settings}
              snapshot={snapshot}
              error={error}
              activeAlert={activeAlert}
              ramCleanState={ramCleanState}
              onCleanRam={handleCleanRam}
              onDismissAlert={() => {
                setActiveAlert(null);
                setAlertExpandActive(false);
                if (alertTimerRef.current !== null) {
                  window.clearTimeout(alertTimerRef.current);
                  alertTimerRef.current = null;
                }
              }}
              onToggleKeepOpen={() => {
                if (isTauriRuntime()) {
                  invoke('set_keep_open', { keepOpen: !settings.keep_expanded }).catch(() => {});
                } else {
                  setSettings((prev) => ({ ...prev, keep_expanded: !prev.keep_expanded }));
                }
              }}
              onOpenStudio={() => {
                if (isTauriRuntime()) invoke('open_studio').catch(() => {});
              }}
              onOpenAnalytics={() => {
                if (isTauriRuntime()) invoke('open_analytics').catch(() => {});
              }}
              onCollapse={() => {
                setClickedOpen(false);
                setHovered(false);
                if (settings.keep_expanded && isTauriRuntime()) {
                  invoke('set_keep_open', { keepOpen: false }).catch(() => {});
                }
              }}
              onRetry={fetchInitial}
              onEnableDemo={() => {
                if (isTauriRuntime()) {
                  invoke('toggle_demo_mode').catch(() => {});
                }
              }}
            />
          ) : (
            <CompactNotch
              settings={settings}
              snapshot={snapshot}
              layout={activeLayout}
              ramCleanState={ramCleanState}
              draggable={canDragCompact}
              dragging={isDragging}
              onCleanRam={handleCleanRam}
              onNetWidgetHover={handleNetWidgetHover}
              onExpand={() => {
                if (settings.expand_on_click) setClickedOpen(true);
              }}
              onOpenStudio={() => {
                if (isTauriRuntime()) invoke('open_studio').catch(() => {});
              }}
            />
          )}
        </div>

        <NetworkProcessPopover
          open={!isExpanded && !fullscreenHide && !isDragging && netPopoverDir !== null}
          direction={netPopoverDir ?? 'download'}
          position={settings.position}
          anchorRect={anchorRect}
          viewportSize={viewportSize}
          networkUnit={settings.network_unit}
          demoMode={Boolean(snapshot?.demo_mode || settings.demo_mode)}
          onMouseEnter={handleNetPopoverMouseEnter}
          onMouseLeave={handleNetPopoverMouseLeave}
          onDirectionChange={setNetPopoverDir}
          onHitRectChange={syncPopoverHitRect}
        />
      </div>
    </I18nProvider>
  );
}
