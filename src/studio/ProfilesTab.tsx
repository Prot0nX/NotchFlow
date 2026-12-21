import { useState } from 'react';
import { Check, Copy, Download, FileJson, Layers, Plus, Trash2, Upload } from 'lucide-react';
import type { AppSettings, NotchLayout, NotchProfile } from '../types';
import { useI18n } from '../i18n';
import { BentoCard } from '../components/ui/WorkspacePrimitives';

interface ProfilesTabProps {
  settings: AppSettings;
  activeLayout: NotchLayout;
  profiles: NotchProfile[];
  onApplyProfile: (id: string) => void;
  onSaveProfile: (profile: NotchProfile) => void;
  onDeleteProfile: (id: string) => void;
  onExportJson: (id: string) => Promise<string>;
  onImportJson: (rawJson: string) => Promise<NotchProfile>;
}

function makeProfileId(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
  return `${slug || 'profile'}-${Date.now().toString(36)}`;
}

export function ProfilesTab({
  settings,
  activeLayout,
  profiles,
  onApplyProfile,
  onSaveProfile,
  onDeleteProfile,
  onExportJson,
  onImportJson,
}: ProfilesTabProps) {
  const { t } = useI18n();
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [jsonBuffer, setJsonBuffer] = useState('');
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const handleCreate = () => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    const id = makeProfileId(trimmed);
    const created: NotchProfile = {
      id,
      name: trimmed.slice(0, 60),
      description: newDesc.trim().slice(0, 200),
      preset_kind: 'custom',
      is_builtin: false,
      position: settings.position,
      layout: { ...activeLayout, id: `${id}-layout`, is_builtin: false },
      sensor_colors: settings.sensor_colors,
      appearance: settings.appearance,
      polling_interval_ms: settings.polling_interval_ms,
      ui_refresh_ms: settings.ui_refresh_ms,
      temp_unit: settings.temp_unit,
      network_unit: settings.network_unit,
      alerts: settings.alerts,
      updated_at_ms: Date.now(),
    };
    onSaveProfile(created);
    setNewName('');
    setNewDesc('');
  };

  const handleExport = async (id: string) => {
    try {
      const json = await onExportJson(id);
      setJsonBuffer(json);
      setFeedback(null);
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : t.profiles.invalidJson,
      });
    }
  };

  const handleImport = async () => {
    if (!jsonBuffer.trim()) return;
    try {
      await onImportJson(jsonBuffer);
      setFeedback({ kind: 'ok', text: t.profiles.importSuccess });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : t.profiles.invalidJson,
      });
    }
  };

  const handleCopy = async () => {
    if (!jsonBuffer) return;
    try {
      await navigator.clipboard?.writeText(jsonBuffer);
      setFeedback({ kind: 'ok', text: t.profiles.copied });
    } catch {
      // Clipboard may be unavailable in test environments.
    }
  };

  return (
    <div className="grid h-full min-h-0 gap-3.5 lg:grid-cols-12" data-testid="profiles-tab">
      <BentoCard
        title={t.profiles.title}
        subtitle={t.profiles.subtitle}
        icon={<Layers size={14} />}
        className="min-h-0 lg:col-span-8"
        bodyClassName="min-h-0 overflow-y-auto"
      >
        <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3" data-testid="profiles-grid">
          {profiles.map((p) => {
            const isActive = settings.active_profile_id === p.id;
            return (
              <section
                key={p.id}
                className={`ws-tile flex flex-col justify-between gap-2 p-3 ${
                  isActive ? 'ws-glow-emerald' : ''
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="truncate text-xs font-semibold text-[var(--ws-text-primary)]">
                      {p.name}
                    </h3>
                    {isActive && (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-[var(--ws-accent)] px-1.5 py-0.5 text-[9px] font-bold text-[var(--ws-accent-fg)]">
                        <Check size={9} />
                        {t.profiles.active}
                      </span>
                    )}
                  </div>
                  <p className="line-clamp-2 text-[10.5px] text-[var(--ws-text-secondary)]">
                    {p.description}
                  </p>
                  <div className="telemetry-value text-[10px] text-[var(--ws-text-muted)]">
                    {p.layout.widgets.length} {t.profiles.widgetsLabel} · {p.polling_interval_ms}ms ·{' '}
                    {t.positions[p.position]}
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onApplyProfile(p.id)}
                    className="studio-control min-h-[34px] flex-1 px-2.5 text-[11px] font-semibold text-[var(--ws-accent-bright)]"
                  >
                    {t.profiles.apply}
                  </button>
                  <button
                    type="button"
                    aria-label={`${t.profiles.exportJson} ${p.name}`}
                    onClick={() => handleExport(p.id)}
                    className="studio-control flex h-[34px] w-[34px] min-h-[34px] min-w-[34px] items-center justify-center p-0"
                    title={t.profiles.exportJson}
                  >
                    <Download size={13} />
                  </button>
                  {!p.is_builtin && (
                    <button
                      type="button"
                      aria-label={`${t.profiles.delete} ${p.name}`}
                      onClick={() => onDeleteProfile(p.id)}
                      className="studio-control flex h-[34px] w-[34px] min-h-[34px] min-w-[34px] items-center justify-center p-0 text-[var(--ws-rose-text)]"
                      title={t.profiles.delete}
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      </BentoCard>

      <div className="flex min-h-0 flex-col gap-3.5 lg:col-span-4">
        <BentoCard
          title={t.profiles.saveCurrentTitle}
          icon={<Plus size={14} />}
          className="shrink-0"
        >
          <div className="space-y-2">
            <input
              type="text"
              maxLength={60}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={t.profiles.namePlaceholder}
              className="studio-control min-h-[36px] w-full px-3 text-xs"
            />
            <input
              type="text"
              maxLength={200}
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder={t.profiles.descPlaceholder}
              className="studio-control min-h-[36px] w-full px-3 text-xs"
            />
            <button
              type="button"
              onClick={handleCreate}
              disabled={!newName.trim()}
              className="ws-cta-btn inline-flex min-h-[36px] w-full items-center justify-center gap-1.5 px-4 text-xs font-bold disabled:opacity-40"
            >
              <Plus size={13} />
              {t.profiles.saveBtn}
            </button>
          </div>
        </BentoCard>

        <BentoCard
          title={t.profiles.ioTitle}
          icon={<FileJson size={14} />}
          className="min-h-0 flex-1"
          bodyClassName="flex min-h-0 flex-col gap-2"
          action={
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleCopy}
                disabled={!jsonBuffer}
                className="studio-control inline-flex min-h-[30px] items-center gap-1 px-2.5 text-[10.5px] disabled:opacity-40"
              >
                <Copy size={12} />
                {t.profiles.copyJson}
              </button>
              <button
                type="button"
                onClick={handleImport}
                disabled={!jsonBuffer.trim()}
                className="studio-control inline-flex min-h-[30px] items-center gap-1 px-2.5 text-[10.5px] font-semibold text-[var(--ws-accent-bright)] disabled:opacity-40"
              >
                <Upload size={12} />
                {t.profiles.importBtn}
              </button>
            </div>
          }
        >
          <textarea
            dir="ltr"
            value={jsonBuffer}
            onChange={(e) => setJsonBuffer(e.target.value)}
            placeholder={t.profiles.importPlaceholder}
            className="telemetry-value min-h-[120px] w-full flex-1 resize-none rounded-[14px] border border-[var(--ws-border)] bg-[var(--ws-input-bg)] p-2.5 font-mono text-[11px] text-[var(--ws-text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--ws-accent-bright)]"
          />

          {feedback && (
            <p
              role="status"
              className={`shrink-0 text-xs font-semibold ${
                feedback.kind === 'ok' ? 'text-[var(--ws-emerald-text)]' : 'text-[var(--ws-rose-text)]'
              }`}
            >
              {feedback.text}
            </p>
          )}
        </BentoCard>
      </div>
    </div>
  );
}
