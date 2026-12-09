import type { AISettings, AuthUser, DraftEntry, InternshipStats, LogEntry, UserRole } from '../types.ts';

let inMemoryAuthToken = '';
let unauthorizedHandler: (() => void) | null = null;

export function setAuthToken(token: string) {
  inMemoryAuthToken = token;
}

export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

function withAuthHeaders(headers?: HeadersInit): Headers {
  const next = new Headers(headers);
  if (inMemoryAuthToken) {
    next.set('Authorization', `Bearer ${inMemoryAuthToken}`);
  }
  return next;
}

async function apiFetch(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs = 25_000
): Promise<Response> {
  const controller = new AbortController();
  const timerId = window.setTimeout(() => controller.abort(), timeoutMs);
  if (init.signal) {
    if (init.signal.aborted) controller.abort();
    else init.signal.addEventListener('abort', () => controller.abort(), { once: true });
  }

  try {
    return await fetch(input, {
      ...init,
      signal: controller.signal,
      headers: withAuthHeaders(init.headers),
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('La solicitud tardó demasiado en responder. Verifica tu conexión e intenta de nuevo.');
    }
    throw err;
  } finally {
    window.clearTimeout(timerId);
  }
}

async function handleJson<T>(res: Response, notifyUnauthorized = true): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && notifyUnauthorized && unauthorizedHandler) {
    unauthorizedHandler();
  }
  if (!res.ok) {
    const msg = typeof data?.error === 'string' ? data.error : `Error HTTP ${res.status}`;
    throw new Error(msg);
  }
  return data as T;
}

export async function fetchAuthStatus(): Promise<{ needsSetup: boolean; envAdminConfigured: boolean }> {
  const res = await fetch('/api/auth/status');
  return handleJson(res, false);
}

export async function setupInitialAdmin(
  username: string,
  password: string
): Promise<{ token: string; user: AuthUser }> {
  const res = await fetch('/api/auth/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  return handleJson(res, false);
}

export async function loginWithPassword(
  username: string,
  password: string
): Promise<{ token: string; user: AuthUser }> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  return handleJson(res, false);
}

export async function logoutSession(): Promise<void> {
  if (!inMemoryAuthToken) return;
  try {
    await apiFetch('/api/auth/logout', { method: 'POST' });
  } catch {
    // Ignore network errors during logout
  } finally {
    inMemoryAuthToken = '';
  }
}

export async function fetchUsers(): Promise<{ users: AuthUser[] }> {
  const res = await apiFetch('/api/users');
  return handleJson(res);
}

export async function createUser(payload: {
  username: string;
  password: string;
  role: UserRole;
}): Promise<{ user: AuthUser }> {
  const res = await apiFetch('/api/users', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

export async function updateUser(
  id: number,
  payload: { role?: UserRole; password?: string }
): Promise<{ user: AuthUser }> {
  const res = await apiFetch(`/api/users/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

export async function deleteUser(id: number): Promise<{ deleted: boolean }> {
  const res = await apiFetch(`/api/users/${id}`, {
    method: 'DELETE',
  });
  return handleJson(res);
}

export async function fetchEntries(): Promise<{ entries: LogEntry[]; stats: InternshipStats }> {
  const res = await apiFetch('/api/entries');
  return handleJson(res);
}

export async function createLogEntry(
  payload: Omit<LogEntry, 'id' | 'createdAt' | 'updatedAt'>
): Promise<{ entry: LogEntry; stats: InternshipStats }> {
  const res = await apiFetch('/api/entries', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

export async function updateLogEntry(
  id: number,
  payload: Partial<Omit<LogEntry, 'id' | 'createdAt' | 'updatedAt'>>
): Promise<{ entry: LogEntry; stats: InternshipStats }> {
  const res = await apiFetch(`/api/entries/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

export async function deleteLogEntry(id: number): Promise<{ deleted: boolean; stats: InternshipStats }> {
  const res = await apiFetch(`/api/entries/${id}`, {
    method: 'DELETE',
  });
  return handleJson(res);
}

export async function clearAllLogEntries(): Promise<{ cleared: boolean; stats: InternshipStats }> {
  const res = await apiFetch('/api/entries', {
    method: 'DELETE',
  });
  return handleJson(res);
}

export async function fetchSettings(): Promise<{ settings: AISettings; stats: InternshipStats }> {
  const res = await apiFetch('/api/settings');
  return handleJson(res);
}

export async function saveSettings(
  payload: Partial<AISettings>
): Promise<{ settings: AISettings; stats: InternshipStats }> {
  const res = await apiFetch('/api/settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

export async function transcribeAudio(
  audioBlob: Blob,
  entryDate: string
): Promise<{ draft: DraftEntry; transcript: string }> {
  const formData = new FormData();
  const ext = audioBlob.type.includes('mp4')
    ? 'mp4'
    : audioBlob.type.includes('ogg')
      ? 'ogg'
      : audioBlob.type.includes('wav')
        ? 'wav'
        : 'webm';
  formData.append('audio', audioBlob, `nota-voz.${ext}`);
  formData.append('entryDate', entryDate);

  const res = await apiFetch(
    '/api/ai/transcribe',
    {
      method: 'POST',
      body: formData,
    },
    65_000
  );
  return handleJson(res);
}

export async function structureTextNote(
  text: string,
  entryDate: string
): Promise<{ draft: DraftEntry; transcript: string }> {
  const res = await apiFetch(
    '/api/ai/structure-text',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, entryDate }),
    },
    65_000
  );
  return handleJson(res);
}

export async function fetchMarkdownExport(params: {
  fromDate?: string;
  toDate?: string;
  tech?: string;
  entryIds?: number[];
  groupByWeek?: boolean;
  includeTranscript?: boolean;
  executiveSummary?: string;
}): Promise<{ markdown: string; totalEntries: number; totalHours: number }> {
  const res = await apiFetch('/api/export/markdown', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return handleJson(res);
}

export async function generateExecutiveSummary(params: {
  fromDate?: string;
  toDate?: string;
  tech?: string;
  entryIds?: number[];
}): Promise<{ summary: string }> {
  const res = await apiFetch(
    '/api/ai/executive-summary',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    },
    65_000
  );
  return handleJson(res);
}
