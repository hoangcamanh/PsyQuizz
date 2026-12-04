import { NextRequest, NextResponse } from 'next/server';
import { recordTelemetryEvent } from '@/lib/cloudStore';

export const dynamic = 'force-dynamic';

const ALLOWED_EVENTS = new Set([
  'pageview',
  'start_test',
  'test_complete',
  'ai_question',
  'affiliate_click',
  'click_upgrade',
  'payment_success',
  'mind_card_download'
]);

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { eventType, payload } = body;

    if (typeof eventType !== 'string' || !ALLOWED_EVENTS.has(eventType)) {
      return NextResponse.json({ ok: false, error: 'Unsupported eventType' }, { status: 400 });
    }

    await recordTelemetryEvent(
      eventType as
        | 'pageview'
        | 'start_test'
        | 'test_complete'
        | 'ai_question'
        | 'affiliate_click'
        | 'click_upgrade'
        | 'payment_success'
        | 'mind_card_download',
      payload
    );
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
