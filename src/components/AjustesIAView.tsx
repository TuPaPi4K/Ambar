import React, { useEffect, useState } from 'react';
import { clearAllLogEntries, saveSettings } from '../lib/api.ts';
import type { AISettings, InternshipStats, WritingMode } from '../types.ts';

interface AjustesIAViewProps {
  settings: AISettings;
  onSettingsSaved: (settings: AISettings, stats: InternshipStats) => void;
  onAllEntriesCleared: (stats: InternshipStats) => void;
}

const MODE_OPTIONS: Array<{
  id: WritingMode;
  titleDesktop: string;
  titleMobile: string;
  descDesktop: string;
  descMobile: string;
  badge: string;
  previewText: string;
}> = [
  {
    id: 'tecnico',
    titleDesktop: 'Redacción técnica profesional',
    titleMobile: 'Redacción técnica',
    descDesktop: 'Limpia muletillas, ordena tus logros en tercera persona y usa vocabulario de ingeniería.',
    descMobile: 'Limpia muletillas y redacta con vocabulario profesional.',
    badge: 'Técnico',
    previewText:
      'Implementación del middleware Multer en memoria para recepción de notas de voz e integración con Gemini 2.5 Flash mediante esquema JSON estructurado (6.0 h).',
  },
  {
    id: 'literal',
    titleDesktop: 'Transcripción literal (tal cual)',
    titleMobile: 'Transcripción literal',
    descDesktop: 'Respeta tus palabras exactas y tono personal; solo separa los campos en SQLite.',
    descMobile: 'Conserva tus palabras exactas sin reescribir el tono.',
    badge: 'Literal',
    previewText:
      'Hoy estuve unas seis horas trabajando con Multer para recibir el audio en memoria y logré que Gemini devuelva el JSON limpio.',
  },
  {
    id: 'ejecutivo',
    titleDesktop: 'Resumen ejecutivo breve',
    titleMobile: 'Resumen ejecutivo',
    descDesktop: 'Sintetiza la jornada en viñetas cortas orientadas a entregables para el tutor.',
    descMobile: 'Viñetas breves orientadas a entregables diarios.',
    badge: 'Ejecutivo',
    previewText:
      '• Recepción de audio en memoria (Multer).\n• Respuesta JSON validada con Gemini 2.5 Flash (6.0 h).',
  },
];

const PROMPT_SNIPPETS = [
  { label: '+ Verbos en infinitivo', snippet: 'Usa verbos en infinitivo para listar cada actividad.' },
  { label: '+ Destacar métricas', snippet: 'Incluye métricas o tiempos aproximados si los menciono.' },
];

