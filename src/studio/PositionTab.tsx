import { Monitor, Move, RotateCcw } from 'lucide-react';
import type { AppSettings, EdgeOffset, MonitorInfo, NotchPosition } from '../types';
import { getEdgeSlideAxis, resolveEdgeRatio } from '../lib/edgePosition';
import { useI18n } from '../i18n';
import { BentoCard, ToggleSwitch } from '../components/ui/WorkspacePrimitives';

interface PositionTabProps {
  settings: AppSettings;
  monitors: MonitorInfo[];
  onPatch: (partial: Partial<AppSettings>) => void;
  onResetPosition: () => void;
}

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

function offsetKey(monitorName: string | null, pos: NotchPosition): string {
  return `${monitorName ?? 'primary'}::${pos}`;
}

export function PositionTab({
  settings,
  monitors,
  onPatch,
  onResetPosition,
}: PositionTabProps) {
  const { t } = useI18n();
  const key = offsetKey(settings.monitor_name, settings.position);
  const current: EdgeOffset = settings.position_offsets[key] ?? {
    offset_x: 0,
    offset_y: 0,
    custom_x: null,
    custom_y: null,
    edge_ratio: null,
  };
  const axis = getEdgeSlideAxis(settings.position);
  const edgeRatioPct = Math.round(resolveEdgeRatio(settings.position, current) * 100);
  const startLabel =
    axis === 'vertical' ? t.studio.edgeStartVertical : t.studio.edgeStartHorizontal;
  const endLabel = axis === 'vertical' ? t.studio.edgeEndVertical : t.studio.edgeEndHorizontal;

  const patchOffset = (partial: Partial<EdgeOffset>) => {
    onPatch({
      position_offsets: {
        ...settings.position_offsets,
        [key]: { ...current, ...partial },
      },
    });
  };

  return (
    <div className="grid h-full min-h-0 gap-3.5 xl:grid-cols-12" data-testid="position-tab">
      <BentoCard
        title={t.studio.positionLabel}
        icon={<Move size={14} />}
        className="min-h-0 xl:col-span-7"
        bodyClassName="flex min-h-0 flex-col justify-center"
      >
        <div
          className="flex h-full min-h-[260px] flex-col justify-center rounded-[20px] border-2 border-[var(--ws-border-strong)] p-4"
          style={{ background: 'var(--ws-preview-stage)' }}
        >
          <div className="grid grid-cols-3 gap-2.5">
            {POSITION_GRID.map((pos) => {
              const active = settings.position === pos;
              return (
                <button
                  key={pos}
                  type="button"
                  onClick={() => onPatch({ position: pos })}
                  className={`ws-tile flex min-h-[72px] cursor-pointer items-center justify-center px-3 py-2 text-xs font-semibold ${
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
        </div>
      </BentoCard>

      <BentoCard
        title={t.studio.monitorLabel}
        icon={<Monitor size={14} />}
        className="min-h-0 xl:col-span-5"
      >
        <div className="space-y-4">
          <label className="block space-y-1.5 text-xs">
            <span className="font-medium text-[var(--ws-text-secondary)]">
              {t.studio.monitorLabel}
            </span>
            <select
              value={settings.monitor_name ?? ''}
              onChange={(e) => onPatch({ monitor_name: e.target.value || null })}
              className="studio-control w-full px-3 text-sm"
            >
              <option value="">{t.studio.primaryMonitor}</option>
              {monitors.map((m) => (
                <option key={m.name} value={m.name}>
                  {m.name} ({m.width}×{m.height} · {Math.round(m.scale_factor * 100)}%)
                </option>
              ))}
            </select>
          </label>

          {axis !== 'free' && (
            <div className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="edge-position-slider"
                  className="font-medium text-[var(--ws-text-secondary)]"
                >
                  {t.studio.edgePosition}
                </label>
                <span className="telemetry-value font-semibold text-[var(--ws-text-primary)]">
                  {edgeRatioPct}%
                  {edgeRatioPct === 50 ? ` · ${t.studio.edgeCenter}` : ''}
                </span>
              </div>
              <input
                id="edge-position-slider"
                type="range"
                min={0}
                max={100}
                step={1}
                value={edgeRatioPct}
                onChange={(e) => patchOffset({ edge_ratio: Number(e.target.value) / 100 })}
                className="w-full accent-[var(--ws-accent)]"
              />
              <div className="flex items-center justify-between text-[11px] text-[var(--ws-text-secondary)]">
                <span>{startLabel}</span>
                <span>{endLabel}</span>
              </div>
              <p className="text-[11px] leading-relaxed text-[var(--ws-text-secondary)]">
                {t.studio.dragHint}
              </p>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1 text-xs">
              <span className="text-[var(--ws-text-secondary)]">{t.studio.offsetX}</span>
              <input
                type="number"
                dir="ltr"
                value={current.offset_x}
                onChange={(e) => patchOffset({ offset_x: Number(e.target.value) || 0 })}
                className="studio-control telemetry-value w-full px-3 text-sm"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-[var(--ws-text-secondary)]">{t.studio.offsetY}</span>
              <input
                type="number"
                dir="ltr"
                value={current.offset_y}
                onChange={(e) => patchOffset({ offset_y: Number(e.target.value) || 0 })}
                className="studio-control telemetry-value w-full px-3 text-sm"
              />
            </label>
          </div>

          <div className="ws-tile flex min-h-[48px] items-center justify-between gap-3 px-4 text-sm font-medium text-[var(--ws-text-primary)]">
            <span>{t.studio.lockPosition}</span>
            <ToggleSwitch
              ariaLabel={t.studio.lockPosition}
              checked={settings.lock_position}
              onChange={(checked) => onPatch({ lock_position: checked })}
            />
          </div>

          <button
            type="button"
            onClick={onResetPosition}
            className="studio-control inline-flex w-full items-center justify-center gap-2 px-4 text-sm font-semibold"
          >
            <RotateCcw size={15} />
            {t.studio.resetPosition}
          </button>
        </div>
      </BentoCard>
    </div>
  );
}
