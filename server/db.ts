import { createClient, type Client, type InValue, type Transaction } from '@libsql/client';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { AISettings, AuthUser, InternshipStats, LogEntry, UserRole, WritingMode } from '../src/types.ts';
import {
  generateSessionToken,
  getEnvAdminConfig,
  hashPassword,
  hashSessionToken,
  matchesEnvAdminCredentials,
  verifyPassword,
} from './auth.ts';

type DbExecutor = Pick<Client, 'execute'> | Pick<Transaction, 'execute'>;

export type DatabaseMode = 'memory' | 'turso' | 'local';

function resolveClientConfig(): { url: string; authToken?: string; mode: DatabaseMode } {
  const customPath = process.env.AMBAR_DB_PATH?.trim();
  if (customPath) {
    if (customPath === ':memory:') {
      return { url: ':memory:', mode: 'memory' };
    }
    const resolved = path.resolve(customPath);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    return { url: pathToFileURL(resolved).href, mode: 'local' };
  }

  const tursoUrl = (process.env.TURSO_DATABASE_URL ?? process.env.LIBSQL_URL ?? '').trim();
  if (tursoUrl) {
    const authToken = (process.env.TURSO_AUTH_TOKEN ?? process.env.LIBSQL_AUTH_TOKEN ?? '').trim() || undefined;
    return { url: tursoUrl, authToken, mode: 'turso' };
  }

  const dataDir = path.resolve(process.cwd(), 'data');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  const dbPath = path.join(dataDir, 'ambar.db');
  return { url: pathToFileURL(dbPath).href, mode: 'local' };
}

const clientConfig = resolveClientConfig();
const db: Client = createClient({
  url: clientConfig.url,
  authToken: clientConfig.authToken,
});

export function getDatabaseMode(): DatabaseMode {
  return clientConfig.mode;
}

const defaultPrompt =
  'Redacta en español técnico claro, evita anglicismos innecesarios y resalta siempre el aprendizaje práctico del día.';

let initPromise: Promise<void> | null = null;

async function initializeSchema(): Promise<void> {
  if (clientConfig.mode === 'local') {
    await db.execute('PRAGMA journal_mode = WAL');
  }
  await db.execute('PRAGMA foreign_keys = ON').catch(() => { });

  await db.executeMultiple(`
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

  const settingColsRes = await db.execute('PRAGMA table_info(settings)');
  if (!settingColsRes.rows.some((c) => String(c.name) === 'track_hours')) {
    await db.execute('ALTER TABLE settings ADD COLUMN track_hours INTEGER NOT NULL DEFAULT 1');
  }

  const entryColsRes = await db.execute('PRAGMA table_info(entries)');
  if (!entryColsRes.rows.some((c) => String(c.name) === 'user_id')) {
    await db.execute('ALTER TABLE entries ADD COLUMN user_id INTEGER NOT NULL DEFAULT 1');
  }

  await db.executeMultiple(`
    CREATE INDEX IF NOT EXISTS idx_entries_date ON entries(entry_date DESC, id DESC);
    CREATE INDEX IF NOT EXISTS idx_entries_user_date ON entries(user_id, entry_date DESC, id DESC);
  `);

  const existingSettings = await db.execute('SELECT id FROM settings WHERE id = 1');
  if (existingSettings.rows.length === 0) {
    await db.execute({
      sql: `
        INSERT INTO settings (id, mode, save_raw_transcript, detect_technologies, custom_prompt, goal_hours, track_hours, student_name, company_name, theme)
        VALUES (1, 'tecnico', 1, 1, ?, 240, 1, '', '', 'light')
      `,
      args: [defaultPrompt],
    });
  }
}

export async function ensureDbReady(): Promise<void> {
  if (!initPromise) {
    initPromise = initializeSchema().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  await initPromise;
}

async function withWriteTransaction<T>(fn: (tx: Transaction) => Promise<T>): Promise<T> {
  await ensureDbReady();
  const tx = await db.transaction('write');
  try {
    const result = await fn(tx);
    await tx.commit();
    return result;
  } catch (err) {
    await tx.rollback().catch(() => { });
    throw err;
  }
}

async function queryOne<T>(
  executor: DbExecutor,
  sql: string,
  args: InValue[] = []
): Promise<T | undefined> {
  const res = await executor.execute({ sql, args });
  return res.rows[0] as unknown as T | undefined;
}

async function queryAll<T>(
  executor: DbExecutor,
  sql: string,
  args: InValue[] = []
): Promise<T[]> {
  const res = await executor.execute({ sql, args });
  return res.rows as unknown as T[];
}

interface UserRow {
  id: number | bigint;
  username: string;
  password_hash: string;
  role: UserRole;
  created_at: string;
}

interface EntryRow {
  id: number | bigint;
  user_id: number | bigint;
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
    id: Number(row.id),
    username: String(row.username),
    role: row.role === 'admin' ? 'admin' : 'usuario',
    createdAt: String(row.created_at),
  };
}

async function ensureUserSettingsRow(executor: DbExecutor, userId: number): Promise<void> {
  const existing = await queryOne<{ user_id: number }>(
    executor,
    'SELECT user_id FROM user_settings WHERE user_id = ?',
    [userId]
  );
  if (existing) return;

  const legacy = await queryOne<SettingsRow>(executor, 'SELECT * FROM settings WHERE id = 1');
  await executor.execute({
    sql: `
      INSERT INTO user_settings (user_id, mode, save_raw_transcript, detect_technologies, custom_prompt, goal_hours, track_hours, student_name, company_name, theme)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    args: [
      userId,
      legacy?.mode ?? 'tecnico',
      legacy?.save_raw_transcript ?? 1,
      legacy?.detect_technologies ?? 1,
      legacy?.custom_prompt ?? defaultPrompt,
      legacy?.goal_hours ?? 240,
      legacy?.track_hours ?? 1,
      legacy?.student_name ?? '',
      legacy?.company_name ?? '',
      legacy?.theme === 'dark' ? 'dark' : 'light',
    ],
  });
}

