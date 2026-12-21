import { useEffect, useRef, useState, type DragEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  LayoutGrid,
  Move,
  Palette,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import {
  WIDGET_CATALOG,
  type AppSettings,
  type AppearanceStyle,
  type EdgeOffset,
  type HardwareSnapshot,
  type LayoutAlignment,
  type LayoutOrientation,
  type MonitorInfo,
  type NotchLayout,
  type NotchPosition,
  type WidgetCategory,
  type WidgetDisplayStyle,
  type WidgetItem,
  type WidgetSize,
  type WidgetType,
} from '../types';
import { useI18n } from '../i18n';
import {
  BentoCard,
  SegmentedPill,
  ToggleSwitch,
} from '../components/ui/WorkspacePrimitives';
import { CompactNotch } from '../notch/CompactNotch';
import { ExpandedDashboard } from '../notch/ExpandedDashboard';
import { InverseFillets } from '../notch/InverseFillets';

interface DesignPageProps {
  settings: AppSettings;
  monitors: MonitorInfo[];
  snapshot: HardwareSnapshot | null;
  layouts: NotchLayout[];
  activeLayout: NotchLayout;
  onPatch: (partial: Partial<AppSettings>) => void;
  onResetPosition: () => void;
  onSelectLayout: (id: string) => void;
  onSaveLayout: (layout: NotchLayout) => void;
  onDeleteLayout: (id: string) => void;
}

const MAX_WIDGETS = 17;
const CATEGORIES: ('all' | WidgetCategory)[] = [
  'all',
  'cpu',
  'ram',
  'gpu',
  'network',
  'storage',
  'system',
];

const POSITION_GRID: NotchPosition[] = [
  'top_left',
  'top_center',
  'top_right',
  'left_edge',
  'custom_floating',
  'right_edge',
  'bottom_left',
  'bottom_center',
  'bottom_right',
];

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

function offsetKey(monitorName: string | null, pos: NotchPosition): string {
  return `${monitorName ?? 'primary'}::${pos}`;
}

/** Scales the live notch preview cleanly to fit its container without scrollbars. */
function AutoFitPreviewStage({
  stageClass,
  children,
}: {
  stageClass: string;
  children: React.ReactNode;
}) {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;

    const recalc = () => {
      const availW = Math.max(120, outer.clientWidth - 24);
      const availH = Math.max(96, outer.clientHeight - 24);
      const natW = Math.max(1, inner.offsetWidth);
      const natH = Math.max(1, inner.offsetHeight);
      const next = Math.min(1, availW / natW, availH / natH);
      setScale(Math.max(0.32, Number(next.toFixed(3))));
    };

    recalc();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(recalc);
    ro.observe(outer);
    ro.observe(inner);
    return () => ro.disconnect();
  }, [children]);

  return (
    <div
      ref={outerRef}
      className={`relative flex h-full min-h-[150px] w-full items-center justify-center overflow-hidden rounded-[14px] border border-[var(--ws-border)] p-3 ${stageClass}`}
      style={{ background: 'var(--ws-preview-stage)' }}
    >
      <div
        ref={innerRef}
        style={{
          transform: `scale(${scale})`,
          transformOrigin: 'center center',
          transitionProperty: 'transform',
          transitionDuration: '160ms',
          transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        {children}
      </div>
    </div>
  );
}

/**
 * Unified Design page merging Layout Editor + Appearance + Position
 * into a balanced, zero-scroll 3-column Bento workspace.
 */
export function DesignPage({
  settings,
  monitors,
  snapshot,
  layouts,
  activeLayout,
  onPatch,
  onResetPosition,
  onSelectLayout,
  onSaveLayout,
  onDeleteLayout,
}: DesignPageProps) {
  const { t } = useI18n();
  const [selectedWidgetId, setSelectedWidgetId] = useState<string | null>(
    activeLayout.widgets[0]?.id ?? null,
  );
  const [category, setCategory] = useState<'all' | WidgetCategory>('all');
  const [previewMode, setPreviewMode] = useState<'compact' | 'expanded'>('compact');
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragLibType, setDragLibType] = useState<WidgetType | null>(null);

  const selectedWidget =
    activeLayout.widgets.find((w) => w.id === selectedWidgetId) ?? null;

  const commit = (patch: Partial<NotchLayout>) => {
    onSaveLayout({
      ...activeLayout,
      ...patch,
      updated_at_ms: Date.now(),
    });
  };

  const addWidget = (type: WidgetType, insertAt?: number) => {
    if (activeLayout.widgets.length >= MAX_WIDGETS) return;
    const entry = WIDGET_CATALOG.find((c) => c.type === type);
    const nextItem: WidgetItem = {
      id: makeId('w'),
      widget_type: type,
      size: 'md',
      style: entry?.defaultStyle ?? 'value',
      accent_color: null,
      show_icon: true,
      show_label: true,
      show_secondary: false,
    };
    const next = [...activeLayout.widgets];
    if (insertAt !== undefined && insertAt >= 0 && insertAt <= next.length) {
      next.splice(insertAt, 0, nextItem);
    } else {
      next.push(nextItem);
    }
    setSelectedWidgetId(nextItem.id);
    commit({ widgets: next });
  };

  const removeWidget = (id: string) => {
    const next = activeLayout.widgets.filter((w) => w.id !== id);
    if (selectedWidgetId === id) {
      setSelectedWidgetId(next[0]?.id ?? null);
    }
    commit({ widgets: next });
  };

  const moveWidget = (from: number, to: number) => {
    if (to < 0 || to >= activeLayout.widgets.length || from === to) return;
    const next = [...activeLayout.widgets];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    commit({ widgets: next });
  };

  const updateWidget = (id: string, patch: Partial<WidgetItem>) => {
    commit({
      widgets: activeLayout.widgets.map((w) => (w.id === id ? { ...w, ...patch } : w)),
    });
  };

  const createNewLayout = () => {
    const id = makeId('layout');
    const created: NotchLayout = {
      id,
      name: `Custom ${layouts.length + 1}`,
      is_builtin: false,
      orientation: 'auto',
      alignment: 'center',
      widgets: [
        {
          id: makeId('w'),
          widget_type: 'cpu_usage',
          size: 'md',
          style: 'ring',
          accent_color: null,
          show_icon: true,
          show_label: true,
          show_secondary: false,
        },
        {
          id: makeId('w'),
          widget_type: 'ram_usage',
          size: 'md',
          style: 'ring',
          accent_color: null,
          show_icon: true,
          show_label: true,
          show_secondary: false,
        },
      ],
      updated_at_ms: Date.now(),
    };
    onSaveLayout(created);
    onSelectLayout(id);
  };

  const cloneCurrentLayout = () => {
    const id = makeId('layout');
    const cloned: NotchLayout = {
      ...activeLayout,
      id,
      name: `${activeLayout.name} Copy`.slice(0, 60),
      is_builtin: false,
      widgets: activeLayout.widgets.map((w) => ({ ...w, id: makeId('w') })),
      updated_at_ms: Date.now(),
    };
    onSaveLayout(cloned);
    onSelectLayout(id);
  };

  const handleDropOnItem = (e: DragEvent<HTMLDivElement>, targetIdx: number) => {
    e.preventDefault();
    if (dragLibType) {
      addWidget(dragLibType, targetIdx);
      setDragLibType(null);
      return;
    }
    if (dragIndex !== null) {
      moveWidget(dragIndex, targetIdx);
      setDragIndex(null);
    }
  };

  const filteredCatalog =
    category === 'all'
      ? WIDGET_CATALOG
      : WIDGET_CATALOG.filter((item) => item.category === category);

  const ap = settings.appearance;
  const patchAp = (partial: Partial<AppearanceStyle>) => {
    onPatch({ appearance: { ...ap, ...partial } });
  };

  const posKey = offsetKey(settings.monitor_name, settings.position);
  const currentOffset: EdgeOffset = settings.position_offsets[posKey] ?? {
    offset_x: 0,
    offset_y: 0,
    custom_x: null,
    custom_y: null,
  };
  const patchOffset = (partial: Partial<EdgeOffset>) => {
    onPatch({
      position_offsets: {
        ...settings.position_offsets,
        [posKey]: { ...currentOffset, ...partial },
      },
    });
  };

  const previewBg = ap.custom_bg_color ?? undefined;
  const previewInnerRadius = Math.max(4, ap.border_radius - ap.padding);
  const notchSurfaceClass =
    settings.theme === 'system'
      ? window.matchMedia?.('(prefers-color-scheme: light)').matches
        ? 'light'
        : 'dark'
      : settings.theme;

  const sliders: {
    label: string;
    valueText: string;
    min: number;
    max: number;
    step: number;
    value: number;
    onChange: (val: number) => void;
  }[] = [
    {
      label: t.studio.scale,
      valueText: `${Math.round(settings.scale * 100)}%`,
      min: 0.7,
      max: 1.6,
      step: 0.05,
      value: settings.scale,
      onChange: (val) => onPatch({ scale: val }),
    },
    {
      label: t.studio.opacity,
      valueText: `${Math.round(settings.opacity * 100)}%`,
      min: 0.4,
      max: 1,
      step: 0.02,
      value: settings.opacity,
      onChange: (val) => onPatch({ opacity: val }),
    },
    {
      label: t.studio.blurIntensity,
      valueText: `${ap.blur_intensity}px`,
      min: 0,
      max: 32,
      step: 1,
      value: ap.blur_intensity,
      onChange: (val) => patchAp({ blur_intensity: val }),
    },
    {
      label: t.studio.borderRadius,
      valueText: `${ap.border_radius}px`,
      min: 8,
      max: 32,
      step: 1,
      value: ap.border_radius,
      onChange: (val) => patchAp({ border_radius: val }),
    },
    {
      label: t.studio.shadowIntensity,
      valueText: `${Math.round(ap.shadow_intensity * 100)}%`,
      min: 0,
      max: 1,
      step: 0.05,
      value: ap.shadow_intensity,
      onChange: (val) => patchAp({ shadow_intensity: val }),
    },
    {
      label: t.studio.animationDuration,
      valueText: `${ap.animation_duration_ms}ms`,
      min: 0,
      max: 600,
      step: 20,
      value: ap.animation_duration_ms,
      onChange: (val) => patchAp({ animation_duration_ms: val }),
    },
    {
      label: t.studio.padding,
      valueText: `${ap.padding}px`,
      min: 4,
      max: 20,
      step: 1,
      value: ap.padding,
      onChange: (val) => patchAp({ padding: val }),
    },
    {
      label: t.studio.spacing,
      valueText: `${ap.spacing}px`,
      min: 4,
      max: 20,
      step: 1,
      value: ap.spacing,
      onChange: (val) => patchAp({ spacing: val }),
    },
    {
      label: t.studio.fontSize,
      valueText: `${ap.font_size}px`,
      min: 9,
      max: 16,
      step: 1,
      value: ap.font_size,
      onChange: (val) => patchAp({ font_size: val }),
    },
    {
      label: t.studio.iconSize,
      valueText: `${ap.icon_size}px`,
      min: 8,
      max: 18,
      step: 1,
      value: ap.icon_size,
      onChange: (val) => patchAp({ icon_size: val }),
    },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col gap-3" data-testid="design-page">
      {/* Compact single-row layout selector toolbar */}
      <div className="ws-card flex shrink-0 flex-wrap items-end gap-2 px-3.5 py-2">
        <label className="min-w-[170px] flex-1 space-y-0.5 text-[10px]">
          <span className="text-[var(--ws-text-muted)]">{t.layoutEditor.activeLayout}</span>
          <select
            aria-label={t.layoutEditor.activeLayout}
            value={activeLayout.id}
            onChange={(e) => onSelectLayout(e.target.value)}
            className="studio-control min-h-[34px] w-full px-2.5 text-xs font-medium"
          >
            {layouts.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </label>

        <label className="min-w-[170px] flex-1 space-y-0.5 text-[10px]">
          <span className="text-[var(--ws-text-muted)]">{t.layoutEditor.layoutName}</span>
          <input
            type="text"
            maxLength={60}
            value={activeLayout.name}
            onChange={(e) => commit({ name: e.target.value })}
            className="studio-control min-h-[34px] w-full px-2.5 text-xs font-medium"
          />
        </label>

        <button
          type="button"
          onClick={createNewLayout}
          className="ws-cta-btn inline-flex min-h-[34px] items-center gap-1 px-3.5 text-xs font-bold"
        >
          <Plus size={13} />
          {t.layoutEditor.newLayout}
        </button>

        <button
          type="button"
          onClick={cloneCurrentLayout}
          className="studio-control inline-flex min-h-[34px] items-center gap-1 px-3 text-xs font-medium"
        >
          <Copy size={13} />
          {t.layoutEditor.cloneLayout}
        </button>

        <button
          type="button"
          disabled={activeLayout.id === 'default'}
          onClick={() => onDeleteLayout(activeLayout.id)}
          className="studio-control inline-flex min-h-[34px] items-center gap-1 px-3 text-xs font-medium text-[var(--ws-rose-text)] disabled:opacity-40"
        >
          <Trash2 size={13} />
          {t.layoutEditor.deleteLayout}
        </button>
      </div>

      {/* Balanced 3-Column Full-Width Bento Grid */}
      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-12">
        {/* Column 1: Live Preview + Position Grid & Offsets */}
        <div className="flex min-h-0 flex-col gap-3 lg:col-span-4">
          <BentoCard
            title={t.layoutEditor.livePreview}
            icon={<Eye size={14} />}
            testId="layout-live-preview"
            className="min-h-0 flex-1"
            bodyClassName="flex min-h-0 flex-col gap-2"
            action={
              <SegmentedPill
                value={previewMode}
                onChange={setPreviewMode}
                options={[
                  { value: 'compact', label: t.layoutEditor.previewCompact },
                  { value: 'expanded', label: t.layoutEditor.previewExpanded },
                ]}
              />
            }
          >
            <div className="grid shrink-0 grid-cols-2 gap-2">
              <select
                aria-label={t.layoutEditor.orientation}
                value={activeLayout.orientation}
                onChange={(e) => commit({ orientation: e.target.value as LayoutOrientation })}
                className="studio-control min-h-[30px] w-full px-2 text-[11px]"
              >
                <option value="auto">{t.layoutEditor.orientAuto}</option>
                <option value="horizontal">{t.layoutEditor.orientHorizontal}</option>
                <option value="vertical">{t.layoutEditor.orientVertical}</option>
              </select>
              <select
                aria-label={t.layoutEditor.alignment}
                value={activeLayout.alignment}
                onChange={(e) => commit({ alignment: e.target.value as LayoutAlignment })}
                className="studio-control min-h-[30px] w-full px-2 text-[11px]"
              >
                <option value="start">{t.layoutEditor.alignStart}</option>
                <option value="center">{t.layoutEditor.alignCenter}</option>
                <option value="end">{t.layoutEditor.alignEnd}</option>
                <option value="space_between">{t.layoutEditor.alignBetween}</option>
              </select>
            </div>

            <div className="min-h-0 flex-1">
              <AutoFitPreviewStage stageClass={notchSurfaceClass}>
                <div
                  style={{
                    opacity: settings.opacity,
                    backgroundColor: previewBg,
                    boxShadow: `0 18px 42px rgba(0, 0, 0, ${ap.shadow_intensity.toFixed(2)})`,
                    ['--radius-outer' as string]: `${ap.border_radius}px`,
                    ['--radius-inner' as string]: `${previewInnerRadius}px`,
                  }}
                  className={`${notchSurfaceClass} notch-shell relative rounded-[var(--radius-outer)] border border-[var(--border-subtle)]`}
                >
                  {previewMode === 'compact' ? (
                    <>
                      <InverseFillets
                        position="custom_floating"
                        fill={previewBg ?? 'var(--surface-notch)'}
                      />
                      <CompactNotch
                        settings={settings}
                        snapshot={snapshot}
                        layout={activeLayout}
                        onExpand={() => setPreviewMode('expanded')}
                        onOpenStudio={() => {}}
                      />
                    </>
                  ) : (
                    <ExpandedDashboard
                      settings={settings}
                      snapshot={snapshot}
                      error={null}
                      onToggleKeepOpen={() => {}}
                      onOpenStudio={() => {}}
                      onCollapse={() => setPreviewMode('compact')}
                      onRetry={() => {}}
                      onEnableDemo={() => {}}
                    />
                  )}
                </div>
              </AutoFitPreviewStage>
            </div>
          </BentoCard>

          <BentoCard
            title={t.studio.positionLabel}
            icon={<Move size={14} />}
            className="shrink-0"
            bodyClassName="space-y-2"
            action={
              <button
                type="button"
                onClick={onResetPosition}
                className="studio-control inline-flex min-h-[28px] items-center gap-1 px-2 text-[10px] font-medium"
              >
                <RotateCcw size={11} />
                {t.studio.resetPosition}
              </button>
            }
          >
            <div
              className="grid grid-cols-3 gap-1.5 rounded-[14px] border border-[var(--ws-border-strong)] p-2"
              style={{ background: 'var(--ws-preview-stage)' }}
            >
              {POSITION_GRID.map((pos) => {
                const active = settings.position === pos;
                return (
                  <button
                    key={pos}
                    type="button"
                    onClick={() => onPatch({ position: pos })}
                    className={`ws-tile flex min-h-[34px] cursor-pointer items-center justify-center px-1.5 text-[10px] font-semibold ${
                      active
                        ? 'ws-glow-emerald text-[var(--ws-accent-bright)]'
                        : 'text-[var(--ws-text-secondary)] hover:text-[var(--ws-text-primary)]'
                    }`}
                  >
                    {t.positions[pos]}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-[1.4fr_0.8fr_0.8fr] gap-1.5 text-[10px]">
              <select
                aria-label={t.studio.monitorLabel}
                value={settings.monitor_name ?? ''}
                onChange={(e) => onPatch({ monitor_name: e.target.value || null })}
                className="studio-control min-h-[32px] w-full px-2 text-[11px]"
              >
                <option value="">{t.studio.primaryMonitor}</option>
                {monitors.map((m) => (
                  <option key={m.name} value={m.name}>
                    {m.name} ({Math.round(m.scale_factor * 100)}%)
                  </option>
                ))}
              </select>
              <input
                type="number"
                dir="ltr"
                aria-label={t.studio.offsetX}
                title={t.studio.offsetX}
                value={currentOffset.offset_x}
                onChange={(e) => patchOffset({ offset_x: Number(e.target.value) || 0 })}
                className="studio-control telemetry-value min-h-[32px] w-full px-2 text-[11px]"
                placeholder="X"
              />
              <input
                type="number"
                dir="ltr"
                aria-label={t.studio.offsetY}
                title={t.studio.offsetY}
                value={currentOffset.offset_y}
                onChange={(e) => patchOffset({ offset_y: Number(e.target.value) || 0 })}
                className="studio-control telemetry-value min-h-[32px] w-full px-2 text-[11px]"
                placeholder="Y"
              />
            </div>

            <div className="ws-tile flex min-h-[36px] items-center justify-between px-3 text-xs font-medium text-[var(--ws-text-primary)]">
              <span>{t.studio.lockPosition}</span>
              <ToggleSwitch
                ariaLabel={t.studio.lockPosition}
                checked={settings.lock_position}
                onChange={(checked) => onPatch({ lock_position: checked })}
              />
            </div>
          </BentoCard>
        </div>

        {/* Column 2: Active Widgets + Inspector + 17-Widget Library */}
        <div className="flex min-h-0 flex-col gap-3 lg:col-span-4">
          <BentoCard
            title={`${t.layoutEditor.activeWidgets} (${activeLayout.widgets.length}/${MAX_WIDGETS})`}
            icon={<LayoutGrid size={14} />}
            className="min-h-0 flex-[1.05]"
            bodyClassName="min-h-0 overflow-y-auto pr-0.5"
          >
            <div
              className="space-y-1.5"
              data-testid="active-widget-list"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (dragLibType) {
                  addWidget(dragLibType);
                  setDragLibType(null);
                }
              }}
            >
              {activeLayout.widgets.map((w, idx) => {
                const selected = w.id === selectedWidgetId;
                const catalog = WIDGET_CATALOG.find((c) => c.type === w.widget_type);
                const dotColor = catalog ? settings.sensor_colors[catalog.colorKey] : 'var(--ws-accent)';
                return (
                  <div
                    key={w.id}
                    draggable
                    onDragStart={() => {
                      setDragIndex(idx);
                      setDragLibType(null);
                    }}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => handleDropOnItem(e, idx)}
                    onClick={() => setSelectedWidgetId(w.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') setSelectedWidgetId(w.id);
                    }}
                    className={`ws-tile flex min-h-[38px] cursor-grab items-center justify-between gap-2 px-2.5 py-1 text-[11px] ${
                      selected ? 'ws-glow-emerald' : ''
                    }`}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: dotColor }}
                        aria-hidden="true"
                      />
                      <span className="truncate font-semibold text-[var(--ws-text-primary)]">
                        {t.widgets[w.widget_type]}
                      </span>
                      <span className="text-[9.5px] uppercase text-[var(--ws-text-muted)]">
                        {w.size}·{w.style}
                      </span>
                    </div>
                    <div className="flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        aria-label={t.layoutEditor.moveUp}
                        disabled={idx === 0}
                        onClick={() => moveWidget(idx, idx - 1)}
                        className="studio-control flex h-[28px] w-[28px] min-h-[28px] min-w-[28px] items-center justify-center p-0 disabled:opacity-35"
                      >
                        <ArrowUp size={12} />
                      </button>
                      <button
                        type="button"
                        aria-label={t.layoutEditor.moveDown}
                        disabled={idx === activeLayout.widgets.length - 1}
                        onClick={() => moveWidget(idx, idx + 1)}
                        className="studio-control flex h-[28px] w-[28px] min-h-[28px] min-w-[28px] items-center justify-center p-0 disabled:opacity-35"
                      >
                        <ArrowDown size={12} />
                      </button>
                      <button
                        type="button"
                        aria-label={t.layoutEditor.removeWidget}
                        onClick={() => removeWidget(w.id)}
                        className="studio-control flex h-[28px] w-[28px] min-h-[28px] min-w-[28px] items-center justify-center p-0 text-[var(--ws-rose-text)]"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </BentoCard>

          <BentoCard
            title={t.layoutEditor.inspectorTitle}
            icon={<SlidersHorizontal size={14} />}
            className="shrink-0"
          >
            {!selectedWidget ? (
              <p className="py-2 text-center text-[11px] text-[var(--ws-text-muted)]">
                {t.layoutEditor.selectWidgetHint}
              </p>
            ) : (
              <div className="space-y-2 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center rounded-full bg-[var(--ws-accent-soft)] px-2.5 py-0.5 font-semibold text-[var(--ws-accent-bright)]">
                    {t.widgets[selectedWidget.widget_type]}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="color"
                      aria-label={t.layoutEditor.accentOverride}
                      value={selectedWidget.accent_color ?? settings.appearance.accent_color}
                      onChange={(e) =>
                        updateWidget(selectedWidget.id, { accent_color: e.target.value })
                      }
                      className="h-6 w-7 cursor-pointer rounded border-0 bg-transparent"
                    />
                    <button
                      type="button"
                      onClick={() => updateWidget(selectedWidget.id, { accent_color: null })}
                      className="studio-control inline-flex min-h-[26px] items-center gap-1 px-2 text-[10px]"
                    >
                      <RotateCcw size={10} />
                      {t.layoutEditor.clearColor}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <SegmentedPill
                    ariaLabel={t.layoutEditor.size}
                    value={selectedWidget.size}
                    onChange={(next) =>
                      updateWidget(selectedWidget.id, { size: next as WidgetSize })
                    }
                    className="w-full justify-between"
                    options={[
                      { value: 'sm', label: 'SM' },
                      { value: 'md', label: 'MD' },
                      { value: 'lg', label: 'LG' },
                    ]}
                  />
                  <SegmentedPill
                    ariaLabel={t.layoutEditor.style}
                    value={selectedWidget.style}
                    onChange={(next) =>
                      updateWidget(selectedWidget.id, { style: next as WidgetDisplayStyle })
                    }
                    className="w-full justify-between"
                    options={[
                      { value: 'ring', label: t.layoutEditor.styleRing },
                      { value: 'value', label: t.layoutEditor.styleValue },
                      { value: 'bar', label: t.layoutEditor.styleBar },
                    ]}
                  />
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      ['show_icon', t.layoutEditor.showIcon],
                      ['show_label', t.layoutEditor.showLabel],
                      ['show_secondary', t.layoutEditor.showSecondary],
                    ] as const
                  ).map(([key, label]) => (
                    <div
                      key={key}
                      className="ws-tile flex min-h-[34px] items-center justify-between gap-1 px-2 text-[10px] font-medium text-[var(--ws-text-primary)]"
                    >
                      <span className="truncate">{label}</span>
                      <ToggleSwitch
                        ariaLabel={label}
                        checked={selectedWidget[key]}
                        onChange={(checked) => updateWidget(selectedWidget.id, { [key]: checked })}
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </BentoCard>

          <BentoCard
            title={t.layoutEditor.libraryTitle}
            icon={<Plus size={14} />}
            className="min-h-0 flex-1"
            bodyClassName="flex min-h-0 flex-col gap-2"
          >
            <div className="flex shrink-0 flex-wrap gap-0.5 rounded-full border border-[var(--ws-border)] bg-[var(--ws-control-bg)] p-0.5">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`min-h-[24px] cursor-pointer rounded-full px-2 text-[9.5px] font-semibold ${
                    category === cat
                      ? 'bg-[var(--ws-nav-active-bg)] text-[var(--ws-nav-active-fg)]'
                      : 'text-[var(--ws-text-secondary)]'
                  }`}
                >
                  {cat === 'all' ? t.layoutEditor.allCategories : t.categories[cat]}
                </button>
              ))}
            </div>
            <div
              className="grid min-h-0 flex-1 grid-cols-3 gap-1.5 overflow-y-auto"
              data-testid="widget-library"
            >
              {filteredCatalog.map((entry) => (
                <button
                  key={entry.type}
                  type="button"
                  draggable
                  onDragStart={() => {
                    setDragLibType(entry.type);
                    setDragIndex(null);
                  }}
                  disabled={activeLayout.widgets.length >= MAX_WIDGETS}
                  onClick={() => addWidget(entry.type)}
                  className="ws-tile flex min-h-[34px] cursor-pointer items-center justify-between gap-1 px-2 text-start text-[10px] font-semibold hover:border-[var(--ws-border-strong)] disabled:opacity-40"
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span
                      className="h-1.5 w-1.5 shrink-0 rounded-full"
                      style={{ backgroundColor: settings.sensor_colors[entry.colorKey] }}
                      aria-hidden="true"
                    />
                    <span className="truncate text-[var(--ws-text-primary)]">
                      {t.widgets[entry.type]}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </BentoCard>
        </div>

        {/* Column 3: Notch Theme + Sensor Colors + 10 Appearance Sliders */}
        <div className="flex min-h-0 flex-col gap-3 lg:col-span-4" data-testid="appearance-tab">
          <BentoCard
            title={t.studio.theme}
            subtitle={t.workspace.notchSurfaceTheme}
            icon={<Palette size={14} />}
            className="shrink-0"
            bodyClassName="space-y-2"
          >
            <SegmentedPill
              ariaLabel={t.studio.theme}
              value={settings.theme}
              onChange={(mode) => onPatch({ theme: mode })}
              size="md"
              className="w-full justify-between"
              options={[
                { value: 'dark', label: t.studio.themeDark },
                { value: 'light', label: t.studio.themeLight },
                { value: 'system', label: t.studio.themeSystem },
              ]}
            />

            <div className="grid grid-cols-2 gap-1.5">
              <div className="ws-tile flex min-h-[38px] items-center justify-between gap-1.5 px-2.5 text-[11px]">
                <span className="truncate font-medium text-[var(--ws-text-primary)]">
                  {t.studio.customBg}
                </span>
                <div className="flex items-center gap-1.5">
                  <ToggleSwitch
                    ariaLabel={t.studio.customBg}
                    checked={ap.custom_bg_color !== null}
                    onChange={(checked) =>
                      patchAp({ custom_bg_color: checked ? '#09090B' : null })
                    }
                  />
                  {ap.custom_bg_color !== null && (
                    <input
                      type="color"
                      aria-label={t.studio.customBg}
                      value={ap.custom_bg_color}
                      onChange={(e) => patchAp({ custom_bg_color: e.target.value })}
                      className="h-6 w-6 cursor-pointer rounded border-0 bg-transparent"
                    />
                  )}
                </div>
              </div>

              <div className="ws-tile flex min-h-[38px] items-center justify-between gap-1.5 px-2.5 text-[11px]">
                <span className="truncate font-medium text-[var(--ws-text-primary)]">
                  {t.studio.globalAccent}
                </span>
                <input
                  type="color"
                  aria-label={t.studio.globalAccent}
                  value={ap.accent_color}
                  onChange={(e) => patchAp({ accent_color: e.target.value })}
                  className="h-6 w-7 cursor-pointer rounded border-0 bg-transparent"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1.5 pt-0.5">
              {(['cpu', 'ram', 'gpu', 'network', 'temperature', 'disk'] as const).map((key) => (
                <label
                  key={key}
                  className="ws-tile flex min-h-[34px] items-center justify-between px-2.5 text-[10px] font-semibold text-[var(--ws-text-primary)]"
                >
                  <span className="uppercase">{key}</span>
                  <input
                    type="color"
                    value={settings.sensor_colors[key]}
                    onChange={(e) =>
                      onPatch({
                        sensor_colors: {
                          ...settings.sensor_colors,
                          [key]: e.target.value,
                        },
                      })
                    }
                    className="h-5 w-6 cursor-pointer rounded border-0 bg-transparent"
                  />
                </label>
              ))}
            </div>
          </BentoCard>

          <BentoCard
            title={t.tabs.appearance}
            icon={<SlidersHorizontal size={14} />}
            className="min-h-0 flex-1"
            bodyClassName="flex min-h-0 flex-col justify-between gap-2"
          >
            <div className="grid grid-cols-2 gap-2">
              {sliders.map((sl) => (
                <label key={sl.label} className="ws-tile space-y-1 p-2 text-[10.5px]">
                  <span className="flex justify-between gap-1 text-[var(--ws-text-secondary)]">
                    <span className="truncate">{sl.label}</span>
                    <span className="telemetry-value shrink-0 font-semibold text-[var(--ws-text-primary)]">
                      {sl.valueText}
                    </span>
                  </span>
                  <input
                    type="range"
                    min={sl.min}
                    max={sl.max}
                    step={sl.step}
                    value={sl.value}
                    onChange={(e) => sl.onChange(Number(e.target.value))}
                    className="w-full accent-emerald-500"
                  />
                </label>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2 border-t border-[var(--ws-border)] pt-2">
              <label className="space-y-0.5 text-[10px]">
                <span className="text-[var(--ws-text-secondary)]">{t.studio.widthOverride}</span>
                <input
                  type="number"
                  min={60}
                  max={480}
                  placeholder={t.studio.autoSize}
                  value={ap.notch_width_override ?? ''}
                  onChange={(e) =>
                    patchAp({
                      notch_width_override: e.target.value ? Number(e.target.value) : null,
                    })
                  }
                  className="studio-control telemetry-value min-h-[34px] w-full px-2.5 text-xs"
                />
              </label>
              <label className="space-y-0.5 text-[10px]">
                <span className="text-[var(--ws-text-secondary)]">{t.studio.heightOverride}</span>
                <input
                  type="number"
                  min={40}
                  max={600}
                  placeholder={t.studio.autoSize}
                  value={ap.notch_height_override ?? ''}
                  onChange={(e) =>
                    patchAp({
                      notch_height_override: e.target.value ? Number(e.target.value) : null,
                    })
                  }
                  className="studio-control telemetry-value min-h-[34px] w-full px-2.5 text-xs"
                />
              </label>
            </div>
          </BentoCard>
        </div>
      </div>
    </div>
  );
}
