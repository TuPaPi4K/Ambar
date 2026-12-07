import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';

process.env.AMBAR_DB_PATH = ':memory:';
process.env.AMBAR_TEST_NO_LISTEN = '1';

const { createApp } = await import('../server.ts');
const { closeDatabase } = await import('../server/db.ts');

describe('Ambar Express API & optional auth', () => {
  let server: http.Server;
  let baseUrl = '';
  const originalToken = process.env.AMBAR_ACCESS_TOKEN;

  before(async () => {
    delete process.env.AMBAR_ACCESS_TOKEN;
    const app = createApp();
    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    if (originalToken === undefined) delete process.env.AMBAR_ACCESS_TOKEN;
    else process.env.AMBAR_ACCESS_TOKEN = originalToken;

    await new Promise<void>((resolve) => server.close(() => resolve()));
    closeDatabase();
  });

  it('works openly when AMBAR_ACCESS_TOKEN is unset and supports full CRUD + export', async () => {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = (await healthRes.json()) as { ok: boolean; authRequired: boolean };
    assert.equal(health.ok, true);
    assert.equal(health.authRequired, false);

    // Validation check
    const badCreate = await fetch(`${baseUrl}/api/entries`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: '   ' }),
    });
    assert.equal(badCreate.status, 400);

    // Create entry
    const createRes = await fetch(`${baseUrl}/api/entries`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entryDate: '2026-12-01',
        title: 'Configuración de SQLite',
        hours: 5.5,
        activities: ['Definición de tablas', 'Pruebas de consultas'],
        technologies: ['SQLite', 'TypeScript'],
        keyLearning: 'WAL mejora la concurrencia en lecturas.',
        rawTranscript: 'Hoy configuré SQLite.',
        writingMode: 'tecnico',
      }),
    });
    assert.equal(createRes.status, 201);
    const createdPayload = (await createRes.json()) as {
      entry: { id: number; title: string; hours: number };
      stats: { totalHours: number; totalDays: number };
    };
    assert.equal(createdPayload.entry.title, 'Configuración de SQLite');
    assert.equal(createdPayload.stats.totalHours, 5.5);
    assert.equal(createdPayload.stats.totalDays, 1);

    // Update entry
    const updateRes = await fetch(`${baseUrl}/api/entries/${createdPayload.entry.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hours: 6.5 }),
    });
    assert.equal(updateRes.status, 200);
    const updatedPayload = (await updateRes.json()) as { stats: { totalHours: number } };
    assert.equal(updatedPayload.stats.totalHours, 6.5);

    // Settings update
    const settingsRes = await fetch(`${baseUrl}/api/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentName: 'Carlos Ruiz', goalHours: 100 }),
    });
    assert.equal(settingsRes.status, 200);
    const settingsPayload = (await settingsRes.json()) as {
      settings: { studentName: string; goalHours: number };
    };
    assert.equal(settingsPayload.settings.studentName, 'Carlos Ruiz');
    assert.equal(settingsPayload.settings.goalHours, 100);

    // Markdown export
    const mdRes = await fetch(`${baseUrl}/api/export/markdown`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ groupByWeek: true }),
    });
    assert.equal(mdRes.status, 200);
    const mdPayload = (await mdRes.json()) as { markdown: string; totalEntries: number; totalHours: number };
    assert.equal(mdPayload.totalEntries, 1);
    assert.equal(mdPayload.totalHours, 6.5);
    assert.match(mdPayload.markdown, /Carlos Ruiz/);
    assert.match(mdPayload.markdown, /Configuración de SQLite/);

    // Delete entry
    const delRes = await fetch(`${baseUrl}/api/entries/${createdPayload.entry.id}`, { method: 'DELETE' });
    assert.equal(delRes.status, 200);
    const delPayload = (await delRes.json()) as { deleted: boolean; stats: { totalDays: number } };
    assert.equal(delPayload.deleted, true);
    assert.equal(delPayload.stats.totalDays, 0);
  });

  it('enforces optional token authentication via cookie and Bearer header when configured', async () => {
    process.env.AMBAR_ACCESS_TOKEN = 'clave-super-secreta-2026';
    try {
      const statusRes = await fetch(`${baseUrl}/api/auth/status`);
      assert.equal(statusRes.status, 200);
      const status = (await statusRes.json()) as { authRequired: boolean; authenticated: boolean };
      assert.equal(status.authRequired, true);
      assert.equal(status.authenticated, false);

      const unauthEntries = await fetch(`${baseUrl}/api/entries`);
      assert.equal(unauthEntries.status, 401);

      const wrongLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: 'incorrecta' }),
      });
      assert.equal(wrongLogin.status, 401);

      const okLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: 'clave-super-secreta-2026' }),
      });
      assert.equal(okLogin.status, 200);
      const setCookie = okLogin.headers.get('set-cookie');
      assert.ok(setCookie && setCookie.includes('ambar_session='));
      const cookiePair = setCookie.split(';')[0];

      const authedByCookie = await fetch(`${baseUrl}/api/entries`, {
        headers: { Cookie: cookiePair },
      });
      assert.equal(authedByCookie.status, 200);

      const authedByBearer = await fetch(`${baseUrl}/api/entries`, {
        headers: { Authorization: 'Bearer clave-super-secreta-2026' },
      });
      assert.equal(authedByBearer.status, 200);

      const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
        method: 'POST',
        headers: { Cookie: cookiePair },
      });
      assert.equal(logoutRes.status, 200);
    } finally {
      delete process.env.AMBAR_ACCESS_TOKEN;
    }
  });
});

