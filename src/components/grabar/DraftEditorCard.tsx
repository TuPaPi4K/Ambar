import React, { useState } from 'react';
import { formatHoursCompact } from '../../lib/format.ts';
import type { DraftEntry } from '../../types.ts';

interface DraftEditorCardProps {
  draft: DraftEntry;
  showDraftEditor: boolean;
  trackHours: boolean;
  isGeneratedDraft: boolean;
  isEditing: boolean;
  isRecording: boolean;
  isProcessing: boolean;
  isSaving: boolean;
  onStartManualDraft: () => void;
  onToggleEditing: () => void;
  onChangeDraft: (updater: (prev: DraftEntry) => DraftEntry) => void;
  onHoursChange: (hours: number) => void;
  onResetDraft: () => void;
  onSaveEntry: () => void;
}

export const DraftEditorCard: React.FC<DraftEditorCardProps> = ({
  draft,
  showDraftEditor,
  trackHours,
  isGeneratedDraft,
  isEditing,
  isRecording,
  isProcessing,
  isSaving,
  onStartManualDraft,
  onToggleEditing,
  onChangeDraft,
  onHoursChange,
  onResetDraft,
  onSaveEntry,
}) => {
  const [newTech, setNewTech] = useState('');
  const [newActivity, setNewActivity] = useState('');
  const [showTranscript, setShowTranscript] = useState(false);

  const handleRemoveTech = (techToRemove: string) => {
    onChangeDraft((prev) => ({
      ...prev,
      technologies: prev.technologies.filter((t) => t !== techToRemove),
    }));
  };

  const handleAddTech = (ev: React.FormEvent) => {
    ev.preventDefault();
    const cleaned = newTech.trim();
    if (!cleaned) return;
    if (!draft.technologies.includes(cleaned)) {
      onChangeDraft((prev) => ({ ...prev, technologies: [...prev.technologies, cleaned] }));
    }
    setNewTech('');
  };

  const handleRemoveActivity = (idx: number) => {
    onChangeDraft((prev) => ({
      ...prev,
      activities: prev.activities.filter((_, i) => i !== idx),
    }));
  };

  const handleAddActivity = (ev: React.FormEvent) => {
    ev.preventDefault();
    const cleaned = newActivity.trim();
    if (!cleaned) return;
    onChangeDraft((prev) => ({ ...prev, activities: [...prev.activities, cleaned] }));
    setNewActivity('');
  };

  return (
    <section aria-label="Ficha técnica generada" className="col-span-12 lg:col-span-6">
      {!showDraftEditor ? (
        <article className="flex flex-col items-center justify-center text-center gap-gutter-md p-gutter-xl lg:min-h-[480px] rounded-xl bg-surface-container-lowest border border-dashed border-outline-variant">
          <div className="w-12 h-12 rounded-full bg-surface-container-low border border-outline-variant flex items-center justify-center">
            <span className="material-symbols-outlined text-[24px] text-primary" aria-hidden="true">
              description
            </span>
          </div>
          <div className="flex flex-col gap-gutter-xs max-w-sm">
            <h2 className="font-headline text-headline-md text-on-surface">Tu ficha técnica aparecerá aquí</h2>
            <p className="font-body text-body-sm text-on-surface-variant text-pretty">
              Graba una nota de voz, sube un audio o escribe un resumen rápido. También puedes llenar los campos
              manualmente.
            </p>
          </div>
          <button
            type="button"
            onClick={onStartManualDraft}
            className="inline-flex items-center justify-center gap-gutter-xs px-gutter-lg py-gutter-sm min-h-[40px] rounded-full bg-surface-container-low border border-outline-variant text-on-surface hover:border-primary hover:text-primary transition-colors font-label text-label-sm"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              edit
            </span>
            <span>Escribir ficha manualmente</span>
          </button>
        </article>
      ) : (
        <article className="flex flex-col gap-gutter-md p-gutter-lg rounded-xl bg-surface-container-lowest border border-outline-variant">
          <header className="flex items-start justify-between gap-gutter-sm pb-gutter-sm border-b border-outline-variant">
            <div className="flex flex-col gap-gutter-xs min-w-0 flex-1">
              <div className="flex items-center justify-between gap-gutter-sm">
                <span className="font-label text-label-sm text-primary">
                  {isGeneratedDraft ? 'Borrador estructurado por IA' : 'Borrador de jornada'}
                </span>
                <button
                  type="button"
                  onClick={onToggleEditing}
                  className="inline-flex items-center gap-1 font-label text-label-sm text-on-surface-variant hover:text-primary transition-colors"
                >
                  <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                    {isEditing ? 'done' : 'edit'}
                  </span>
                  <span>{isEditing ? 'Listo' : 'Editar'}</span>
                </button>
              </div>

              {isEditing ? (
                <input
                  type="text"
                  value={draft.title}
                  placeholder="Ej: Implementación de API REST y pruebas"
                  onChange={(e) => onChangeDraft((prev) => ({ ...prev, title: e.target.value }))}
                  className="w-full px-gutter-sm py-1 rounded-sm bg-surface-container-low border border-outline-variant font-headline text-headline-md text-on-surface placeholder:text-on-surface-variant/60 focus:border-primary focus:outline-none"
                />
              ) : (
                <h2 className="font-headline text-headline-md text-on-surface text-balance">
                  {draft.title || 'Sin título'}
                </h2>
              )}
            </div>

            {trackHours &&
              (isEditing ? (
                <label className="flex items-center gap-1 px-gutter-sm py-1 rounded-md bg-surface-container-low border border-outline-variant shrink-0">
                  <input
                    type="number"
                    step="0.05"
                    min="0"
                    max="24"
                    value={draft.hours}
                    onChange={(e) => onHoursChange(Math.max(0, Number(e.target.value) || 0))}
                    className="w-14 bg-transparent font-mono text-mono-sm text-primary tabular-nums text-right focus:outline-none"
                  />
                  <span className="font-mono text-mono-sm text-on-surface-variant">h</span>
                </label>
              ) : (
                <span className="px-gutter-sm py-gutter-xs rounded-md bg-surface-container-low font-mono text-mono-sm text-primary tabular-nums shrink-0">
                  {formatHoursCompact(draft.hours)} h
                </span>
              ))}
          </header>

          {/* Technical Activities */}
          <div className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-on-surface-variant">Actividades técnicas</span>
            {draft.activities.length > 0 ? (
              <ul className="flex flex-col gap-gutter-xs font-body text-body-md text-on-surface list-disc pl-gutter-md">
                {draft.activities.map((act, idx) => (
                  <li key={idx} className="group">
                    {isEditing ? (
                      <div className="flex items-start gap-gutter-xs">
                        <input
                          type="text"
                          value={act}
                          onChange={(e) => {
                            const next = [...draft.activities];
                            next[idx] = e.target.value;
                            onChangeDraft((prev) => ({ ...prev, activities: next }));
                          }}
                          className="flex-1 px-gutter-sm py-1 rounded-sm bg-surface-container-low border border-outline-variant text-body-sm text-on-surface focus:border-primary focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveActivity(idx)}
                          aria-label="Eliminar actividad"
                          className="p-1 text-on-surface-variant hover:text-error"
                        >
                          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                            close
                          </span>
                        </button>
                      </div>
                    ) : (
                      <span>{act}</span>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="font-body text-body-sm text-on-surface-variant italic">
                Sin actividades agregadas todavía.
              </p>
            )}

            {isEditing && (
              <form onSubmit={handleAddActivity} className="flex gap-gutter-xs pt-1">
                <input
                  type="text"
                  value={newActivity}
                  onChange={(e) => setNewActivity(e.target.value)}
                  placeholder="Agregar actividad..."
                  className="flex-1 px-gutter-sm py-1 rounded-sm bg-surface-container-low border border-outline-variant text-body-sm text-on-surface focus:border-primary focus:outline-none"
                />
                <button
                  type="submit"
                  className="px-gutter-md py-1 rounded-full bg-surface-container text-label-sm font-label text-on-surface hover:bg-surface-container-high"
                >
                  Añadir
                </button>
              </form>
            )}
          </div>

          {/* Technologies Used */}
          <div className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-on-surface-variant">Tecnologías usadas</span>
            <div className="flex flex-wrap items-center gap-gutter-xs">
              {draft.technologies.map((tech) => (
                <span
                  key={tech}
                  className="inline-flex items-center gap-gutter-xs pl-gutter-md pr-gutter-sm py-gutter-xs rounded-full bg-secondary-container text-on-secondary-container"
                >
                  <span className="font-mono text-mono-sm">{tech}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveTech(tech)}
                    aria-label={`Quitar ${tech}`}
                    className="inline-flex items-center justify-center w-5 h-5 rounded-full hover:bg-black/10"
                  >
                    <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                      close
                    </span>
                  </button>
                </span>
              ))}

              {isEditing && (
                <form onSubmit={handleAddTech} className="inline-flex items-center gap-1">
                  <input
                    type="text"
                    value={newTech}
                    onChange={(e) => setNewTech(e.target.value)}
                    placeholder="+ Tecnología"
                    className="w-28 px-gutter-sm py-1 rounded-full bg-surface-container-low border border-outline-variant font-mono text-mono-sm text-on-surface focus:border-primary focus:outline-none"
                  />
                  <button
                    type="submit"
                    aria-label="Añadir tecnología"
                    className="w-7 h-7 rounded-full bg-surface-container text-on-surface hover:bg-surface-container-high flex items-center justify-center text-label-sm font-label"
                  >
                    +
                  </button>
                </form>
              )}
            </div>
          </div>

          {/* Key Learning */}
          <div className="p-gutter-md rounded-md bg-surface-container-low border border-outline-variant flex flex-col gap-gutter-xs">
            <div className="flex items-center gap-gutter-xs">
              <span className="material-symbols-outlined text-[16px] text-primary" aria-hidden="true">
                lightbulb
              </span>
              <span className="font-label text-label-sm text-primary">Aprendizaje clave</span>
            </div>
            {isEditing ? (
              <textarea
                rows={2}
                value={draft.keyLearning}
                placeholder="¿Qué aprendiste o consolidaste hoy?"
                onChange={(e) => onChangeDraft((prev) => ({ ...prev, keyLearning: e.target.value }))}
                className="w-full p-gutter-sm rounded-sm bg-surface-container-lowest border border-outline-variant font-body text-body-sm text-on-surface placeholder:text-on-surface-variant/60 focus:border-primary focus:outline-none"
              />
            ) : (
              <p className="font-body text-body-sm text-on-surface text-pretty">
                {draft.keyLearning || 'Sin aprendizaje registrado todavía.'}
              </p>
            )}
          </div>

          {/* Raw transcript toggle if present */}
          {draft.rawTranscript && (
            <div className="flex flex-col gap-gutter-xs">
              <button
                type="button"
                onClick={() => setShowTranscript((v) => !v)}
                className="inline-flex items-center gap-1 self-start font-label text-label-sm text-on-surface-variant hover:text-primary"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  {showTranscript ? 'expand_less' : 'expand_more'}
                </span>
                <span>{showTranscript ? 'Ocultar transcripción original' : 'Ver transcripción original'}</span>
              </button>
              {showTranscript && (
                <p className="p-gutter-sm rounded-md bg-surface-container-low border border-outline-variant font-body text-body-sm text-on-surface-variant italic">
                  "{draft.rawTranscript}"
                </p>
              )}
            </div>
          )}

          {/* Actions */}
          <footer className="grid grid-cols-2 lg:flex lg:items-center lg:justify-end gap-gutter-sm pt-gutter-sm border-t border-outline-variant">
            <button
              type="button"
              onClick={() => {
                setShowTranscript(false);
                onResetDraft();
              }}
              disabled={isRecording || isProcessing || isSaving}
              className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md lg:px-gutter-lg py-gutter-sm min-h-[44px] rounded-full bg-surface-container-lowest border border-outline-variant text-on-surface hover:bg-surface-container-low transition-colors duration-state-change ease-state-change whitespace-nowrap"
            >
              <span className="font-label text-label-lg">Limpiar</span>
            </button>
            <button
              type="button"
              onClick={onSaveEntry}
              disabled={isRecording || isProcessing || isSaving}
              className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md lg:px-gutter-lg py-gutter-sm min-h-[44px] rounded-full bg-primary text-on-primary hover:bg-primary-container disabled:opacity-60 transition-colors duration-state-change ease-state-change whitespace-nowrap"
            >
              <span className="font-label text-label-lg">{isSaving ? 'Guardando...' : 'Guardar en bitácora'}</span>
            </button>
          </footer>
        </article>
      )}
    </section>
  );
};

