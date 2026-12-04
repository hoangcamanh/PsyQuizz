import { NextRequest } from 'next/server';

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

const globalForRateLimit = globalThis as unknown as {
  __psyquizzRateLimit?: Map<string, RateLimitBucket>;
};

if (!globalForRateLimit.__psyquizzRateLimit) {
  globalForRateLimit.__psyquizzRateLimit = new Map<string, RateLimitBucket>();
}

function getRedisCredentials(): { url: string; token: string } | null {
  const url = (
    process.env.KV_REST_API_URL ||
    process.env.UPSTASH_REDIS_REST_URL ||
    ''
  ).trim();
  const token = (
    process.env.KV_REST_API_TOKEN ||
    process.env.UPSTASH_REDIS_REST_TOKEN ||
    ''
  ).trim();
  if (!url || !token) return null;
  return { url: url.replace(/\/$/, ''), token };
}

export function getClientIp(req: NextRequest): string {
  const fwd = req.headers.get('x-forwarded-for') || '';
  const first = fwd.split(',')[0]?.trim();
  return first || req.headers.get('x-real-ip') || 'unknown';
}

/**
 * Lightweight fixed/sliding-window rate limiter backed by Upstash Redis REST
 * with an automatic in-memory fallback for local development.
 */
export async function checkRateLimit(params: {
  key: string;
  limit: number;
  windowSeconds: number;
}): Promise<{ allowed: boolean; remaining: number; retryAfterSeconds: number }> {
  const { key, limit, windowSeconds } = params;
  const creds = getRedisCredentials();

  if (creds) {
    try {
      const redisKey = `psyquizz:rl:${key}`;
      const incrRes = await fetch(creds.url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${creds.token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(['INCR', redisKey]),
        cache: 'no-store'
      });

      if (incrRes.ok) {
        const incrData = await incrRes.json();
        const count = Number(incrData?.result || 1);
        if (count === 1) {
          await fetch(creds.url, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${creds.token}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify(['EXPIRE', redisKey, windowSeconds]),
            cache: 'no-store'
          });
        }
        return {
          allowed: count <= limit,
          remaining: Math.max(0, limit - count),
          retryAfterSeconds: count <= limit ? 0 : windowSeconds
        };
      }
    } catch {
      // Fall back to local memory store
    }
  }

  const now = Date.now();
  const store = globalForRateLimit.__psyquizzRateLimit!;
  const existing = store.get(key);

  if (!existing || now >= existing.resetAt) {
    store.set(key, { count: 1, resetAt: now + windowSeconds * 1000 });
    return { allowed: true, remaining: limit - 1, retryAfterSeconds: 0 };
  }

  existing.count += 1;
  store.set(key, existing);

  const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
  return {
    allowed: existing.count <= limit,
    remaining: Math.max(0, limit - existing.count),
    retryAfterSeconds: existing.count <= limit ? 0 : retryAfterSeconds
  };
}
