import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import type { AISettings, InternshipStats, LogEntry, WritingMode } from '../src/types.ts';

function resolveDbPath(): string {
  const custom = process.env.AMBAR_DB_PATH?.trim();
  if (custom) {
    if (custom === ':memory:') return custom;
    const resolved = path.resolve(custom);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    return resolved;
  }
  const dataDir = path.resolve(process.cwd(), 'data');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  return path.join(dataDir, 'ambar.db');
}

const dbPath = resolveDbPath();
const db = new Database(dbPath);
if (dbPath !== ':memory:') {
  db.pragma('journal_mode = WAL');
}
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    entry_date TEXT NOT NULL,
    title TEXT NOT NULL,
    hours REAL NOT NULL,
    activities_json TEXT NOT NULL,
    technologies_json TEXT NOT NULL,
    key_learning TEXT NOT NULL,
    raw_transcript TEXT NOT NULL DEFAULT '',
    writing_mode TEXT NOT NULL DEFAULT 'tecnico',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_entries_date ON entries(entry_date DESC, id DESC);

  CREATE TABLE IF NOT EXISTS settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    mode TEXT NOT NULL DEFAULT 'tecnico',
    save_raw_transcript INTEGER NOT NULL DEFAULT 1,
    detect_technologies INTEGER NOT NULL DEFAULT 1,
    custom_prompt TEXT NOT NULL,
    goal_hours REAL NOT NULL DEFAULT 240,
    track_hours INTEGER NOT NULL DEFAULT 1,
    student_name TEXT NOT NULL DEFAULT '',
    company_name TEXT NOT NULL DEFAULT '',
    theme TEXT NOT NULL DEFAULT 'light'
  );
`);

const settingCols = db.prepare('PRAGMA table_info(settings)').all() as Array<{ name: string }>;
if (!settingCols.some((c) => c.name === 'track_hours')) {
  db.exec('ALTER TABLE settings ADD COLUMN track_hours INTEGER NOT NULL DEFAULT 1;');
}

const defaultPrompt =
  'Redacta en español técnico claro, evita anglicismos innecesarios y resalta siempre el aprendizaje práctico del día.';

const existingSettings = db.prepare('SELECT id FROM settings WHERE id = 1').get();
if (!existingSettings) {
  db.prepare(`
    INSERT INTO settings (id, mode, save_raw_transcript, detect_technologies, custom_prompt, goal_hours, track_hours, student_name, company_name, theme)
    VALUES (1, 'tecnico', 1, 1, ?, 240, 1, '', '', 'light')
  `).run(defaultPrompt);
}

// Start with an empty entries table so hours and days begin at 0 until the user logs activity.

interface EntryRow {
  id: number;
  entry_date: string;
  title: string;
  hours: number;
  activities_json: string;
  technologies_json: string;
  key_learning: string;
  raw_transcript: string;
  writing_mode: string;
  created_at: string;
  updated_at: string;
}

interface SettingsRow {
  id: number;
  mode: string;
  save_raw_transcript: number;
  detect_technologies: number;
  custom_prompt: string;
  goal_hours: number;
  track_hours: number;
  student_name: string;
  company_name: string;
  theme: string;
}

function safeParseArray(json: string): string[] {
  try {
    const parsed = JSON.parse(json);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function mapEntry(row: EntryRow): LogEntry {
  const mode = (['tecnico', 'literal', 'ejecutivo'].includes(row.writing_mode)
    ? row.writing_mode
    : 'tecnico') as WritingMode;

  return {
    id: row.id,
    entryDate: row.entry_date,
    title: row.title,
    hours: Number(row.hours) || 0,
    activities: safeParseArray(row.activities_json),
    technologies: safeParseArray(row.technologies_json),
    keyLearning: row.key_learning,
    rawTranscript: row.raw_transcript,
    writingMode: mode,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function getSettings(): AISettings {
  const row = db.prepare('SELECT * FROM settings WHERE id = 1').get() as SettingsRow;
  return {
    mode: (['tecnico', 'literal', 'ejecutivo'].includes(row.mode) ? row.mode : 'tecnico') as WritingMode,
    saveRawTranscript: Boolean(row.save_raw_transcript),
    detectTechnologies: Boolean(row.detect_technologies),
    customPrompt: row.custom_prompt,
    goalHours: Number(row.goal_hours) || 240,
    trackHours: row.track_hours === undefined ? true : Boolean(row.track_hours),
    studentName: row.student_name || '',
    companyName: row.company_name || '',
    theme: row.theme === 'light' ? 'light' : 'dark',
  };
}

export function updateSettings(input: Partial<AISettings>): AISettings {
  const current = getSettings();
  const next: AISettings = {
    mode: input.mode && ['tecnico', 'literal', 'ejecutivo'].includes(input.mode) ? input.mode : current.mode,
    saveRawTranscript:
      typeof input.saveRawTranscript === 'boolean' ? input.saveRawTranscript : current.saveRawTranscript,
    detectTechnologies:
      typeof input.detectTechnologies === 'boolean' ? input.detectTechnologies : current.detectTechnologies,
    customPrompt: typeof input.customPrompt === 'string' ? input.customPrompt.trim() : current.customPrompt,
    goalHours:
      typeof input.goalHours === 'number' && Number.isFinite(input.goalHours) && input.goalHours > 0
        ? Math.round(input.goalHours * 10) / 10
        : current.goalHours,
    trackHours: typeof input.trackHours === 'boolean' ? input.trackHours : current.trackHours,
    studentName: typeof input.studentName === 'string' ? input.studentName.trim() : current.studentName,
    companyName: typeof input.companyName === 'string' ? input.companyName.trim() : current.companyName,
    theme: input.theme === 'light' || input.theme === 'dark' ? input.theme : current.theme,
  };

  db.prepare(`
    UPDATE settings
    SET mode = ?, save_raw_transcript = ?, detect_technologies = ?, custom_prompt = ?, goal_hours = ?, track_hours = ?, student_name = ?, company_name = ?, theme = ?
    WHERE id = 1
  `).run(
    next.mode,
    next.saveRawTranscript ? 1 : 0,
    next.detectTechnologies ? 1 : 0,
    next.customPrompt,
    next.goalHours,
    next.trackHours ? 1 : 0,
    next.studentName,
    next.companyName,
    next.theme
  );

  return next;
}

export function listEntries(): LogEntry[] {
  const rows = db.prepare('SELECT * FROM entries ORDER BY entry_date DESC, id DESC').all() as EntryRow[];
  return rows.map(mapEntry);
}

export function getStats(): InternshipStats {
  const settings = getSettings();
  const agg = db
    .prepare('SELECT COALESCE(SUM(hours), 0) as totalHours, COUNT(DISTINCT entry_date) as totalDays FROM entries')
    .get() as { totalHours: number; totalDays: number };

  const totalHours = Math.round((Number(agg.totalHours) || 0) * 100) / 100;
  const totalDays = Number(agg.totalDays) || 0;
  const goalHours = settings.goalHours || 240;
  const percentage = Math.min(100, Math.round((totalHours / goalHours) * 100));

  return {
    totalHours,
    totalDays,
    goalHours,
    percentage,
  };
}

export function createEntry(input: {
  entryDate: string;
  title: string;
  hours: number;
  activities: string[];
  technologies: string[];
  keyLearning: string;
  rawTranscript?: string;
  writingMode?: WritingMode;
}): LogEntry {
  const now = new Date().toISOString();
  const info = db
    .prepare(`
      INSERT INTO entries (entry_date, title, hours, activities_json, technologies_json, key_learning, raw_transcript, writing_mode, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      input.entryDate,
      input.title.trim(),
      Math.max(0, Math.min(24, Math.round((Number(input.hours) || 0) * 100) / 100)),
      JSON.stringify(input.activities.filter((a) => a.trim().length > 0)),
      JSON.stringify(input.technologies.filter((t) => t.trim().length > 0)),
      input.keyLearning.trim(),
      (input.rawTranscript ?? '').trim(),
      input.writingMode ?? 'tecnico',
      now,
      now
    );

  const row = db.prepare('SELECT * FROM entries WHERE id = ?').get(info.lastInsertRowid) as EntryRow;
  return mapEntry(row);
}