async function reassignOrphanEntriesToUser(executor: DbExecutor, userId: number): Promise<void> {
  await executor.execute({
    sql: 'UPDATE entries SET user_id = ? WHERE user_id NOT IN (SELECT id FROM users)',
    args: [userId],
  });
}

export async function getAuthStatus(): Promise<{ needsSetup: boolean; envAdminConfigured: boolean }> {
  await ensureDbReady();
  const envAdminConfigured = getEnvAdminConfig() !== null;
  if (envAdminConfigured) {
    return { needsSetup: false, envAdminConfigured: true };
  }
  const adminCountRow = await queryOne<{ total: number | bigint }>(
    db,
    "SELECT COUNT(*) as total FROM users WHERE role = 'admin'"
  );
  return {
    needsSetup: Number(adminCountRow?.total ?? 0) === 0,
    envAdminConfigured: false,
  };
}

export async function setupInitialAdmin(username: string, password: string): Promise<AuthUser> {
  if (getEnvAdminConfig()) {
    throw new Error('La cuenta de administrador ya está configurada mediante variables de entorno.');
  }

  const now = new Date().toISOString();
  const passwordHash = hashPassword(password);

  return withWriteTransaction(async (tx) => {
    const adminCountRow = await queryOne<{ total: number | bigint }>(
      tx,
      "SELECT COUNT(*) as total FROM users WHERE role = 'admin'"
    );
    if (Number(adminCountRow?.total ?? 0) > 0) {
      throw new Error('El administrador inicial ya fue configurado.');
    }

    const existingUser = await queryOne<{ id: number }>(tx, 'SELECT id FROM users WHERE username = ?', [username]);
    if (existingUser) {
      throw new Error('Ese nombre de usuario ya existe.');
    }

    const info = await tx.execute({
      sql: 'INSERT INTO users (username, password_hash, role, created_at) VALUES (?, ?, ?, ?)',
      args: [username, passwordHash, 'admin', now],
    });

    const newUserId = Number(info.lastInsertRowid);
    await ensureUserSettingsRow(tx, newUserId);
    await reassignOrphanEntriesToUser(tx, newUserId);

    const row = await queryOne<UserRow>(
      tx,
      'SELECT id, username, role, created_at FROM users WHERE id = ?',
      [newUserId]
    );
    if (!row) {
      throw new Error('No se pudo recuperar el administrador creado.');
    }
    return mapUser(row);
  });
}