export const AjustesIAView: React.FC<AjustesIAViewProps> = ({
  settings,
  onSettingsSaved,
  onAllEntriesCleared,
}) => {
  const [draft, setDraft] = useState<AISettings>(settings);
  const [isSaving, setIsSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [isResetting, setIsResetting] = useState(false);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const activeModeMeta = MODE_OPTIONS.find((m) => m.id === draft.mode) ?? MODE_OPTIONS[0];

  const handleAppendSnippet = (snippet: string) => {
    if (draft.customPrompt.includes(snippet)) return;
    setDraft((prev) => ({
      ...prev,
      customPrompt: prev.customPrompt.trim() ? `${prev.customPrompt.trim()} ${snippet}` : snippet,
    }));
  };

  const handleSave = async () => {
    setIsSaving(true);
    setSaveNotice(null);
    setErrorMsg(null);
    try {
      const { settings: saved, stats } = await saveSettings(draft);
      onSettingsSaved(saved, stats);
      setSaveNotice('Preferencias guardadas en SQLite.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudieron guardar las preferencias.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      {/* Header */}
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <h1 className="font-display text-display-lg-mobile lg:text-display-lg text-on-surface text-balance">
            <span className="lg:hidden">Ajustes de IA</span>
            <span className="hidden lg:inline">Configuración de IA</span>
          </h1>
          <p className="font-body text-body-sm lg:text-body-md text-on-surface-variant">
            Define cómo Gemini interpreta tus notas de voz: literal o redactado técnicamente.
          </p>
        </div>

        <div className="hidden lg:flex px-gutter-md py-gutter-xs rounded-full bg-surface-container-low border border-outline-variant items-center gap-gutter-xs shrink-0">
          <span className="material-symbols-outlined text-[16px] text-primary" aria-hidden="true">
            auto_awesome
          </span>
          <span className="font-mono text-mono-sm text-on-surface">Gemini IA</span>
        </div>
      </header>

      {/* Main 2-column grid */}
      <div className="grid grid-cols-12 gap-gutter-lg items-start">
        {/* Left: Processing Mode & Custom Rules */}
        <section aria-label="Preferencias de transcripción" className="col-span-12 lg:col-span-7 flex flex-col gap-gutter-md">
          {/* Mode Selector */}
          <div className="lg:p-gutter-lg lg:rounded-xl lg:bg-surface-container-lowest lg:border lg:border-outline-variant flex flex-col gap-gutter-md">
            <div className="hidden lg:flex flex-col gap-gutter-xs">
              <h2 className="font-headline text-headline-md text-on-surface">Estilo de redacción</h2>
              <p className="font-body text-body-sm text-on-surface-variant">
                Elige si prefieres conservar tus palabras exactas o adaptarlas a un informe técnico.
              </p>
            </div>

            <div className="flex flex-col gap-gutter-sm" role="radiogroup" aria-label="Modo de procesamiento">
              {MODE_OPTIONS.map((option) => {
                const isSelected = draft.mode === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => {
                      setSaveNotice(null);
                      setDraft((prev) => ({ ...prev, mode: option.id }));
                    }}
                    className={`text-left p-gutter-md rounded-xl lg:rounded-lg border flex items-start justify-between gap-gutter-sm lg:gap-gutter-md transition-colors duration-state-change ${
                      isSelected
                        ? 'bg-surface-container-low border-primary'
                        : 'bg-surface-container-lowest border-outline-variant hover:bg-surface-container-low'
                    }`}
                  >
                    <div className="flex flex-col gap-gutter-xs">
                      <span
                        className={`font-title text-title-md ${
                          isSelected ? 'text-primary' : 'text-on-surface'
                        }`}
                      >
                        <span className="lg:hidden">{option.titleMobile}</span>
                        <span className="hidden lg:inline">{option.titleDesktop}</span>
                      </span>
                      <span className="font-body text-body-sm text-on-surface-variant">
                        <span className="lg:hidden">{option.descMobile}</span>
                        <span className="hidden lg:inline">{option.descDesktop}</span>
                      </span>
                    </div>
                    <span
                      className={`material-symbols-outlined text-[20px] shrink-0 ${
                        isSelected ? 'text-primary material-symbols-filled' : 'text-on-surface-variant'
                      }`}
                      aria-hidden="true"
                    >
                      {isSelected ? 'check_circle' : 'radio_button_unchecked'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom Rules & Internship Profile */}
          <div className="p-gutter-md lg:p-gutter-lg rounded-xl bg-surface-container-lowest border border-outline-variant flex flex-col gap-gutter-md">
            <h2 className="hidden lg:block font-headline text-headline-md text-on-surface">
              Reglas personalizadas
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-sm">
              <label className="p-gutter-md rounded-lg bg-surface-container-low border border-outline-variant flex items-center justify-between gap-gutter-sm cursor-pointer">
                <span className="font-body text-body-sm text-on-surface">Guardar audio transcrito crudo</span>
                <input
                  type="checkbox"
                  checked={draft.saveRawTranscript}
                  onChange={(e) => {
                    setSaveNotice(null);
                    setDraft((prev) => ({ ...prev, saveRawTranscript: e.target.checked }));
                  }}
                  className="w-4 h-4 rounded-sm bg-surface-container-lowest border-outline-variant accent-amber-glow"
                />
              </label>

              <label className="p-gutter-md rounded-lg bg-surface-container-low border border-outline-variant flex items-center justify-between gap-gutter-sm cursor-pointer">
                <span className="font-body text-body-sm text-on-surface">Detectar tecnologías del relato</span>
                <input
                  type="checkbox"
                  checked={draft.detectTechnologies}
                  onChange={(e) => {
                    setSaveNotice(null);
                    setDraft((prev) => ({ ...prev, detectTechnologies: e.target.checked }));
                  }}
                  className="w-4 h-4 rounded-sm bg-surface-container-lowest border-outline-variant accent-amber-glow"
                />
              </label>

              <label className="p-gutter-md rounded-lg bg-surface-container-low border border-outline-variant flex items-center justify-between gap-gutter-sm cursor-pointer">
                <span className="font-body text-body-sm text-on-surface">Control de horas y meta</span>
                <input
                  type="checkbox"
                  checked={draft.trackHours}
                  onChange={(e) => {
                    setSaveNotice(null);
                    setDraft((prev) => ({ ...prev, trackHours: e.target.checked }));
                  }}
                  className="w-4 h-4 rounded-sm bg-surface-container-lowest border-outline-variant accent-amber-glow"
                />
              </label>
            </div>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-on-surface-variant">
                Instrucciones extra para Gemini
              </span>
              <textarea
                rows={3}
                value={draft.customPrompt}
                onChange={(e) => {
                  setSaveNotice(null);
                  setDraft((prev) => ({ ...prev, customPrompt: e.target.value }));
                }}
                className="w-full p-gutter-md rounded-md bg-surface-container-low border border-outline-variant text-on-surface font-body text-body-sm placeholder:text-on-surface-variant focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
              />
            </label>

            <div className="flex flex-wrap items-center gap-gutter-xs">
              {PROMPT_SNIPPETS.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => handleAppendSnippet(item.snippet)}
                  className="px-gutter-md py-gutter-xs min-h-[34px] rounded-full bg-surface-container-low border border-outline-variant text-on-surface-variant hover:bg-surface-container font-label text-label-sm transition-colors"
                >
                  {item.label}
                </button>
              ))}
            </div>

            {/* Internship metadata for sidebar goal & Markdown export */}
            <div className="pt-gutter-sm border-t border-outline-variant grid grid-cols-1 md:grid-cols-3 gap-gutter-sm">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-on-surface-variant">Meta de pasantía (h)</span>
                <input
                  type="number"
                  min={10}
                  max={2000}
                  step={10}
                  disabled={!draft.trackHours}
                  value={draft.goalHours}
                  onChange={(e) => {
                    setSaveNotice(null);
                    setDraft((prev) => ({ ...prev, goalHours: Number(e.target.value) || 240 }));
                  }}
                  className="px-gutter-md py-gutter-sm rounded-md bg-surface-container-low border border-outline-variant text-on-surface font-mono text-mono-sm tabular-nums focus:border-primary focus:outline-none disabled:opacity-50"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-on-surface-variant">Pasante (opcional)</span>
                <input
                  type="text"
                  value={draft.studentName}
                  onChange={(e) => {
                    setSaveNotice(null);
                    setDraft((prev) => ({ ...prev, studentName: e.target.value }));
                  }}
                  placeholder="Tu nombre"
                  className="px-gutter-md py-gutter-sm rounded-md bg-surface-container-low border border-outline-variant text-on-surface font-body text-body-sm focus:border-primary focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-on-surface-variant">Empresa (opcional)</span>
                <input
                  type="text"
                  value={draft.companyName}
                  onChange={(e) => {
                    setSaveNotice(null);
                    setDraft((prev) => ({ ...prev, companyName: e.target.value }));
                  }}
                  placeholder="Nombre de la empresa"
                  className="px-gutter-md py-gutter-sm rounded-md bg-surface-container-low border border-outline-variant text-on-surface font-body text-body-sm focus:border-primary focus:outline-none"
                />
              </label>
            </div>
          </div>
        </section>

        {/* Right: Live Transformation Preview */}
        <section aria-label="Vista previa de transformación" className="col-span-12 lg:col-span-5 flex flex-col gap-gutter-md">
          <article className="p-gutter-lg rounded-xl bg-surface-container-lowest border border-outline-variant flex flex-col gap-gutter-md">
            <header className="flex items-center justify-between gap-gutter-sm pb-gutter-sm border-b border-outline-variant">
              <span className="font-label text-label-sm text-primary">Simulación en vivo</span>
              <span className="px-gutter-sm py-gutter-xs rounded-full bg-secondary-container text-on-secondary-container font-mono text-mono-sm">
                {activeModeMeta.badge}
              </span>
            </header>

            <div className="p-gutter-md rounded-md bg-surface-container-low border border-outline-variant flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-on-surface-variant">Lo que dijiste por voz</span>
              <p className="font-body text-body-sm text-on-surface italic text-pretty">
                "Hoy estuve unas seis horas peleando con Multer para recibir el audio en memoria y ya logré que Gemini devuelva el JSON limpio."
              </p>
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-primary">Cómo lo guardará Ambar</span>
              <p className="font-body text-body-md text-on-surface text-pretty whitespace-pre-line">
                {activeModeMeta.previewText}
              </p>
            </div>

            {errorMsg && (
              <div role="alert" className="p-gutter-sm rounded-md bg-error-container text-on-error-container text-body-sm">
                {errorMsg}
              </div>
            )}

            {saveNotice && (
              <div role="status" className="flex items-center gap-1.5 text-body-sm text-primary">
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  check_circle
                </span>
                <span>{saveNotice}</span>
              </div>
            )}

            <footer className="pt-gutter-sm border-t border-outline-variant flex items-center justify-end">
              <button
                type="button"
                disabled={isSaving}
                onClick={handleSave}
                className="w-full lg:w-auto inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm min-h-[44px] rounded-full bg-primary text-on-primary hover:bg-primary-container disabled:opacity-60 transition-colors duration-state-change"
              >
                <span className="font-label text-label-lg">
                  {isSaving ? 'Guardando...' : 'Guardar preferencias'}
                </span>
              </button>
            </footer>
          </article>

          <article className="p-gutter-lg rounded-xl bg-surface-container-lowest border border-outline-variant flex flex-col gap-gutter-sm">
            <div className="flex flex-col gap-1">
              <h2 className="font-title text-title-md text-on-surface">Reiniciar progreso a 0</h2>
              <p className="font-body text-body-sm text-on-surface-variant">
                Elimina todas las jornadas guardadas y devuelve las horas, días y cronómetro a 0.
              </p>
            </div>

            {confirmReset ? (
              <div className="flex flex-wrap items-center gap-gutter-xs pt-gutter-xs">
                <span className="font-label text-label-sm text-error">¿Confirmas reiniciar todo a 0?</span>
                <button
                  type="button"
                  disabled={isResetting}
                  onClick={async () => {
                    setIsResetting(true);
                    setErrorMsg(null);
                    setSaveNotice(null);
                    try {
                      const res = await clearAllLogEntries();
                      onAllEntriesCleared(res.stats);
                      setConfirmReset(false);
                      setSaveNotice('Bitácora reiniciada a 0.');
                    } catch (err) {
                      setErrorMsg(err instanceof Error ? err.message : 'No se pudo reiniciar la bitácora.');
                    } finally {
                      setIsResetting(false);
                    }
                  }}
                  className="px-gutter-md py-1.5 min-h-[36px] rounded-full bg-error text-on-error font-label text-label-sm disabled:opacity-60"
                >
                  {isResetting ? 'Reiniciando...' : 'Sí, reiniciar a 0'}
                </button>
                <button
                  type="button"
                  disabled={isResetting}
                  onClick={() => setConfirmReset(false)}
                  className="px-gutter-md py-1.5 min-h-[36px] rounded-full bg-surface-container text-on-surface font-label text-label-sm"
                >
                  Cancelar
                </button>
              </div>
            ) : (
              <div className="pt-gutter-xs">
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="inline-flex items-center gap-1.5 px-gutter-md py-gutter-xs min-h-[38px] rounded-full border border-outline-variant text-error hover:bg-error-container/30 font-label text-label-sm transition-colors"
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    restart_alt
                  </span>
                  <span>Reiniciar valores a 0</span>
                </button>
              </div>
            )}
          </article>
        </section>
      </div>
    </>
  );
};