export function updateEntry(
  id: number,
  input: {
    entryDate?: string;
    title?: string;
    hours?: number;
    activities?: string[];
    technologies?: string[];
    keyLearning?: string;
    rawTranscript?: string;
  }
): LogEntry | null {
  const existingRow = db.prepare('SELECT * FROM entries WHERE id = ?').get(id) as EntryRow | undefined;
  if (!existingRow) return null;

  const existing = mapEntry(existingRow);
  const now = new Date().toISOString();

  const next = {
    entryDate: input.entryDate?.trim() || existing.entryDate,
    title: input.title?.trim() || existing.title,
    hours:
      typeof input.hours === 'number' && Number.isFinite(input.hours)
        ? Math.max(0, Math.min(24, Math.round(input.hours * 100) / 100))
        : existing.hours,
    activities: Array.isArray(input.activities)
      ? input.activities.map((a) => a.trim()).filter(Boolean)
      : existing.activities,
    technologies: Array.isArray(input.technologies)
      ? input.technologies.map((t) => t.trim()).filter(Boolean)
      : existing.technologies,
    keyLearning: typeof input.keyLearning === 'string' ? input.keyLearning.trim() : existing.keyLearning,
    rawTranscript: typeof input.rawTranscript === 'string' ? input.rawTranscript.trim() : existing.rawTranscript,
  };

  db.prepare(`
    UPDATE entries
    SET entry_date = ?, title = ?, hours = ?, activities_json = ?, technologies_json = ?, key_learning = ?, raw_transcript = ?, updated_at = ?
    WHERE id = ?
  `).run(
    next.entryDate,
    next.title,
    next.hours,
    JSON.stringify(next.activities),
    JSON.stringify(next.technologies),
    next.keyLearning,
    next.rawTranscript,
    now,
    id
  );

  const row = db.prepare('SELECT * FROM entries WHERE id = ?').get(id) as EntryRow;
  return mapEntry(row);
}

export function deleteEntry(id: number): boolean {
  const result = db.prepare('DELETE FROM entries WHERE id = ?').run(id);
  return result.changes > 0;
}

export function clearAllEntries(): void {
  db.exec('DELETE FROM entries;');
}

export function closeDatabase(): void {
  db.close();
}
