import React, { useRef } from 'react';
import { formatTimer } from '../../lib/format.ts';

interface VoiceStudioCardProps {
  statusText: string;
  isRecording: boolean;
  isProcessing: boolean;
  elapsedSeconds: number;
  audioLevels: number[];
  showTextInput: boolean;
  manualText: string;
  recordedAudioUrl: string | null;
  combinedError: string | null;
  savedMessage: string | null;
  onRecordToggle: () => void;
  onAudioFileUpload: (ev: React.ChangeEvent<HTMLInputElement>) => void;
  onToggleTextInput: () => void;
  onManualTextChange: (value: string) => void;
  onStructureManualText: (ev: React.FormEvent) => void;
  onGoToHistory: () => void;
}

export const VoiceStudioCard: React.FC<VoiceStudioCardProps> = ({
  statusText,
  isRecording,
  isProcessing,
  elapsedSeconds,
  audioLevels,
  showTextInput,
  manualText,
  recordedAudioUrl,
  combinedError,
  savedMessage,
  onRecordToggle,
  onAudioFileUpload,
  onToggleTextInput,
  onManualTextChange,
  onStructureManualText,
  onGoToHistory,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <section
      aria-label="Grabadora de voz"
      className="col-span-12 lg:col-span-6 p-gutter-lg lg:p-gutter-xl rounded-xl bg-surface-container-lowest border border-outline-variant flex flex-col items-center justify-center gap-gutter-md lg:gap-gutter-lg lg:min-h-[480px]"
    >
      {/* Mobile Title inside card */}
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
          onClick={onRecordToggle}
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

            <path
              d="M44 16C64 11 86 18 98 35C110 52 110 78 95 94C79 110 48 112 30 98C12 84 10 56 19 36C25 23 33 19 44 16Z"
              fill="currentColor"
            />

            <g clipPath="url(#amberPebbleClip)">
              <path d="M46 10L38 36L20 74L14 96L4 56L18 18L46 10Z" fill="#FFF1EB" fillOpacity="0.24" />
              <path d="M46 10L90 22L69 40L38 36L46 10Z" fill="#FFF1EB" fillOpacity="0.11" />
              <path d="M90 22L114 48L108 82L74 70L69 40L90 22Z" fill="#000000" fillOpacity="0.14" />
              <path d="M108 82L92 112L63 114L67 81L74 70L108 82Z" fill="#000000" fillOpacity="0.28" />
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

        <span className="font-mono text-mono-lg text-on-surface tabular-nums">{formatTimer(elapsedSeconds)}</span>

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
          <input ref={fileInputRef} type="file" accept="audio/*" onChange={onAudioFileUpload} className="hidden" />

          <button
            type="button"
            disabled={isRecording || isProcessing}
            onClick={onToggleTextInput}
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
        <form onSubmit={onStructureManualText} className="w-full flex flex-col gap-gutter-sm pt-gutter-xs">
          <textarea
            rows={3}
            value={manualText}
            onChange={(e) => onManualTextChange(e.target.value)}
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
  );
};

