import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

const SESSION_COOKIE_NAME = 'ambar_session';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export function getConfiguredAccessToken(): string {
  const raw = process.env.AMBAR_ACCESS_TOKEN ?? process.env.AMBAR_ACCESS_KEY ?? '';
  return raw.trim();
}

export function isAuthEnabled(): boolean {
  return getConfiguredAccessToken().length > 0;
}

function sha256(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

export function verifyAccessToken(candidate: string): boolean {
  const expected = getConfiguredAccessToken();
  if (!expected) return true;
  if (!candidate) return false;
  return crypto.timingSafeEqual(sha256(candidate), sha256(expected));
}

function signPayload(payloadB64: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(payloadB64, 'utf8').digest('base64url');
}

export function createSessionCookieValue(nowMs = Date.now()): string {
  const secret = getConfiguredAccessToken();
  const payload = Buffer.from(JSON.stringify({ exp: nowMs + SESSION_TTL_MS }), 'utf8').toString('base64url');
  const sig = signPayload(payload, secret);
  return `${payload}.${sig}`;
}

export function verifySessionCookieValue(cookieValue: string, nowMs = Date.now()): boolean {
  const secret = getConfiguredAccessToken();
  if (!secret || !cookieValue) return false;

  const dotIdx = cookieValue.indexOf('.');
  if (dotIdx <= 0) return false;

  const payloadB64 = cookieValue.slice(0, dotIdx);
  const sig = cookieValue.slice(dotIdx + 1);
  if (!payloadB64 || !sig) return false;

  const expectedSig = signPayload(payloadB64, secret);
  if (!crypto.timingSafeEqual(sha256(sig), sha256(expectedSig))) {
    return false;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as { exp?: number };
    return typeof parsed.exp === 'number' && parsed.exp > nowMs;
  } catch {
    return false;
  }
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

export function isRequestAuthenticated(req: Request): boolean {
  if (!isAuthEnabled()) return true;

  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (verifyAccessToken(bearer)) return true;
  }

  const customHeader = req.headers['x-ambar-token'];
  if (typeof customHeader === 'string' && verifyAccessToken(customHeader.trim())) {
    return true;
  }

  const cookies = parseCookies(req.headers.cookie);
  const sessionCookie = cookies[SESSION_COOKIE_NAME];
  if (sessionCookie && verifySessionCookieValue(sessionCookie)) {
    return true;
  }

  return false;
}

export function setSessionCookie(req: Request, res: Response): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.cookie(SESSION_COOKIE_NAME, createSessionCookieValue(), {
    httpOnly: true,
    sameSite: 'lax',
    secure: Boolean(isHttps),
    path: '/',
    maxAge: SESSION_TTL_MS,
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
}

export function requireApiAuth(req: Request, res: Response, next: NextFunction): void {
  if (!isAuthEnabled()) {
    next();
    return;
  }

  if (req.path === '/health' || req.path.startsWith('/auth/')) {
    next();
    return;
  }

  if (isRequestAuthenticated(req)) {
    next();
    return;
  }

  res.status(401).json({
    error: 'Acceso protegido. Ingresa tu clave de acceso para continuar.',
    authRequired: true,
  });
}

