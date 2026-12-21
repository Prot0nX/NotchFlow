import { useCallback, useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  DEFAULT_LAYOUTS,
  DEFAULT_SETTINGS,
  type AlertEvent,
  type AppSettings,
  type HardwareSnapshot,
  type NotchLayout,
  type NotchPosition,
  type RamCleanResult,
} from '../types';
import { isTauriRuntime, isVerticalPosition } from '../lib/format';
import { I18nProvider } from '../i18n';
import { CompactNotch } from './CompactNotch';
import { ExpandedDashboard } from './ExpandedDashboard';
import { InverseFillets } from './InverseFillets';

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

function getShellRadiusClass(position: NotchPosition): string {
  if (position === 'custom_floating') {
    return 'rounded-[var(--radius-outer)] border border-[var(--border-subtle)]';
  }
  if (position === 'right_edge') return 'rounded-l-[var(--radius-outer)] border-y border-l border-[var(--border-subtle)]';
  if (position === 'left_edge') return 'rounded-r-[var(--radius-outer)] border-y border-r border-[var(--border-subtle)]';
  if (position.startsWith('top_')) return 'rounded-b-[var(--radius-outer)] border-x border-b border-[var(--border-subtle)]';
  return 'rounded-t-[var(--radius-outer)] border-x border-t border-[var(--border-subtle)]';
}

export function NotchApp() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [layouts, setLayouts] = useState<NotchLayout[]>(DEFAULT_LAYOUTS);
  const [snapshot, setSnapshot] = useState<HardwareSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hovered, setHovered] = useState(false);
  const [cursorInZone, setCursorInZone] = useState(false);
  const [clickedOpen, setClickedOpen] = useState(false);
  const [fullscreenFolded, setFullscreenFolded] = useState(false);
  const [activeAlert, setActiveAlert] = useState<AlertEvent | null>(null);
  const [alertExpandActive, setAlertExpandActive] = useState(false);
  const [cleaningRam, setCleaningRam] = useState(false);
  const [ramCooldownActive, setRamCooldownActive] = useState(false);
  const [ramCleanFeedback, setRamCleanFeedback] = useState<RamCleanResult | null>(null);

  const shellRef = useRef<HTMLDivElement | null>(null);
  const alertTimerRef = useRef<number | null>(null);
  const ramFeedbackTimerRef = useRef<number | null>(null);
  const ramCooldownTimerRef = useRef<number | null>(null);

  const isExpanded =
    !fullscreenFolded &&
    (settings.keep_expanded ||
      alertExpandActive ||
      clickedOpen ||
      (settings.expand_on_hover && hovered));

  const isAutoHidden =
    settings.auto_hide &&
    !cursorInZone &&
    !hovered &&
    !clickedOpen &&
    !settings.keep_expanded &&
    !alertExpandActive;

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
      setFullscreenFolded(ev.payload);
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
  }, [fetchInitial, showRamCleanFeedback, startRamCooldown]);

  useEffect(() => {
    const el = shellRef.current;
    if (!el) return;
    syncHitRect();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => syncHitRect());
    observer.observe(el);
    return () => observer.disconnect();
  }, [isExpanded, settings.position, settings.scale, syncHitRect]);

  const effectiveTheme =
    settings.theme === 'system'
      ? window.matchMedia?.('(prefers-color-scheme: light)').matches
        ? 'light'
        : 'dark'
      : settings.theme;

  const handleDragStart = () => {
    if (settings.lock_position || !isTauriRuntime()) return;
    getCurrentWindow().startDragging().catch(() => {});
  };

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

  return (
    <I18nProvider language={settings.language}>
      <div
        className={`${effectiveTheme} flex h-screen w-screen overflow-hidden p-0 ${getAlignmentClass(settings.position)}`}
      >
        <div
          ref={shellRef}
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
          onMouseDown={(e) => {
            if (e.button === 0 && e.altKey) handleDragStart();
          }}
          style={
            {
              opacity: isAutoHidden ? 0 : settings.opacity,
              pointerEvents: isAutoHidden ? 'none' : 'auto',
              backgroundColor: surfaceBg,
              backdropFilter: ap.blur_intensity > 0 ? `blur(${ap.blur_intensity}px)` : undefined,
              boxShadow: isAutoHidden
                ? 'none'
                : `0 18px 42px rgba(0, 0, 0, ${shadowAlpha.toFixed(2)})`,
              transitionDuration: `${ap.animation_duration_ms}ms`,
              ['--radius-outer' as string]: `${ap.border_radius}px`,
              ['--radius-inner' as string]: `${innerRadius}px`,
              transform: `scale(${isAutoHidden ? settings.scale * 0.94 : settings.scale})`,
              transformOrigin: isVerticalPosition(settings.position)
                ? settings.position === 'right_edge'
                  ? 'right center'
                  : 'left center'
                : settings.position.startsWith('top_')
                  ? 'top center'
                  : settings.position.startsWith('bottom_')
                    ? 'bottom center'
                    : 'center center',
            }
          }
          className={`notch-shell relative ${getShellRadiusClass(settings.position)}`}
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
              onCleanRam={handleCleanRam}
              onExpand={() => {
                if (settings.expand_on_click) setClickedOpen(true);
              }}
              onOpenStudio={() => {
                if (isTauriRuntime()) invoke('open_studio').catch(() => {});
              }}
            />
          )}
        </div>
      </div>
    </I18nProvider>
  );
}
