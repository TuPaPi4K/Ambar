import 'dotenv/config';
import express from 'express';
import multer from 'multer';
import path from 'node:path';
import {
  clearSessionCookie,
  isAuthEnabled,
  isRequestAuthenticated,
  requireApiAuth,
  setSessionCookie,
  verifyAccessToken,
} from './server/auth.ts';
import {
  clearAllEntries,
  createEntry,
  deleteEntry,
  getSettings,
  getStats,
  listEntries,
  updateEntry,
  updateSettings,
} from './server/db.ts';
import {
  formatGeminiError,
  generateExecutiveSummary,
  getConfiguredGeminiModels,
  structureTranscript,
  transcribeAudioBuffer,
} from './server/gemini.ts';
import { buildMarkdownReport, filterEntriesForExport } from './src/lib/exportReport.ts';

function parseEntryIds(raw: unknown): number[] | undefined {
  if (Array.isArray(raw)) {
    return raw.map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0);
  }
  if (typeof raw === 'string' && raw.trim()) {
    return raw
      .split(',')
      .map((v) => Number(v.trim()))
      .filter((n) => Number.isInteger(n) && n > 0);
  }
  return undefined;
}

function handleMarkdownExport(
  params: {
    fromDate?: string;
    toDate?: string;
    tech?: string;
    entryIds?: number[];
    groupByWeek?: boolean;
    includeTranscript?: boolean;
    executiveSummary?: string;
    download?: boolean;
  },
  res: express.Response
) {
  const settings = getSettings();
  const filtered = filterEntriesForExport(listEntries(), {
    fromDate: params.fromDate,
    toDate: params.toDate,
    tech: params.tech,
    entryIds: params.entryIds,
  });

  const markdown = buildMarkdownReport(filtered, {
    studentName: settings.studentName,
    companyName: settings.companyName,
    goalHours: settings.goalHours,
    trackHours: settings.trackHours,
    groupByWeek: params.groupByWeek ?? true,
    includeTranscript: params.includeTranscript ?? false,
    executiveSummary: params.executiveSummary,
    fromDate: params.fromDate,
    toDate: params.toDate,
  });

  if (params.download) {
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="bitacora-pasantias.md"');
    res.send(markdown);
    return;
  }

  res.json({
    markdown,
    totalEntries: filtered.length,
    totalHours: Math.round(filtered.reduce((acc, e) => acc + e.hours, 0) * 10) / 10,
  });
}

