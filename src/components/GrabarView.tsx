import React, { useEffect, useRef, useState } from 'react';
import { useAudioRecorder } from '../hooks/useAudioRecorder.ts';
import { createLogEntry, structureTextNote, transcribeAudio } from '../lib/api.ts';
import { formatDateEs, formatStopwatch, getTodayIso } from '../lib/format.ts';
import type { DraftEntry, InternshipStats, LogEntry } from '../types.ts';
import { DraftEditorCard } from './grabar/DraftEditorCard.tsx';
import { StopwatchBanner, type StopwatchController } from './grabar/StopwatchBanner.tsx';
import { VoiceStudioCard } from './grabar/VoiceStudioCard.tsx';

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
    const raw =
      window.localStorage.getItem(DRAFT_STORAGE_KEY) || window.sessionStorage.getItem(DRAFT_STORAGE_KEY);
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
  const [showTextInput, setShowTextInput] = useState(false);
  const [manualText, setManualText] = useState('');
  const [recordedAudioUrl, setRecordedAudioUrl] = useState<string | null>(null);
  const [appliedStopwatchNotice, setAppliedStopwatchNotice] = useState(false);
  const [stopwatchAppliedToDraft, setStopwatchAppliedToDraft] = useState(false);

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
      const serialized = JSON.stringify({ selectedDate, draft, isGeneratedDraft });
      window.localStorage.setItem(DRAFT_STORAGE_KEY, serialized);
      window.sessionStorage.removeItem(DRAFT_STORAGE_KEY);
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

  const handleResetDraft = () => {
    setSavedMessage(null);
    setApiError(null);
    clearError();
    setAudioPreviewUrl(null);
    setIsGeneratedDraft(false);
    setIsEditing(false);
    setStopwatchAppliedToDraft(false);
    setDraft(createEmptyDraft(selectedDate));
  };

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

      <StopwatchBanner
        stopwatch={stopwatch}
        appliedStopwatchNotice={appliedStopwatchNotice}
        onApplyStopwatchHours={handleApplyStopwatchHours}
      />

      {/* Main 2-column grid */}
      <div className="grid grid-cols-12 gap-gutter-lg items-start">
        <VoiceStudioCard
          statusText={statusText}
          isRecording={isRecording}
          isProcessing={isProcessing}
          elapsedSeconds={elapsedSeconds}
          audioLevels={audioLevels}
          showTextInput={showTextInput}
          manualText={manualText}
          recordedAudioUrl={recordedAudioUrl}
          combinedError={combinedError}
          savedMessage={savedMessage}
          onRecordToggle={handleRecordToggle}
          onAudioFileUpload={handleAudioFileUpload}
          onToggleTextInput={() => setShowTextInput((v) => !v)}
          onManualTextChange={setManualText}
          onStructureManualText={handleStructureManualText}
          onGoToHistory={onGoToHistory}
        />

        <DraftEditorCard
          draft={draft}
          showDraftEditor={showDraftEditor}
          trackHours={trackHours}
          isGeneratedDraft={isGeneratedDraft}
          isEditing={isEditing}
          isRecording={isRecording}
          isProcessing={isProcessing}
          isSaving={isSaving}
          onStartManualDraft={() => {
            setDraft((prev) => ({
              ...prev,
              entryDate: selectedDate,
              hours: stopwatch.elapsedHours > 0 ? stopwatch.elapsedHours : prev.hours,
            }));
            setIsEditing(true);
          }}
          onToggleEditing={() => setIsEditing((v) => !v)}
          onChangeDraft={setDraft}
          onHoursChange={(hours) => {
            setStopwatchAppliedToDraft(false);
            setDraft((prev) => ({ ...prev, hours }));
          }}
          onResetDraft={handleResetDraft}
          onSaveEntry={handleSaveEntry}
        />
      </div>
    </>
  );
};
