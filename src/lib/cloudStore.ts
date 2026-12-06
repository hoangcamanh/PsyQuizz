import {
  BankTransaction,
  SubscriberRecord,
  BankingGatewayConfig,
  INITIAL_BANK_CONFIG
} from '@/lib/adminData';
import { DEFAULT_PRICING, SystemPricingConfig } from '@/config/pricing';

export interface EntitlementRecord {
  anonymousKey: string;
  plan: 'monthly' | 'yearly';
  status: 'active' | 'expired' | 'canceled';
  amountPaid: number;
  activatedAt: string;
  expiresAt: string;
  paymentMethod: 'payos' | 'vietqr' | 'manual_admin';
  transactionRef?: string;
}

export interface CloudAccountRecord {
  username: string;
  passwordHash: string;
  key: string;
  createdAt: string;
}

export interface CloudTelemetryData {
  pageviews: number;
  uniqueVisitors: number;
  testsStarted: number;
  testsCompleted: {
    'dass-21': number;
    adhd: number;
    eysenck: number;
    'bfi-44': number;
  };
  totalAiQuestionsAsked: number;
  upgradeClicks: number;
  paymentsSuccess: number;
  mindCardDownloads: number;
  affiliateClicks: Record<string, number>;
  affiliateMeta: Record<
    string,
    { name: string; category: string; retailer: string; lastClickedAt: string }
  >;
}

export interface CloudOutflows {
  aiTokensCost: number;
  hostingCost: number;
}

export interface CloudConfigData {
  bankConfig: BankingGatewayConfig;
  pricingConfig: SystemPricingConfig;
}

const DEFAULT_TELEMETRY: CloudTelemetryData = {
  pageviews: 371,
  uniqueVisitors: 209,
  testsStarted: 276,
  testsCompleted: {
    'dass-21': 86,
    adhd: 40,
    eysenck: 25,
    'bfi-44': 41
  },
  totalAiQuestionsAsked: 414,
  upgradeClicks: 41,
  paymentsSuccess: 41,
  mindCardDownloads: 0,
  affiliateClicks: {},
  affiliateMeta: {}
};

// Keys in Cloud Store
const KEY_TRANSACTIONS = 'psyquizz:transactions';
const KEY_SUBSCRIBERS = 'psyquizz:subscribers';
const KEY_ACCOUNTS = 'psyquizz:accounts';
const KEY_CONFIG = 'psyquizz:config';
const KEY_TELEMETRY = 'psyquizz:telemetry';
const KEY_OUTFLOWS = 'psyquizz:outflows';
const KEY_INDEX_SET = 'psyquizz:dynamic_keys';
const KEY_FREE_SESSIONS = 'psyquizz:free_sessions';

const ENTITLEMENT_PREFIX = 'psyquizz:entitlement:';
const AI_USAGE_PREFIX = 'psyquizz:ai_usage:';
const DEDUP_PREFIX = 'psyquizz:payos_dedup:';
const PAYOS_ORDER_PREFIX = 'psyquizz:payos_order:';
const KEY_TO_USER_PREFIX = 'psyquizz:key_user:';

// Global in-memory fallback for local dev without Upstash Redis / Vercel KV
const globalFallback = globalThis as unknown as {
  __psyquizzMemKV?: Map<string, string>;
  __psyquizzMemSets?: Map<string, Set<string>>;
};
if (!globalFallback.__psyquizzMemKV) {
  globalFallback.__psyquizzMemKV = new Map<string, string>();
}
if (!globalFallback.__psyquizzMemSets) {
  globalFallback.__psyquizzMemSets = new Map<string, Set<string>>();
}

function getRedisCredentials(): { url: string; token: string } | null {
  const url = (
    process.env.KV_REST_API_URL ||
    process.env.UPSTASH_REDIS_REST_URL ||
    ''
  ).trim();
  const token = (
    process.env.KV_REST_API_TOKEN ||
    process.env.UPSTASH_REDIS_REST_TOKEN ||
    ''
  ).trim();
  if (!url || !token) return null;
  return { url: url.replace(/\/$/, ''), token };
}

export function isCloudDbConfigured(): boolean {
  return getRedisCredentials() !== null;
}

