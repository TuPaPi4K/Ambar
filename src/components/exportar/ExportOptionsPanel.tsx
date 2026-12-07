import React from 'react';

interface ExportOptionsPanelProps {
  fromDate: string;
  toDate: string;
  techFilter: string;
  availableTechs: string[];
  hasActiveFilters: boolean;
  groupByWeek: boolean;
  includeTranscript: boolean;
  executiveSummary: string;
  isGeneratingSummary: boolean;
  summaryError: string | null;
  filteredCount: number;
  hasMarkdown: boolean;
  copied: boolean;
  onFromDateChange: (value: string) => void;
  onToDateChange: (value: string) => void;
  onTechFilterChange: (value: string) => void;
  onGroupByWeekChange: (checked: boolean) => void;
  onIncludeTranscriptChange: (checked: boolean) => void;
  onResetFilters: () => void;
  onGenerateSummary: () => void;
  onExecutiveSummaryChange: (value: string) => void;
  onPrintPdf: () => void;
  onDownloadMarkdown: () => void;
  onCopyMarkdown: () => void;
}

export const ExportOptionsPanel: React.FC<ExportOptionsPanelProps> = ({
  fromDate,
  toDate,
  techFilter,
  availableTechs,
  hasActiveFilters,
  groupByWeek,
  includeTranscript,
  executiveSummary,
  isGeneratingSummary,
  summaryError,
  filteredCount,
  hasMarkdown,
  copied,
  onFromDateChange,
  onToDateChange,
  onTechFilterChange,
  onGroupByWeekChange,
  onIncludeTranscriptChange,
  onResetFilters,
  onGenerateSummary,
  onExecutiveSummaryChange,
  onPrintPdf,
  onDownloadMarkdown,
  onCopyMarkdown,
}) => (
  <section
    aria-label="Opciones de exportación"
    className="no-print col-span-12 lg:col-span-4 p-gutter-lg rounded-xl bg-surface-container-lowest border border-outline-variant flex flex-col gap-gutter-md"
  >
    <div className="flex items-center justify-between gap-gutter-xs">
      <h2 className="font-headline text-headline-md text-on-surface">Configurar informe</h2>
      {hasActiveFilters && (
        <button type="button" onClick={onResetFilters} className="font-label text-label-sm text-primary hover:underline">
          Restablecer
        </button>
      )}
    </div>

    {/* Date Range */}
    <div className="grid grid-cols-2 gap-gutter-xs">
      <label className="flex flex-col gap-1">
        <span className="font-label text-label-sm text-on-surface-variant">Desde</span>
        <input
          type="date"
          value={fromDate}
          max={toDate || undefined}
          onChange={(e) => onFromDateChange(e.target.value)}
          className="px-gutter-sm py-gutter-sm rounded-md bg-surface-container-low border border-outline-variant text-on-surface font-mono text-mono-sm focus:border-primary focus:outline-none"
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className="font-label text-label-sm text-on-surface-variant">Hasta</span>
        <input
          type="date"
          value={toDate}
          min={fromDate || undefined}
          onChange={(e) => onToDateChange(e.target.value)}
          className="px-gutter-sm py-gutter-sm rounded-md bg-surface-container-low border border-outline-variant text-on-surface font-mono text-mono-sm focus:border-primary focus:outline-none"
        />
      </label>
    </div>

    {/* Technology Filter */}
    <label className="flex flex-col gap-1">
      <span className="font-label text-label-sm text-on-surface-variant">Tecnología</span>
      <select
        value={techFilter}
        onChange={(e) => onTechFilterChange(e.target.value)}
        className="px-gutter-md py-gutter-sm rounded-md bg-surface-container-low border border-outline-variant text-on-surface font-body text-body-sm focus:border-primary focus:outline-none"
      >
        <option value="all">Todas las tecnologías</option>
        {availableTechs.map((tech) => (
          <option key={tech} value={tech}>
            {tech}
          </option>
        ))}
      </select>
    </label>

    {/* Structure Toggles */}
    <div className="flex flex-col gap-gutter-xs">
      <label className="p-gutter-md rounded-lg bg-surface-container-low border border-outline-variant flex items-center justify-between gap-gutter-sm cursor-pointer">
        <span className="font-body text-body-sm text-on-surface">Agrupar por semanas</span>
        <input
          type="checkbox"
          checked={groupByWeek}
          onChange={(e) => onGroupByWeekChange(e.target.checked)}
          className="w-4 h-4 rounded-sm bg-surface-container-lowest border-outline-variant accent-amber-glow"
        />
      </label>

      <label className="p-gutter-md rounded-lg bg-surface-container-low border border-outline-variant flex items-center justify-between gap-gutter-sm cursor-pointer">
        <span className="font-body text-body-sm text-on-surface">Incluir transcripción de voz</span>
        <input
          type="checkbox"
          checked={includeTranscript}
          onChange={(e) => onIncludeTranscriptChange(e.target.checked)}
          className="w-4 h-4 rounded-sm bg-surface-container-lowest border-outline-variant accent-amber-glow"
        />
      </label>
    </div>

    {/* Gemini Executive Summary Control */}
    <div className="pt-gutter-sm border-t border-outline-variant flex flex-col gap-gutter-sm">
      <div className="flex items-center justify-between gap-gutter-xs">
        <span className="font-label text-label-sm text-on-surface-variant">Resumen ejecutivo (IA)</span>
        {executiveSummary && (
          <button
            type="button"
            onClick={() => onExecutiveSummaryChange('')}
            className="font-label text-label-sm text-on-surface-variant hover:text-error"
          >
            Quitar
          </button>
        )}
      </div>

      <button
        type="button"
        disabled={isGeneratingSummary || filteredCount === 0}
        onClick={onGenerateSummary}
        className="w-full inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-sm min-h-[42px] rounded-full bg-secondary-container text-on-secondary-container hover:opacity-90 disabled:opacity-50 transition-opacity font-label text-label-lg"
      >
        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
          {isGeneratingSummary ? 'hourglass_top' : 'auto_awesome'}
        </span>
        <span>
          {isGeneratingSummary
            ? 'Redactando resumen...'
            : executiveSummary
              ? 'Regenerar con Gemini'
              : 'Generar resumen con Gemini'}
        </span>
      </button>

      {summaryError && (
        <div role="alert" className="p-gutter-sm rounded-md bg-error-container text-on-error-container text-body-sm">
          {summaryError}
        </div>
      )}

      {executiveSummary && (
        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm text-on-surface-variant">Texto editable del resumen</span>
          <textarea
            rows={5}
            value={executiveSummary}
            onChange={(e) => onExecutiveSummaryChange(e.target.value)}
            className="w-full p-gutter-sm rounded-md bg-surface-container-low border border-outline-variant text-on-surface font-body text-body-sm focus:border-primary focus:outline-none"
          />
        </label>
      )}
    </div>

    {/* Export Actions */}
    <div className="flex flex-col gap-gutter-xs pt-gutter-sm border-t border-outline-variant">
      <button
        type="button"
        disabled={filteredCount === 0}
        onClick={onPrintPdf}
        className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm min-h-[44px] rounded-full bg-primary text-on-primary hover:bg-primary-container disabled:opacity-50 transition-colors duration-state-change font-label text-label-lg"
      >
        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
          picture_as_pdf
        </span>
        <span>Guardar / Imprimir PDF</span>
      </button>

      <button
        type="button"
        disabled={filteredCount === 0}
        onClick={onDownloadMarkdown}
        className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm min-h-[44px] rounded-full bg-surface-container-lowest border border-outline-variant text-on-surface hover:bg-surface-container-low disabled:opacity-50 transition-colors duration-state-change font-label text-label-lg"
      >
        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
          download
        </span>
        <span>Descargar bitacora.md</span>
      </button>

      <button
        type="button"
        disabled={!hasMarkdown || filteredCount === 0}
        onClick={onCopyMarkdown}
        className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm min-h-[40px] rounded-full text-on-surface-variant hover:bg-surface-container-low disabled:opacity-50 transition-colors duration-state-change font-label text-label-sm"
      >
        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
          {copied ? 'check' : 'content_copy'}
        </span>
        <span>{copied ? 'Copiado al portapapeles' : 'Copiar código Markdown'}</span>
      </button>
    </div>
  </section>
);

