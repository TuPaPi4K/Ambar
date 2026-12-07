import React, { useEffect, useMemo, useState } from 'react';
import { generateExecutiveSummary } from '../lib/api.ts';
import { buildMarkdownReport, filterEntriesForExport, groupEntriesByWeek } from '../lib/exportReport.ts';
import type { AISettings, LogEntry } from '../types.ts';
import { ExportOptionsPanel } from './exportar/ExportOptionsPanel.tsx';
import { type PreviewTab, ReportDocumentPreview } from './exportar/ReportDocumentPreview.tsx';

interface ExportarViewProps {
  entries: LogEntry[];
  settings: AISettings;
}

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

  const handleResetFilters = () => {
    setFromDate(dateBounds.min);
    setToDate(dateBounds.max);
    setTechFilter('all');
    setExcludedIds([]);
  };

  const hasActiveFilters =
    fromDate !== dateBounds.min ||
    toDate !== dateBounds.max ||
    techFilter !== 'all' ||
    excludedIds.length > 0;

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
        <ExportOptionsPanel
          fromDate={fromDate}
          toDate={toDate}
          techFilter={techFilter}
          availableTechs={availableTechs}
          hasActiveFilters={hasActiveFilters}
          groupByWeek={groupByWeek}
          includeTranscript={includeTranscript}
          executiveSummary={executiveSummary}
          isGeneratingSummary={isGeneratingSummary}
          summaryError={summaryError}
          filteredCount={filteredEntries.length}
          hasMarkdown={Boolean(markdown)}
          copied={copied}
          onFromDateChange={setFromDate}
          onToDateChange={setToDate}
          onTechFilterChange={setTechFilter}
          onGroupByWeekChange={setGroupByWeek}
          onIncludeTranscriptChange={setIncludeTranscript}
          onResetFilters={handleResetFilters}
          onGenerateSummary={handleGenerateSummary}
          onExecutiveSummaryChange={setExecutiveSummary}
          onPrintPdf={() => window.print()}
          onDownloadMarkdown={handleDownloadMarkdown}
          onCopyMarkdown={handleCopyMarkdown}
        />

        <ReportDocumentPreview
          previewTab={previewTab}
          settings={settings}
          fromDate={fromDate}
          toDate={toDate}
          candidateEntries={candidateEntries}
          filteredEntries={filteredEntries}
          candidateWeekGroups={candidateWeekGroups}
          excludedSet={excludedSet}
          groupByWeek={groupByWeek}
          includeTranscript={includeTranscript}
          executiveSummary={executiveSummary}
          totalEntries={totalEntries}
          totalHours={totalHours}
          progressPct={progressPct}
          markdown={markdown}
          onSelectPreviewTab={setPreviewTab}
          onSelectAll={selectAllCandidateEntries}
          onDeselectAll={deselectAllCandidateEntries}
          onToggleEntry={toggleEntrySelection}
          onResetFilters={handleResetFilters}
        />
      </div>
    </>
  );
};
