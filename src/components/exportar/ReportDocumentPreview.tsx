import React from 'react';
import { formatExportDateEs, type WeekGroup } from '../../lib/exportReport.ts';
import type { AISettings, LogEntry } from '../../types.ts';
import { PrintableEntryCard } from './PrintableEntryCard.tsx';

export type PreviewTab = 'documento' | 'markdown';

interface ReportDocumentPreviewProps {
  previewTab: PreviewTab;
  settings: AISettings;
  fromDate: string;
  toDate: string;
  candidateEntries: LogEntry[];
  filteredEntries: LogEntry[];
  candidateWeekGroups: WeekGroup[];
  excludedSet: Set<number>;
  groupByWeek: boolean;
  includeTranscript: boolean;
  executiveSummary: string;
  totalEntries: number;
  totalHours: number;
  progressPct: number;
  markdown: string;
  onSelectPreviewTab: (tab: PreviewTab) => void;
  onSelectAll: () => void;
  onDeselectAll: () => void;
  onToggleEntry: (id: number) => void;
  onResetFilters: () => void;
}

export const ReportDocumentPreview: React.FC<ReportDocumentPreviewProps> = ({
  previewTab,
  settings,
  fromDate,
  toDate,
  candidateEntries,
  filteredEntries,
  candidateWeekGroups,
  excludedSet,
  groupByWeek,
  includeTranscript,
  executiveSummary,
  totalEntries,
  totalHours,
  progressPct,
  markdown,
  onSelectPreviewTab,
  onSelectAll,
  onDeselectAll,
  onToggleEntry,
  onResetFilters,
}) => (
  <section
    aria-label="Vista previa del informe"
    className="col-span-12 lg:col-span-8 print:col-span-12 flex flex-col gap-gutter-md"
  >
    {/* Preview Mode Tabs & Selection Controls */}
    <div className="no-print flex flex-wrap items-center justify-between gap-gutter-sm p-gutter-md rounded-xl bg-surface-container-lowest border border-outline-variant">
      <div className="inline-flex items-center gap-1 p-1 rounded-full bg-surface-container-low border border-outline-variant">
        <button
          type="button"
          onClick={() => onSelectPreviewTab('documento')}
          className={`px-gutter-md py-1.5 rounded-full font-label text-label-sm transition-colors whitespace-nowrap ${
            previewTab === 'documento'
              ? 'bg-primary text-on-primary'
              : 'text-on-surface-variant hover:text-on-surface'
          }`}
        >
          Vista Documento (PDF)
        </button>
        <button
          type="button"
          onClick={() => onSelectPreviewTab('markdown')}
          className={`px-gutter-md py-1.5 rounded-full font-label text-label-sm transition-colors whitespace-nowrap ${
            previewTab === 'markdown'
              ? 'bg-primary text-on-primary'
              : 'text-on-surface-variant hover:text-on-surface'
          }`}
        >
          Código Markdown
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-gutter-sm">
        {candidateEntries.length > 0 && (
          <div className="flex items-center gap-gutter-xs pr-gutter-sm border-r border-outline-variant">
            <button
              type="button"
              onClick={onSelectAll}
              disabled={filteredEntries.length === candidateEntries.length}
              className="font-label text-label-sm text-primary hover:underline disabled:opacity-40"
            >
              Todas
            </button>
            <span aria-hidden="true" className="text-outline-variant">
              ·
            </span>
            <button
              type="button"
              onClick={onDeselectAll}
              disabled={filteredEntries.length === 0}
              className="font-label text-label-sm text-on-surface-variant hover:text-on-surface hover:underline disabled:opacity-40"
            >
              Ninguna
            </button>
          </div>
        )}

        <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
          {totalEntries}/{candidateEntries.length} {candidateEntries.length === 1 ? 'nota' : 'notas'}
          {settings.trackHours ? ` · ${totalHours.toFixed(1)} h` : ''}
        </span>
      </div>
    </div>

    {candidateEntries.length === 0 ? (
      <div className="no-print p-gutter-xl rounded-xl bg-surface-container-lowest border border-outline-variant flex flex-col items-center text-center gap-gutter-md">
        <span className="material-symbols-outlined text-[36px] text-primary" aria-hidden="true">
          date_range
        </span>
        <div className="flex flex-col gap-gutter-xs max-w-md">
          <h2 className="font-headline text-headline-md text-on-surface">Sin jornadas en este rango</h2>
          <p className="font-body text-body-sm text-on-surface-variant">
            Ajusta las fechas o el filtro de tecnología para incluir registros en tu informe.
          </p>
        </div>
        <button
          type="button"
          onClick={onResetFilters}
          className="px-gutter-lg py-gutter-sm min-h-[40px] rounded-full bg-primary text-on-primary font-label text-label-lg"
        >
          Restablecer filtros
        </button>
      </div>
    ) : (
      <>
        <article
          className={`print-sheet rounded-xl bg-surface-container-lowest text-on-surface border border-outline-variant print:bg-white print:text-[#231914] p-gutter-lg lg:p-gutter-xl flex flex-col gap-gutter-lg ${
            previewTab === 'documento' ? 'block' : 'hidden print:block'
          }`}
        >
          <header className="pb-gutter-md border-b border-outline-variant print:border-[#DDC1B3] flex flex-col gap-gutter-sm">
            <div className="flex flex-wrap items-start justify-between gap-gutter-sm">
              <div className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-primary print:text-[#903F00]">
                  Informe de Pasantías
                </span>
                <h2 className="font-headline text-headline-lg text-on-surface print:text-[#231914]">
                  Bitácora de Actividades — Ambar
                </h2>
              </div>
              <span className="font-mono text-mono-sm text-on-surface-variant print:text-[#564338] tabular-nums">
                {new Date().toLocaleDateString('es-ES', { dateStyle: 'medium' })}
              </span>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-gutter-sm pt-gutter-xs text-body-sm">
              {settings.studentName && (
                <div className="flex flex-col">
                  <span className="font-label text-label-sm text-on-surface-variant print:text-[#564338]">Pasante</span>
                  <span className="font-body font-medium text-on-surface print:text-[#231914]">
                    {settings.studentName}
                  </span>
                </div>
              )}
              {settings.companyName && (
                <div className="flex flex-col">
                  <span className="font-label text-label-sm text-on-surface-variant print:text-[#564338]">Empresa</span>
                  <span className="font-body font-medium text-on-surface print:text-[#231914]">
                    {settings.companyName}
                  </span>
                </div>
              )}
              <div className="flex flex-col">
                <span className="font-label text-label-sm text-on-surface-variant print:text-[#564338]">Período</span>
                <span className="font-mono text-mono-sm text-on-surface print:text-[#231914] tabular-nums">
                  {fromDate ? formatExportDateEs(fromDate) : 'Inicio'} –{' '}
                  {toDate ? formatExportDateEs(toDate) : 'Actual'}
                </span>
              </div>
              <div className="flex flex-col">
                <span className="font-label text-label-sm text-on-surface-variant print:text-[#564338]">Resumen</span>
                <span className="font-mono text-mono-sm text-primary print:text-[#903F00] tabular-nums">
                  {totalEntries} {totalEntries === 1 ? 'nota' : 'notas'}
                  {settings.trackHours ? ` · ${totalHours.toFixed(1)} h (${progressPct}%)` : ''}
                </span>
              </div>
            </div>
          </header>

          {filteredEntries.length === 0 && (
            <div className="no-print p-gutter-md rounded-lg bg-surface-container-low border border-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm">
              <span className="font-body text-body-sm text-on-surface-variant">
                No hay notas marcadas para exportar. Activa las casillas al lado de las notas que quieras incluir.
              </span>
              <button
                type="button"
                onClick={onSelectAll}
                className="font-label text-label-sm text-primary hover:underline shrink-0"
              >
                Marcar todas
              </button>
            </div>
          )}

          {executiveSummary.trim() && filteredEntries.length > 0 && (
            <section className="print-avoid-break p-gutter-md rounded-lg bg-surface-container-low border border-outline-variant print:bg-[#FFF8F6] print:border-[#DDC1B3] flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-primary print:text-[#903F00]">Resumen ejecutivo</span>
              <div className="font-body text-body-sm text-on-surface print:text-[#231914] whitespace-pre-line leading-relaxed">
                {executiveSummary.trim()}
              </div>
            </section>
          )}

          {groupByWeek ? (
            <div className="flex flex-col gap-gutter-lg">
              {candidateWeekGroups.map((group) => {
                const selectedInWeek = group.entries.filter((entry) => !excludedSet.has(entry.id));
                const selectedWeekHours =
                  Math.round(selectedInWeek.reduce((acc, e) => acc + e.hours, 0) * 10) / 10;
                const weekHasSelected = selectedInWeek.length > 0;

                return (
                  <section
                    key={group.weekKey}
                    className={`flex flex-col gap-gutter-md ${weekHasSelected ? '' : 'print-excluded opacity-55'}`}
                  >
                    <div className="flex items-baseline justify-between gap-gutter-sm pb-gutter-xs border-b border-outline-variant print:border-[#EAD6CD]">
                      <h3 className="font-headline text-headline-md text-primary print:text-[#903F00]">
                        {group.weekLabel}
                      </h3>
                      {settings.trackHours && (
                        <span className="font-mono text-mono-sm text-on-surface-variant print:text-[#564338] tabular-nums shrink-0">
                          Subtotal: {selectedWeekHours.toFixed(1)} h
                        </span>
                      )}
                    </div>

                    <div className="flex flex-col gap-gutter-md">
                      {group.entries.map((entry) => (
                        <PrintableEntryCard
                          key={entry.id}
                          entry={entry}
                          trackHours={settings.trackHours}
                          includeTranscript={includeTranscript}
                          checked={!excludedSet.has(entry.id)}
                          onToggle={() => onToggleEntry(entry.id)}
                        />
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-col gap-gutter-md">
              {candidateEntries.map((entry) => (
                <PrintableEntryCard
                  key={entry.id}
                  entry={entry}
                  trackHours={settings.trackHours}
                  includeTranscript={includeTranscript}
                  checked={!excludedSet.has(entry.id)}
                  onToggle={() => onToggleEntry(entry.id)}
                />
              ))}
            </div>
          )}
        </article>

        {previewTab === 'markdown' && (
          <article className="no-print p-gutter-lg rounded-xl bg-surface-container-lowest border border-outline-variant flex flex-col gap-gutter-md">
            <header className="flex items-center justify-between gap-gutter-sm pb-gutter-sm border-b border-outline-variant">
              <span className="font-label text-label-sm text-primary">Código Markdown generado</span>
              <span className="font-mono text-mono-sm text-on-surface-variant">bitacora-pasantias.md</span>
            </header>
            {filteredEntries.length === 0 ? (
              <div className="p-gutter-lg rounded-md bg-surface-container-low border border-outline-variant flex flex-col items-center text-center gap-gutter-sm">
                <p className="font-body text-body-sm text-on-surface-variant">
                  No hay notas seleccionadas. Marca las notas que quieras incluir en Vista Documento o selecciona todas.
                </p>
                <button
                  type="button"
                  onClick={onSelectAll}
                  className="px-gutter-md py-1.5 rounded-full bg-primary text-on-primary font-label text-label-sm"
                >
                  Seleccionar todas
                </button>
              </div>
            ) : (
              <pre className="p-gutter-md rounded-md bg-surface-container-low border border-outline-variant font-mono text-body-sm text-on-surface whitespace-pre-wrap break-words max-h-[600px] overflow-y-auto leading-relaxed">
                {markdown}
              </pre>
            )}
          </article>
        )}
      </>
    )}
  </section>
);

