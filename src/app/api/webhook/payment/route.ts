import { NextRequest, NextResponse } from 'next/server';
import {
  extractAnonymousKeyFromMemo,
  getCloudConfig,
  getEntitlement,
  isEntitlementActive,
  getAiUsage,
  isCloudDbConfigured,
  isDuplicateSepayWebhook,
  markSepayWebhookProcessed,
  recordBankTransaction,
  activateKeySubscription
} from '@/lib/cloudStore';
import { verifySePayWebhookAuth } from '@/lib/serverAuth';
import { BankTransaction } from '@/lib/adminData';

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
    getAiUsage(normalized)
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
 * Automated bank transfer reconciliation Webhook (SePay / VietQR).
 * Responds HTTP 200 {"success": true} as required by SePay.
 */
export async function POST(req: NextRequest) {
  try {
    // 1. Verify SePay API Key Authorization
    const authCheck = verifySePayWebhookAuth(req);
    if (!authCheck.ok) {
      return NextResponse.json(
        { success: false, error: authCheck.error },
        { status: authCheck.status }
      );
    }

    const body = await req.json();

    // 2. Ignore outgoing transfers (SePay sends transferType: "in" | "out")
    if (body.transferType && String(body.transferType).toLowerCase() !== 'in') {
      return NextResponse.json({
        success: true,
        ignored: true,
        message: 'Ignored non-incoming bank transaction'
      });
    }

    const rawAmount = Number(body.transferAmount ?? body.amount ?? 0);
    const combinedMemo = [body.code, body.content, body.description]
      .filter((v) => typeof v === 'string' && v.trim().length > 0)
      .join(' | ')
      .trim();

    if (!Number.isFinite(rawAmount) || rawAmount <= 0 || !combinedMemo) {
      return NextResponse.json(
        { success: false, error: 'Missing required payment fields (transferAmount/amount, content/description)' },
        { status: 400 }
      );
    }

    // 3. Idempotency / Deduplication for SePay retries
    const sepayId = body.id !== undefined && body.id !== null ? String(body.id) : '';
    const referenceCode = String(
      body.referenceCode ||
        body.transactionId ||
        (sepayId ? `SEPAY-${sepayId}` : `REF${Date.now()}`)
    );
    const dedupKey = sepayId ? `sepay_${sepayId}` : body.referenceCode ? `ref_${referenceCode}` : '';

    if (dedupKey && (await isDuplicateSepayWebhook(dedupKey))) {
      return NextResponse.json({
        success: true,
        duplicate: true,
        message: 'Transaction already processed'
      });
    }

    // 4. Load live pricing & bank config from Cloud DB
    const { bankConfig, pricingConfig } = await getCloudConfig();

    // 5. Extract Anonymous Key ("PsyQuizz XXXX-YYYY" or legacy "PQ XXXX-YYYY")
    const matchedKey = extractAnonymousKeyFromMemo(combinedMemo);

    // 6. Determine purchased plan & verify minimum transfer amount
    let plan: 'monthly' | 'yearly' | 'lifetime' = 'monthly';
    if (rawAmount >= pricingConfig.lifetime.price) {
      plan = 'lifetime';
    } else if (rawAmount >= pricingConfig.yearly.price) {
      plan = 'yearly';
    } else if (rawAmount >= pricingConfig.monthly.price) {
      plan = 'monthly';
    }

    const hasSufficientAmount = rawAmount >= pricingConfig.monthly.price;
    const isMatched = Boolean(matchedKey && hasSufficientAmount);

    const displayMemo = String(body.content || body.description || combinedMemo);
    const transactionRecord: BankTransaction = {
      id: `TXN-${Date.now().toString().slice(-5)}`,
      gateway: String(body.gateway || bankConfig.bankCode || 'VPBank'),
      accountNumber: String(body.accountNumber || bankConfig.accountNumber || '39112082003'),
      amount: rawAmount,
      description: displayMemo,
      anonymousKey: matchedKey || 'UNKNOWN',
      plan,
      status: isMatched ? 'matched' : 'manual_review',
      timestamp: String(body.transactionDate || new Date().toISOString().replace('T', ' ').substring(0, 19)),
      transactionRef: referenceCode
    };

    // 7. Persist transaction & Plus entitlement to Cloud DB
    await recordBankTransaction(transactionRecord);

    if (isMatched && matchedKey) {
      await activateKeySubscription({
        anonymousKey: matchedKey,
        plan,
        amountPaid: rawAmount,
        paymentMethod: 'vietqr',
        transactionRef: referenceCode
      });
    }

    if (dedupKey) {
      await markSepayWebhookProcessed(dedupKey);
    }

    return NextResponse.json({
      success: true,
      matched: isMatched,
      message: isMatched
        ? `Tự động kích hoạt thành công gói ${plan} cho khóa ${matchedKey}`
        : !matchedKey
        ? 'Giao dịch đã lưu vào Admin nhưng cần đối soát tay do thiếu hoặc sai cú pháp PsyQuizz [Mã]'
        : 'Giao dịch đã lưu vào Admin nhưng cần đối soát tay do số tiền chưa đạt mức gói tối thiểu',
      transaction: transactionRecord
    });
  } catch (error: unknown) {
    const errMsg = error instanceof Error ? error.message : 'Internal Server Error';
    return NextResponse.json(
      { success: false, error: errMsg },
      { status: 500 }
    );
  }
}
