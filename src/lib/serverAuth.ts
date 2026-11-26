import crypto from 'crypto';
import { NextRequest } from 'next/server';

function getSigningSecret(): string {
  return (
    process.env.ADMIN_SESSION_SECRET ||
    process.env.SEPAY_WEBHOOK_API_KEY ||
    process.env.ADMIN_PIN ||
    'psyquizz_default_local_hmac_secret_2026'
  );
}

/**
 * Constant-time string comparison to mitigate timing attacks on secrets.
 */
function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Verifies SePay webhook Authorization header ("Apikey <KEY>" or "Bearer <KEY>").
 */
export function verifySePayWebhookAuth(req: NextRequest): {
  ok: boolean;
  status: number;
  error?: string;
} {
  const expectedKey = (process.env.SEPAY_WEBHOOK_API_KEY || '').trim();

  if (!expectedKey) {
    if (process.env.NODE_ENV === 'production') {
      return {
        ok: false,
        status: 503,
        error: 'SEPAY_WEBHOOK_API_KEY is not configured on the server.'
      };
    }
    return { ok: true, status: 200 };
  }

  const authHeader = (req.headers.get('authorization') || '').trim();
  if (!authHeader) {
    return { ok: false, status: 401, error: 'Missing Authorization header' };
  }

  // SePay sends "Authorization: Apikey YOUR_API_KEY" (case-insensitive scheme check)
  const parts = authHeader.split(/\s+/);
  const scheme = (parts[0] || '').toLowerCase();
  const providedKey = parts.slice(1).join(' ').trim();

  if ((scheme !== 'apikey' && scheme !== 'bearer') || !providedKey) {
    return { ok: false, status: 401, error: 'Invalid Authorization format' };
  }

  if (!safeEqual(providedKey, expectedKey)) {
    return { ok: false, status: 401, error: 'Unauthorized webhook credentials' };
  }

  return { ok: true, status: 200 };
}

/**
 * Verifies Master Admin PIN on the server.
 */
export function verifyAdminPinServer(pin: string): boolean {
  const trimmed = (pin || '').trim();
  if (!trimmed) return false;

  const customPin = (process.env.ADMIN_PIN || '').trim();
  if (customPin) {
    return safeEqual(trimmed, customPin);
  }

  // Fallback pins when ADMIN_PIN is not explicitly configured yet
  return (
    safeEqual(trimmed, 'psyadmin2026') ||
    safeEqual(trimmed, 'admin123') ||
    safeEqual(trimmed, 'psyquizz')
  );
}

/**
 * Issues a signed stateless admin token valid across serverless instances.
 */
export function signAdminToken(): string {
  const payload = Buffer.from(
    JSON.stringify({
      role: 'master_admin',
      iat: Date.now(),
      exp: Date.now() + 24 * 60 * 60 * 1000 // 24 hours
    })
  ).toString('base64url');

  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payload)
    .digest('base64url');

  return `${payload}.${sig}`;
}

/**
 * Verifies Bearer admin token from Authorization header.
 */
export function verifyAdminToken(token: string | null | undefined): boolean {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;

  const [payload, providedSig] = parts;
  if (!payload || !providedSig) return false;

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payload)
    .digest('base64url');

  if (!safeEqual(providedSig, expectedSig)) return false;

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (decoded.role !== 'master_admin' || typeof decoded.exp !== 'number') {
      return false;
    }
    return Date.now() < decoded.exp;
  } catch {
    return false;
  }
}

export function extractBearerToken(req: NextRequest): string | null {
  const auth = req.headers.get('authorization') || '';
  if (!auth.toLowerCase().startsWith('bearer ')) return null;
  return auth.slice(7).trim() || null;
}

/**
 * Password hashing using Node crypto.scryptSync + random salt.
 */
export function hashAccountPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyAccountPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, hexHash] = parts;
  if (!salt || !hexHash) return false;
  const derived = crypto.scryptSync(password, salt, 32).toString('hex');
  return safeEqual(derived, hexHash);
}