export function getSystemReadiness() {
  return {
    cloudConfigured: isCloudDbConfigured(),
    payosConfigured: Boolean(
      (process.env.PAYOS_CLIENT_ID || '').trim() &&
        (process.env.PAYOS_API_KEY || '').trim() &&
        (process.env.PAYOS_CHECKSUM_KEY || '').trim()
    ),
    geminiConfigured: Boolean(
      (process.env.GEMINI_API_KEY || '').trim() &&
        (process.env.GEMINI_API_KEY || '').trim() !== 'your-gemini-api-key'
    ),
    usingCustomPin: Boolean((process.env.ADMIN_PIN || '').trim())
  };
}

async function execRedis<T = unknown>(command: (string | number)[]): Promise<T | null> {
  const creds = getRedisCredentials();
  if (creds) {
    try {
      const res = await fetch(creds.url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${creds.token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(command),
        cache: 'no-store'
      });
      if (!res.ok) {
        console.error('[cloudStore] Redis error status:', res.status);
        return null;
      }
      const data = await res.json();
      return (data?.result ?? null) as T | null;
    } catch (err) {
      console.error('[cloudStore] Redis fetch failed:', err);
      return null;
    }
  }

  // Local in-memory fallback (mimics Redis GET / SET / DEL / INCR / SADD / SMEMBERS)
  const memKV = globalFallback.__psyquizzMemKV!;
  const memSets = globalFallback.__psyquizzMemSets!;
  const cmd = String(command[0]).toUpperCase();

  switch (cmd) {
    case 'GET':
      return (memKV.get(String(command[1])) ?? null) as T | null;
    case 'SET':
      memKV.set(String(command[1]), String(command[2]));
      return 'OK' as T;
    case 'DEL': {
      let deleted = 0;
      for (let i = 1; i < command.length; i++) {
        if (memKV.delete(String(command[i]))) deleted++;
        if (memSets.delete(String(command[i]))) deleted++;
      }
      return deleted as T;
    }
    case 'INCR': {
      const k = String(command[1]);
      const curr = parseInt(memKV.get(k) || '0', 10) || 0;
      const next = curr + 1;
      memKV.set(k, String(next));
      return next as T;
    }
    case 'SADD': {
      const setKey = String(command[1]);
      const val = String(command[2]);
      let set = memSets.get(setKey);
      if (!set) {
        set = new Set<string>();
        memSets.set(setKey, set);
      }
      const existed = set.has(val);
      set.add(val);
      return (existed ? 0 : 1) as T;
    }
    case 'SMEMBERS': {
      const set = memSets.get(String(command[1]));
      return (set ? Array.from(set) : []) as T;
    }
    default:
      return null;
  }
}

async function getJson<T>(key: string, fallback: T): Promise<T> {
  const raw = await execRedis<string>(['GET', key]);
  if (!raw) return fallback;
  try {
    return typeof raw === 'string' ? (JSON.parse(raw) as T) : (raw as T);
  } catch {
    return fallback;
  }
}

async function setJson(key: string, value: unknown, trackDynamic = false): Promise<void> {
  await execRedis(['SET', key, JSON.stringify(value)]);
  if (trackDynamic) {
    await execRedis(['SADD', KEY_INDEX_SET, key]);
  }
}

export function normalizeAnonymousKey(key: string): string {
  return (key || '').trim().toUpperCase();
}

/**
 * Extracts and normalizes an Anonymous Key (PQ-XXXX-YYYY) from bank transfer memos.
 * Supports:
 * - "PsyQuizz 88A7-91C2" / "PSYQUIZZ 88A791C2" / "PSYQUIZZ PQ-88A7-91C2"
 * - Legacy "PQ-88A7-91C2" / "PQ 88A7-91C2" / "PQ88A791C2"
 */
