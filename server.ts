import 'dotenv/config';
import express from 'express';
import multer from 'multer';
import path from 'node:path';
import {
  normalizeRole,
  normalizeUsername,
  validatePassword,
  validateUsername,
} from './server/auth.ts';
import {
  authenticateUser,
  clearAllEntries,
  createEntry,
  createSession,
  createUserAccount,
  deleteEntry,
  deleteUserAccount,
  getAuthStatus,
  getSettings,
  getStats,
  getUserBySessionToken,
  listEntries,
  listUsers,
  revokeSessionToken,
  setupInitialAdmin,
  updateEntry,
  updateSettings,
  updateUserAccount,
} from './server/db.ts';
import {
  formatGeminiError,
  generateExecutiveSummary,
  getConfiguredGeminiModels,
  structureTranscript,
  transcribeAudioBuffer,
} from './server/gemini.ts';
import { buildMarkdownReport, filterEntriesForExport } from './src/lib/exportReport.ts';
import type { AuthUser } from './src/types.ts';

interface AuthenticatedRequest extends express.Request {
  authUser?: AuthUser;
  authToken?: string;
}

function extractBearerToken(req: express.Request): string {
  const header = req.headers.authorization;
  if (typeof header !== 'string') return '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : '';
}

function requireAuth(req: AuthenticatedRequest, res: express.Response, next: express.NextFunction) {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Debes iniciar sesión para continuar.' });
    return;
  }
  const user = getUserBySessionToken(token);
  if (!user) {
    res.status(401).json({ error: 'Tu sesión expiró o no es válida. Inicia sesión nuevamente.' });
    return;
  }
  req.authUser = user;
  req.authToken = token;
  next();
}

