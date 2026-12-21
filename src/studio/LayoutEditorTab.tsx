import { useEffect, useRef, useState, type DragEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  LayoutGrid,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import {
  WIDGET_CATALOG,
  type AppSettings,
  type HardwareSnapshot,
  type LayoutAlignment,
  type LayoutOrientation,
  type NotchLayout,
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

interface LayoutEditorTabProps {
  settings: AppSettings;
  snapshot: HardwareSnapshot | null;
  layouts: NotchLayout[];
  activeLayout: NotchLayout;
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

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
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
      const availW = Math.max(120, outer.clientWidth - 28);
      const availH = Math.max(100, outer.clientHeight - 28);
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
      className={`relative flex h-full min-h-[168px] w-full items-center justify-center overflow-hidden rounded-[16px] border border-[var(--ws-border)] p-3.5 ${stageClass}`}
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

export function LayoutEditorTab({
  settings,
  snapshot,
  layouts,
  activeLayout,
  onSelectLayout,
  onSaveLayout,
  onDeleteLayout,
}: LayoutEditorTabProps) {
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
  const previewBg = ap.custom_bg_color ?? undefined;
  const previewInnerRadius = Math.max(4, ap.border_radius - ap.padding);
  const notchSurfaceClass =
    settings.theme === 'system'
      ? window.matchMedia?.('(prefers-color-scheme: light)').matches
        ? 'light'
        : 'dark'
      : settings.theme;

  return (
    <div className="flex h-full min-h-0 flex-col gap-3" data-testid="layout-editor-tab">
      {/* Compact single-row layout toolbar */}
      <div className="ws-card flex shrink-0 flex-wrap items-end gap-2.5 px-4 py-2.5">
        <label className="min-w-[180px] flex-1 space-y-0.5 text-[11px]">
          <span className="text-[var(--ws-text-secondary)]">{t.layoutEditor.activeLayout}</span>
          <select
            aria-label={t.layoutEditor.activeLayout}
            value={activeLayout.id}
            onChange={(e) => onSelectLayout(e.target.value)}
            className="studio-control min-h-[36px] w-full px-3 text-xs font-medium"
          >
            {layouts.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </label>

        <label className="min-w-[180px] flex-1 space-y-0.5 text-[11px]">
          <span className="text-[var(--ws-text-secondary)]">{t.layoutEditor.layoutName}</span>
          <input
            type="text"
            maxLength={60}
            value={activeLayout.name}
            onChange={(e) => commit({ name: e.target.value })}
            className="studio-control min-h-[36px] w-full px-3 text-xs font-medium"
          />
        </label>

        <button
          type="button"
          onClick={createNewLayout}
          className="ws-cta-btn inline-flex min-h-[36px] items-center gap-1.5 px-4 text-xs font-bold"
        >
          <Plus size={14} />
          {t.layoutEditor.newLayout}
        </button>

        <button
          type="button"
          onClick={cloneCurrentLayout}
          className="studio-control inline-flex min-h-[36px] items-center gap-1.5 px-3.5 text-xs font-medium"
        >
          <Copy size={13} />
          {t.layoutEditor.cloneLayout}
        </button>

        <button
          type="button"
          disabled={activeLayout.id === 'default'}
          onClick={() => onDeleteLayout(activeLayout.id)}
          className="studio-control inline-flex min-h-[36px] items-center gap-1.5 px-3.5 text-xs font-medium text-[var(--ws-rose-text)] disabled:opacity-40"
        >
          <Trash2 size={13} />
          {t.layoutEditor.deleteLayout}
        </button>
      </div>

      {/* Balanced 3-Column Full-Width Zero-Scroll Workspace */}
      <div className="grid min-h-0 flex-1 gap-3.5 lg:grid-cols-12">
        {/* Column 1: Auto Scale-to-Fit Live Preview + Widget Settings */}
        <div className="flex min-h-0 flex-col gap-3.5 lg:col-span-4">
          <BentoCard
            title={t.layoutEditor.livePreview}
            icon={<Eye size={14} />}
            testId="layout-live-preview"
            className="min-h-0 flex-1"
            bodyClassName="flex min-h-0 flex-col gap-2.5"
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
              <label className="space-y-0.5 text-[10px]">
                <span className="text-[var(--ws-text-muted)]">{t.layoutEditor.orientation}</span>
                <select
                  aria-label={t.layoutEditor.orientation}
                  value={activeLayout.orientation}
                  onChange={(e) => commit({ orientation: e.target.value as LayoutOrientation })}
                  className="studio-control min-h-[32px] w-full px-2 text-xs"
                >
                  <option value="auto">{t.layoutEditor.orientAuto}</option>
                  <option value="horizontal">{t.layoutEditor.orientHorizontal}</option>
                  <option value="vertical">{t.layoutEditor.orientVertical}</option>
                </select>
              </label>
              <label className="space-y-0.5 text-[10px]">
                <span className="text-[var(--ws-text-muted)]">{t.layoutEditor.alignment}</span>
                <select
                  aria-label={t.layoutEditor.alignment}
                  value={activeLayout.alignment}
                  onChange={(e) => commit({ alignment: e.target.value as LayoutAlignment })}
                  className="studio-control min-h-[32px] w-full px-2 text-xs"
                >
                  <option value="start">{t.layoutEditor.alignStart}</option>
                  <option value="center">{t.layoutEditor.alignCenter}</option>
                  <option value="end">{t.layoutEditor.alignEnd}</option>
                  <option value="space_between">{t.layoutEditor.alignBetween}</option>
                </select>
              </label>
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
            title={t.layoutEditor.inspectorTitle}
            icon={<SlidersHorizontal size={14} />}
            className="shrink-0"
          >
            {!selectedWidget ? (
              <p className="py-3 text-center text-xs text-[var(--ws-text-muted)]">
                {t.layoutEditor.selectWidgetHint}
              </p>
            ) : (
              <div className="space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center rounded-full bg-[var(--ws-accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--ws-accent-bright)]">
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
                      className="h-7 w-8 cursor-pointer rounded border-0 bg-transparent"
                    />
                    <button
                      type="button"
                      onClick={() => updateWidget(selectedWidget.id, { accent_color: null })}
                      className="studio-control inline-flex min-h-[30px] items-center gap-1 px-2 text-[10px]"
                    >
                      <RotateCcw size={11} />
                      {t.layoutEditor.clearColor}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <span className="block text-[10px] text-[var(--ws-text-secondary)]">
                      {t.layoutEditor.size}
                    </span>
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
                  </div>
                  <div className="space-y-1">
                    <span className="block text-[10px] text-[var(--ws-text-secondary)]">
                      {t.layoutEditor.style}
                    </span>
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
                      className="ws-tile flex min-h-[38px] items-center justify-between gap-1 px-2 text-[10px] font-medium text-[var(--ws-text-primary)]"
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
        </div>

        {/* Column 2: Active Widgets */}
        <BentoCard
          title={`${t.layoutEditor.activeWidgets} (${activeLayout.widgets.length}/${MAX_WIDGETS})`}
          subtitle={t.layoutEditor.dropHint}
          icon={<LayoutGrid size={14} />}
          className="min-h-0 lg:col-span-4"
          bodyClassName="min-h-0 overflow-y-auto pr-0.5"
        >
          <div
            className="space-y-2"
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
                  className={`ws-tile flex min-h-[48px] cursor-grab items-center justify-between gap-2.5 px-3 py-1.5 text-xs ${
                    selected ? 'ws-glow-emerald' : ''
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{
                        backgroundColor: dotColor,
                        boxShadow: `0 0 8px ${dotColor}66`,
                      }}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold text-[var(--ws-text-primary)]">
                        {t.widgets[w.widget_type]}
                      </div>
                      <div className="text-[10px] uppercase text-[var(--ws-text-muted)]">
                        {w.size} · {w.style}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      aria-label={t.layoutEditor.moveUp}
                      disabled={idx === 0}
                      onClick={() => moveWidget(idx, idx - 1)}
                      className="studio-control flex h-[32px] w-[32px] min-w-[32px] min-h-[32px] items-center justify-center p-0 disabled:opacity-35"
                    >
                      <ArrowUp size={13} />
                    </button>
                    <button
                      type="button"
                      aria-label={t.layoutEditor.moveDown}
                      disabled={idx === activeLayout.widgets.length - 1}
                      onClick={() => moveWidget(idx, idx + 1)}
                      className="studio-control flex h-[32px] w-[32px] min-w-[32px] min-h-[32px] items-center justify-center p-0 disabled:opacity-35"
                    >
                      <ArrowDown size={13} />
                    </button>
                    <button
                      type="button"
                      aria-label={t.layoutEditor.removeWidget}
                      onClick={() => removeWidget(w.id)}
                      className="studio-control flex h-[32px] w-[32px] min-w-[32px] min-h-[32px] items-center justify-center p-0 text-[var(--ws-rose-text)]"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </BentoCard>

        {/* Column 3: 17-Widget Library */}
        <BentoCard
          title={t.layoutEditor.libraryTitle}
          icon={<Plus size={14} />}
          className="min-h-0 lg:col-span-4"
          bodyClassName="flex min-h-0 flex-col gap-2.5"
        >
          <div className="flex shrink-0 flex-wrap gap-1 rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-control-bg)] p-1">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`min-h-[28px] cursor-pointer rounded-full px-2.5 text-[10.5px] font-semibold ${
                  category === cat
                    ? 'bg-[var(--ws-nav-active-bg)] text-[var(--ws-nav-active-fg)] shadow-sm'
                    : 'text-[var(--ws-text-secondary)] hover:text-[var(--ws-text-primary)]'
                }`}
              >
                {cat === 'all' ? t.layoutEditor.allCategories : t.categories[cat]}
              </button>
            ))}
          </div>

          {activeLayout.widgets.length >= MAX_WIDGETS && (
            <p className="shrink-0 text-[11px] font-medium text-[var(--ws-amber-text)]">
              {t.layoutEditor.maxReached}
            </p>
          )}

          <div
            className="grid min-h-0 flex-1 auto-rows-fr grid-cols-2 gap-2 overflow-y-auto"
            data-testid="widget-library"
          >
            {filteredCatalog.map((entry) => {
              const dotColor = settings.sensor_colors[entry.colorKey];
              return (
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
                  className="ws-tile flex min-h-[44px] cursor-pointer items-center justify-between gap-2 px-3 py-2 text-start text-xs font-medium hover:border-[var(--ws-border-strong)] disabled:opacity-40"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: dotColor }}
                      aria-hidden="true"
                    />
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate font-semibold text-[var(--ws-text-primary)]">
                        {t.widgets[entry.type]}
                      </span>
                      <span className="text-[9.5px] uppercase text-[var(--ws-text-muted)]">
                        {t.categories[entry.category]}
                      </span>
                    </span>
                  </span>
                  <Plus size={13} className="shrink-0 text-[var(--ws-accent-bright)]" />
                </button>
              );
            })}
          </div>
        </BentoCard>
      </div>
    </div>
  );
}