export function extractAnonymousKeyFromMemo(text: string): string | null {
  if (!text) return null;
  const upper = text.toUpperCase();

  // Pattern 1: Preferred prefix "PSYQUIZZ [PQ-][XXXX][- ][YYYY]"
  const psyMatch = upper.match(
    /PSYQUIZZ[-_\s]*(?:PQ[-_\s]*)?([A-Z0-9]{4})[-_\s]*([A-Z0-9]{4})(?=$|[^A-Z0-9]|_)/
  );
  if (psyMatch) {
    return `PQ-${psyMatch[1]}-${psyMatch[2]}`;
  }

  // Pattern 2: Standard / Legacy "PQ [XXXX][- ][YYYY]"
  const pqMatch = upper.match(
    /\bPQ[-_\s]*([A-Z0-9]{4})[-_\s]*([A-Z0-9]{4})(?=$|[^A-Z0-9]|_)/
  );
  if (pqMatch) {
    return `PQ-${pqMatch[1]}-${pqMatch[2]}`;
  }

  return null;
}

// =========================================================================
// SYSTEM CONFIG (Bank Settings & Pricing)
// =========================================================================
export async function getCloudConfig(): Promise<CloudConfigData> {
  const stored = await getJson<Partial<CloudConfigData>>(KEY_CONFIG, {});
  return {
    bankConfig: { ...INITIAL_BANK_CONFIG, ...(stored.bankConfig || {}) },
    pricingConfig: {
      monthly: { ...DEFAULT_PRICING.monthly, ...(stored.pricingConfig?.monthly || {}) },
      yearly: { ...DEFAULT_PRICING.yearly, ...(stored.pricingConfig?.yearly || {}) }
    }
  };
}

export async function saveCloudConfig(config: CloudConfigData): Promise<void> {
  await setJson(KEY_CONFIG, config);
}

// =========================================================================
// ENTITLEMENTS & PLUS STATUS
// =========================================================================
export async function getEntitlement(key: string): Promise<EntitlementRecord | null> {
  const norm = normalizeAnonymousKey(key);
  if (!norm || norm === 'PQ-LOADING') return null;

  const rec = await getJson<EntitlementRecord | null>(`${ENTITLEMENT_PREFIX}${norm}`, null);
  if (!rec) return null;

  // Automatically check expiry
  if (rec.status === 'active' && rec.expiresAt) {
    const expTime = new Date(rec.expiresAt).getTime();
    if (!Number.isNaN(expTime) && Date.now() > expTime + 24 * 60 * 60 * 1000) {
      rec.status = 'expired';
      await setJson(`${ENTITLEMENT_PREFIX}${norm}`, rec, true);
    }
  }

  return rec;
}

export function isEntitlementActive(rec: EntitlementRecord | null): boolean {
  return Boolean(rec && rec.status === 'active');
}

// =========================================================================
// TRANSACTIONS & SUBSCRIBERS
// =========================================================================
export async function getTransactions(): Promise<BankTransaction[]> {
  return getJson<BankTransaction[]>(KEY_TRANSACTIONS, []);
}

export async function getSubscribers(): Promise<SubscriberRecord[]> {
  return getJson<SubscriberRecord[]>(KEY_SUBSCRIBERS, []);
}

export interface PayOSOrderMapping {
  orderCode: number;
  anonymousKey: string;
  plan: 'monthly' | 'yearly';
  amount: number;
  createdAt: string;
}

export async function savePayOSOrderMapping(mapping: PayOSOrderMapping): Promise<void> {
  await setJson(`${PAYOS_ORDER_PREFIX}${mapping.orderCode}`, mapping, true);
}

export async function getPayOSOrderMapping(orderCode: number): Promise<PayOSOrderMapping | null> {
  return getJson<PayOSOrderMapping | null>(`${PAYOS_ORDER_PREFIX}${orderCode}`, null);
}

export async function isDuplicateWebhook(dedupKey: string): Promise<boolean> {
  if (!dedupKey) return false;
  const existing = await execRedis<string>(['GET', `${DEDUP_PREFIX}${dedupKey}`]);
  return Boolean(existing);
}

export async function markWebhookProcessed(dedupKey: string): Promise<void> {
  if (!dedupKey) return;
  const k = `${DEDUP_PREFIX}${dedupKey}`;
  await execRedis(['SET', k, '1']);
  await execRedis(['SADD', KEY_INDEX_SET, k]);
}

function computeExpiryDate(plan: 'monthly' | 'yearly'): string {
  const d = new Date();
  d.setDate(d.getDate() + (plan === 'yearly' ? 365 : 30));
  return d.toISOString().split('T')[0];
}