export function createApp(): express.Express {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 25 * 1024 * 1024 },
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      authRequired: isAuthEnabled(),
      models: getConfiguredGeminiModels(),
    });
  });

  app.get('/api/auth/status', (req, res) => {
    res.json({
      authRequired: isAuthEnabled(),
      authenticated: isRequestAuthenticated(req),
    });
  });

  app.post('/api/auth/login', (req, res) => {
    if (!isAuthEnabled()) {
      res.json({ ok: true, authRequired: false, authenticated: true });
      return;
    }

    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    if (!token || !verifyAccessToken(token)) {
      res.status(401).json({ error: 'Clave de acceso incorrecta.', authRequired: true });
      return;
    }

    setSessionCookie(req, res);
    res.json({ ok: true, authRequired: true, authenticated: true });
  });

  app.post('/api/auth/logout', (_req, res) => {
    clearSessionCookie(res);
    res.json({ ok: true, authRequired: isAuthEnabled(), authenticated: !isAuthEnabled() });
  });

  app.use('/api', requireApiAuth);

  app.get('/api/entries', (_req, res) => {
    try {
      const entries = listEntries();
      const stats = getStats();
      res.json({ entries, stats });
    } catch (err) {
      console.error('Error listing entries:', err);
      res.status(500).json({ error: 'No se pudo cargar el historial de entradas.' });
    }
  });

  app.post('/api/entries', (req, res) => {
    try {
      const { entryDate, title, hours, activities, technologies, keyLearning, rawTranscript, writingMode } =
        req.body ?? {};
      if (!title || typeof title !== 'string' || !title.trim()) {
        res.status(400).json({ error: 'El título de la jornada es obligatorio.' });
        return;
      }
      const todayIso = new Date().toISOString().slice(0, 10);
      const created = createEntry({
        entryDate: typeof entryDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(entryDate) ? entryDate : todayIso,
        title,
        hours: Number.isFinite(Number(hours)) ? Number(hours) : 0,
        activities: Array.isArray(activities) ? activities.map(String) : [],
        technologies: Array.isArray(technologies) ? technologies.map(String) : [],
        keyLearning: typeof keyLearning === 'string' ? keyLearning : '',
        rawTranscript: typeof rawTranscript === 'string' ? rawTranscript : '',
        writingMode,
      });
      const stats = getStats();
      res.status(201).json({ entry: created, stats });
    } catch (err) {
      console.error('Error creating entry:', err);
      res.status(500).json({ error: 'No se pudo guardar la entrada en SQLite.' });
    }
  });

  app.put('/api/entries/:id', (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Identificador de entrada inválido.' });
        return;
      }
      const updated = updateEntry(id, req.body ?? {});
      if (!updated) {
        res.status(404).json({ error: 'Entrada no encontrada.' });
        return;
      }
      const stats = getStats();
      res.json({ entry: updated, stats });
    } catch (err) {
      console.error('Error updating entry:', err);
      res.status(500).json({ error: 'No se pudo actualizar la entrada.' });
    }
  });

  app.delete('/api/entries/:id', (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Identificador de entrada inválido.' });
        return;
      }
      const deleted = deleteEntry(id);
      if (!deleted) {
        res.status(404).json({ error: 'Entrada no encontrada.' });
        return;
      }
      const stats = getStats();
      res.json({ deleted: true, stats });
    } catch (err) {
      console.error('Error deleting entry:', err);
      res.status(500).json({ error: 'No se pudo eliminar la entrada.' });
    }
  });

  app.delete('/api/entries', (_req, res) => {
    try {
      clearAllEntries();
      const stats = getStats();
      res.json({ cleared: true, stats });
    } catch (err) {
      console.error('Error clearing entries:', err);
      res.status(500).json({ error: 'No se pudo reiniciar la bitácora.' });
    }
  });

  app.get('/api/settings', (_req, res) => {
    try {
      res.json({ settings: getSettings(), stats: getStats() });
    } catch (err) {
      console.error('Error reading settings:', err);
      res.status(500).json({ error: 'No se pudo leer la configuración.' });
    }
  });

  app.put('/api/settings', (req, res) => {
    try {
      const settings = updateSettings(req.body ?? {});
      const stats = getStats();
      res.json({ settings, stats });
    } catch (err) {
      console.error('Error saving settings:', err);
      res.status(500).json({ error: 'No se pudo guardar la configuración.' });
    }
  });

  app.post('/api/ai/transcribe', upload.single('audio'), async (req, res) => {
    try {
      if (!req.file || !req.file.buffer || req.file.buffer.length === 0) {
        res.status(400).json({ error: 'No se recibió ningún archivo de audio.' });
        return;
      }

      const entryDate =
        typeof req.body?.entryDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.entryDate)
          ? req.body.entryDate
          : new Date().toISOString().slice(0, 10);

      const settings = getSettings();
      const transcript = await transcribeAudioBuffer(
        req.file.buffer,
        req.file.mimetype || 'audio/webm',
        settings.mode
      );
      const draft = await structureTranscript(transcript, settings, entryDate);

      res.json({ draft, transcript });
    } catch (err) {
      console.error('Error processing audio with Gemini:', err);
      const { status, message } = formatGeminiError(err, 'Error al procesar el audio con Gemini.');
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/ai/structure-text', async (req, res) => {
    try {
      const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
      if (!text) {
        res.status(400).json({ error: 'Escribe o dicta un texto para estructurar.' });
        return;
      }
      const entryDate =
        typeof req.body?.entryDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.entryDate)
          ? req.body.entryDate
          : new Date().toISOString().slice(0, 10);

      const settings = getSettings();
      const draft = await structureTranscript(text, settings, entryDate);
      res.json({ draft, transcript: text });
    } catch (err) {
      console.error('Error structuring text with Gemini:', err);
      const { status, message } = formatGeminiError(err, 'Error al redactar la ficha técnica con Gemini.');
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/ai/executive-summary', async (req, res) => {
    try {
      const fromDate = typeof req.body?.fromDate === 'string' ? req.body.fromDate.trim() : '';
      const toDate = typeof req.body?.toDate === 'string' ? req.body.toDate.trim() : '';
      const tech = typeof req.body?.tech === 'string' ? req.body.tech.trim() : 'all';
      const entryIds = parseEntryIds(req.body?.entryIds);

      const settings = getSettings();
      const filtered = filterEntriesForExport(listEntries(), { fromDate, toDate, tech, entryIds });
      if (filtered.length === 0) {
        res.status(400).json({ error: 'No hay jornadas seleccionadas para resumir.' });
        return;
      }

      const summary = await generateExecutiveSummary({
        entries: filtered,
        settings,
        fromDate,
        toDate,
      });
      res.json({ summary });
    } catch (err) {
      console.error('Error generating executive summary:', err);
      const { status, message } = formatGeminiError(err, 'No se pudo generar el resumen ejecutivo con Gemini.');
      res.status(status).json({ error: message });
    }
  });

  app.get('/api/export/markdown', (req, res) => {
    try {
      handleMarkdownExport(
        {
          fromDate: typeof req.query.from === 'string' ? req.query.from : undefined,
          toDate: typeof req.query.to === 'string' ? req.query.to : undefined,
          tech: typeof req.query.tech === 'string' ? req.query.tech : undefined,
          entryIds: parseEntryIds(req.query.entryIds),
          groupByWeek: req.query.groupByWeek !== '0' && req.query.groupByWeek !== 'false',
          includeTranscript: req.query.includeTranscript === '1' || req.query.includeTranscript === 'true',
          download: req.query.download === '1',
        },
        res
      );
    } catch (err) {
      console.error('Error exporting Markdown:', err);
      res.status(500).json({ error: 'No se pudo generar el informe en Markdown.' });
    }
  });

  app.post('/api/export/markdown', (req, res) => {
    try {
      const body = req.body ?? {};
      handleMarkdownExport(
        {
          fromDate: typeof body.fromDate === 'string' ? body.fromDate : undefined,
          toDate: typeof body.toDate === 'string' ? body.toDate : undefined,
          tech: typeof body.tech === 'string' ? body.tech : undefined,
          entryIds: parseEntryIds(body.entryIds),
          groupByWeek: body.groupByWeek !== false,
          includeTranscript: Boolean(body.includeTranscript),
          executiveSummary: typeof body.executiveSummary === 'string' ? body.executiveSummary : undefined,
          download: Boolean(body.download),
        },
        res
      );
    } catch (err) {
      console.error('Error exporting Markdown:', err);
      res.status(500).json({ error: 'No se pudo generar el informe en Markdown.' });
    }
  });

  return app;
}

export async function startServer() {
  const app = createApp();
  const PORT = Number(process.env.PORT) || 3000;

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return app.listen(PORT, '0.0.0.0', () => {
    console.log(`Ambar server listening on http://0.0.0.0:${PORT}`);
  });
}

if (process.env.AMBAR_TEST_NO_LISTEN !== '1') {
  startServer();
}
