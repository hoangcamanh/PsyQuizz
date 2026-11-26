import { NextResponse } from 'next/server';
import { getCloudConfig, isCloudDbConfigured } from '@/lib/cloudStore';

export const dynamic = 'force-dynamic';

/**
 * Public read-only configuration endpoint for pricing and VietQR receiver details.
 * Sensitive secrets (such as webhookSecret) are stripped.
 */
export async function GET() {
  const { bankConfig, pricingConfig } = await getCloudConfig();
  const { webhookSecret: _omit, ...publicBankConfig } = bankConfig;

  return NextResponse.json(
    {
      bankConfig: publicBankConfig,
      pricingConfig,
      cloudConfigured: isCloudDbConfigured()
    },
    {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate'
      }
    }
  );
}