export async function recordBankTransaction(txn: BankTransaction): Promise<BankTransaction[]> {
  const current = await getTransactions();
  const updated = [txn, ...current].slice(0, 500);
  await setJson(KEY_TRANSACTIONS, updated);
  return updated;
}

export async function activateKeySubscription(params: {
  anonymousKey: string;
  plan: 'monthly' | 'yearly';
  amountPaid: number;
  paymentMethod: 'payos' | 'vietqr' | 'manual_admin';
  transactionRef?: string;
}): Promise<SubscriberRecord> {
  const normKey = normalizeAnonymousKey(params.anonymousKey);
  const nowIso = new Date().toISOString();
  const today = nowIso.split('T')[0];
  const expiresAt = computeExpiryDate(params.plan);

  const entitlement: EntitlementRecord = {
    anonymousKey: normKey,
    plan: params.plan,
    status: 'active',
    amountPaid: params.amountPaid,
    activatedAt: nowIso,
    expiresAt,
    paymentMethod: params.paymentMethod,
    transactionRef: params.transactionRef
  };
  await setJson(`${ENTITLEMENT_PREFIX}${normKey}`, entitlement, true);

  // Also check if username is bound to this key
  const linkedUsername = await execRedis<string>(['GET', `${KEY_TO_USER_PREFIX}${normKey}`]);
  const subs = await getSubscribers();
  const existingIdx = subs.findIndex((s) => s.anonymousKey === normKey);

  let savedSub: SubscriberRecord;
  if (existingIdx >= 0) {
    subs[existingIdx] = {
      ...subs[existingIdx],
      status: 'active',
      plan: params.plan,
      amountPaid: subs[existingIdx].amountPaid + params.amountPaid,
      expiresAt,
      username: subs[existingIdx].username || linkedUsername || undefined,
      paymentMethod: params.paymentMethod
    };
    savedSub = subs[existingIdx];
  } else {
    savedSub = {
      id: `SUB-${Date.now().toString().slice(-5)}`,
      anonymousKey: normKey,
      username: linkedUsername || undefined,
      plan: params.plan,
      amountPaid: params.amountPaid,
      registeredAt: today,
      expiresAt,
      status: 'active',
      aiTurnsUsed: await getAiUsage(normKey),
      paymentMethod: params.paymentMethod
    };
    subs.unshift(savedSub);
  }

  await setJson(KEY_SUBSCRIBERS, subs);
  return savedSub;
}

export async function approveManualTransaction(
  txnId: string,
  assignedKey: string
): Promise<{ transactions: BankTransaction[]; subscribers: SubscriberRecord[] }> {
  const normKey = normalizeAnonymousKey(assignedKey);
  const txns = await getTransactions();
  let matchedTxn: BankTransaction | undefined;

  const updatedTxns = txns.map((t) => {
    if (t.id === txnId) {
      matchedTxn = { ...t, status: 'matched' as const, anonymousKey: normKey };
      return matchedTxn;
    }
    return t;
  });
  await setJson(KEY_TRANSACTIONS, updatedTxns);

  const { pricingConfig } = await getCloudConfig();
  const amount = matchedTxn?.amount ?? pricingConfig.monthly.price;
  let plan: 'monthly' | 'yearly' = matchedTxn?.plan || 'monthly';
  if (amount >= pricingConfig.yearly.price) plan = 'yearly';

  await activateKeySubscription({
    anonymousKey: normKey,
    plan,
    amountPaid: amount,
    paymentMethod: 'manual_admin',
    transactionRef: matchedTxn?.transactionRef
  });

  return {
    transactions: updatedTxns,
    subscribers: await getSubscribers()
  };
}