export async function authenticateUser(username: string, password: string): Promise<AuthUser | null> {
  await ensureDbReady();
  const envCfg = getEnvAdminConfig();
  if (envCfg && username === envCfg.username) {
    if (!matchesEnvAdminCredentials(username, password)) {
      return null;
    }

    return withWriteTransaction(async (tx) => {
      const existing = await queryOne<UserRow>(
        tx,
        'SELECT id, username, role, created_at FROM users WHERE username = ?',
        [envCfg.username]
      );

      const syncedHash = hashPassword(envCfg.password);
      if (existing) {
        const existingId = Number(existing.id);
        if (existing.role !== 'admin') {
          await tx.execute({
            sql: "UPDATE users SET role = 'admin', password_hash = ? WHERE id = ?",
            args: [syncedHash, existingId],
          });
        }
        await ensureUserSettingsRow(tx, existingId);
        await reassignOrphanEntriesToUser(tx, existingId);
        const updated = await queryOne<UserRow>(
          tx,
          'SELECT id, username, role, created_at FROM users WHERE id = ?',
          [existingId]
        );
        return updated ? mapUser(updated) : mapUser(existing);
      }

      const now = new Date().toISOString();
      const info = await tx.execute({
        sql: 'INSERT INTO users (username, password_hash, role, created_at) VALUES (?, ?, ?, ?)',
        args: [envCfg.username, syncedHash, 'admin', now],
      });
      const newId = Number(info.lastInsertRowid);
      await ensureUserSettingsRow(tx, newId);
      await reassignOrphanEntriesToUser(tx, newId);
      const created = await queryOne<UserRow>(
        tx,
        'SELECT id, username, role, created_at FROM users WHERE id = ?',
        [newId]
      );
      if (!created) {
        throw new Error('No se pudo recuperar el usuario administrador.');
      }
      return mapUser(created);
    });
  }

  const row = await queryOne<UserRow>(
    db,
    'SELECT id, username, password_hash, role, created_at FROM users WHERE username = ?',
    [username]
  );
  if (!row) return null;
  if (!verifyPassword(password, row.password_hash)) return null;

  await ensureUserSettingsRow(db, Number(row.id));
  return mapUser(row);
}

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export async function createSession(userId: number): Promise<string> {
  await ensureDbReady();
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const expiresAt = new Date(nowMs + SESSION_TTL_MS).toISOString();
  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);

  await db.execute({ sql: 'DELETE FROM sessions WHERE expires_at <= ?', args: [nowIso] });
  await db.execute({
    sql: 'INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)',
    args: [tokenHash, userId, expiresAt, nowIso],
  });

  return token;
}

export async function getUserBySessionToken(token: string): Promise<AuthUser | null> {
  if (!token) return null;
  await ensureDbReady();
  const nowIso = new Date().toISOString();
  const tokenHash = hashSessionToken(token);
  const row = await queryOne<UserRow>(
    db,
    `
      SELECT u.id, u.username, u.role, u.created_at
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.expires_at > ?
    `,
    [tokenHash, nowIso]
  );
  if (!row) return null;
  return mapUser(row);
}

export async function revokeSessionToken(token: string): Promise<void> {
  if (!token) return;
  await ensureDbReady();
  const tokenHash = hashSessionToken(token);
  await db.execute({ sql: 'DELETE FROM sessions WHERE token_hash = ?', args: [tokenHash] });
}

export async function listUsers(): Promise<AuthUser[]> {
  await ensureDbReady();
  const rows = await queryAll<Pick<UserRow, 'id' | 'username' | 'role' | 'created_at'>>(
    db,
    'SELECT id, username, role, created_at FROM users ORDER BY id ASC'
  );
  return rows.map(mapUser);
}

export async function createUserAccount(input: {
  username: string;
  password: string;
  role: UserRole;
}): Promise<AuthUser> {
  await ensureDbReady();
  const existing = await queryOne<{ id: number }>(db, 'SELECT id FROM users WHERE username = ?', [input.username]);
  if (existing) {
    throw new Error('Ese nombre de usuario ya está registrado.');
  }

  const now = new Date().toISOString();
  const passwordHash = hashPassword(input.password);

  return withWriteTransaction(async (tx) => {
    const again = await queryOne<{ id: number }>(tx, 'SELECT id FROM users WHERE username = ?', [input.username]);
    if (again) {
      throw new Error('Ese nombre de usuario ya está registrado.');
    }
    const info = await tx.execute({
      sql: 'INSERT INTO users (username, password_hash, role, created_at) VALUES (?, ?, ?, ?)',
      args: [input.username, passwordHash, input.role, now],
    });
    const userId = Number(info.lastInsertRowid);
    await ensureUserSettingsRow(tx, userId);
    const row = await queryOne<UserRow>(
      tx,
      'SELECT id, username, role, created_at FROM users WHERE id = ?',
      [userId]
    );
    if (!row) {
      throw new Error('No se pudo recuperar el usuario creado.');
    }
    return mapUser(row);
  });
}

