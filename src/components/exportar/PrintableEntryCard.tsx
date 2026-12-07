import React from 'react';
import { formatExportDateEs } from '../../lib/exportReport.ts';
import type { LogEntry } from '../../types.ts';

interface PrintableEntryCardProps {
  entry: LogEntry;
  trackHours: boolean;
  includeTranscript: boolean;
  checked: boolean;
  onToggle: () => void;
}

export const PrintableEntryCard: React.FC<PrintableEntryCardProps> = ({
  entry,
  trackHours,
  includeTranscript,
  checked,
  onToggle,
}) => (
  <div
    className={`print-avoid-break pb-gutter-md border-b border-outline-variant/60 print:border-[#F2DFD6] last:border-b-0 flex items-start gap-gutter-md transition-opacity ${
      checked ? '' : 'print-excluded opacity-45'
    }`}
  >
    <div className="flex-1 min-w-0 flex flex-col gap-gutter-xs">
      <div className="flex items-baseline justify-between gap-gutter-sm">
        <div className="flex flex-wrap items-baseline gap-gutter-sm">
          <span className="font-mono text-mono-sm text-on-surface-variant print:text-[#564338] tabular-nums">
            {formatExportDateEs(entry.entryDate)}
          </span>
          <span aria-hidden="true" className="text-outline-variant print:text-[#DDC1B3]">
            ·
          </span>
          <h4 className="font-title text-title-md text-on-surface print:text-[#231914]">{entry.title}</h4>
        </div>
        {trackHours && (
          <span className="font-mono text-mono-sm text-primary print:text-[#903F00] tabular-nums shrink-0">
            {entry.hours.toFixed(1)} h
          </span>
        )}
      </div>

      {entry.technologies.length > 0 && (
        <p className="font-mono text-mono-sm text-on-surface-variant print:text-[#564338]">
          Tecnologías: {entry.technologies.join(' · ')}
        </p>
      )}

      <ul className="list-disc pl-5 flex flex-col gap-1 font-body text-body-sm text-on-surface print:text-[#231914]">
        {entry.activities.map((act, idx) => (
          <li key={idx}>{act}</li>
        ))}
      </ul>

      <p className="mt-1 px-gutter-sm py-1.5 rounded-sm bg-surface-container-low border border-outline-variant print:bg-[#FFF8F6] print:border-[#EAD6CD] font-body text-body-sm text-on-surface print:text-[#231914]">
        <strong className="font-semibold text-primary print:text-[#903F00]">Aprendizaje clave:</strong> {entry.keyLearning}
      </p>

      {includeTranscript && entry.rawTranscript && (
        <p className="font-body text-body-sm text-on-surface-variant print:text-[#564338] italic">
          Transcripción de voz: "{entry.rawTranscript}"
        </p>
      )}
    </div>

    <label
      className="no-print pt-0.5 shrink-0 flex items-center gap-1.5 cursor-pointer select-none"
      title={checked ? 'Quitar esta nota del informe' : 'Incluir esta nota en el informe'}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={onToggle}
        aria-label={`Incluir nota ${entry.title}`}
        className="w-5 h-5 rounded-sm border-outline-variant accent-amber-glow cursor-pointer"
      />
    </label>
  </div>
);

