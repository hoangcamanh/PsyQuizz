import { NextRequest, NextResponse } from 'next/server';
import {
  getEntitlement,
  isEntitlementActive,
  getAiUsage,
  isCloudDbConfigured,
  registerAnonymousSession
} from '@/lib/cloudStore';

export const dynamic = 'force-dynamic';

/**
 * Authoritative polling endpoint for verifying Plus entitlement & free AI quota.
 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const key = searchParams.get('key');

  if (!key) {
    return NextResponse.json({ error: 'Missing key parameter' }, { status: 400 });
  }

  const normalized = key.toUpperCase().trim();
  const [entitlement, aiQuestionsUsed] = await Promise.all([
    getEntitlement(normalized),
    getAiUsage(normalized),
    registerAnonymousSession(normalized)
  ]);

  const paid = isEntitlementActive(entitlement);

  return NextResponse.json(
    {
      paid,
      plan: paid ? entitlement?.plan : null,
      expiresAt: paid ? entitlement?.expiresAt : null,
      status: entitlement?.status || null,
      aiQuestionsUsed,
      cloudConfigured: isCloudDbConfigured()
    },
    {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate'
      }
    }
  );
}

/**
 * Legacy SePay webhook endpoint.
 * Payment processing has moved to /api/webhook/payos (PayOS gateway).
 */
export async function POST() {
  return NextResponse.json({
    success: true,
    message: 'Legacy endpoint - payments now handled via /api/webhook/payos'
  });
}
