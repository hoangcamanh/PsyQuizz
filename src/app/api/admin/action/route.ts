import { NextRequest, NextResponse } from 'next/server';
import {
  activateKeySubscription,
  approveManualTransaction,
  getCloudConfig,
  getSubscribers,
  getTransactions,
  normalizeAnonymousKey,
  recordBankTransaction,
  resetAllCloudData,
  saveCloudConfig,
  saveOutflows,
  toggleSubscriberActiveStatus
} from '@/lib/cloudStore';
import { extractBearerToken, verifyAdminToken } from '@/lib/serverAuth';
import { BankTransaction } from '@/lib/adminData';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const token = extractBearerToken(req);
  if (!verifyAdminToken(token)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { action } = body;

    switch (action) {
      case 'approve_manual': {
        const txnId = String(body.txnId || '');
        const assignedKey = normalizeAnonymousKey(String(body.assignedKey || ''));
        if (!txnId || !assignedKey) {
          return NextResponse.json({ error: 'Missing txnId or assignedKey' }, { status: 400 });
        }
        const res = await approveManualTransaction(txnId, assignedKey);
        return NextResponse.json({ ok: true, ...res });
      }

      case 'grant_manual': {
        const anonymousKey = normalizeAnonymousKey(String(body.anonymousKey || ''));
        const plan = (body.plan || 'monthly') as 'monthly' | 'yearly' | 'lifetime';
        if (!anonymousKey) {
          return NextResponse.json({ error: 'Missing anonymousKey' }, { status: 400 });
        }
        await activateKeySubscription({
          anonymousKey,
          plan,
          amountPaid: 0,
          paymentMethod: 'manual_admin'
        });
        return NextResponse.json({ ok: true, subscribers: await getSubscribers() });
      }

      case 'toggle_subscriber': {
        const subId = String(body.subId || '');
        const subscribers = await toggleSubscriberActiveStatus(subId);
        return NextResponse.json({ ok: true, subscribers });
      }

      case 'simulate_payment': {
        const key = normalizeAnonymousKey(String(body.anonymousKey || ''));
        const amount = Number(body.amount || 99000);
        const gateway = String(body.gateway || 'VPBank');
        if (!key || !Number.isFinite(amount) || amount <= 0) {
          return NextResponse.json({ error: 'Invalid simulation parameters' }, { status: 400 });
        }

        const { bankConfig, pricingConfig } = await getCloudConfig();
        let plan: 'monthly' | 'yearly' | 'lifetime' = 'monthly';
        if (amount >= pricingConfig.lifetime.price) plan = 'lifetime';
        else if (amount >= pricingConfig.yearly.price) plan = 'yearly';

        const codePart = key.replace(/^PQ-/, '');
        const ref = `FT${Math.floor(1000000000 + Math.random() * 9000000000)}`;
        const newTxn: BankTransaction = {
          id: `TXN-${Date.now().toString().slice(-5)}`,
          gateway,
          accountNumber: bankConfig.accountNumber,
          amount,
          description: `PsyQuizz ${codePart} NANG CAP PREMIUM`,
          anonymousKey: key,
          plan,
          status: 'matched',
          timestamp: new Date().toISOString().replace('T', ' ').substring(0, 19),
          transactionRef: ref
        };

        const transactions = await recordBankTransaction(newTxn);
        await activateKeySubscription({
          anonymousKey: key,
          plan,
          amountPaid: amount,
          paymentMethod: 'vietqr',
          transactionRef: ref
        });

        return NextResponse.json({
          ok: true,
          transactions,
          subscribers: await getSubscribers()
        });
      }

      case 'save_config': {
        const current = await getCloudConfig();
        const bankConfig = { ...current.bankConfig, ...(body.bankConfig || {}) };
        const monthlyPrice = Number(bankConfig.monthlyPrice) || current.pricingConfig.monthly.price;
        const yearlyPrice = Number(bankConfig.yearlyPrice) || current.pricingConfig.yearly.price;
        const lifetimePrice = Number(bankConfig.lifetimePrice) || current.pricingConfig.lifetime.price;
        const origYearly = monthlyPrice * 12;
        const discount = Math.max(0, Math.round(((origYearly - yearlyPrice) / origYearly) * 100));

        const nextPricing = {
          monthly: {
            ...current.pricingConfig.monthly,
            price: monthlyPrice,
            originalPrice: monthlyPrice
          },
          yearly: {
            ...current.pricingConfig.yearly,
            price: yearlyPrice,
            originalPrice: origYearly,
            discountPercent: discount
          },
          lifetime: {
            ...current.pricingConfig.lifetime,
            price: lifetimePrice
          }
        };

        await saveCloudConfig({ bankConfig, pricingConfig: nextPricing });
        return NextResponse.json({ ok: true, bankConfig, pricingConfig: nextPricing });
      }

      case 'save_outflows': {
        await saveOutflows({
          aiTokensCost: Math.max(0, Number(body.aiTokensCost || 0)),
          hostingCost: Math.max(0, Number(body.hostingCost || 0))
        });
        return NextResponse.json({ ok: true });
      }

      case 'reset_all': {
        await resetAllCloudData();
        return NextResponse.json({ ok: true, transactions: [], subscribers: [] });
      }

      default:
        return NextResponse.json({ error: 'Unknown admin action' }, { status: 400 });
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Internal Server Error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