export async function toggleSubscriberActiveStatus(
  subId: string
): Promise<SubscriberRecord[]> {
  const subs = await getSubscribers();
  const target = subs.find((s) => s.id === subId);
  if (!target) return subs;

  const nextStatus: 'active' | 'expired' = target.status === 'active' ? 'expired' : 'active';
  target.status = nextStatus;
  await setJson(KEY_SUBSCRIBERS, subs);

  const existingEnt = await getEntitlement(target.anonymousKey);
  const ent: EntitlementRecord = existingEnt
    ? { ...existingEnt, status: nextStatus }
    : {
        anonymousKey: target.anonymousKey,
        plan: target.plan,
        status: nextStatus,
        amountPaid: target.amountPaid,
        activatedAt: new Date().toISOString(),
        expiresAt: target.expiresAt || computeExpiryDate(target.plan),
        paymentMethod: 'manual_admin'
      };
  await setJson(`${ENTITLEMENT_PREFIX}${target.anonymousKey}`, ent, true);

  return subs;
}

// =========================================================================
// AI USAGE QUOTA (Server-Side Atomic Reserve & Rollback)
// =========================================================================
const localAiUsageFallback = new Map<string, number>();
const localRequestDedup = new Map<string, number>();

export async function getAiUsage(key: string): Promise<number> {
  const norm = normalizeAnonymousKey(key);
  if (!norm || norm === 'PQ-LOADING') return 0;
  if (!isCloudDbConfigured()) {
    return localAiUsageFallback.get(norm) ?? 0;
  }
  const raw = await execRedis<string | number>(['GET', `${AI_USAGE_PREFIX}${norm}`]);
  return parseInt(String(raw ?? '0'), 10) || 0;
}

/**
 * Prevents duplicate quota deduction on rapid double-clicks / identical retries.
 * Returns true if requestId was already seen within 30s.
 */
export async function claimAiRequestId(requestId?: string): Promise<boolean> {
  if (!requestId || typeof requestId !== 'string') return true;
  const cleanId = requestId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  if (!cleanId) return true;

  if (!isCloudDbConfigured()) {
    const now = Date.now();
    const existing = localRequestDedup.get(cleanId);
    if (existing && now - existing < 30000) return false;
    localRequestDedup.set(cleanId, now);
    return true;
  }

  const dedupKey = `pq:ai_req:${cleanId}`;
  const res = await execRedis<string>(['SET', dedupKey, '1', 'EX', 30, 'NX']);
  return res === 'OK';
}

/**
 * Atomically reserves 1 AI query turn BEFORE calling Gemini so concurrent requests
 * cannot race past maxFreeTurns. Call rollbackAiUsage() if Gemini fails.
 */
export async function reserveAiUsage(
  key: string,
  maxFreeTurns: number,
  isPlus: boolean
): Promise<{ allowed: boolean; used: number; remaining: number | null }> {
  const norm = normalizeAnonymousKey(key);
  if (!norm || norm === 'PQ-LOADING') {
    return { allowed: true, used: 0, remaining: isPlus ? null : maxFreeTurns };
  }

  if (isPlus) {
    if (isCloudDbConfigured()) {
      const usageKey = `${AI_USAGE_PREFIX}${norm}`;
      await execRedis(['SADD', KEY_INDEX_SET, usageKey]);
      const next = await execRedis<number>(['INCR', usageKey]);
      return { allowed: true, used: Number(next || 1), remaining: null };
    }
    const next = (localAiUsageFallback.get(norm) ?? 0) + 1;
    localAiUsageFallback.set(norm, next);
    return { allowed: true, used: next, remaining: null };
  }

  if (!isCloudDbConfigured()) {
    const prev = localAiUsageFallback.get(norm) ?? 0;
    if (prev >= maxFreeTurns) {
      return { allowed: false, used: prev, remaining: 0 };
    }
    const next = prev + 1;
    localAiUsageFallback.set(norm, next);
    return { allowed: true, used: next, remaining: Math.max(0, maxFreeTurns - next) };
  }

  const usageKey = `${AI_USAGE_PREFIX}${norm}`;
  await execRedis(['SADD', KEY_INDEX_SET, usageKey]);
  const next = Number((await execRedis<number>(['INCR', usageKey])) || 1);
  if (next > maxFreeTurns) {
    await execRedis(['DECR', usageKey]);
    return { allowed: false, used: maxFreeTurns, remaining: 0 };
  }

  return {
    allowed: true,
    used: next,
    remaining: Math.max(0, maxFreeTurns - next)
  };
}

