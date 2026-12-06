import React, { useEffect, useRef, useState } from 'react';
import { useAudioRecorder } from '../hooks/useAudioRecorder.ts';
import { createLogEntry, structureTextNote, transcribeAudio } from '../lib/api.ts';
import { formatDateEs, formatHoursCompact, formatStopwatch, formatTimer, getTodayIso } from '../lib/format.ts';
import type { DraftEntry, InternshipStats, LogEntry } from '../types.ts';

interface StopwatchController {
  isEnabled: boolean;
  isRunning: boolean;
  elapsedSeconds: number;
  elapsedHours: number;
  elapsedHoursExact: number;
  toggleEnabled: () => void;
  start: () => void;
  pause: () => void;
  reset: () => void;
}

interface GrabarViewProps {
  trackHours: boolean;
  onToggleTrackHours: () => void;
  stopwatch: StopwatchController;
  resetSignal?: number;
  onEntrySaved: (entry: LogEntry, stats: InternshipStats) => void;
  onGoToHistory: () => void;
}

const DRAFT_STORAGE_KEY = 'ambar:grabar-draft:v1';

function createEmptyDraft(entryDate: string): DraftEntry {
  return {
    entryDate,
    title: '',
    hours: 0,
    activities: [],
    technologies: [],
    keyLearning: '',
    rawTranscript: '',
    writingMode: 'tecnico',
  };
}

function hasDraftContent(draft: DraftEntry): boolean {
  return Boolean(
    draft.title.trim() ||
      draft.activities.length > 0 ||
      draft.technologies.length > 0 ||
      draft.keyLearning.trim() ||
      draft.rawTranscript.trim()
  );
}

function loadStoredDraftState(): {
  selectedDate: string;
  draft: DraftEntry;
  isGeneratedDraft: boolean;
} {
  const today = getTodayIso();
  try {
    const raw = window.sessionStorage.getItem(DRAFT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as {
        selectedDate?: string;
        draft?: Partial<DraftEntry>;
        isGeneratedDraft?: boolean;
      };
      const selectedDate =
        typeof parsed.selectedDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.selectedDate)
          ? parsed.selectedDate
          : today;
      const d = parsed.draft ?? {};
      const draft: DraftEntry = {
        entryDate: selectedDate,
        title: typeof d.title === 'string' ? d.title : '',
        hours: typeof d.hours === 'number' && Number.isFinite(d.hours) && d.hours >= 0 ? d.hours : 0,
        activities: Array.isArray(d.activities) ? d.activities.map(String) : [],
        technologies: Array.isArray(d.technologies) ? d.technologies.map(String) : [],
        keyLearning: typeof d.keyLearning === 'string' ? d.keyLearning : '',
        rawTranscript: typeof d.rawTranscript === 'string' ? d.rawTranscript : '',
        writingMode:
          d.writingMode === 'tecnico' || d.writingMode === 'literal' || d.writingMode === 'ejecutivo'
            ? d.writingMode
            : 'tecnico',
      };
      return {
        selectedDate,
        draft,
        isGeneratedDraft: Boolean(parsed.isGeneratedDraft && hasDraftContent(draft)),
      };
    }
  } catch {
    // Ignore storage read issues
  }
  return {
    selectedDate: today,
    draft: createEmptyDraft(today),
    isGeneratedDraft: false,
  };
}

