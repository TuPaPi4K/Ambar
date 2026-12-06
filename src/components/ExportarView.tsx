import React, { useEffect, useMemo, useState } from 'react';
import { generateExecutiveSummary } from '../lib/api.ts';
import {
  buildMarkdownReport,
  filterEntriesForExport,
  formatExportDateEs,
  groupEntriesByWeek,
} from '../lib/exportReport.ts';
import type { AISettings, LogEntry } from '../types.ts';

interface ExportarViewProps {
  entries: LogEntry[];
  settings: AISettings;
}

type PreviewTab = 'documento' | 'markdown';

export const ExportarView: React.FC<ExportarViewProps> = ({ entries, settings }) => {
  const dateBounds = useMemo(() => {
    if (entries.length === 0) return { min: '', max: '' };
    const sorted = entries.map((e) => e.entryDate).sort();
    return { min: sorted[0] ?? '', max: sorted[sorted.length - 1] ?? '' };
  }, [entries]);

  const [fromDate, setFromDate] = useState(dateBounds.min);
  const [toDate, setToDate] = useState(dateBounds.max);
  const [datesInitialized, setDatesInitialized] = useState(false);

  useEffect(() => {
    if (!datesInitialized && dateBounds.min && dateBounds.max) {
      setFromDate(dateBounds.min);
      setToDate(dateBounds.max);
      setDatesInitialized(true);
    }
  }, [dateBounds, datesInitialized]);

  const [techFilter, setTechFilter] = useState('all');
  const [excludedIds, setExcludedIds] = useState<number[]>([]);
  const [groupByWeek, setGroupByWeek] = useState(true);
  const [includeTranscript, setIncludeTranscript] = useState(false);
  const [executiveSummary, setExecutiveSummary] = useState('');
  const [isGeneratingSummary, setIsGeneratingSummary] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [previewTab, setPreviewTab] = useState<PreviewTab>('documento');
  const [copied, setCopied] = useState(false);

  const availableTechs = useMemo(() => {
    const set = new Set<string>();
    for (const entry of entries) {
      for (const tech of entry.technologies) {
        set.add(tech);
      }
    }
    return Array.from(set).sort();
  }, [entries]);

  const candidateEntries = useMemo(
    () => filterEntriesForExport(entries, { fromDate, toDate, tech: techFilter }),
    [entries, fromDate, toDate, techFilter]
  );

  const excludedSet = useMemo(() => new Set(excludedIds), [excludedIds]);

  const filteredEntries = useMemo(
    () => candidateEntries.filter((entry) => !excludedSet.has(entry.id)),
    [candidateEntries, excludedSet]
  );

  const candidateWeekGroups = useMemo(() => groupEntriesByWeek(candidateEntries), [candidateEntries]);

  const totalEntries = filteredEntries.length;
  const totalHours = useMemo(
    () => Math.round(filteredEntries.reduce((acc, e) => acc + e.hours, 0) * 10) / 10,
    [filteredEntries]
  );

  const markdown = useMemo(
    () =>
      buildMarkdownReport(filteredEntries, {
        studentName: settings.studentName,
        companyName: settings.companyName,
        goalHours: settings.goalHours,
        trackHours: settings.trackHours,
        groupByWeek,
        includeTranscript,
        executiveSummary,
        fromDate,
        toDate,
      }),
    [
      filteredEntries,
      settings.studentName,
      settings.companyName,
      settings.goalHours,
      settings.trackHours,
      groupByWeek,
      includeTranscript,
      executiveSummary,
      fromDate,
      toDate,
    ]
  );

  const handleGenerateSummary = async () => {
    if (filteredEntries.length === 0) return;
    setIsGeneratingSummary(true);
    setSummaryError(null);
    try {
      const res = await generateExecutiveSummary({
        fromDate,
        toDate,
        tech: techFilter,
        entryIds: filteredEntries.map((entry) => entry.id),
      });
      setExecutiveSummary(res.summary);
    } catch (err) {
      setSummaryError(err instanceof Error ? err.message : 'No se pudo generar el resumen con Gemini.');
    } finally {
      setIsGeneratingSummary(false);
    }
  };

  const toggleEntrySelection = (entryId: number) => {
    setExcludedIds((prev) =>
      prev.includes(entryId) ? prev.filter((id) => id !== entryId) : [...prev, entryId]
    );
  };

  const selectAllCandidateEntries = () => {
    const candidateIds = new Set(candidateEntries.map((entry) => entry.id));
    setExcludedIds((prev) => prev.filter((id) => !candidateIds.has(id)));
  };

  const deselectAllCandidateEntries = () => {
    setExcludedIds((prev) => {
      const next = new Set(prev);
      for (const entry of candidateEntries) {
        next.add(entry.id);
      }
      return Array.from(next);
    });
  };

  const handleDownloadMarkdown = () => {
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'bitacora-pasantias.md';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleCopyMarkdown = async () => {
    if (!markdown) return;
    try {
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handlePrintPdf = () => {
    window.print();
  };

  const handleResetFilters = () => {
    setFromDate(dateBounds.min);
    setToDate(dateBounds.max);
    setTechFilter('all');
    setExcludedIds([]);
  };

  const progressPct =
    settings.goalHours > 0 ? Math.min(100, Math.round((totalHours / settings.goalHours) * 100)) : 0;

  return (
    <>
      <header className="no-print flex flex-col lg:flex-row lg:items-end justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <h1 className="font-display text-display-lg-mobile lg:text-display-lg text-on-surface text-balance">
            Exportar informe
          </h1>
          <p className="font-body text-body-sm lg:text-body-md text-on-surface-variant">
            Filtra por fechas, agrupa por semanas, genera un resumen ejecutivo y exporta en PDF o Markdown.
          </p>
        </div>

        <div className="hidden lg:flex px-gutter-md py-gutter-xs rounded-full bg-surface-container-low border border-outline-variant items-center gap-gutter-sm shrink-0">
          <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">
            description
          </span>
          <span className="font-mono text-mono-sm text-on-surface tabular-nums">
            {totalEntries} {totalEntries === 1 ? 'jornada' : 'jornadas'}
            {settings.trackHours ? ` · ${totalHours.toFixed(1)} h` : ''}
          </span>
        </div>
      </header>

      <div className="grid grid-cols-12 gap-gutter-lg items-start print:block">
        {/* Options Column */}
        <section
          aria-label="Opciones de exportación"
          className="no-print col-span-12 lg:col-span-4 p-gutter-lg rounded-xl bg-surface-container-lowest border border-outline-variant flex flex-col gap-gutter-md"
        >
          <div className="flex items-center justify-between gap-gutter-xs">
            <h2 className="font-headline text-headline-md text-on-surface">Configurar informe</h2>
            {(fromDate !== dateBounds.min ||
              toDate !== dateBounds.max ||
              techFilter !== 'all' ||
              excludedIds.length > 0) && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="font-label text-label-sm text-primary hover:underline"
              >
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
                onChange={(e) => setFromDate(e.target.value)}
                className="px-gutter-sm py-gutter-sm rounded-md bg-surface-container-low border border-outline-variant text-on-surface font-mono text-mono-sm focus:border-primary focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface-variant">Hasta</span>
              <input
                type="date"
                value={toDate}
                min={fromDate || undefined}
                onChange={(e) => setToDate(e.target.value)}
                className="px-gutter-sm py-gutter-sm rounded-md bg-surface-container-low border border-outline-variant text-on-surface font-mono text-mono-sm focus:border-primary focus:outline-none"
              />
            </label>
          </div>

          {/* Technology Filter */}
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm text-on-surface-variant">Tecnología</span>
            <select
              value={techFilter}
              onChange={(e) => setTechFilter(e.target.value)}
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
                onChange={(e) => setGroupByWeek(e.target.checked)}
                className="w-4 h-4 rounded-sm bg-surface-container-lowest border-outline-variant accent-amber-glow"
              />
            </label>

            <label className="p-gutter-md rounded-lg bg-surface-container-low border border-outline-variant flex items-center justify-between gap-gutter-sm cursor-pointer">
              <span className="font-body text-body-sm text-on-surface">Incluir transcripción de voz</span>
              <input
                type="checkbox"
                checked={includeTranscript}
                onChange={(e) => setIncludeTranscript(e.target.checked)}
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
                  onClick={() => setExecutiveSummary('')}
                  className="font-label text-label-sm text-on-surface-variant hover:text-error"
                >
                  Quitar
                </button>
              )}
            </div>

            <button
              type="button"
              disabled={isGeneratingSummary || filteredEntries.length === 0}
              onClick={handleGenerateSummary}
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
                <span className="font-label text-label-sm text-on-surface-variant">
                  Texto editable del resumen
                </span>
                <textarea
                  rows={5}
                  value={executiveSummary}
                  onChange={(e) => setExecutiveSummary(e.target.value)}
                  className="w-full p-gutter-sm rounded-md bg-surface-container-low border border-outline-variant text-on-surface font-body text-body-sm focus:border-primary focus:outline-none"
                />
              </label>
            )}
          </div>

          {/* Export Actions */}
          <div className="flex flex-col gap-gutter-xs pt-gutter-sm border-t border-outline-variant">
            <button
              type="button"
              disabled={filteredEntries.length === 0}
              onClick={handlePrintPdf}
              className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm min-h-[44px] rounded-full bg-primary text-on-primary hover:bg-primary-container disabled:opacity-50 transition-colors duration-state-change font-label text-label-lg"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                picture_as_pdf
              </span>
              <span>Guardar / Imprimir PDF</span>
            </button>

            <button
              type="button"
              disabled={filteredEntries.length === 0}
              onClick={handleDownloadMarkdown}
              className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm min-h-[44px] rounded-full bg-surface-container-lowest border border-outline-variant text-on-surface hover:bg-surface-container-low disabled:opacity-50 transition-colors duration-state-change font-label text-label-lg"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                download
              </span>
              <span>Descargar bitacora.md</span>
            </button>

            <button
              type="button"
              disabled={!markdown || filteredEntries.length === 0}
              onClick={handleCopyMarkdown}
              className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm min-h-[40px] rounded-full text-on-surface-variant hover:bg-surface-container-low disabled:opacity-50 transition-colors duration-state-change font-label text-label-sm"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                {copied ? 'check' : 'content_copy'}
              </span>
              <span>{copied ? 'Copiado al portapapeles' : 'Copiar código Markdown'}</span>
            </button>
          </div>
        </section>

        {/* Preview & Printable Document Column */}
        <section
          aria-label="Vista previa del informe"
          className="col-span-12 lg:col-span-8 print:col-span-12 flex flex-col gap-gutter-md"
        >
          {/* Preview Mode Tabs & Selection Controls */}
          <div className="no-print flex flex-wrap items-center justify-between gap-gutter-sm p-gutter-md rounded-xl bg-surface-container-lowest border border-outline-variant">
            <div className="inline-flex items-center gap-1 p-1 rounded-full bg-surface-container-low border border-outline-variant">
              <button
                type="button"
                onClick={() => setPreviewTab('documento')}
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
                onClick={() => setPreviewTab('markdown')}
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
                    onClick={selectAllCandidateEntries}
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
                    onClick={deselectAllCandidateEntries}
                    disabled={filteredEntries.length === 0}
                    className="font-label text-label-sm text-on-surface-variant hover:text-on-surface hover:underline disabled:opacity-40"
                  >
                    Ninguna
                  </button>
                </div>
              )}

              <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
                {totalEntries}/{candidateEntries.length}{' '}
                {candidateEntries.length === 1 ? 'nota' : 'notas'}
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
                <h2 className="font-headline text-headline-md text-on-surface">
                  Sin jornadas en este rango
                </h2>
                <p className="font-body text-body-sm text-on-surface-variant">
                  Ajusta las fechas o el filtro de tecnología para incluir registros en tu informe.
                </p>
              </div>
              <button
                type="button"
                onClick={handleResetFilters}
                className="px-gutter-lg py-gutter-sm min-h-[40px] rounded-full bg-primary text-on-primary font-label text-label-lg"
              >
                Restablecer filtros
              </button>
            </div>
          ) : (
            <>
              {/* Printable Document Sheet (Always rendered during print, visible on screen when Vista Documento is active) */}
              <article
                className={`print-sheet rounded-xl bg-surface-container-lowest text-on-surface border border-outline-variant print:bg-white print:text-[#231914] p-gutter-lg lg:p-gutter-xl flex flex-col gap-gutter-lg ${
                  previewTab === 'documento' ? 'block' : 'hidden print:block'
                }`}
              >
                {/* Document Header */}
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
                        <span className="font-body font-medium text-on-surface print:text-[#231914]">{settings.studentName}</span>
                      </div>
                    )}
                    {settings.companyName && (
                      <div className="flex flex-col">
                        <span className="font-label text-label-sm text-on-surface-variant print:text-[#564338]">Empresa</span>
                        <span className="font-body font-medium text-on-surface print:text-[#231914]">{settings.companyName}</span>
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

                {/* Screen Notice when 0 notes selected */}
                {filteredEntries.length === 0 && (
                  <div className="no-print p-gutter-md rounded-lg bg-surface-container-low border border-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm">
                    <span className="font-body text-body-sm text-on-surface-variant">
                      No hay notas marcadas para exportar. Activa las casillas al lado de las notas que quieras incluir.
                    </span>
                    <button
                      type="button"
                      onClick={selectAllCandidateEntries}
                      className="font-label text-label-sm text-primary hover:underline shrink-0"
                    >
                      Marcar todas
                    </button>
                  </div>
                )}

                {/* Executive Summary Block */}
                {executiveSummary.trim() && filteredEntries.length > 0 && (
                  <section className="print-avoid-break p-gutter-md rounded-lg bg-surface-container-low border border-outline-variant print:bg-[#FFF8F6] print:border-[#DDC1B3] flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-sm text-primary print:text-[#903F00]">Resumen ejecutivo</span>
                    <div className="font-body text-body-sm text-on-surface print:text-[#231914] whitespace-pre-line leading-relaxed">
                      {executiveSummary.trim()}
                    </div>
                  </section>
                )}

                {/* Entries Grouped by Week or Flat */}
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
                          className={`flex flex-col gap-gutter-md ${
                            weekHasSelected ? '' : 'print-excluded opacity-55'
                          }`}
                        >
                          <div className="flex items-baseline justify-between gap-gutter-sm pb-gutter-xs border-b border-outline-variant print:border-[#EAD6CD]">
                            <h3 className="font-headline text-headline-md text-primary print:text-[#903F00]">{group.weekLabel}</h3>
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
                                onToggle={() => toggleEntrySelection(entry.id)}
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
                        onToggle={() => toggleEntrySelection(entry.id)}
                      />
                    ))}
                  </div>
                )}
              </article>

              {/* Raw Markdown Code View */}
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
                        onClick={selectAllCandidateEntries}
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
      </div>
    </>
  );
};

const PrintableEntryCard: React.FC<{
  entry: LogEntry;
  trackHours: boolean;
  includeTranscript: boolean;
  checked: boolean;
  onToggle: () => void;
}> = ({ entry, trackHours, includeTranscript, checked, onToggle }) => (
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