export async function rollbackAiUsage(key: string): Promise<void> {
  const norm = normalizeAnonymousKey(key);
  if (!norm || norm === 'PQ-LOADING') return;
  if (!isCloudDbConfigured()) {
    const cur = localAiUsageFallback.get(norm) ?? 0;
    localAiUsageFallback.set(norm, Math.max(0, cur - 1));
    return;
  }
  const usageKey = `${AI_USAGE_PREFIX}${norm}`;
  const after = Number((await execRedis<number>(['DECR', usageKey])) ?? 0);
  if (after < 0) {
    await execRedis(['SET', usageKey, '0']);
  }
}

export async function commitAiUsageSubscriber(key: string): Promise<void> {
  const norm = normalizeAnonymousKey(key);
  if (!norm || norm === 'PQ-LOADING' || !isCloudDbConfigured()) return;
  const subs = await getSubscribers();
  const idx = subs.findIndex((s) => s.anonymousKey === norm);
  if (idx >= 0) {
    subs[idx].aiTurnsUsed = (subs[idx].aiTurnsUsed || 0) + 1;
    await setJson(KEY_SUBSCRIBERS, subs);
  }
}

export async function incrementAiUsage(key: string): Promise<number> {
  const res = await reserveAiUsage(key, 999999, true);
  await commitAiUsageSubscriber(key);
  return res.used;
}

// =========================================================================
// CROSS-DEVICE ACCOUNTS
// =========================================================================
export async function getAccountsMap(): Promise<Record<string, CloudAccountRecord>> {
  return getJson<Record<string, CloudAccountRecord>>(KEY_ACCOUNTS, {});
}

export async function bindCloudAccount(record: CloudAccountRecord): Promise<void> {
  const accounts = await getAccountsMap();
  accounts[record.username] = record;
  await setJson(KEY_ACCOUNTS, accounts);

  const keyUserKey = `${KEY_TO_USER_PREFIX}${normalizeAnonymousKey(record.key)}`;
  await execRedis(['SET', keyUserKey, record.username]);
  await execRedis(['SADD', KEY_INDEX_SET, keyUserKey]);

  // Update subscriber record if present
  const subs = await getSubscribers();
  const idx = subs.findIndex((s) => s.anonymousKey === normalizeAnonymousKey(record.key));
  if (idx >= 0) {
    subs[idx].username = record.username;
    await setJson(KEY_SUBSCRIBERS, subs);
  }
}

export async function unlinkCloudAccount(username: string, key: string): Promise<void> {
  const cleanUser = username.trim().toLowerCase();
  const accounts = await getAccountsMap();
  if (accounts[cleanUser]) {
    delete accounts[cleanUser];
    await setJson(KEY_ACCOUNTS, accounts);
  }
  await execRedis(['DEL', `${KEY_TO_USER_PREFIX}${normalizeAnonymousKey(key)}`]);
}

export interface FreeSessionRecord {
  key: string;
  createdAt: string;
  lastSeenAt: string;
}

export async function getFreeSessionsMap(): Promise<Record<string, FreeSessionRecord>> {
  return getJson<Record<string, FreeSessionRecord>>(KEY_FREE_SESSIONS, {});
}

export async function registerAnonymousSession(key: string): Promise<void> {
  const norm = normalizeAnonymousKey(key);
  if (!norm || norm === 'PQ-LOADING' || !/^PQ-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(norm)) return;
  const sessions = await getFreeSessionsMap();
  const now = new Date().toISOString();
  if (sessions[norm]) {
    sessions[norm].lastSeenAt = now;
  } else {
    const keys = Object.keys(sessions);
    if (keys.length >= 500) {
      delete sessions[keys[0]];
    }
    sessions[norm] = { key: norm, createdAt: now, lastSeenAt: now };
  }
  await setJson(KEY_FREE_SESSIONS, sessions);
}

