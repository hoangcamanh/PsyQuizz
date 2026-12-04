import { NextRequest, NextResponse } from 'next/server';
import { getPayOS } from '@/lib/payos';
import { getCloudConfig, savePayOSOrderMapping, normalizeAnonymousKey } from '@/lib/cloudStore';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rl = await checkRateLimit({ key: `payment:${ip}`, limit: 10, windowSeconds: 60 });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.' },
        { status: 429 }
      );
    }

    const payos = getPayOS();
    if (!payos) {
      return NextResponse.json(
        {
          error:
            'PayOS chưa được cấu hình trên máy chủ (thiếu PAYOS_CLIENT_ID / PAYOS_API_KEY / PAYOS_CHECKSUM_KEY).'
        },
        { status: 503 }
      );
    }

    const body = await req.json();
    const plan = body?.plan === 'yearly' ? 'yearly' : 'monthly';
    const anonymousKey = normalizeAnonymousKey(String(body?.anonymousKey || ''));

    if (!anonymousKey || anonymousKey === 'PQ-LOADING') {
      return NextResponse.json({ error: 'Thiếu mã phiên ẩn danh (anonymousKey).' }, { status: 400 });
    }

    const { pricingConfig } = await getCloudConfig();
    const amount = plan === 'yearly' ? pricingConfig.yearly.price : pricingConfig.monthly.price;

    // 13-digit positive safe integer orderCode
    const orderCode = Number(`${Math.floor(Date.now() / 1000)}${Math.floor(100 + Math.random() * 900)}`);
    const keySuffix = anonymousKey.replace(/^PQ-/, '').replace(/[^A-Z0-9]/g, '');
    const description = `PsyQuizz ${keySuffix}`.slice(0, 25);

    const origin =
      req.headers.get('origin') ||
      process.env.NEXT_PUBLIC_APP_URL ||
      'https://psyquizz-six.vercel.app';

    const paymentLink = await payos.paymentRequests.create({
      orderCode,
      amount,
      description,
      returnUrl: `${origin}/?payment=success&orderCode=${orderCode}`,
      cancelUrl: `${origin}/?payment=cancel`,
      items: [
        {
          name: plan === 'yearly' ? 'PsyQuizz Plus 1 Nam' : 'PsyQuizz Plus Thang',
          quantity: 1,
          price: amount
        }
      ]
    });

    await savePayOSOrderMapping({
      orderCode,
      anonymousKey,
      plan,
      amount,
      createdAt: new Date().toISOString()
    });

    const qrImageUrl =
      paymentLink.bin && paymentLink.accountNumber
        ? `https://img.vietqr.io/image/${paymentLink.bin}-${paymentLink.accountNumber}-compact2.png?amount=${paymentLink.amount}&addInfo=${encodeURIComponent(
            paymentLink.description
          )}&accountName=${encodeURIComponent(paymentLink.accountName)}`
        : null;

    return NextResponse.json({
      checkoutUrl: paymentLink.checkoutUrl,
      qrCode: paymentLink.qrCode,
      qrImageUrl,
      orderCode: paymentLink.orderCode,
      amount: paymentLink.amount,
      accountNumber: paymentLink.accountNumber,
      accountName: paymentLink.accountName,
      description: paymentLink.description
    });
  } catch (error: unknown) {
    const errMsg = error instanceof Error ? error.message : 'Internal Server Error';
    console.error('[PayOS] Create payment error:', errMsg);
    return NextResponse.json({ error: errMsg }, { status: 500 });
  }
}
