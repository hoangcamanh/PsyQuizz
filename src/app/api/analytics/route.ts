import { NextRequest, NextResponse } from 'next/server';
import { recordTelemetryEvent } from '@/lib/cloudStore';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { eventType, payload } = body;

    if (
      eventType !== 'pageview' &&
      eventType !== 'test_complete' &&
      eventType !== 'ai_question' &&
      eventType !== 'affiliate_click'
    ) {
      return NextResponse.json({ ok: false, error: 'Unsupported eventType' }, { status: 400 });
    }

    await recordTelemetryEvent(eventType, payload);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