function requireAdmin(req: AuthenticatedRequest, res: express.Response, next: express.NextFunction) {
  if (!req.authUser || req.authUser.role !== 'admin') {
    res.status(403).json({ error: 'Acceso restringido: solo administradores pueden gestionar usuarios.' });
    return;
  }
  next();
}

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
  userId: number,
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
  const settings = getSettings(userId);
  const filtered = filterEntriesForExport(listEntries(userId), {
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
      models: getConfiguredGeminiModels(),
    });
  });

  app.get('/api/auth/status', (_req, res) => {
    try {
      res.json(getAuthStatus());
    } catch (err) {
      console.error('Error checking auth status:', err);
      res.status(500).json({ error: 'No se pudo verificar el estado de autenticación.' });
    }
  });

  app.post('/api/auth/setup', (req, res) => {
    try {
      const username = normalizeUsername(req.body?.username);
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      const userErr = validateUsername(username);
      if (userErr) {
        res.status(400).json({ error: userErr });
        return;
      }
      const passErr = validatePassword(password);
      if (passErr) {
        res.status(400).json({ error: passErr });
        return;
      }

      const user = setupInitialAdmin(username, password);
      const token = createSession(user.id);
      res.status(201).json({ token, user });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No se pudo configurar el administrador inicial.';
      const status = message.includes('ya fue configurado') || message.includes('variables de entorno') ? 403 : 400;
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/auth/login', (req, res) => {
    try {
      const username = normalizeUsername(req.body?.username);
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!username || !password) {
        res.status(400).json({ error: 'Ingresa tu usuario y contraseña.' });
        return;
      }

      const user = authenticateUser(username, password);
      if (!user) {
        res.status(401).json({ error: 'Usuario o contraseña incorrectos.' });
        return;
      }

      const token = createSession(user.id);
      res.json({ token, user });
    } catch (err) {
      console.error('Error logging in:', err);
      res.status(500).json({ error: 'No se pudo iniciar sesión.' });
    }
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.authUser });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res) => {
    if (req.authToken) {
      revokeSessionToken(req.authToken);
    }
    res.json({ ok: true });
  });

  app.get('/api/users', requireAuth, requireAdmin, (_req, res) => {
    try {
      res.json({ users: listUsers() });
    } catch (err) {
      console.error('Error listing users:', err);
      res.status(500).json({ error: 'No se pudo cargar la lista de usuarios.' });
    }
  });

  app.post('/api/users', requireAuth, requireAdmin, (req, res) => {
    try {
      const username = normalizeUsername(req.body?.username);
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const role = normalizeRole(req.body?.role ?? 'usuario');

      const userErr = validateUsername(username);
      if (userErr) {
        res.status(400).json({ error: userErr });
        return;
      }
      const passErr = validatePassword(password);
      if (passErr) {
        res.status(400).json({ error: passErr });
        return;
      }
      if (!role) {
        res.status(400).json({ error: 'Rol inválido. Usa admin o usuario.' });
        return;
      }

      const created = createUserAccount({ username, password, role });
      res.status(201).json({ user: created });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No se pudo crear el usuario.';
      const status = message.includes('ya está registrado') ? 409 : 500;
      res.status(status).json({ error: message });
    }
  });

  app.patch('/api/users/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    try {
      const targetId = Number(req.params.id);
      if (!Number.isInteger(targetId) || targetId <= 0) {
        res.status(400).json({ error: 'Identificador de usuario inválido.' });
        return;
      }

      const role = req.body?.role !== undefined ? normalizeRole(req.body.role) : undefined;
      if (req.body?.role !== undefined && !role) {
        res.status(400).json({ error: 'Rol inválido. Usa admin o usuario.' });
        return;
      }

      const password =
        typeof req.body?.password === 'string' && req.body.password.length > 0 ? req.body.password : undefined;
      if (password !== undefined) {
        const passErr = validatePassword(password);
        if (passErr) {
          res.status(400).json({ error: passErr });
          return;
        }
      }

      const updated = updateUserAccount(targetId, { role: role ?? undefined, password }, req.authUser!.id);
      if (!updated) {
        res.status(404).json({ error: 'Usuario no encontrado.' });
        return;
      }
      res.json({ user: updated });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No se pudo actualizar el usuario.';
      res.status(400).json({ error: message });
    }
  });

  app.delete('/api/users/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    try {
      const targetId = Number(req.params.id);
      if (!Number.isInteger(targetId) || targetId <= 0) {
        res.status(400).json({ error: 'Identificador de usuario inválido.' });
        return;
      }

      const deleted = deleteUserAccount(targetId, req.authUser!.id);
      if (!deleted) {
        res.status(404).json({ error: 'Usuario no encontrado.' });
        return;
      }
      res.json({ deleted: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No se pudo eliminar el usuario.';
      res.status(400).json({ error: message });
    }
  });

  app.get('/api/entries', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const entries = listEntries(userId);
      const stats = getStats(userId);
      res.json({ entries, stats });
    } catch (err) {
      console.error('Error listing entries:', err);
      res.status(500).json({ error: 'No se pudo cargar el historial de entradas.' });
    }
  });

  app.post('/api/entries', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const { entryDate, title, hours, activities, technologies, keyLearning, rawTranscript, writingMode } =
        req.body ?? {};
      if (!title || typeof title !== 'string' || !title.trim()) {
        res.status(400).json({ error: 'El título de la jornada es obligatorio.' });
        return;
      }
      const todayIso = new Date().toISOString().slice(0, 10);
      const created = createEntry(userId, {
        entryDate: typeof entryDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(entryDate) ? entryDate : todayIso,
        title,
        hours: Number.isFinite(Number(hours)) ? Number(hours) : 0,
        activities: Array.isArray(activities) ? activities.map(String) : [],
        technologies: Array.isArray(technologies) ? technologies.map(String) : [],
        keyLearning: typeof keyLearning === 'string' ? keyLearning : '',
        rawTranscript: typeof rawTranscript === 'string' ? rawTranscript : '',
        writingMode,
      });
      const stats = getStats(userId);
      res.status(201).json({ entry: created, stats });
    } catch (err) {
      console.error('Error creating entry:', err);
      res.status(500).json({ error: 'No se pudo guardar la entrada en SQLite.' });
    }
  });

  app.put('/api/entries/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Identificador de entrada inválido.' });
        return;
      }
      const updated = updateEntry(userId, id, req.body ?? {});
      if (!updated) {
        res.status(404).json({ error: 'Entrada no encontrada.' });
        return;
      }
      const stats = getStats(userId);
      res.json({ entry: updated, stats });
    } catch (err) {
      console.error('Error updating entry:', err);
      res.status(500).json({ error: 'No se pudo actualizar la entrada.' });
    }
  });

  app.delete('/api/entries/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Identificador de entrada inválido.' });
        return;
      }
      const deleted = deleteEntry(userId, id);
      if (!deleted) {
        res.status(404).json({ error: 'Entrada no encontrada.' });
        return;
      }
      const stats = getStats(userId);
      res.json({ deleted: true, stats });
    } catch (err) {
      console.error('Error deleting entry:', err);
      res.status(500).json({ error: 'No se pudo eliminar la entrada.' });
    }
  });

  app.delete('/api/entries', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.authUser!.id;
      clearAllEntries(userId);
      const stats = getStats(userId);
      res.json({ cleared: true, stats });
    } catch (err) {
      console.error('Error clearing entries:', err);
      res.status(500).json({ error: 'No se pudo reiniciar la bitácora.' });
    }
  });

  app.get('/api/settings', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.authUser!.id;
      res.json({ settings: getSettings(userId), stats: getStats(userId) });
    } catch (err) {
      console.error('Error reading settings:', err);
      res.status(500).json({ error: 'No se pudo leer la configuración.' });
    }
  });

  app.put('/api/settings', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const settings = updateSettings(userId, req.body ?? {});
      const stats = getStats(userId);
      res.json({ settings, stats });
    } catch (err) {
      console.error('Error saving settings:', err);
      res.status(500).json({ error: 'No se pudo guardar la configuración.' });
    }
  });

  app.post('/api/ai/transcribe', requireAuth, upload.single('audio'), async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.file || !req.file.buffer || req.file.buffer.length === 0) {
        res.status(400).json({ error: 'No se recibió ningún archivo de audio.' });
        return;
      }

      const entryDate =
        typeof req.body?.entryDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.entryDate)
          ? req.body.entryDate
          : new Date().toISOString().slice(0, 10);

      const settings = getSettings(req.authUser!.id);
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

  app.post('/api/ai/structure-text', requireAuth, async (req: AuthenticatedRequest, res) => {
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

      const settings = getSettings(req.authUser!.id);
      const draft = await structureTranscript(text, settings, entryDate);
      res.json({ draft, transcript: text });
    } catch (err) {
      console.error('Error structuring text with Gemini:', err);
      const { status, message } = formatGeminiError(err, 'Error al redactar la ficha técnica con Gemini.');
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/ai/executive-summary', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const fromDate = typeof req.body?.fromDate === 'string' ? req.body.fromDate.trim() : '';
      const toDate = typeof req.body?.toDate === 'string' ? req.body.toDate.trim() : '';
      const tech = typeof req.body?.tech === 'string' ? req.body.tech.trim() : 'all';
      const entryIds = parseEntryIds(req.body?.entryIds);

      const settings = getSettings(userId);
      const filtered = filterEntriesForExport(listEntries(userId), { fromDate, toDate, tech, entryIds });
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

  app.get('/api/export/markdown', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      handleMarkdownExport(
        req.authUser!.id,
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

  app.post('/api/export/markdown', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const body = req.body ?? {};
      handleMarkdownExport(
        req.authUser!.id,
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
