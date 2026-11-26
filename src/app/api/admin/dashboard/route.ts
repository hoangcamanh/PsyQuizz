import { NextRequest, NextResponse } from 'next/server';
import {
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

  const [transactions, subscribers, telemetry, config, outflows] = await Promise.all([
    getTransactions(),
    getSubscribers(),
    getTelemetry(),
    getCloudConfig(),
    getOutflows()
  ]);

  return NextResponse.json(
    {
      transactions,
      subscribers,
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
