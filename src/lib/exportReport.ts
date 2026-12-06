import type { LogEntry } from '../types.ts';

const MONTHS_ES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

export function formatExportDateEs(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const year = parts[0];
  const monthIdx = Math.max(0, Math.min(11, Number(parts[1]) - 1));
  const day = parts[2];
  return `${day} ${MONTHS_ES[monthIdx]} ${year}`;
}

export function formatShortDateEs(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const monthIdx = Math.max(0, Math.min(11, Number(parts[1]) - 1));
  const day = parts[2];
  return `${day} ${MONTHS_ES[monthIdx]}`;
}

function toUtcDate(isoDate: string): Date {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1));
}

function fromUtcDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export interface WeekGroup {
  weekKey: string;
  weekLabel: string;
  startIso: string;
  endIso: string;
  totalHours: number;
  entries: LogEntry[];
}

export function getWeekBounds(isoDate: string): { weekKey: string; startIso: string; endIso: string; weekLabel: string } {
  const dt = toUtcDate(isoDate);
  // UTC day: 0 = Sun, 1 = Mon ... 6 = Sat. Shift so Mon = 0, Sun = 6.
  const dayOffset = (dt.getUTCDay() + 6) % 7;
  const monday = new Date(dt);
  monday.setUTCDate(dt.getUTCDate() - dayOffset);
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);

  const startIso = fromUtcDate(monday);
  const endIso = fromUtcDate(sunday);
  const weekLabel = `Semana del ${formatShortDateEs(startIso)} al ${formatExportDateEs(endIso)}`;

  return {
    weekKey: startIso,
    startIso,
    endIso,
    weekLabel,
  };
}

export function groupEntriesByWeek(entries: LogEntry[]): WeekGroup[] {
  const map = new Map<string, WeekGroup>();
  for (const entry of entries) {
    const bounds = getWeekBounds(entry.entryDate);
    let group = map.get(bounds.weekKey);
    if (!group) {
      group = {
        weekKey: bounds.weekKey,
        weekLabel: bounds.weekLabel,
        startIso: bounds.startIso,
        endIso: bounds.endIso,
        totalHours: 0,
        entries: [],
      };
      map.set(bounds.weekKey, group);
    }
    group.entries.push(entry);
    group.totalHours = Math.round((group.totalHours + entry.hours) * 10) / 10;
  }
  return Array.from(map.values()).sort((a, b) => b.weekKey.localeCompare(a.weekKey));
}

export interface ExportFilterParams {
  fromDate?: string;
  toDate?: string;
  tech?: string;
  entryIds?: number[];
}

export function filterEntriesForExport(entries: LogEntry[], params: ExportFilterParams): LogEntry[] {
  const from = params.fromDate?.trim() || '';
  const to = params.toDate?.trim() || '';
  const tech = params.tech?.trim() || '';
  const idSet = Array.isArray(params.entryIds) ? new Set(params.entryIds) : null;

  return entries.filter((entry) => {
    if (idSet && !idSet.has(entry.id)) return false;
    if (from && entry.entryDate < from) return false;
    if (to && entry.entryDate > to) return false;
    if (tech && tech !== 'all') {
      const hasTech = entry.technologies.some((t) => t.toLowerCase() === tech.toLowerCase());
      if (!hasTech) return false;
    }
    return true;
  });
}

export interface MarkdownReportOptions {
  studentName: string;
  companyName: string;
  goalHours: number;
  trackHours: boolean;
  groupByWeek: boolean;
  includeTranscript: boolean;
  executiveSummary?: string;
  fromDate?: string;
  toDate?: string;
}

function appendEntryMarkdown(lines: string[], entry: LogEntry, options: MarkdownReportOptions, headingLevel: '##' | '###') {
  lines.push(`${headingLevel} ${formatExportDateEs(entry.entryDate)} — ${entry.title}`);
  lines.push('');
  if (options.trackHours) {
    lines.push(`**Horas trabajadas:** ${entry.hours.toFixed(1)} h`);
  }
  if (entry.technologies.length > 0) {
    lines.push(`**Tecnologías:** ${entry.technologies.join(', ')}`);
  }
  lines.push('');
  lines.push('#### Actividades técnicas');
  for (const activity of entry.activities) {
    lines.push(`- ${activity}`);
  }
  lines.push('');
  lines.push(`> **Aprendizaje clave:** ${entry.keyLearning}`);
  if (options.includeTranscript && entry.rawTranscript) {
    lines.push('');
    lines.push('<details>');
    lines.push('<summary>Transcripción original de voz</summary>');
    lines.push('');
    lines.push(entry.rawTranscript);
    lines.push('');
    lines.push('</details>');
  }
  lines.push('');
}

export function buildMarkdownReport(entries: LogEntry[], options: MarkdownReportOptions): string {
  const totalHours = Math.round(entries.reduce((acc, e) => acc + e.hours, 0) * 10) / 10;
  const progress = options.goalHours > 0 ? Math.min(100, Math.round((totalHours / options.goalHours) * 100)) : 0;

  const lines: string[] = ['# Bitácora de Pasantías — Ambar', ''];

  if (options.studentName) lines.push(`- **Pasante:** ${options.studentName}`);
  if (options.companyName) lines.push(`- **Empresa / Organización:** ${options.companyName}`);
  if (options.fromDate || options.toDate) {
    const fromLabel = options.fromDate ? formatExportDateEs(options.fromDate) : 'Inicio';
    const toLabel = options.toDate ? formatExportDateEs(options.toDate) : 'Actual';
    lines.push(`- **Período:** ${fromLabel} al ${toLabel}`);
  }
  lines.push(`- **Total de jornadas:** ${entries.length}`);
  if (options.trackHours) {
    lines.push(`- **Horas del período:** ${totalHours.toFixed(1)} h (meta total: ${options.goalHours} h · ${progress}%)`);
  }
  lines.push(`- **Generado:** ${new Date().toLocaleDateString('es-ES', { dateStyle: 'long' })}`);
  lines.push('');

  const cleanSummary = options.executiveSummary?.trim();
  if (cleanSummary) {
    lines.push('---');
    lines.push('');
    lines.push('## Resumen ejecutivo');
    lines.push('');
    lines.push(cleanSummary);
    lines.push('');
  }

  lines.push('---');
  lines.push('');

  if (entries.length === 0) {
    lines.push('*No hay registros en el período o filtro seleccionado.*');
    lines.push('');
    return lines.join('\n').trim() + '\n';
  }

  if (options.groupByWeek) {
    const groups = groupEntriesByWeek(entries);
    for (const group of groups) {
      const hoursPart = options.trackHours ? ` (${group.totalHours.toFixed(1)} h)` : '';
      lines.push(`## ${group.weekLabel}${hoursPart}`);
      lines.push('');
      for (const entry of group.entries) {
        appendEntryMarkdown(lines, entry, options, '###');
      }
      lines.push('---');
      lines.push('');
    }
  } else {
    for (const entry of entries) {
      appendEntryMarkdown(lines, entry, options, '##');
      lines.push('---');
      lines.push('');
    }
  }

  return lines.join('\n').trim() + '\n';
}