export async function updateUserAccount(
  targetId: number,
  input: { role?: UserRole; password?: string },
  actingAdminId: number
): Promise<AuthUser | null> {
  await ensureDbReady();
  const existing = await queryOne<UserRow>(
    db,
    'SELECT id, username, role, created_at FROM users WHERE id = ?',
    [targetId]
  );
  if (!existing) return null;

  if (input.role && input.role !== existing.role && existing.role === 'admin' && input.role === 'usuario') {
    if (targetId === actingAdminId) {
      throw new Error('No puedes quitarte el rol de administrador a ti mismo.');
    }
    const adminCountRow = await queryOne<{ total: number | bigint }>(
      db,
      "SELECT COUNT(*) as total FROM users WHERE role = 'admin'"
    );
    if (Number(adminCountRow?.total ?? 0) <= 1) {
      throw new Error('Debe permanecer al menos un administrador activo.');
    }
  }

  const nextRole = input.role ?? existing.role;
  if (input.password) {
    const newHash = hashPassword(input.password);
    await withWriteTransaction(async (tx) => {
      await tx.execute({
        sql: 'UPDATE users SET role = ?, password_hash = ? WHERE id = ?',
        args: [nextRole, newHash, targetId],
      });
      await tx.execute({ sql: 'DELETE FROM sessions WHERE user_id = ?', args: [targetId] });
    });
  } else {
    await db.execute({ sql: 'UPDATE users SET role = ? WHERE id = ?', args: [nextRole, targetId] });
  }

  const updated = await queryOne<UserRow>(
    db,
    'SELECT id, username, role, created_at FROM users WHERE id = ?',
    [targetId]
  );
  return updated ? mapUser(updated) : null;
}

