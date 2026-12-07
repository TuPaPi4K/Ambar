import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import type { AISettings, AuthUser, InternshipStats, LogEntry, UserRole, WritingMode } from '../src/types.ts';
import {
  generateSessionToken,
  getEnvAdminConfig,
  hashPassword,
  hashSessionToken,
  matchesEnvAdminCredentials,
  verifyPassword,
} from './auth.ts';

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
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('admin', 'usuario')),
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

  CREATE TABLE IF NOT EXISTS entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL DEFAULT 1,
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

  CREATE TABLE IF NOT EXISTS user_settings (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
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

const entryCols = db.prepare('PRAGMA table_info(entries)').all() as Array<{ name: string }>;
if (!entryCols.some((c) => c.name === 'user_id')) {
  db.exec('ALTER TABLE entries ADD COLUMN user_id INTEGER NOT NULL DEFAULT 1;');
}
db.exec('CREATE INDEX IF NOT EXISTS idx_entries_date ON entries(entry_date DESC, id DESC);');
db.exec('CREATE INDEX IF NOT EXISTS idx_entries_user_date ON entries(user_id, entry_date DESC, id DESC);');

const defaultPrompt =
  'Redacta en español técnico claro, evita anglicismos innecesarios y resalta siempre el aprendizaje práctico del día.';

const existingSettings = db.prepare('SELECT id FROM settings WHERE id = 1').get();
if (!existingSettings) {
  db.prepare(`
    INSERT INTO settings (id, mode, save_raw_transcript, detect_technologies, custom_prompt, goal_hours, track_hours, student_name, company_name, theme)
    VALUES (1, 'tecnico', 1, 1, ?, 240, 1, '', '', 'light')
  `).run(defaultPrompt);
}

interface UserRow {
  id: number;
  username: string;
  password_hash: string;
  role: UserRole;
  created_at: string;
}

interface EntryRow {
  id: number;
  user_id: number;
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

function mapUser(row: Pick<UserRow, 'id' | 'username' | 'role' | 'created_at'>): AuthUser {
  return {
    id: row.id,
    username: row.username,
    role: row.role === 'admin' ? 'admin' : 'usuario',
    createdAt: row.created_at,
  };
}

function ensureUserSettingsRow(userId: number): void {
  const existing = db.prepare('SELECT user_id FROM user_settings WHERE user_id = ?').get(userId);
  if (existing) return;

  const legacy = db.prepare('SELECT * FROM settings WHERE id = 1').get() as SettingsRow | undefined;
  db.prepare(`
    INSERT INTO user_settings (user_id, mode, save_raw_transcript, detect_technologies, custom_prompt, goal_hours, track_hours, student_name, company_name, theme)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    userId,
    legacy?.mode ?? 'tecnico',
    legacy?.save_raw_transcript ?? 1,
    legacy?.detect_technologies ?? 1,
    legacy?.custom_prompt ?? defaultPrompt,
    legacy?.goal_hours ?? 240,
    legacy?.track_hours ?? 1,
    legacy?.student_name ?? '',
    legacy?.company_name ?? '',
    legacy?.theme === 'dark' ? 'dark' : 'light'
  );
}

function reassignOrphanEntriesToUser(userId: number): void {
  db.prepare('UPDATE entries SET user_id = ? WHERE user_id NOT IN (SELECT id FROM users)').run(userId);
}

export function getAuthStatus(): { needsSetup: boolean; envAdminConfigured: boolean } {
  const envAdminConfigured = getEnvAdminConfig() !== null;
  if (envAdminConfigured) {
    return { needsSetup: false, envAdminConfigured: true };
  }
  const adminCountRow = db
    .prepare("SELECT COUNT(*) as total FROM users WHERE role = 'admin'")
    .get() as { total: number };
  return {
    needsSetup: Number(adminCountRow.total) === 0,
    envAdminConfigured: false,
  };
}

export function setupInitialAdmin(username: string, password: string): AuthUser {
  if (getEnvAdminConfig()) {
    throw new Error('La cuenta de administrador ya está configurada mediante variables de entorno.');
  }

  const now = new Date().toISOString();
  const passwordHash = hashPassword(password);

  const tx = db.transaction(() => {
    const adminCountRow = db
      .prepare("SELECT COUNT(*) as total FROM users WHERE role = 'admin'")
      .get() as { total: number };
    if (Number(adminCountRow.total) > 0) {
      throw new Error('El administrador inicial ya fue configurado.');
    }

    const existingUser = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
    if (existingUser) {
      throw new Error('Ese nombre de usuario ya existe.');
    }

    const info = db
      .prepare('INSERT INTO users (username, password_hash, role, created_at) VALUES (?, ?, ?, ?)')
      .run(username, passwordHash, 'admin', now);

    const newUserId = Number(info.lastInsertRowid);
    ensureUserSettingsRow(newUserId);
    reassignOrphanEntriesToUser(newUserId);

    const row = db
      .prepare('SELECT id, username, role, created_at FROM users WHERE id = ?')
      .get(newUserId) as UserRow;
    return mapUser(row);
  });

  return tx();
}

export function authenticateUser(username: string, password: string): AuthUser | null {
  const envCfg = getEnvAdminConfig();
  if (envCfg && username === envCfg.username) {
    if (!matchesEnvAdminCredentials(username, password)) {
      return null;
    }

    const tx = db.transaction(() => {
      const existing = db
        .prepare('SELECT id, username, role, created_at FROM users WHERE username = ?')
        .get(envCfg.username) as UserRow | undefined;

      const syncedHash = hashPassword(envCfg.password);
      if (existing) {
        if (existing.role !== 'admin') {
          db.prepare("UPDATE users SET role = 'admin', password_hash = ? WHERE id = ?").run(syncedHash, existing.id);
        }
        ensureUserSettingsRow(existing.id);
        reassignOrphanEntriesToUser(existing.id);
        const updated = db
          .prepare('SELECT id, username, role, created_at FROM users WHERE id = ?')
          .get(existing.id) as UserRow;
        return mapUser(updated);
      }

      const now = new Date().toISOString();
      const info = db
        .prepare('INSERT INTO users (username, password_hash, role, created_at) VALUES (?, ?, ?, ?)')
        .run(envCfg.username, syncedHash, 'admin', now);
      const newId = Number(info.lastInsertRowid);
      ensureUserSettingsRow(newId);
      reassignOrphanEntriesToUser(newId);
      const created = db
        .prepare('SELECT id, username, role, created_at FROM users WHERE id = ?')
        .get(newId) as UserRow;
      return mapUser(created);
    });

    return tx();
  }

  const row = db
    .prepare('SELECT id, username, password_hash, role, created_at FROM users WHERE username = ?')
    .get(username) as UserRow | undefined;
  if (!row) return null;
  if (!verifyPassword(password, row.password_hash)) return null;

  ensureUserSettingsRow(row.id);
  return mapUser(row);
}

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function createSession(userId: number): string {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const expiresAt = new Date(nowMs + SESSION_TTL_MS).toISOString();
  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);

  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(nowIso);
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)').run(
    tokenHash,
    userId,
    expiresAt,
    nowIso
  );

  return token;
}

export function getUserBySessionToken(token: string): AuthUser | null {
  if (!token) return null;
  const nowIso = new Date().toISOString();
  const tokenHash = hashSessionToken(token);
  const row = db
    .prepare(`
      SELECT u.id, u.username, u.role, u.created_at
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.expires_at > ?
    `)
    .get(tokenHash, nowIso) as UserRow | undefined;
  if (!row) return null;
  return mapUser(row);
}

export function revokeSessionToken(token: string): void {
  if (!token) return;
  const tokenHash = hashSessionToken(token);
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
}

export function listUsers(): AuthUser[] {
  const rows = db
    .prepare('SELECT id, username, role, created_at FROM users ORDER BY id ASC')
    .all() as Array<Pick<UserRow, 'id' | 'username' | 'role' | 'created_at'>>;
  return rows.map(mapUser);
}

export function createUserAccount(input: { username: string; password: string; role: UserRole }): AuthUser {
  const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(input.username);
  if (existing) {
    throw new Error('Ese nombre de usuario ya está registrado.');
  }

  const now = new Date().toISOString();
  const passwordHash = hashPassword(input.password);

  const tx = db.transaction(() => {
    const info = db
      .prepare('INSERT INTO users (username, password_hash, role, created_at) VALUES (?, ?, ?, ?)')
      .run(input.username, passwordHash, input.role, now);
    const userId = Number(info.lastInsertRowid);
    ensureUserSettingsRow(userId);
    const row = db
      .prepare('SELECT id, username, role, created_at FROM users WHERE id = ?')
      .get(userId) as UserRow;
    return mapUser(row);
  });

  return tx();
}

export function updateUserAccount(
  targetId: number,
  input: { role?: UserRole; password?: string },
  actingAdminId: number
): AuthUser | null {
  const existing = db
    .prepare('SELECT id, username, role, created_at FROM users WHERE id = ?')
    .get(targetId) as UserRow | undefined;
  if (!existing) return null;

  if (input.role && input.role !== existing.role && existing.role === 'admin' && input.role === 'usuario') {
    if (targetId === actingAdminId) {
      throw new Error('No puedes quitarte el rol de administrador a ti mismo.');
    }
    const adminCountRow = db
      .prepare("SELECT COUNT(*) as total FROM users WHERE role = 'admin'")
      .get() as { total: number };
    if (Number(adminCountRow.total) <= 1) {
      throw new Error('Debe permanecer al menos un administrador activo.');
    }
  }

  const nextRole = input.role ?? existing.role;
  if (input.password) {
    const newHash = hashPassword(input.password);
    db.prepare('UPDATE users SET role = ?, password_hash = ? WHERE id = ?').run(nextRole, newHash, targetId);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(targetId);
  } else {
    db.prepare('UPDATE users SET role = ? WHERE id = ?').run(nextRole, targetId);
  }

  const updated = db
    .prepare('SELECT id, username, role, created_at FROM users WHERE id = ?')
    .get(targetId) as UserRow;
  return mapUser(updated);
}

export function deleteUserAccount(targetId: number, actingAdminId: number): boolean {
  if (targetId === actingAdminId) {
    throw new Error('No puedes eliminar tu propia cuenta mientras tienes sesión activa.');
  }

  const existing = db.prepare('SELECT id, role FROM users WHERE id = ?').get(targetId) as
    | { id: number; role: UserRole }
    | undefined;
  if (!existing) return false;

  if (existing.role === 'admin') {
    const adminCountRow = db
      .prepare("SELECT COUNT(*) as total FROM users WHERE role = 'admin'")
      .get() as { total: number };
    if (Number(adminCountRow.total) <= 1) {
      throw new Error('Debe permanecer al menos un administrador activo.');
    }
  }

  const tx = db.transaction(() => {
    db.prepare('DELETE FROM entries WHERE user_id = ?').run(targetId);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(targetId);
    const result = db.prepare('DELETE FROM users WHERE id = ?').run(targetId);
    return result.changes > 0;
  });

  return tx();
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

export function getSettings(userId: number): AISettings {
  ensureUserSettingsRow(userId);
  const row = db.prepare('SELECT * FROM user_settings WHERE user_id = ?').get(userId) as SettingsRow;
  return {
    mode: (['tecnico', 'literal', 'ejecutivo'].includes(row.mode) ? row.mode : 'tecnico') as WritingMode,
    saveRawTranscript: Boolean(row.save_raw_transcript),
    detectTechnologies: Boolean(row.detect_technologies),
    customPrompt: row.custom_prompt,
    goalHours: Number(row.goal_hours) || 240,
    trackHours: row.track_hours === undefined ? true : Boolean(row.track_hours),
    studentName: row.student_name || '',
    companyName: row.company_name || '',
    theme: row.theme === 'dark' ? 'dark' : 'light',
  };
}

export function updateSettings(userId: number, input: Partial<AISettings>): AISettings {
  const current = getSettings(userId);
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
    UPDATE user_settings
    SET mode = ?, save_raw_transcript = ?, detect_technologies = ?, custom_prompt = ?, goal_hours = ?, track_hours = ?, student_name = ?, company_name = ?, theme = ?
    WHERE user_id = ?
  `).run(
    next.mode,
    next.saveRawTranscript ? 1 : 0,
    next.detectTechnologies ? 1 : 0,
    next.customPrompt,
    next.goalHours,
    next.trackHours ? 1 : 0,
    next.studentName,
    next.companyName,
    next.theme,
    userId
  );

  return next;
}

export function listEntries(userId: number): LogEntry[] {
  const rows = db
    .prepare('SELECT * FROM entries WHERE user_id = ? ORDER BY entry_date DESC, id DESC')
    .all(userId) as EntryRow[];
  return rows.map(mapEntry);
}

export function getStats(userId: number): InternshipStats {
  const settings = getSettings(userId);
  const agg = db
    .prepare('SELECT COALESCE(SUM(hours), 0) as totalHours, COUNT(DISTINCT entry_date) as totalDays FROM entries WHERE user_id = ?')
    .get(userId) as { totalHours: number; totalDays: number };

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

export function createEntry(
  userId: number,
  input: {
    entryDate: string;
    title: string;
    hours: number;
    activities: string[];
    technologies: string[];
    keyLearning: string;
    rawTranscript?: string;
    writingMode?: WritingMode;
  }
): LogEntry {
  const now = new Date().toISOString();
  const info = db
    .prepare(`
      INSERT INTO entries (user_id, entry_date, title, hours, activities_json, technologies_json, key_learning, raw_transcript, writing_mode, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      userId,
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

  const row = db
    .prepare('SELECT * FROM entries WHERE id = ? AND user_id = ?')
    .get(info.lastInsertRowid, userId) as EntryRow;
  return mapEntry(row);
}

export function updateEntry(
  userId: number,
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
  const existingRow = db
    .prepare('SELECT * FROM entries WHERE id = ? AND user_id = ?')
    .get(id, userId) as EntryRow | undefined;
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
    WHERE id = ? AND user_id = ?
  `).run(
    next.entryDate,
    next.title,
    next.hours,
    JSON.stringify(next.activities),
    JSON.stringify(next.technologies),
    next.keyLearning,
    next.rawTranscript,
    now,
    id,
    userId
  );

  const row = db
    .prepare('SELECT * FROM entries WHERE id = ? AND user_id = ?')
    .get(id, userId) as EntryRow;
  return mapEntry(row);
}

export function deleteEntry(userId: number, id: number): boolean {
  const result = db.prepare('DELETE FROM entries WHERE id = ? AND user_id = ?').run(id, userId);
  return result.changes > 0;
}

export function clearAllEntries(userId: number): void {
  db.prepare('DELETE FROM entries WHERE user_id = ?').run(userId);
}

export function closeDatabase(): void {
  db.close();
}
