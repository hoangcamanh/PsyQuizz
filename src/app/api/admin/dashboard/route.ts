import { NextRequest, NextResponse } from 'next/server';
import {
  getAccountsMap,
  getAiUsage,
  getCloudConfig,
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

  const [transactions, subscribers, accountsMap, telemetry, config, outflows] = await Promise.all([
    getTransactions(),
    getSubscribers(),
    getAccountsMap(),
    getTelemetry(),
    getCloudConfig(),
    getOutflows()
  ]);

  const subscriberKeys = new Set(subscribers.map((s) => s.anonymousKey.toUpperCase()));
  const unboundAccounts = Object.values(accountsMap).filter(
    (acc) => !subscriberKeys.has(acc.key.toUpperCase())
  );
  const freeAccounts = await Promise.all(
    unboundAccounts.map(async (acc) => ({
      id: `FREE-${acc.key}`,
      anonymousKey: acc.key.toUpperCase(),
      username: acc.username,
      plan: 'free' as const,
      amountPaid: 0,
      registeredAt: (acc.createdAt || '').split('T')[0] || '—',
      expiresAt: '—',
      status: 'free' as const,
      aiTurnsUsed: await getAiUsage(acc.key),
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
