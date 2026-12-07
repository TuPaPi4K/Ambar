import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildMarkdownReport,
  filterEntriesForExport,
  formatExportDateEs,
  formatShortDateEs,
  getWeekBounds,
  groupEntriesByWeek,
} from '../src/lib/exportReport.ts';
import type { LogEntry } from '../src/types.ts';

function makeEntry(overrides: Partial<LogEntry>): LogEntry {
  return {
    id: 1,
    entryDate: '2026-11-18',
    title: 'Implementación de endpoints',
    hours: 6,
    activities: ['Creación de rutas REST', 'Pruebas de validación'],
    technologies: ['TypeScript', 'Express'],
    keyLearning: 'Separar validación de rutas facilita las pruebas.',
    rawTranscript: 'Hoy trabajé seis horas haciendo endpoints en Express.',
    writingMode: 'tecnico',
    createdAt: '2026-11-18T18:00:00.000Z',
    updatedAt: '2026-11-18T18:00:00.000Z',
    ...overrides,
  };
}

describe('exportReport helpers', () => {
  it('formats dates in Spanish', () => {
    assert.equal(formatExportDateEs('2026-01-05'), '05 Ene 2026');
    assert.equal(formatShortDateEs('2026-12-06'), '06 Dic');
    assert.equal(formatExportDateEs('invalid'), 'invalid');
  });

  it('computes Monday-Sunday week bounds accurately across month boundary', () => {
    const bounds = getWeekBounds('2026-12-02'); // Wednesday Dec 2, 2026
    assert.equal(bounds.startIso, '2026-11-30');
    assert.equal(bounds.endIso, '2026-12-06');
    assert.equal(bounds.weekKey, '2026-11-30');
    assert.equal(bounds.weekLabel, 'Semana del 30 Nov al 06 Dic 2026');
  });

  it('groups entries by week in descending chronological order and sums hours', () => {
    const entries = [
      makeEntry({ id: 1, entryDate: '2026-11-24', hours: 4.5 }),
      makeEntry({ id: 2, entryDate: '2026-12-01', hours: 6 }),
      makeEntry({ id: 3, entryDate: '2026-12-03', hours: 3.25 }),
    ];

    const groups = groupEntriesByWeek(entries);
    assert.equal(groups.length, 2);
    assert.equal(groups[0].weekKey, '2026-11-30');
    assert.equal(groups[0].totalHours, 9.3);
    assert.equal(groups[0].entries.length, 2);
    assert.equal(groups[1].weekKey, '2026-11-23');
    assert.equal(groups[1].totalHours, 4.5);
  });

  it('filters entries by date range, technology (case-insensitive), and entryIds', () => {
    const entries = [
      makeEntry({ id: 1, entryDate: '2026-11-10', technologies: ['React', 'Vite'] }),
      makeEntry({ id: 2, entryDate: '2026-11-15', technologies: ['SQLite', 'Express'] }),
      makeEntry({ id: 3, entryDate: '2026-11-20', technologies: ['react'] }),
    ];

    const byDateAndTech = filterEntriesForExport(entries, {
      fromDate: '2026-11-12',
      toDate: '2026-11-25',
      tech: 'REACT',
    });
    assert.deepEqual(
      byDateAndTech.map((e) => e.id),
      [3]
    );

    const byIds = filterEntriesForExport(entries, { entryIds: [1, 2] });
    assert.deepEqual(
      byIds.map((e) => e.id),
      [1, 2]
    );
  });

  it('builds markdown report with optional sections and handles empty entries', () => {
    const emptyMd = buildMarkdownReport([], {
      studentName: 'Ana Pérez',
      companyName: 'TechLab',
      goalHours: 240,
      trackHours: true,
      groupByWeek: true,
      includeTranscript: false,
    });
    assert.match(emptyMd, /\*\*Pasante:\*\* Ana Pérez/);
    assert.match(emptyMd, /No hay registros en el período o filtro seleccionado/);

    const fullMd = buildMarkdownReport([makeEntry({ id: 1 })], {
      studentName: 'Ana Pérez',
      companyName: 'TechLab',
      goalHours: 120,
      trackHours: true,
      groupByWeek: true,
      includeTranscript: true,
      executiveSummary: 'Avance sólido en desarrollo backend.',
      fromDate: '2026-11-01',
      toDate: '2026-11-30',
    });

    assert.match(fullMd, /## Resumen ejecutivo/);
    assert.match(fullMd, /Avance sólido en desarrollo backend\./);
    assert.match(fullMd, /<summary>Transcripción original de voz<\/summary>/);
    assert.match(fullMd, /\*\*Horas trabajadas:\*\* 6\.0 h/);
  });
});

