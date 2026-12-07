import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  normalizeRole,
  normalizeUsername,
  validatePassword,
  validateUsername,
  verifyPassword,
} from '../server/auth.ts';

test('normalizeUsername trims and lowercases input', () => {
  assert.equal(normalizeUsername('  Admin.Uno '), 'admin.uno');
  assert.equal(normalizeUsername(null), '');
});

test('validateUsername enforces length and allowed characters', () => {
  assert.equal(validateUsername('ab') !== null, true);
  assert.equal(validateUsername('user with space') !== null, true);
  assert.equal(validateUsername('pasante_01'), null);
  assert.equal(validateUsername('admin.1-ok'), null);
});

test('validatePassword enforces min and max length', () => {
  assert.equal(validatePassword('123') !== null, true);
  assert.equal(validatePassword('4444'), null);
  assert.equal(validatePassword('a'.repeat(129)) !== null, true);
});

test('normalizeRole only permits admin or usuario', () => {
  assert.equal(normalizeRole('admin'), 'admin');
  assert.equal(normalizeRole('usuario'), 'usuario');
  assert.equal(normalizeRole('superadmin'), null);
});

test('hashPassword and verifyPassword verify matching password with unique salts', () => {
  const h1 = hashPassword('secreto123');
  const h2 = hashPassword('secreto123');
  assert.notEqual(h1, h2);
  assert.equal(verifyPassword('secreto123', h1), true);
  assert.equal(verifyPassword('incorrecta', h1), false);
  assert.equal(verifyPassword('secreto123', 'malformed'), false);
});

test('session tokens are unique and hash deterministically', () => {
  const t1 = generateSessionToken();
  const t2 = generateSessionToken();
  assert.notEqual(t1, t2);
  assert.equal(hashSessionToken(t1).length, 64);
  assert.equal(hashSessionToken(t1), hashSessionToken(t1));
});