export const GrabarView: React.FC<GrabarViewProps> = ({
  trackHours,
  onToggleTrackHours,
  stopwatch,
  resetSignal = 0,
  onEntrySaved,
  onGoToHistory,
}) => {
  const { isRecording, elapsedSeconds, audioLevels, error: micError, startRecording, stopRecording, clearError } =
    useAudioRecorder();

  const initialStoredRef = useRef<ReturnType<typeof loadStoredDraftState> | null>(null);
  if (!initialStoredRef.current) {
    initialStoredRef.current = loadStoredDraftState();
  }

  const [selectedDate, setSelectedDate] = useState<string>(initialStoredRef.current.selectedDate);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);

  const [draft, setDraft] = useState<DraftEntry>(initialStoredRef.current.draft);
  const [isGeneratedDraft, setIsGeneratedDraft] = useState(initialStoredRef.current.isGeneratedDraft);
  const [isEditing, setIsEditing] = useState(false);
  const [newTech, setNewTech] = useState('');
  const [newActivity, setNewActivity] = useState('');
  const [showTextInput, setShowTextInput] = useState(false);
  const [manualText, setManualText] = useState('');
  const [showTranscript, setShowTranscript] = useState(false);
  const [recordedAudioUrl, setRecordedAudioUrl] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dateInputRef = useRef<HTMLInputElement | null>(null);
  const recordedAudioUrlRef = useRef<string | null>(null);

  const setAudioPreviewUrl = (blob: Blob | null) => {
    if (recordedAudioUrlRef.current) {
      URL.revokeObjectURL(recordedAudioUrlRef.current);
      recordedAudioUrlRef.current = null;
    }
    if (blob) {
      const nextUrl = URL.createObjectURL(blob);
      recordedAudioUrlRef.current = nextUrl;
      setRecordedAudioUrl(nextUrl);
    } else {
      setRecordedAudioUrl(null);
    }
  };

  useEffect(() => {
    return () => {
      if (recordedAudioUrlRef.current) {
        URL.revokeObjectURL(recordedAudioUrlRef.current);
      }
    };
  }, []);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(
        DRAFT_STORAGE_KEY,
        JSON.stringify({ selectedDate, draft, isGeneratedDraft })
      );
    } catch {
      // Ignore storage write issues
    }
  }, [selectedDate, draft, isGeneratedDraft]);

  useEffect(() => {
    if (resetSignal > 0) {
      const today = getTodayIso();
      setSelectedDate(today);
      setSavedMessage(null);
      setApiError(null);
      setAudioPreviewUrl(null);
      setIsGeneratedDraft(false);
      setIsEditing(false);
      setShowTranscript(false);
      setStopwatchAppliedToDraft(false);
      setDraft(createEmptyDraft(today));
    }
  }, [resetSignal]);

  const combinedError = micError || apiError;
  const showDraftEditor = isGeneratedDraft || isEditing || hasDraftContent(draft);

  const handleRecordToggle = async () => {
    setApiError(null);
    setSavedMessage(null);
    clearError();

    if (!isRecording) {
      setAudioPreviewUrl(null);
      await startRecording();
      return;
    }

    const durationAtStop = elapsedSeconds;
    const blob = await stopRecording();
    if (!blob || blob.size < 1200 || (durationAtStop < 1 && blob.size < 3500)) {
      setApiError('La grabación fue demasiado corta. Habla al menos 1 o 2 segundos antes de detener.');
      return;
    }

    setAudioPreviewUrl(blob);
    setIsProcessing(true);
    try {
      const result = await transcribeAudio(blob, selectedDate);
      setDraft(result.draft);
      setIsGeneratedDraft(true);
      setIsEditing(false);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'No se pudo transcribir la nota de voz.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleAudioFileUpload = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;

    setApiError(null);
    setSavedMessage(null);
    clearError();
    setIsProcessing(true);
    try {
      const result = await transcribeAudio(file, selectedDate);
      setDraft(result.draft);
      setIsGeneratedDraft(true);
      setIsEditing(false);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Error al procesar el archivo de audio.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleStructureManualText = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!manualText.trim()) return;

    setApiError(null);
    setSavedMessage(null);
    setIsProcessing(true);
    try {
      const result = await structureTextNote(manualText.trim(), selectedDate);
      setDraft(result.draft);
      setIsGeneratedDraft(true);
      setIsEditing(false);
      setShowTextInput(false);
      setManualText('');
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'No se pudo redactar la ficha con Gemini.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleRemoveTech = (techToRemove: string) => {
    setDraft((prev) => ({
      ...prev,
      technologies: prev.technologies.filter((t) => t !== techToRemove),
    }));
  };

  const handleAddTech = (ev: React.FormEvent) => {
    ev.preventDefault();
    const cleaned = newTech.trim();
    if (!cleaned) return;
    if (!draft.technologies.includes(cleaned)) {
      setDraft((prev) => ({ ...prev, technologies: [...prev.technologies, cleaned] }));
    }
    setNewTech('');
  };

  const handleRemoveActivity = (idx: number) => {
    setDraft((prev) => ({
      ...prev,
      activities: prev.activities.filter((_, i) => i !== idx),
    }));
  };

  const handleAddActivity = (ev: React.FormEvent) => {
    ev.preventDefault();
    const cleaned = newActivity.trim();
    if (!cleaned) return;
    setDraft((prev) => ({ ...prev, activities: [...prev.activities, cleaned] }));
    setNewActivity('');
  };

  const handleResetDraft = () => {
    setSavedMessage(null);
    setApiError(null);
    clearError();
    setAudioPreviewUrl(null);
    setIsGeneratedDraft(false);
    setIsEditing(false);
    setShowTranscript(false);
    setStopwatchAppliedToDraft(false);
    setDraft(createEmptyDraft(selectedDate));
  };

  const [appliedStopwatchNotice, setAppliedStopwatchNotice] = useState(false);
  const [stopwatchAppliedToDraft, setStopwatchAppliedToDraft] = useState(false);

  const handleSaveEntry = async () => {
    if (!draft.title.trim()) {
      setApiError('Agrega un título antes de guardar en la bitácora.');
      return;
    }

    setApiError(null);
    setIsSaving(true);
    try {
      const { entry, stats } = await createLogEntry({
        ...draft,
        entryDate: selectedDate,
      });
      onEntrySaved(entry, stats);
      if (stopwatchAppliedToDraft) {
        stopwatch.reset();
        setStopwatchAppliedToDraft(false);
      }
      setSavedMessage('Jornada guardada en SQLite.');
      setAudioPreviewUrl(null);
      setIsGeneratedDraft(false);
      setIsEditing(false);
      setShowTranscript(false);
      setDraft(createEmptyDraft(selectedDate));
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'No se pudo guardar en la bitácora.');
    } finally {
      setIsSaving(false);
    }
  };

  const statusText = isProcessing
    ? 'Procesando audio con Gemini...'
    : isRecording
      ? 'Grabando nota de voz'
      : 'Listo para grabar';

  const handleStopwatchHeaderClick = () => {
    if (!stopwatch.isEnabled && !stopwatch.isRunning && stopwatch.elapsedSeconds === 0) {
      stopwatch.start();
    } else {
      stopwatch.toggleEnabled();
    }
  };

  const handleApplyStopwatchHours = () => {
    const measured = Math.max(0.01, stopwatch.elapsedHours || 0.01);
    setDraft((prev) => ({ ...prev, hours: measured }));
    setStopwatchAppliedToDraft(true);
    if (!trackHours) {
      onToggleTrackHours();
    }
    setAppliedStopwatchNotice(true);
    window.setTimeout(() => setAppliedStopwatchNotice(false), 2000);
  };

  return (
    <>
      {/* Desktop Header */}
      <header className="hidden lg:flex items-center justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <h1 className="font-display text-display-lg text-on-surface text-balance">Registro de hoy</h1>
          <p className="font-body text-body-md text-on-surface-variant">
            Cuenta con tus palabras lo que hiciste; Gemini redactará tu ficha técnica.
          </p>
        </div>

        <div className="flex items-center gap-gutter-sm shrink-0">
          <button
            type="button"
            onClick={handleStopwatchHeaderClick}
            aria-pressed={stopwatch.isEnabled}
            className={`px-gutter-md py-gutter-xs min-h-[38px] rounded-full border flex items-center gap-gutter-xs transition-colors duration-state-change whitespace-nowrap ${
              stopwatch.isEnabled || stopwatch.isRunning
                ? 'bg-secondary-container border-primary text-on-secondary-container'
                : 'bg-surface-container-low border-outline-variant text-on-surface hover:bg-surface-container'
            }`}
          >
            <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">
              timer
            </span>
            <span className="font-mono text-mono-sm tabular-nums">
              {stopwatch.isRunning || stopwatch.elapsedSeconds > 0
                ? formatStopwatch(stopwatch.elapsedSeconds)
                : 'Cronómetro'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => dateInputRef.current?.showPicker?.() ?? dateInputRef.current?.focus()}
            className="relative px-gutter-md py-gutter-xs min-h-[38px] rounded-full bg-surface-container-low border border-outline-variant flex items-center gap-gutter-sm hover:bg-surface-container transition-colors duration-state-change whitespace-nowrap"
          >
            <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">
              calendar_today
            </span>
            <span className="font-mono text-mono-sm text-on-surface tabular-nums">
              {formatDateEs(selectedDate)}
            </span>
            <input
              ref={dateInputRef}
              type="date"
              aria-label="Cambiar fecha de registro"
              value={selectedDate}
              onChange={(e) => {
                if (e.target.value) setSelectedDate(e.target.value);
              }}
              className="sr-only"
            />
          </button>
        </div>
      </header>

      {/* Mobile quick bar for Cronómetro */}
      <div className="flex lg:hidden items-center">
        <button
          type="button"
          onClick={handleStopwatchHeaderClick}
          aria-pressed={stopwatch.isEnabled}
          className={`w-full px-gutter-md py-gutter-xs min-h-[40px] rounded-full border flex items-center justify-center gap-gutter-xs transition-colors ${
            stopwatch.isEnabled || stopwatch.isRunning
              ? 'bg-secondary-container border-primary text-on-secondary-container'
              : 'bg-surface-container-lowest border-outline-variant text-on-surface'
          }`}
        >
          <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">
            timer
          </span>
          <span className="font-mono text-mono-sm tabular-nums">
            {stopwatch.isRunning || stopwatch.elapsedSeconds > 0
              ? formatStopwatch(stopwatch.elapsedSeconds)
              : 'Cronómetro'}
          </span>
        </button>
      </div>

      {/* Collapsible Workday Stopwatch Card */}
      {stopwatch.isEnabled && (
        <section
          aria-label="Cronómetro de jornada"
          className="p-gutter-md lg:px-gutter-lg rounded-xl bg-surface-container-lowest border border-outline-variant flex flex-col md:flex-row md:items-center justify-between gap-gutter-md"
        >
          <div className="flex items-center gap-gutter-md">
            <div className="w-10 h-10 rounded-full bg-surface-container-low border border-outline-variant flex items-center justify-center shrink-0">
              <span
                className={`material-symbols-outlined text-[20px] ${
                  stopwatch.isRunning ? 'text-primary' : 'text-on-surface-variant'
                }`}
                aria-hidden="true"
              >
                timer
              </span>
            </div>
            <div className="flex flex-col">
              <div className="flex items-center gap-gutter-sm">
                <span className="font-label text-label-sm text-on-surface-variant">Cronómetro de jornada</span>
                {stopwatch.isRunning && (
                  <span className="font-label text-label-sm text-primary">· En curso</span>
                )}
              </div>
              <div className="flex items-baseline gap-gutter-sm">
                <span className="font-mono text-headline-lg text-on-surface tabular-nums">
                  {formatStopwatch(stopwatch.elapsedSeconds)}
                </span>
                <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
                  ({formatHoursCompact(stopwatch.elapsedHours)} h)
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-gutter-xs">
            <button
              type="button"
              onClick={stopwatch.isRunning ? stopwatch.pause : stopwatch.start}
              className="inline-flex items-center justify-center gap-1.5 px-gutter-md py-gutter-xs min-h-[40px] rounded-full bg-primary text-on-primary hover:bg-primary-container transition-colors font-label text-label-lg whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                {stopwatch.isRunning ? 'pause' : 'play_arrow'}
              </span>
              <span>{stopwatch.isRunning ? 'Pausar' : stopwatch.elapsedSeconds > 0 ? 'Reanudar' : 'Iniciar'}</span>
            </button>

            {stopwatch.elapsedSeconds > 0 && (
              <>
                <button
                  type="button"
                  onClick={handleApplyStopwatchHours}
                  className="inline-flex items-center justify-center gap-1.5 px-gutter-md py-gutter-xs min-h-[40px] rounded-full bg-surface-container-low border border-outline-variant text-on-surface hover:bg-surface-container transition-colors font-label text-label-sm whitespace-nowrap"
                >
                  <span className="material-symbols-outlined text-[16px] text-primary" aria-hidden="true">
                    {appliedStopwatchNotice ? 'check' : 'add_task'}
                  </span>
                  <span>{appliedStopwatchNotice ? 'Horas aplicadas' : 'Usar en ficha'}</span>
                </button>

                <button
                  type="button"
                  onClick={stopwatch.reset}
                  className="inline-flex items-center justify-center gap-1 px-gutter-md py-gutter-xs min-h-[40px] rounded-full bg-surface-container-lowest border border-outline-variant text-on-surface-variant hover:text-error transition-colors font-label text-label-sm whitespace-nowrap"
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    restart_alt
                  </span>
                  <span>Reiniciar</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={stopwatch.toggleEnabled}
              aria-label="Ocultar cronómetro"
              className="w-10 h-10 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                close
              </span>
            </button>
          </div>
        </section>
      )}

      {/* Main 2-column grid */}
      <div className="grid grid-cols-12 gap-gutter-lg items-start">
        {/* Left column: Voice Recording Studio */}
        <section
          aria-label="Grabadora de voz"
          className="col-span-12 lg:col-span-6 p-gutter-lg lg:p-gutter-xl rounded-xl bg-surface-container-lowest border border-outline-variant flex flex-col items-center justify-center gap-gutter-md lg:gap-gutter-lg lg:min-h-[480px]"
        >
          {/* Mobile Title inside card (matches Grabar_Jornada___M_vil.html) */}
          <div className="flex lg:hidden flex-col items-center gap-gutter-xs text-center">
            <h1 className="font-display text-display-lg-mobile text-on-surface text-balance">Registro de hoy</h1>
          </div>

          <div className="flex items-center gap-gutter-sm px-gutter-md py-gutter-xs rounded-full bg-surface-container-low">
            <span
              className={`w-[8px] h-[8px] rounded-full ${
                isProcessing ? 'bg-primary' : isRecording ? 'bg-error' : 'bg-amber-glow'
              }`}
            />
            <span className="font-label text-label-sm text-on-surface-variant">{statusText}</span>
          </div>

          {/* Hero Rounded Faceted Amber Stone Record Button */}
          <div className="flex flex-col items-center gap-gutter-md">
            <button
              type="button"
              disabled={isProcessing}
              onClick={handleRecordToggle}
              aria-label={isRecording ? 'Detener grabación y procesar' : 'Iniciar grabación de nota de voz'}
              className="relative w-[108px] h-[108px] lg:w-[126px] lg:h-[126px] text-on-primary transition-transform duration-state-change ease-state-change hover:scale-[1.03] active:scale-[0.98] disabled:opacity-60 disabled:cursor-wait flex items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
            >
              <svg
                viewBox="0 0 120 120"
                fill="none"
                aria-hidden="true"
                className={`absolute inset-0 w-full h-full transition-colors duration-state-change ease-state-change ${
                  isRecording ? 'text-error' : 'text-primary'
                }`}
              >
                <defs>
                  <clipPath id="amberPebbleClip">
                    <path d="M44 16C64 11 86 18 98 35C110 52 110 78 95 94C79 110 48 112 30 98C12 84 10 56 19 36C25 23 33 19 44 16Z" />
                  </clipPath>
                </defs>

                {/* Base organic rounded amber stone */}
                <path
                  d="M44 16C64 11 86 18 98 35C110 52 110 78 95 94C79 110 48 112 30 98C12 84 10 56 19 36C25 23 33 19 44 16Z"
                  fill="currentColor"
                />

                {/* Flat low-poly facets clipped to the rounded stone */}
                <g clipPath="url(#amberPebbleClip)">
                  {/* Left bright highlight sliver */}
                  <path
                    d="M46 10L38 36L20 74L14 96L4 56L18 18L46 10Z"
                    fill="#FFF1EB"
                    fillOpacity="0.24"
                  />
                  {/* Top sloped facet */}
                  <path
                    d="M46 10L90 22L69 40L38 36L46 10Z"
                    fill="#FFF1EB"
                    fillOpacity="0.11"
                  />
                  {/* Upper-right medium shaded facet */}
                  <path
                    d="M90 22L114 48L108 82L74 70L69 40L90 22Z"
                    fill="#000000"
                    fillOpacity="0.14"
                  />
                  {/* Bottom-right deepest shaded facet */}
                  <path
                    d="M108 82L92 112L63 114L67 81L74 70L108 82Z"
                    fill="#000000"
                    fillOpacity="0.28"
                  />
                  {/* Curved specular arc on upper-left facet */}
                  <path
                    d="M27 55C29 44 33 36 40 29"
                    stroke="#FFF1EB"
                    strokeOpacity="0.65"
                    strokeWidth="3.2"
                    strokeLinecap="round"
                  />
                </g>
              </svg>
              <span
                className="relative z-10 -translate-x-[3px] -translate-y-[2px] material-symbols-outlined material-symbols-filled text-[32px] lg:text-[38px]"
                aria-hidden="true"
              >
                {isProcessing ? 'hourglass_top' : isRecording ? 'stop' : 'mic'}
              </span>
            </button>

            <span className="font-mono text-mono-lg text-on-surface tabular-nums">
              {formatTimer(elapsedSeconds)}
            </span>

            {/* Live microphone level visualizer while recording */}
            {isRecording && (
              <div className="flex items-center justify-center gap-1 h-7" aria-hidden="true">
                {audioLevels.map((lvl, idx) => (
                  <span
                    key={idx}
                    className="w-1 rounded-full bg-error transition-transform duration-75"
                    style={{ height: `${Math.round(lvl * 26)}px` }}
                  />
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-col items-center gap-gutter-sm text-center max-w-prose">
            <p className="font-body text-body-sm lg:text-body-md text-on-surface-variant text-pretty">
              Menciona qué tareas completaste, cuántas horas trabajaste, qué herramientas usaste y qué aprendiste hoy.
            </p>

            {/* Secondary input options for accessibility & audio upload */}
            <div className="flex flex-wrap items-center justify-center gap-gutter-md pt-gutter-xs">
              <button
                type="button"
                disabled={isRecording || isProcessing}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 text-label-sm font-label text-on-surface-variant hover:text-primary transition-colors disabled:opacity-50 min-h-[36px]"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  upload_file
                </span>
                <span>Subir audio</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*"
                onChange={handleAudioFileUpload}
                className="hidden"
              />

              <button
                type="button"
                disabled={isRecording || isProcessing}
                onClick={() => setShowTextInput((v) => !v)}
                className="inline-flex items-center gap-1.5 text-label-sm font-label text-on-surface-variant hover:text-primary transition-colors disabled:opacity-50 min-h-[36px]"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  edit_note
                </span>
                <span>{showTextInput ? 'Ocultar nota escrita' : 'Escribir nota'}</span>
              </button>
            </div>
          </div>

          {showTextInput && (
            <form onSubmit={handleStructureManualText} className="w-full flex flex-col gap-gutter-sm pt-gutter-xs">
              <textarea
                rows={3}
                value={manualText}
                onChange={(e) => setManualText(e.target.value)}
                placeholder="Ej: Hoy trabajé 6 horas integrando Multer en Express con Gemini para estructurar las bitácoras en SQLite..."
                className="w-full p-gutter-md rounded-md bg-surface-container-low border border-outline-variant text-on-surface font-body text-body-sm placeholder:text-on-surface-variant focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={isProcessing || !manualText.trim()}
                  className="inline-flex items-center justify-center gap-gutter-xs px-gutter-lg py-gutter-sm min-h-[40px] rounded-full bg-primary text-on-primary hover:bg-primary-container disabled:opacity-50 transition-colors"
                >
                  <span className="font-label text-label-lg">Redactar con IA</span>
                </button>
              </div>
            </form>
          )}

          {recordedAudioUrl && !isRecording && (
            <div className="w-full p-gutter-sm rounded-md bg-surface-container-low border border-outline-variant flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface-variant">Último audio capturado</span>
              <audio controls src={recordedAudioUrl} className="w-full h-9" />
            </div>
          )}

          {combinedError && (
            <div
              role="alert"
              className="w-full p-gutter-md rounded-md bg-error-container text-on-error-container flex items-start gap-gutter-sm text-body-sm"
            >
              <span className="material-symbols-outlined text-[18px] shrink-0" aria-hidden="true">
                error
              </span>
              <span>{combinedError}</span>
            </div>
          )}

          {savedMessage && (
            <div
              role="status"
              className="w-full p-gutter-md rounded-md bg-surface-container-low border border-primary flex items-center justify-between gap-gutter-sm text-body-sm text-on-surface"
            >
              <div className="flex items-center gap-gutter-xs">
                <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">
                  check_circle
                </span>
                <span>{savedMessage}</span>
              </div>
              <button
                type="button"
                onClick={onGoToHistory}
                className="font-label text-label-sm text-primary hover:underline whitespace-nowrap"
              >
                Ver historial
              </button>
            </div>
          )}
        </section>

        {/* Right column: Structured AI Draft Card */}
        <section aria-label="Ficha técnica generada" className="col-span-12 lg:col-span-6">
          {!showDraftEditor ? (
            <article className="flex flex-col items-center justify-center text-center gap-gutter-md p-gutter-xl lg:min-h-[480px] rounded-xl bg-surface-container-lowest border border-dashed border-outline-variant">
              <div className="w-12 h-12 rounded-full bg-surface-container-low border border-outline-variant flex items-center justify-center">
                <span className="material-symbols-outlined text-[24px] text-primary" aria-hidden="true">
                  description
                </span>
              </div>
              <div className="flex flex-col gap-gutter-xs max-w-sm">
                <h2 className="font-headline text-headline-md text-on-surface">
                  Tu ficha técnica aparecerá aquí
                </h2>
                <p className="font-body text-body-sm text-on-surface-variant text-pretty">
                  Graba una nota de voz, sube un audio o escribe un resumen rápido. También puedes llenar los campos manualmente.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDraft((prev) => ({
                    ...prev,
                    entryDate: selectedDate,
                    hours: stopwatch.elapsedHours > 0 ? stopwatch.elapsedHours : prev.hours,
                  }));
                  setIsEditing(true);
                }}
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
                      onClick={() => setIsEditing((v) => !v)}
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
                      onChange={(e) => setDraft((prev) => ({ ...prev, title: e.target.value }))}
                      className="w-full px-gutter-sm py-1 rounded-sm bg-surface-container-low border border-outline-variant font-headline text-headline-md text-on-surface placeholder:text-on-surface-variant/60 focus:border-primary focus:outline-none"
                    />
                  ) : (
                    <h2 className="font-headline text-headline-md text-on-surface text-balance">
                      {draft.title || 'Sin título'}
                    </h2>
                  )}
                </div>

                {trackHours && (
                  isEditing ? (
                    <label className="flex items-center gap-1 px-gutter-sm py-1 rounded-md bg-surface-container-low border border-outline-variant shrink-0">
                      <input
                        type="number"
                        step="0.05"
                        min="0"
                        max="24"
                        value={draft.hours}
                        onChange={(e) => {
                          setStopwatchAppliedToDraft(false);
                          setDraft((prev) => ({ ...prev, hours: Math.max(0, Number(e.target.value) || 0) }));
                        }}
                        className="w-14 bg-transparent font-mono text-mono-sm text-primary tabular-nums text-right focus:outline-none"
                      />
                      <span className="font-mono text-mono-sm text-on-surface-variant">h</span>
                    </label>
                  ) : (
                    <span className="px-gutter-sm py-gutter-xs rounded-md bg-surface-container-low font-mono text-mono-sm text-primary tabular-nums shrink-0">
                      {formatHoursCompact(draft.hours)} h
                    </span>
                  )
                )}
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
                                setDraft((prev) => ({ ...prev, activities: next }));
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
                    onChange={(e) => setDraft((prev) => ({ ...prev, keyLearning: e.target.value }))}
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
                  onClick={handleResetDraft}
                  disabled={isRecording || isProcessing || isSaving}
                  className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md lg:px-gutter-lg py-gutter-sm min-h-[44px] rounded-full bg-surface-container-lowest border border-outline-variant text-on-surface hover:bg-surface-container-low transition-colors duration-state-change ease-state-change whitespace-nowrap"
                >
                  <span className="font-label text-label-lg">Limpiar</span>
                </button>
                <button
                  type="button"
                  onClick={handleSaveEntry}
                  disabled={isRecording || isProcessing || isSaving}
                  className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md lg:px-gutter-lg py-gutter-sm min-h-[44px] rounded-full bg-primary text-on-primary hover:bg-primary-container disabled:opacity-60 transition-colors duration-state-change ease-state-change whitespace-nowrap"
                >
                  <span className="font-label text-label-lg">
                    {isSaving ? 'Guardando...' : 'Guardar en bitácora'}
                  </span>
                </button>
              </footer>
            </article>
          )}
        </section>
      </div>
    </>
  );
};
