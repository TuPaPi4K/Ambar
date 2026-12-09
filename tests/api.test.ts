import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';

process.env.AMBAR_DB_PATH = ':memory:';
process.env.AMBAR_TEST_NO_LISTEN = '1';

const { createApp } = await import('../server.ts');
const { closeDatabase } = await import('../server/db.ts');

describe('Ambar Express API, user roles, and RBAC', () => {
  let server: http.Server;
  let baseUrl = '';
  const origAdminUser = process.env.ADMIN_USERNAME;
  const origAdminPass = process.env.ADMIN_PASSWORD;

  before(async () => {
    delete process.env.ADMIN_USERNAME;
    delete process.env.ADMIN_PASSWORD;
    const app = createApp();
    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    if (origAdminUser === undefined) delete process.env.ADMIN_USERNAME;
    else process.env.ADMIN_USERNAME = origAdminUser;

    if (origAdminPass === undefined) delete process.env.ADMIN_PASSWORD;
    else process.env.ADMIN_PASSWORD = origAdminPass;

    await new Promise<void>((resolve) => server.close(() => resolve()));
    closeDatabase();
  });

  it('requires authentication, handles initial admin setup, enforces admin-only user management, and scopes entries per user', async () => {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = (await healthRes.json()) as { ok: boolean; db: string };
    assert.equal(health.ok, true);
    assert.equal(health.db, 'memory');

    const statusBefore = (await (await fetch(`${baseUrl}/api/auth/status`)).json()) as {
      needsSetup: boolean;
    };
    assert.equal(statusBefore.needsSetup, true);

    const unauthEntries = await fetch(`${baseUrl}/api/entries`);
    assert.equal(unauthEntries.status, 401);

    // One-time initial admin setup
    const setupRes = await fetch(`${baseUrl}/api/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'AdminTest', password: '4444' }),
    });
    assert.equal(setupRes.status, 201);
    const setupData = (await setupRes.json()) as {
      token: string;
      user: { id: number; username: string; role: string };
    };
    assert.equal(setupData.user.username, 'admintest');
    assert.equal(setupData.user.role, 'admin');
    const adminToken = setupData.token;

    // Repeat setup must be forbidden
    const repeatSetup = await fetch(`${baseUrl}/api/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'hacker', password: '4444' }),
    });
    assert.equal(repeatSetup.status, 403);

    // Admin creates a standard user ('usuario')
    const createUserRes = await fetch(`${baseUrl}/api/users`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ username: 'pasante01', password: 'user1', role: 'usuario' }),
    });
    assert.equal(createUserRes.status, 201);

    // Standard user logs in
    const userLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'pasante01', password: 'user1' }),
    });
    assert.equal(userLoginRes.status, 200);
    const userToken = ((await userLoginRes.json()) as { token: string }).token;

    // Standard user cannot access or create users
    const userListAttempt = await fetch(`${baseUrl}/api/users`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(userListAttempt.status, 403);

    const userCreateAttempt = await fetch(`${baseUrl}/api/users`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({ username: 'rogue', password: '4444', role: 'admin' }),
    });
    assert.equal(userCreateAttempt.status, 403);

    // Admin creates an entry and checks CRUD + export + data isolation
    const createEntryRes = await fetch(`${baseUrl}/api/entries`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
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
    assert.equal(createEntryRes.status, 201);
    const createdPayload = (await createEntryRes.json()) as {
      entry: { id: number };
      stats: { totalHours: number };
    };
    assert.equal(createdPayload.stats.totalHours, 5.5);

    // Standard user sees 0 entries (strict isolation)
    const userEntries = (await (
      await fetch(`${baseUrl}/api/entries`, {
        headers: { Authorization: `Bearer ${userToken}` },
      })
    ).json()) as { entries: unknown[] };
    assert.equal(userEntries.entries.length, 0);

    // Settings + export for admin
    const settingsRes = await fetch(`${baseUrl}/api/settings`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ studentName: 'Carlos Ruiz', goalHours: 100 }),
    });
    assert.equal(settingsRes.status, 200);

    const mdRes = await fetch(`${baseUrl}/api/export/markdown`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ groupByWeek: true }),
    });
    assert.equal(mdRes.status, 200);
    const mdPayload = (await mdRes.json()) as { markdown: string; totalEntries: number };
    assert.equal(mdPayload.totalEntries, 1);
    assert.match(mdPayload.markdown, /Configuración de SQLite/);

    // Update entry and verify stats recalculate
    const updateEntryRes = await fetch(`${baseUrl}/api/entries/${createdPayload.entry.id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ hours: 7.25 }),
    });
    assert.equal(updateEntryRes.status, 200);
    const updatedPayload = (await updateEntryRes.json()) as {
      entry: { hours: number };
      stats: { totalHours: number };
    };
    assert.equal(updatedPayload.entry.hours, 7.25);
    assert.equal(updatedPayload.stats.totalHours, 7.25);

    // Delete entry
    const delRes = await fetch(`${baseUrl}/api/entries/${createdPayload.entry.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(delRes.status, 200);
  });
});
