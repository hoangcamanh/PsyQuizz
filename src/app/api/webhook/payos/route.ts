import { NextRequest, NextResponse } from 'next/server';
import { getPayOS } from '@/lib/payos';
import {
  getPayOSOrderMapping,
  isDuplicateWebhook,
  markWebhookProcessed,
  recordBankTransaction,
  activateKeySubscription,
  recordTelemetryEvent
} from '@/lib/cloudStore';
import { BankTransaction } from '@/lib/adminData';

export const dynamic = 'force-dynamic';

/**
 * Health check / PayOS URL probe
 */
export async function GET() {
  return NextResponse.json({ ok: true, gateway: 'PayOS' });
}

/**
 * PayOS Webhook Receiver
 * Verifies HMAC-SHA256 signature via @payos/node and activates Plus automatically.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    // Allow PayOS webhook URL verification ping (empty or test payload without order mapping)
    const payos = getPayOS();
    if (!payos) {
      console.error('[PayOS Webhook] Missing PAYOS credentials on server');
      return NextResponse.json({ error: 0, message: 'ok' });
    }

    let webhookData;
    try {
      webhookData = await payos.webhooks.verify(body);
    } catch (verifyError) {
      console.error('[PayOS Webhook] Signature verification failed:', verifyError);
      return NextResponse.json({ error: -1, message: 'Invalid signature' }, { status: 400 });
    }

    // PayOS dashboard sends orderCode 123 when validating the webhook URL
    if (webhookData.orderCode === 123) {
      return NextResponse.json({ error: 0, message: 'ok' });
    }

    // Only process successful payments
    if (webhookData.code !== '00') {
      return NextResponse.json({ error: 0, message: 'ok' });
    }

    const orderCode = webhookData.orderCode;
    const paidAmount = webhookData.amount;
    const reference = webhookData.reference || `PAYOS-${orderCode}`;
    const dedupKey = `payos_${orderCode}`;

    if (await isDuplicateWebhook(dedupKey)) {
      return NextResponse.json({ error: 0, message: 'ok', duplicate: true });
    }

    const orderMapping = await getPayOSOrderMapping(orderCode);
    if (!orderMapping) {
      const unknownTxn: BankTransaction = {
        id: `TXN-${Date.now().toString().slice(-5)}`,
        gateway: 'PayOS',
        accountNumber: String(webhookData.accountNumber || ''),
        amount: paidAmount,
        description: String(webhookData.description || `PayOS #${orderCode}`),
        anonymousKey: 'UNKNOWN',
        plan: 'monthly',
        status: 'manual_review',
        timestamp: String(webhookData.transactionDateTime || new Date().toISOString().replace('T', ' ').substring(0, 19)),
        transactionRef: reference
      };
      await recordBankTransaction(unknownTxn);
      await markWebhookProcessed(dedupKey);
      return NextResponse.json({ error: 0, message: 'ok' });
    }

    const txn: BankTransaction = {
      id: `TXN-${Date.now().toString().slice(-5)}`,
      gateway: 'PayOS',
      accountNumber: String(webhookData.accountNumber || ''),
      amount: paidAmount,
      description: `PayOS #${orderCode} (${orderMapping.anonymousKey})`,
      anonymousKey: orderMapping.anonymousKey,
      plan: orderMapping.plan,
      status: 'matched',
      timestamp: String(webhookData.transactionDateTime || new Date().toISOString().replace('T', ' ').substring(0, 19)),
      transactionRef: reference
    };

    await recordBankTransaction(txn);
    await activateKeySubscription({
      anonymousKey: orderMapping.anonymousKey,
      plan: orderMapping.plan,
      amountPaid: paidAmount,
      paymentMethod: 'payos',
      transactionRef: reference
    });
    await recordTelemetryEvent('payment_success');
    await markWebhookProcessed(dedupKey);

    return NextResponse.json({ error: 0, message: 'ok' });
  } catch (error: unknown) {
    const errMsg = error instanceof Error ? error.message : 'Internal Server Error';
    console.error('[PayOS Webhook] Error:', errMsg);
    return NextResponse.json({ error: 0, message: 'ok' });
  }
}
