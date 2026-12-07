import crypto from 'node:crypto';
import type { UserRole } from '../src/types.ts';

const USERNAME_REGEX = /^[a-zA-Z0-9._-]{3,32}$/;

export function normalizeUsername(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().toLowerCase() : '';
}

export function validateUsername(username: string): string | null {
  if (!username) {
    return 'Ingresa un nombre de usuario.';
  }
  if (!USERNAME_REGEX.test(username)) {
    return 'El usuario debe tener entre 3 y 32 caracteres (letras, números, ".", "_" o "-").';
  }
  return null;
}

export function validatePassword(password: unknown): string | null {
  if (typeof password !== 'string' || password.length < 4) {
    return 'La contraseña debe tener al menos 4 caracteres.';
  }
  if (password.length > 128) {
    return 'La contraseña no puede superar los 128 caracteres.';
  }
  return null;
}

export function normalizeRole(raw: unknown): UserRole | null {
  if (raw === 'admin' || raw === 'usuario') return raw;
  return null;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (typeof password !== 'string' || typeof storedHash !== 'string') return false;
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

function constantTimeStringEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function getEnvAdminConfig(): { username: string; password: string } | null {
  const rawPass = typeof process.env.ADMIN_PASSWORD === 'string' ? process.env.ADMIN_PASSWORD.trim() : '';
  if (!rawPass || rawPass === 'MY_ADMIN_PASSWORD') {
    return null;
  }
  const rawUser = typeof process.env.ADMIN_USERNAME === 'string' ? process.env.ADMIN_USERNAME.trim().toLowerCase() : '';
  const username = rawUser && USERNAME_REGEX.test(rawUser) ? rawUser : 'admin';
  return { username, password: rawPass };
}

export function matchesEnvAdminCredentials(username: string, password: string): boolean {
  const cfg = getEnvAdminConfig();
  if (!cfg) return false;
  return constantTimeStringEqual(username, cfg.username) && constantTimeStringEqual(password, cfg.password);
}
