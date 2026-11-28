import { NextRequest, NextResponse } from 'next/server';
import {
  getAccountsMap,
  getAiUsage,
  getCloudConfig,
  getFreeSessionsMap,
  getOutflows,
  getSubscribers,
  getSystemReadiness,
  getTelemetry,
  getTransactions
} from '@/lib/cloudStore';
import { extractBearerToken, verifyAdminToken } from '@/lib/serverAuth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const token = extractBearerToken(req);
  if (!verifyAdminToken(token)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const [transactions, subscribers, accountsMap, freeSessionsMap, telemetry, config, outflows] = await Promise.all([
    getTransactions(),
    getSubscribers(),
    getAccountsMap(),
    getFreeSessionsMap(),
    getTelemetry(),
    getCloudConfig(),
    getOutflows()
  ]);

  const subscriberKeys = new Set(subscribers.map((s) => s.anonymousKey.toUpperCase()));
  const boundKeyToUser = new Map<string, { username: string; createdAt: string }>();
  for (const acc of Object.values(accountsMap)) {
    const k = acc.key.toUpperCase();
    if (!subscriberKeys.has(k)) {
      boundKeyToUser.set(k, { username: acc.username, createdAt: acc.createdAt });
    }
  }

  const allFreeKeys = new Map<string, { key: string; username?: string; createdAt: string }>();
  for (const [k, info] of Array.from(boundKeyToUser.entries())) {
    allFreeKeys.set(k, { key: k, username: info.username, createdAt: info.createdAt });
  }
  for (const sess of Object.values(freeSessionsMap)) {
    const k = sess.key.toUpperCase();
    if (!subscriberKeys.has(k) && !allFreeKeys.has(k)) {
      allFreeKeys.set(k, { key: k, createdAt: sess.createdAt });
    }
  }

  const freeAccounts = await Promise.all(
    Array.from(allFreeKeys.values()).map(async (item) => ({
      id: `FREE-${item.key}`,
      anonymousKey: item.key,
      username: item.username,
      plan: 'free' as const,
      amountPaid: 0,
      registeredAt: (item.createdAt || '').split('T')[0] || '—',
      expiresAt: '—',
      status: 'free' as const,
      aiTurnsUsed: await getAiUsage(item.key),
      paymentMethod: 'free' as const
    }))
  );

  return NextResponse.json(
    {
      transactions,
      subscribers,
      freeAccounts,
      telemetry,
      bankConfig: config.bankConfig,
      pricingConfig: config.pricingConfig,
      outflows,
      readiness: getSystemReadiness()
    },
    {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate'
      }
    }
  );
}