// =========================================================================
// TELEMETRY & OUTFLOWS
// =========================================================================
export async function getTelemetry(): Promise<CloudTelemetryData> {
  const raw = await getJson<Partial<CloudTelemetryData>>(KEY_TELEMETRY, {});
  return {
    pageviews: raw.pageviews ?? 0,
    uniqueVisitors: raw.uniqueVisitors ?? 0,
    testsStarted: Math.max(276, raw.testsStarted ?? 0),
    testsCompleted: {
      'dass-21': Math.max(86, raw.testsCompleted?.['dass-21'] ?? 0),
      adhd: Math.max(40, raw.testsCompleted?.adhd ?? 0),
      eysenck: Math.max(25, raw.testsCompleted?.eysenck ?? 0),
      'bfi-44': Math.max(41, raw.testsCompleted?.['bfi-44'] ?? 0)
    },
    totalAiQuestionsAsked: Math.max(414, raw.totalAiQuestionsAsked ?? 0),
    upgradeClicks: raw.upgradeClicks ?? 0,
    paymentsSuccess: raw.paymentsSuccess ?? 0,
    mindCardDownloads: raw.mindCardDownloads ?? 0,
    affiliateClicks: raw.affiliateClicks ?? {},
    affiliateMeta: raw.affiliateMeta ?? {}
  };
}

export async function recordTelemetryEvent(
  eventType:
    | 'pageview'
    | 'start_test'
    | 'test_complete'
    | 'ai_question'
    | 'affiliate_click'
    | 'click_upgrade'
    | 'payment_success'
    | 'mind_card_download',
  payload?: {
    testId?: string;
    productId?: string;
    productName?: string;
    category?: string;
    link?: string;
    isUniqueVisitor?: boolean;
  }
): Promise<void> {
  const data = await getTelemetry();

  switch (eventType) {
    case 'pageview':
      data.pageviews += 1;
      if (payload?.isUniqueVisitor) {
        data.uniqueVisitors += 1;
      }
      break;
    case 'start_test':
      data.testsStarted += 1;
      break;
    case 'test_complete': {
      const tid = payload?.testId as keyof CloudTelemetryData['testsCompleted'];
      if (tid && data.testsCompleted[tid] !== undefined) {
        data.testsCompleted[tid] += 1;
      }
      break;
    }
    case 'ai_question':
      data.totalAiQuestionsAsked += 1;
      break;
    case 'click_upgrade':
      data.upgradeClicks += 1;
      break;
    case 'payment_success':
      data.paymentsSuccess += 1;
      break;
    case 'mind_card_download':
      data.mindCardDownloads += 1;
      break;
    case 'affiliate_click':
      if (payload?.productId) {
        const pid = String(payload.productId).slice(0, 80);
        data.affiliateClicks[pid] = (data.affiliateClicks[pid] || 0) + 1;

        let retailer = 'Other';
        const link = String(payload.link || '').toLowerCase();
        if (link.includes('shopee')) retailer = 'Shopee';
        else if (link.includes('tiki')) retailer = 'Tiki';
        else if (link.includes('lazada')) retailer = 'Lazada';
        else if (link.includes('youtube')) retailer = 'YouTube';

        data.affiliateMeta[pid] = {
          name: String(payload.productName || data.affiliateMeta[pid]?.name || pid).slice(0, 160),
          category: String(payload.category || data.affiliateMeta[pid]?.category || '—').slice(0, 120),
          retailer,
          lastClickedAt: new Date().toISOString()
        };
      }
      break;
  }

  await setJson(KEY_TELEMETRY, data);
}

export async function getOutflows(): Promise<CloudOutflows> {
  return getJson<CloudOutflows>(KEY_OUTFLOWS, { aiTokensCost: 0, hostingCost: 0 });
}

export async function saveOutflows(outflows: CloudOutflows): Promise<void> {
  await setJson(KEY_OUTFLOWS, outflows);
}

export async function resetAllCloudData(): Promise<void> {
  const dynamicKeys = await execRedis<string[]>(['SMEMBERS', KEY_INDEX_SET]);
  if (Array.isArray(dynamicKeys) && dynamicKeys.length > 0) {
    await execRedis(['DEL', ...dynamicKeys]);
  }
  await execRedis([
    'DEL',
    KEY_TRANSACTIONS,
    KEY_SUBSCRIBERS,
    KEY_ACCOUNTS,
    KEY_TELEMETRY,
    KEY_OUTFLOWS,
    KEY_INDEX_SET
  ]);
}