export async function deleteUserAccount(targetId: number, actingAdminId: number): Promise<boolean> {
  if (targetId === actingAdminId) {
    throw new Error('No puedes eliminar tu propia cuenta mientras tienes sesión activa.');
  }

  await ensureDbReady();
  const existing = await queryOne<{ id: number; role: UserRole }>(
    db,
    'SELECT id, role FROM users WHERE id = ?',
    [targetId]
  );
  if (!existing) return false;

  if (existing.role === 'admin') {
    const adminCountRow = await queryOne<{ total: number | bigint }>(
      db,
      "SELECT COUNT(*) as total FROM users WHERE role = 'admin'"
    );
    if (Number(adminCountRow?.total ?? 0) <= 1) {
      throw new Error('Debe permanecer al menos un administrador activo.');
    }
  }

  return withWriteTransaction(async (tx) => {
    await tx.execute({ sql: 'DELETE FROM entries WHERE user_id = ?', args: [targetId] });
    await tx.execute({ sql: 'DELETE FROM sessions WHERE user_id = ?', args: [targetId] });
    const result = await tx.execute({ sql: 'DELETE FROM users WHERE id = ?', args: [targetId] });
    return result.rowsAffected > 0;
  });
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
    id: Number(row.id),
    entryDate: String(row.entry_date),
    title: String(row.title),
    hours: Number(row.hours) || 0,
    activities: safeParseArray(String(row.activities_json)),
    technologies: safeParseArray(String(row.technologies_json)),
    keyLearning: String(row.key_learning),
    rawTranscript: String(row.raw_transcript),
    writingMode: mode,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export async function getSettings(userId: number): Promise<AISettings> {
  await ensureDbReady();
  await ensureUserSettingsRow(db, userId);
  const row = await queryOne<SettingsRow>(db, 'SELECT * FROM user_settings WHERE user_id = ?', [userId]);
  if (!row) {
    throw new Error('No se pudo cargar la configuración del usuario.');
  }
  return {
    mode: (['tecnico', 'literal', 'ejecutivo'].includes(row.mode) ? row.mode : 'tecnico') as WritingMode,
    saveRawTranscript: Boolean(row.save_raw_transcript),
    detectTechnologies: Boolean(row.detect_technologies),
    customPrompt: String(row.custom_prompt),
    goalHours: Number(row.goal_hours) || 240,
    trackHours: row.track_hours === undefined ? true : Boolean(row.track_hours),
    studentName: String(row.student_name || ''),
    companyName: String(row.company_name || ''),
    theme: row.theme === 'dark' ? 'dark' : 'light',
  };
}

export async function updateSettings(userId: number, input: Partial<AISettings>): Promise<AISettings> {
  const current = await getSettings(userId);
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

  await db.execute({
    sql: `
      UPDATE user_settings
      SET mode = ?, save_raw_transcript = ?, detect_technologies = ?, custom_prompt = ?, goal_hours = ?, track_hours = ?, student_name = ?, company_name = ?, theme = ?
      WHERE user_id = ?
    `,
    args: [
      next.mode,
      next.saveRawTranscript ? 1 : 0,
      next.detectTechnologies ? 1 : 0,
      next.customPrompt,
      next.goalHours,
      next.trackHours ? 1 : 0,
      next.studentName,
      next.companyName,
      next.theme,
      userId,
    ],
  });

  return next;
}

export async function listEntries(userId: number): Promise<LogEntry[]> {
  await ensureDbReady();
  const rows = await queryAll<EntryRow>(
    db,
    'SELECT * FROM entries WHERE user_id = ? ORDER BY entry_date DESC, id DESC',
    [userId]
  );
  return rows.map(mapEntry);
}

export async function getStats(userId: number): Promise<InternshipStats> {
  const settings = await getSettings(userId);
  const agg = await queryOne<{ totalHours: number; totalDays: number }>(
    db,
    'SELECT COALESCE(SUM(hours), 0) as totalHours, COUNT(DISTINCT entry_date) as totalDays FROM entries WHERE user_id = ?',
    [userId]
  );

  const totalHours = Math.round((Number(agg?.totalHours) || 0) * 100) / 100;
  const totalDays = Number(agg?.totalDays) || 0;
  const goalHours = settings.goalHours || 240;
  const percentage = Math.min(100, Math.round((totalHours / goalHours) * 100));

  return {
    totalHours,
    totalDays,
    goalHours,
    percentage,
  };
}

export async function createEntry(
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
): Promise<LogEntry> {
  await ensureDbReady();
  const now = new Date().toISOString();
  const info = await db.execute({
    sql: `
      INSERT INTO entries (user_id, entry_date, title, hours, activities_json, technologies_json, key_learning, raw_transcript, writing_mode, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    args: [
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
      now,
    ],
  });

  const row = await queryOne<EntryRow>(db, 'SELECT * FROM entries WHERE id = ? AND user_id = ?', [
    Number(info.lastInsertRowid),
    userId,
  ]);
  if (!row) {
    throw new Error('No se pudo recuperar la entrada recién creada.');
  }
  return mapEntry(row);
}

export async function updateEntry(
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
): Promise<LogEntry | null> {
  await ensureDbReady();
  const existingRow = await queryOne<EntryRow>(db, 'SELECT * FROM entries WHERE id = ? AND user_id = ?', [id, userId]);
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

  await db.execute({
    sql: `
      UPDATE entries
      SET entry_date = ?, title = ?, hours = ?, activities_json = ?, technologies_json = ?, key_learning = ?, raw_transcript = ?, updated_at = ?
      WHERE id = ? AND user_id = ?
    `,
    args: [
      next.entryDate,
      next.title,
      next.hours,
      JSON.stringify(next.activities),
      JSON.stringify(next.technologies),
      next.keyLearning,
      next.rawTranscript,
      now,
      id,
      userId,
    ],
  });

  const row = await queryOne<EntryRow>(db, 'SELECT * FROM entries WHERE id = ? AND user_id = ?', [id, userId]);
  return row ? mapEntry(row) : null;
}

export async function deleteEntry(userId: number, id: number): Promise<boolean> {
  await ensureDbReady();
  const result = await db.execute({ sql: 'DELETE FROM entries WHERE id = ? AND user_id = ?', args: [id, userId] });
  return result.rowsAffected > 0;
}

export async function clearAllEntries(userId: number): Promise<void> {
  await ensureDbReady();
  await db.execute({ sql: 'DELETE FROM entries WHERE user_id = ?', args: [userId] });
}

export function closeDatabase(): void {
  db.close();
}
