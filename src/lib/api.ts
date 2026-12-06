import type { AISettings, DraftEntry, InternshipStats, LogEntry } from '../types.ts';

async function handleJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = typeof data?.error === 'string' ? data.error : `Error HTTP ${res.status}`;
    throw new Error(msg);
  }
  return data as T;
}

export async function fetchEntries(): Promise<{ entries: LogEntry[]; stats: InternshipStats }> {
  const res = await fetch('/api/entries');
  return handleJson(res);
}

export async function createLogEntry(
  payload: Omit<LogEntry, 'id' | 'createdAt' | 'updatedAt'>
): Promise<{ entry: LogEntry; stats: InternshipStats }> {
  const res = await fetch('/api/entries', {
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
  const res = await fetch(`/api/entries/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

export async function deleteLogEntry(id: number): Promise<{ deleted: boolean; stats: InternshipStats }> {
  const res = await fetch(`/api/entries/${id}`, {
    method: 'DELETE',
  });
  return handleJson(res);
}

export async function clearAllLogEntries(): Promise<{ cleared: boolean; stats: InternshipStats }> {
  const res = await fetch('/api/entries', {
    method: 'DELETE',
  });
  return handleJson(res);
}

export async function fetchSettings(): Promise<{ settings: AISettings; stats: InternshipStats }> {
  const res = await fetch('/api/settings');
  return handleJson(res);
}

export async function saveSettings(
  payload: Partial<AISettings>
): Promise<{ settings: AISettings; stats: InternshipStats }> {
  const res = await fetch('/api/settings', {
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

  const res = await fetch('/api/ai/transcribe', {
    method: 'POST',
    body: formData,
  });
  return handleJson(res);
}

export async function structureTextNote(
  text: string,
  entryDate: string
): Promise<{ draft: DraftEntry; transcript: string }> {
  const res = await fetch('/api/ai/structure-text', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, entryDate }),
  });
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
  const res = await fetch('/api/export/markdown', {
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
  const res = await fetch('/api/ai/executive-summary', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return handleJson(res);
}

