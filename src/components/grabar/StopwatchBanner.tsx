import React from 'react';
import { formatHoursCompact, formatStopwatch } from '../../lib/format.ts';

export interface StopwatchController {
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

interface StopwatchBannerProps {
  stopwatch: StopwatchController;
  appliedStopwatchNotice: boolean;
  onApplyStopwatchHours: () => void;
}

export const StopwatchBanner: React.FC<StopwatchBannerProps> = ({
  stopwatch,
  appliedStopwatchNotice,
  onApplyStopwatchHours,
}) => {
  if (!stopwatch.isEnabled) return null;

  return (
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
            {stopwatch.isRunning && <span className="font-label text-label-sm text-primary">· En curso</span>}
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
              onClick={onApplyStopwatchHours}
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
  );
};

