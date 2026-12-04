'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import LanguageSwitcher from '@/components/LanguageSwitcher';
import { useTranslation } from '@/i18n/I18nContext';
import { 
  ShieldCheck, 
  DollarSign, 
  TrendingUp, 
  TrendingDown, 
  Users, 
  CreditCard, 
  ShoppingBag, 
  Activity, 
  Settings, 
  Search, 
  CheckCircle2, 
  AlertCircle, 
  Clock, 
  RefreshCw, 
  ArrowUpRight, 
  LogOut, 
  Lock, 
  Key, 
  QrCode, 
  ExternalLink, 
  Zap, 
  Plus, 
  Filter, 
  Database,
  Building2,
  Sliders,
  Sparkles,
  ChevronRight,
  Eye,
  Check,
  Copy,
  X
} from 'lucide-react';
import { 
  BankTransaction, 
  SubscriberRecord, 
  AffiliateClickRecord, 
  TrafficMetric, 
  BankingGatewayConfig,
  INITIAL_BANK_CONFIG,
  INITIAL_TRANSACTIONS,
  INITIAL_SUBSCRIBERS,
  INITIAL_TRAFFIC_METRICS
} from '@/lib/adminData';
import { 
  getLiveAnalytics, 
  saveLiveAnalytics,
  resetAllSystemTelemetry,
  RealtimeAnalyticsData 
} from '@/lib/realtimeAnalytics';
import { getPricingConfig, savePricingConfig } from '@/config/pricing';

export default function AdminDashboardPage() {
  // Authentication State
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [adminToken, setAdminToken] = useState<string>('');
  const [adminPin, setAdminPin] = useState<string>('');
  const [loginError, setLoginError] = useState<string>('');
  const [readiness, setReadiness] = useState<{
    cloudConfigured: boolean;
    payosConfigured: boolean;
    geminiConfigured?: boolean;
    usingCustomPin: boolean;
  } | null>(null);
  const [webhookOrigin, setWebhookOrigin] = useState<string>('https://psyquizz-six.vercel.app');

  // Language State from global i18n
  const { locale } = useTranslation();
  const adminLang = locale;

  // Active Tab State
  const [activeTab, setActiveTab] = useState<'financial' | 'transactions' | 'subscribers' | 'affiliate' | 'traffic' | 'settings'>('financial');

  // Operational Outflow Costs (Admin editable, default 0 clean slate)
  const [aiTokensCost, setAiTokensCost] = useState<number>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('psyquizz_admin_outflow_ai');
      if (saved !== null) return Number(saved) || 0;
    }
    return 0;
  });

  const [hostingCost, setHostingCost] = useState<number>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('psyquizz_admin_outflow_hosting');
      if (saved !== null) return Number(saved) || 0;
    }
    return 0;
  });

  // Live Telemetry & Persistence State
  const [liveData, setLiveData] = useState<RealtimeAnalyticsData>(() => getLiveAnalytics());
  const [bankConfig, setBankConfig] = useState<BankingGatewayConfig>(INITIAL_BANK_CONFIG);
  const configDirtyRef = React.useRef<boolean>(false);
  const outflowsDirtyRef = React.useRef<boolean>(false);
  const outflowSaveTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const [showFunnelChart, setShowFunnelChart] = useState<boolean>(false);
  const [transactions, setTransactions] = useState<BankTransaction[]>(INITIAL_TRANSACTIONS);
  const [subscribers, setSubscribers] = useState<SubscriberRecord[]>(INITIAL_SUBSCRIBERS);
  const [freeAccounts, setFreeAccounts] = useState<
    Array<{
      id: string;
      anonymousKey: string;
      username?: string;
      plan: 'free';
      amountPaid: number;
      registeredAt: string;
      expiresAt: string;
      status: 'free';
      aiTurnsUsed: number;
      paymentMethod: 'free';
    }>
  >([]);
  const [affiliateProducts, setAffiliateProducts] = useState<AffiliateClickRecord[]>([]);
  const [trafficMetrics] = useState<TrafficMetric[]>(INITIAL_TRAFFIC_METRICS);

  // Simulation & Quick Manual Action State
  const [showSimulateModal, setShowSimulateModal] = useState<boolean>(false);
  const [simKey, setSimKey] = useState<string>('PQ-D4HT-CEP9');
  const [simAmount, setSimAmount] = useState<number>(49000);
  const [simGateway, setSimGateway] = useState<'VPBank' | 'MBBank' | 'Vietcombank'>('VPBank');

  // Quick Manual Activation State
  const [manualKeyInput, setManualKeyInput] = useState<string>('');
  const [manualKeyPlan, setManualKeyPlan] = useState<'monthly' | 'yearly'>('monthly');

  // Search & Filter States
  const [searchTxn, setSearchTxn] = useState<string>('');
  const [searchSub, setSearchSub] = useState<string>('');
  const [filterSubStatus, setFilterSubStatus] = useState<'all' | 'active_monthly' | 'active_yearly' | 'free' | 'expired'>('all');
  const [filterTxnStatus, setFilterTxnStatus] = useState<'all' | 'matched' | 'manual_review'>('all');

  // Notification Toast
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Check session on load & set webhook origin
  useEffect(() => {
    if (typeof window !== 'undefined') {
      setWebhookOrigin(window.location.origin);
    }
    const token = sessionStorage.getItem('psyquizz_admin_token');
    if (token) {
      fetch('/api/admin/auth', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store'
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data?.authenticated) {
            setAdminToken(token);
            setIsAuthenticated(true);
            if (data.readiness) setReadiness(data.readiness);
          } else {
            sessionStorage.removeItem('psyquizz_admin_session');
            sessionStorage.removeItem('psyquizz_admin_token');
          }
        })
        .catch(() => {
          // keep logged out
        });
    }
  }, []);

  // Sync with Cloud DB & real-time telemetry
  const syncDashboard = async (tokenOverride?: string) => {
    const activeToken = tokenOverride || adminToken;
    if (!activeToken) {
      const local = getLiveAnalytics();
      setLiveData(local);
      return;
    }

    try {
      const res = await fetch('/api/admin/dashboard', {
        headers: { Authorization: `Bearer ${activeToken}` },
        cache: 'no-store'
      });
      if (res.status === 401) {
        handleLogout();
        return;
      }
      if (!res.ok) return;
      const data = await res.json();

      if (Array.isArray(data.transactions)) setTransactions(data.transactions);
      if (Array.isArray(data.subscribers)) setSubscribers(data.subscribers);
      if (Array.isArray(data.freeAccounts)) setFreeAccounts(data.freeAccounts);
      if (data.bankConfig && !configDirtyRef.current) setBankConfig(data.bankConfig);
      if (data.pricingConfig) savePricingConfig(data.pricingConfig);
      if (data.readiness) setReadiness(data.readiness);
      if (data.outflows && !outflowsDirtyRef.current) {
        setAiTokensCost(Number(data.outflows.aiTokensCost) || 0);
        setHostingCost(Number(data.outflows.hostingCost) || 0);
      }

      if (data.telemetry) {
        const localFallback = getLiveAnalytics();
        const mergedClicks: Record<string, number> = {
          ...(localFallback.affiliateClicks || {}),
          ...(data.telemetry.affiliateClicks || {})
        };
        setLiveData({
          ...localFallback,
          ...data.telemetry,
          testsCompleted: data.telemetry.testsCompleted || localFallback.testsCompleted,
          affiliateClicks: mergedClicks
        });
        const affiliateMeta: Record<
          string,
          { name: string; category: string; retailer: string; lastClickedAt: string }
        > = data.telemetry.affiliateMeta || {};
        const prettify = (id: string) =>
          id.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c: string) => c.toUpperCase());

        setAffiliateProducts(
          Object.entries(mergedClicks)
            .filter(([, clicks]) => clicks > 0)
            .map(([pid, clicks]) => {
              const meta = affiliateMeta[pid];
              const retailer = meta?.retailer || 'Other';
              const isCommissionable = retailer === 'Shopee' || retailer === 'Lazada';
              const estimatedOrders = isCommissionable && clicks > 0 ? Math.max(1, Math.round(clicks * 0.25)) : 0;
              const estimatedGmv = estimatedOrders * 180000;
              const estimatedCommission = Math.round(estimatedGmv * 0.1);
              return {
                id: pid,
                productName: meta?.name || prettify(pid),
                category: meta?.category || '—',
                retailer,
                clicks,
                estimatedOrders,
                estimatedGmv,
                estimatedCommission,
                lastClickedAt: meta?.lastClickedAt
                  ? new Date(meta.lastClickedAt).toLocaleString('vi-VN')
                  : '—'
              };
            })
            .sort((a, b) => b.clicks - a.clicks)
        );
      }
    } catch {
      // silent background sync
    }
  };

  useEffect(() => {
    if (!isAuthenticated || !adminToken) return;
    syncDashboard(adminToken);
    const interval = setInterval(() => syncDashboard(adminToken), 3000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, adminToken]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/admin/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: adminPin })
      });
      const data = await res.json();
      if (res.ok && data?.authenticated && data?.token) {
        setAdminToken(data.token);
        setIsAuthenticated(true);
        if (data.readiness) setReadiness(data.readiness);
        sessionStorage.setItem('psyquizz_admin_session', 'authenticated');
        sessionStorage.setItem('psyquizz_admin_token', data.token);
        setLoginError('');
      } else {
        setLoginError(
          adminLang === 'vi'
            ? data?.error || 'Mật mã quản trị viên không chính xác.'
            : 'Invalid Master Admin PIN.'
        );
      }
    } catch {
      setLoginError(adminLang === 'vi' ? 'Không thể kết nối máy chủ.' : 'Unable to reach server.');
    }
  };

  const handleLogout = () => {
    setIsAuthenticated(false);
    setAdminToken('');
    sessionStorage.removeItem('psyquizz_admin_session');
    sessionStorage.removeItem('psyquizz_admin_token');
  };

  const runAdminAction = async (action: string, payload: Record<string, unknown> = {}) => {
    if (!adminToken) return null;
    const res = await fetch('/api/admin/action', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({ action, ...payload })
    });
    if (res.status === 401) {
      handleLogout();
      return null;
    }
    return res.json();
  };

  // -------------------------------------------------------------
  // FINANCIAL CALCULATIONS & OPERATIONAL BREAKDOWN
  // -------------------------------------------------------------
  const financialSummary = useMemo(() => {
    const grossInflow = transactions
      .filter((t) => t.status === 'matched')
      .reduce((sum, t) => sum + t.amount, 0);

    const totalAffiliateCommission = affiliateProducts
      .reduce((sum, p) => sum + p.estimatedCommission, 0);

    const totalRevenue = grossInflow + totalAffiliateCommission;

    // Operational Outflows: AI tokens & Hosting editable, Gateway fees calculated automatically (1.5%)
    const bankingGatewayFees = Math.round(grossInflow * 0.015);
    const totalOutflow = aiTokensCost + hostingCost + bankingGatewayFees;

    const netProfit = totalRevenue - totalOutflow;
    const profitMargin = totalRevenue > 0 ? Math.round((netProfit / totalRevenue) * 100) : 0;

    return {
      grossInflow,
      totalAffiliateCommission,
      totalRevenue,
      totalAiTokensCost: aiTokensCost,
      hostingVercelCost: hostingCost,
      bankingGatewayFees,
      totalOutflow,
      netProfit,
      profitMargin
    };
  }, [transactions, affiliateProducts, aiTokensCost, hostingCost]);

  // Dynamic breakdown per premium plan
  const monthlyTxns = useMemo(() => transactions.filter((t) => t.status === 'matched' && t.plan === 'monthly'), [transactions]);
  const yearlyTxns = useMemo(() => transactions.filter((t) => t.status === 'matched' && t.plan === 'yearly'), [transactions]);

  const monthlyCount = monthlyTxns.length;
  const monthlyAmount = monthlyTxns.reduce((sum, t) => sum + t.amount, 0);

  const yearlyCount = yearlyTxns.length;
  const yearlyAmount = yearlyTxns.reduce((sum, t) => sum + t.amount, 0);


  const updateOutflow = (field: 'ai' | 'hosting', rawValue: string) => {
    const cleaned = rawValue === '' ? 0 : Math.max(0, Math.floor(Number(rawValue) || 0));
    outflowsDirtyRef.current = true;

    const nextAi = field === 'ai' ? cleaned : aiTokensCost;
    const nextHosting = field === 'hosting' ? cleaned : hostingCost;

    if (field === 'ai') {
      setAiTokensCost(cleaned);
      if (typeof window !== 'undefined') {
        localStorage.setItem('psyquizz_admin_outflow_ai', String(cleaned));
      }
    } else {
      setHostingCost(cleaned);
      if (typeof window !== 'undefined') {
        localStorage.setItem('psyquizz_admin_outflow_hosting', String(cleaned));
      }
    }

    if (outflowSaveTimerRef.current) {
      clearTimeout(outflowSaveTimerRef.current);
    }
    outflowSaveTimerRef.current = setTimeout(async () => {
      await runAdminAction('save_outflows', {
        aiTokensCost: nextAi,
        hostingCost: nextHosting
      });
      outflowsDirtyRef.current = false;
    }, 500);
  };

  // Handle Simulate Bank Webhook Event via Server Cloud Store
  const handleSimulatePayment = async () => {
    if (!simKey.trim()) return;
    const normKey = simKey.trim().toUpperCase();

    const data = await runAdminAction('simulate_payment', {
      anonymousKey: normKey,
      amount: simAmount,
      gateway: simGateway
    });

    if (data?.ok) {
      if (Array.isArray(data.transactions)) setTransactions(data.transactions);
      if (Array.isArray(data.subscribers)) setSubscribers(data.subscribers);
      if (Array.isArray(data.freeAccounts)) setFreeAccounts(data.freeAccounts);
      setShowSimulateModal(false);
      showToast(
        adminLang === 'vi'
          ? `Đã nhận tiền ${simAmount.toLocaleString()}đ và kích hoạt thành công cho ${normKey}!`
          : `Simulated ${simAmount.toLocaleString()}đ payment and activated Plus for ${normKey}!`
      );
    }
  };

  // Manual Approve Transaction via Server Cloud Store
  const handleApproveManual = async (txnId: string, assignedKey: string) => {
    const normKey = assignedKey.trim().toUpperCase();
    const data = await runAdminAction('approve_manual', {
      txnId,
      assignedKey: normKey
    });

    if (data?.ok) {
      if (Array.isArray(data.transactions)) setTransactions(data.transactions);
      if (Array.isArray(data.subscribers)) setSubscribers(data.subscribers);
      if (Array.isArray(data.freeAccounts)) setFreeAccounts(data.freeAccounts);
      showToast(
        adminLang === 'vi'
          ? `Đã duyệt thủ công và kích hoạt Plus cho ${normKey}!`
          : `Approved and activated Plus for ${normKey}!`
      );
    }
  };

  // -------------------------------------------------------------
  // VIEW: LOGIN SCREEN IF NOT AUTHENTICATED
  // -------------------------------------------------------------
  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-[#070311] text-white flex items-center justify-center p-4 relative overflow-hidden">
        {/* Ambient Glow */}
        <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-purple-600/15 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-teal-500/15 rounded-full blur-3xl pointer-events-none" />

        <div className="w-full max-w-md rounded-3xl bg-[#0f0722]/90 border border-purple-500/30 p-8 shadow-2xl relative z-10 space-y-6">
          <div className="text-center space-y-2">
            <div className="inline-flex p-3 rounded-2xl bg-purple-500/20 text-purple-300 border border-purple-500/30">
              <ShieldCheck className="w-8 h-8 text-brand-teal" />
            </div>
            <h1 className="text-2xl font-extrabold text-white tracking-tight">PsyQuizz Master Admin</h1>
            <p className="text-xs text-gray-400">
              Cổng quản trị dòng tiền, thuê bao Premium & đối soát tự động VietQR
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-gray-300 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-purple-400" />
                <span>Mật mã Quản trị viên (Master PIN)</span>
              </label>
              <input
                type="password"
                value={adminPin}
                onChange={(e) => setAdminPin(e.target.value)}
                placeholder={adminLang === 'vi' ? 'Nhập mã truy cập quản trị...' : 'Enter Master Admin PIN...'}
                className="w-full px-4 py-3 rounded-xl bg-black/50 border border-white/10 text-white placeholder-gray-500 focus:outline-none focus:border-purple-400 transition-colors text-sm font-mono"
                autoFocus
              />
              <p className="text-[11px] text-gray-500">
                {adminLang === 'vi'
                  ? 'Xác thực qua Server API (có thể cấu hình biến môi trường ADMIN_PIN trên Vercel).'
                  : 'Verified via Server API (configurable via ADMIN_PIN env var on Vercel).'}
              </p>
            </div>

            {loginError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{loginError}</span>
              </div>
            )}

            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-gradient-to-r from-purple-600 via-indigo-600 to-teal-500 hover:from-purple-500 hover:to-teal-400 text-white font-bold text-sm shadow-lg shadow-purple-600/30 transition-all flex items-center justify-center gap-2 active:scale-98"
            >
              <Key className="w-4 h-4" />
              <span>Đăng Nhập Quản Trị</span>
            </button>
          </form>

          <div className="pt-2 text-center border-t border-white/5">
            <Link href="/" className="text-xs text-gray-400 hover:text-white transition-colors">
              ← Quay về Trang chủ PsyQuizz
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // VIEW: MAIN DASHBOARD
  // -------------------------------------------------------------
  return (
    <div className="min-h-screen bg-[#070311] text-gray-100 flex flex-col font-sans selection:bg-purple-600 selection:text-white">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-5 right-5 z-[99999] px-4 py-3 rounded-2xl bg-emerald-500 text-white text-xs font-bold shadow-2xl flex items-center gap-2 animate-in fade-in slide-in-from-top-4 duration-200">
          <CheckCircle2 className="w-4 h-4" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Top Header Bar */}
      <header className="sticky top-0 z-40 w-full bg-[#080314]/90 backdrop-blur-xl border-b border-white/10 shadow-lg shadow-black/40">
        <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-18 sm:h-20 flex items-center justify-between gap-4">
          {/* Left Side: Logo + Navigation Tabs (1 hàng duy nhất thẳng tắp, không cuộn ngang) */}
          <div className="flex items-center gap-5 sm:gap-6 lg:gap-8 shrink-0">
            <Link href="/" className="flex items-center shrink-0 transition-transform hover:scale-[1.02]" title="PsyQuizz">
              <div className="relative h-9 sm:h-10 w-36 sm:w-40">
                <Image
                  src="/logo-white.png"
                  alt="PsyQuizz Logo"
                  fill
                  className="object-contain object-left"
                  priority
                />
              </div>
            </Link>

            {/* Navigation Tabs (Thẳng hàng với các nút bên phải, khoảng cách thoáng vừa đủ, không cuộn) */}
            <nav className="flex items-center gap-1.5 sm:gap-2 lg:gap-3 text-xs lg:text-[13px] font-medium shrink-0">
              {[
                { id: 'financial', labelVi: 'Doanh Thu', labelEn: 'Revenue' },
                { id: 'transactions', labelVi: 'Giao Dịch', labelEn: 'Transactions' },
                { id: 'subscribers', labelVi: 'Tài Khoản', labelEn: 'Accounts' },
                { id: 'affiliate', labelVi: 'Affiliate', labelEn: 'Affiliate' },
                { id: 'traffic', labelVi: 'Lưu Lượng', labelEn: 'Traffic Analytics' },
                { id: 'settings', labelVi: 'Ngân Hàng Thụ Hưởng', labelEn: 'Bank Management' }
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id as any)}
                  className={`px-3 py-1.5 rounded-xl border-b-2 transition-all whitespace-nowrap cursor-pointer flex items-center ${
                    activeTab === tab.id
                      ? 'border-brand-teal text-brand-teal font-bold bg-brand-teal/10 shadow-sm'
                      : 'border-transparent text-gray-400 hover:text-white hover:bg-white/5'
                  }`}
                >
                  {adminLang === 'vi' ? tab.labelVi : tab.labelEn}
                </button>
              ))}
            </nav>
          </div>

          {/* Right Side: Language Switcher + Admin Account Badge + Logout (Thẳng hàng tuyệt đối với Left Side) */}
          <div className="flex items-center gap-3 sm:gap-3.5 shrink-0 ml-auto">
            {/* Standard LanguageSwitcher Component */}
            <div className="flex items-center">
              <LanguageSwitcher />
            </div>

            {/* Admin Account Badge (Giữ lại @admin) */}
            <div className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-purple-500/40 bg-[#140b2b]/90 text-xs shadow-sm">
              <ShieldCheck className="w-3.5 h-3.5 text-brand-teal shrink-0" />
              <span className="font-mono text-xs font-semibold text-gray-200">
                @admin
              </span>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white border border-white/10 transition-colors cursor-pointer flex items-center justify-center"
              title={adminLang === 'vi' ? 'Đăng xuất' : 'Log out'}
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Layout Body */}
      <div className="flex-1 max-w-[1440px] mx-auto w-full p-4 sm:p-6 lg:p-8 space-y-8">
        {/* ============================================================== */}
        {/* TAB 1: FINANCIAL OVERVIEW & CASHFLOW */}
        {/* ============================================================== */}
        {activeTab === 'financial' && (
          <div className="space-y-6 animate-in fade-in duration-200">
            {/* 4 Primary Financial KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* Card 1: Gross Inflow */}
              <div className="p-5 rounded-3xl bg-[#12082b] border border-emerald-500/30 relative overflow-hidden space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-gray-400 font-semibold">
                    {adminLang === 'vi' ? 'Doanh Thu Thuần' : 'Gross Inflow'}
                  </span>
                  <div className="p-2 rounded-xl bg-emerald-500/20 text-emerald-400">
                    <TrendingUp className="w-4 h-4" />
                  </div>
                </div>
                <div>
                  <div className="text-2xl font-extrabold text-white">
                    {financialSummary.grossInflow.toLocaleString()} đ
                  </div>
                  <span className="text-[11px] text-emerald-400 font-mono">
                    {adminLang === 'vi'
                      ? `Từ ${transactions.filter((t) => t.status === 'matched').length} đơn VietQR đã khớp`
                      : `From ${transactions.filter((t) => t.status === 'matched').length} matched VietQR orders`}
                  </span>
                </div>
              </div>

              {/* Card 2: Affiliate Commission */}
              <div className="p-5 rounded-3xl bg-[#12082b] border border-purple-500/30 relative overflow-hidden space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-gray-400 font-semibold">
                    {adminLang === 'vi' ? 'Hoa Hồng Tiếp Thị Liên Kết' : 'Affiliate Commission'}
                  </span>
                  <div className="p-2 rounded-xl bg-purple-500/20 text-purple-400">
                    <ShoppingBag className="w-4 h-4" />
                  </div>
                </div>
                <div>
                  <div className="text-2xl font-extrabold text-purple-300">
                    {financialSummary.totalAffiliateCommission.toLocaleString()} đ
                  </div>
                  <span className="text-[11px] text-purple-400 font-mono">
                    {adminLang === 'vi' ? 'Ước tính từ Shopee/Lazada' : 'Estimated Shopee/Lazada'}
                  </span>
                </div>
              </div>

              {/* Card 3: Outflows / Costs */}
              <div className="p-5 rounded-3xl bg-[#12082b] border border-rose-500/30 relative overflow-hidden space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-gray-400 font-semibold">
                    {adminLang === 'vi' ? 'Chi Phí Vận Hành' : 'Operational Costs'}
                  </span>
                  <div className="p-2 rounded-xl bg-rose-500/20 text-rose-400">
                    <TrendingDown className="w-4 h-4" />
                  </div>
                </div>
                <div>
                  <div className="text-2xl font-extrabold text-white">
                    {financialSummary.totalOutflow.toLocaleString()} đ
                  </div>
                  <span className="text-[11px] text-rose-400 font-mono">
                    {adminLang === 'vi' ? 'AI API + Server + Phí cổng' : 'AI API + Server + Gateway fee'}
                  </span>
                </div>
              </div>

              {/* Card 4: Net Profit */}
              <div className="p-5 rounded-3xl bg-[#12082b] border border-teal-500/30 relative overflow-hidden space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-gray-400 font-semibold">
                    {adminLang === 'vi' ? 'Lợi Nhuận Ròng' : 'Net Profit'}
                  </span>
                  <div className="p-2 rounded-xl bg-teal-500/20 text-teal-300">
                    <DollarSign className="w-4 h-4" />
                  </div>
                </div>
                <div>
                  <div className="text-2xl font-extrabold text-teal-300">
                    {financialSummary.netProfit.toLocaleString()} đ
                  </div>
                  <span className="text-[11px] text-teal-400 font-mono">
                    {adminLang === 'vi'
                      ? `Biên lợi nhuận: ${financialSummary.profitMargin}%`
                      : `Profit margin: ${financialSummary.profitMargin}%`}
                  </span>
                </div>
              </div>
            </div>

            {/* Inflow vs Outflow Detailed Breakdown */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Left: Dòng Tiền Vào (Inflows) */}
              <div className="p-6 rounded-3xl bg-[#0e0722] border border-white/10 space-y-4">
                <div className="flex items-center justify-between border-b border-white/10 pb-3">
                  <h3 className="text-base font-bold text-white flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                    <span>{adminLang === 'vi' ? 'Dòng Tiền Vào Chi Tiết' : 'Detailed Inflows'}</span>
                  </h3>
                  <span className="text-xs font-mono text-emerald-400 font-bold">
                    +{financialSummary.totalRevenue.toLocaleString()} đ
                  </span>
                </div>

                <div className="space-y-3 text-xs">
                  <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/5 flex items-center justify-between">
                    <div>
                      <span className="font-bold text-white block">
                        {adminLang === 'vi' ? `Gói Premium Tháng (${(bankConfig.monthlyPrice / 1000).toFixed(0)}k)` : 'Monthly Premium Plan'}
                      </span>
                      <span className="text-gray-400 text-[11px]">
                        {monthlyCount} {adminLang === 'vi' ? 'giao dịch' : 'transactions'}
                      </span>
                    </div>
                    <span className="font-mono text-emerald-400 font-bold">{monthlyAmount.toLocaleString()} đ</span>
                  </div>

                  <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/5 flex items-center justify-between">
                    <div>
                      <span className="font-bold text-white block">
                        {adminLang === 'vi' ? `Gói Premium 1 Năm (${(bankConfig.yearlyPrice / 1000).toFixed(0)}k)` : '1-Year Premium Plan'}
                      </span>
                      <span className="text-gray-400 text-[11px]">
                        {yearlyCount} {adminLang === 'vi' ? 'giao dịch' : 'transactions'}
                      </span>
                    </div>
                    <span className="font-mono text-emerald-400 font-bold">{yearlyAmount.toLocaleString()} đ</span>
                  </div>

                  <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/5 flex items-center justify-between">
                    <div>
                      <span className="font-bold text-white block">
                        {adminLang === 'vi' ? 'Hoa Hồng Tiếp Thị Liên Kết' : 'Affiliate Commissions'}
                      </span>
                      <span className="text-gray-400 text-[11px]">Shopee, Lazada</span>
                    </div>
                    <span className="font-mono text-purple-400 font-bold">{financialSummary.totalAffiliateCommission.toLocaleString()} đ</span>
                  </div>
                </div>
              </div>

              {/* Right: Dòng Tiền Ra (Outflows / Costs - Admin can edit manually) */}
              <div className="p-6 rounded-3xl bg-[#0e0722] border border-white/10 space-y-4">
                <div className="flex items-center justify-between border-b border-white/10 pb-3">
                  <div>
                    <h3 className="text-base font-bold text-white flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-rose-400" />
                      <span>{adminLang === 'vi' ? 'Chi Phí Vận Hành Dự Tính' : 'Operational Outflows'}</span>
                    </h3>
                    <p className="text-[11px] text-gray-400 mt-0.5">
                      {adminLang === 'vi' ? 'Admin có thể tự điền các khoản chi phí bên dưới' : 'Admin can manually adjust operating cost inputs below'}
                    </p>
                  </div>
                  <span className="text-xs font-mono text-rose-400 font-bold">
                    -{financialSummary.totalOutflow.toLocaleString()} đ
                  </span>
                </div>

                <div className="space-y-3 text-xs">
                  {/* Editable Outflow 1: AI API Tokens */}
                  <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/5 flex items-center justify-between gap-4">
                    <div className="flex-1">
                      <span className="font-bold text-white block">Gemini / OpenAI API Token</span>
                      <span className="text-gray-400 text-[11px]">
                        {adminLang === 'vi' ? 'Chi phí gọi AI phân tích học thuật' : 'AI API Token consumption'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <input
                        type="number"
                        min="0"
                        step="10000"
                        placeholder="0"
                        value={aiTokensCost === 0 ? '' : aiTokensCost}
                        onChange={(e) => updateOutflow('ai', e.target.value)}
                        className="w-28 px-2.5 py-1 rounded-lg bg-black/50 border border-white/10 text-right font-mono text-rose-300 font-bold text-xs focus:outline-none focus:border-purple-400"
                      />
                      <span className="text-gray-400 font-mono">đ</span>
                    </div>
                  </div>

                  {/* Editable Outflow 2: Cloud Hosting & Domain */}
                  <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/5 flex items-center justify-between gap-4">
                    <div className="flex-1">
                      <span className="font-bold text-white block">
                        {adminLang === 'vi' ? 'Hạ Tầng Cloud & Tên Miền (Vercel)' : 'Cloud Hosting & Domain (Vercel)'}
                      </span>
                      <span className="text-gray-400 text-[11px]">
                        {adminLang === 'vi' ? 'Băng thông & Serverless' : 'Server & bandwidth'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <input
                        type="number"
                        min="0"
                        step="10000"
                        placeholder="0"
                        value={hostingCost === 0 ? '' : hostingCost}
                        onChange={(e) => updateOutflow('hosting', e.target.value)}
                        className="w-28 px-2.5 py-1 rounded-lg bg-black/50 border border-white/10 text-right font-mono text-rose-300 font-bold text-xs focus:outline-none focus:border-purple-400"
                      />
                      <span className="text-gray-400 font-mono">đ</span>
                    </div>
                  </div>

                  {/* Formula-calculated Outflow 3: Banking Gateway Fees */}
                  <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/5 flex items-center justify-between">
                    <div>
                      <span className="font-bold text-white block">
                        {adminLang === 'vi' ? 'Phí Cổng Đối Soát Ngân Hàng (1.5%)' : 'Bank Gateway Reconciliation Fee (1.5%)'}
                      </span>
                      <span className="text-gray-400 text-[11px]">
                        {adminLang === 'vi' ? 'Tự động tính: 1.5% x Doanh thu thuần' : 'Auto formula: 1.5% x Gross Inflow'}
                      </span>
                    </div>
                    <span className="font-mono text-rose-400 font-bold">
                      {financialSummary.bankingGatewayFees.toLocaleString()} đ
                    </span>
                  </div>

                  {/* Result: Free Cash Flow */}
                  <div className="p-3 rounded-2xl bg-teal-500/10 border border-teal-500/20 flex items-center justify-between">
                    <div>
                      <span className="font-bold text-teal-300 block">
                        {adminLang === 'vi' ? 'Dòng Tiền Tự Do' : 'Free Cash Flow'}
                      </span>
                      <span className="text-gray-400 text-[11px]">
                        {adminLang === 'vi' ? 'Doanh Thu - Tổng Chi Phí' : 'Total Revenue - Outflows'}
                      </span>
                    </div>
                    <span className="font-mono text-teal-300 font-extrabold text-sm">
                      {financialSummary.netProfit.toLocaleString()} đ
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ============================================================== */}
        {/* TAB 2: BANK TRANSACTIONS & VIETQR RECONCILIATION */}
        {/* ============================================================== */}
        {activeTab === 'transactions' && (
          <div className="space-y-5 animate-in fade-in duration-200">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#0e0722] p-4 rounded-3xl border border-white/10">
              <div className="flex items-center gap-2 flex-1 max-w-md">
                <Search className="w-4 h-4 text-gray-400" />
                <input
                  type="text"
                  value={searchTxn}
                  onChange={(e) => setSearchTxn(e.target.value)}
                  placeholder={
                    adminLang === 'vi'
                      ? 'Tìm theo mã giao dịch, số tiền, PsyQuizz..., khóa PQ-...'
                      : 'Search by transaction ID, amount, PsyQuizz memo, PQ- key...'
                  }
                  className="w-full bg-transparent text-xs text-white placeholder-gray-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-2 text-xs">
                <span className="text-gray-400">{adminLang === 'vi' ? 'Trạng thái:' : 'Status:'}</span>
                <select
                  value={filterTxnStatus}
                  onChange={(e) => setFilterTxnStatus(e.target.value as any)}
                  className="bg-black/40 border border-white/10 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none"
                >
                  <option value="all">
                    {adminLang === 'vi' ? `Tất cả (${transactions.length})` : `All (${transactions.length})`}
                  </option>
                  <option value="matched">
                    {adminLang === 'vi' ? 'Khớp tự động' : 'Auto Matched'}
                  </option>
                  <option value="manual_review">
                    {adminLang === 'vi' ? 'Cần đối soát tay' : 'Manual Review'}
                  </option>
                </select>
              </div>
            </div>

            {/* Transactions Table */}
            <div className="rounded-3xl bg-[#0e0722] border border-white/10 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs min-w-[980px]">
                  <thead className="bg-white/5 border-b border-white/10 text-gray-400 font-mono">
                    <tr>
                      <th className="py-3.5 px-4 whitespace-nowrap">{adminLang === 'vi' ? 'MÃ ĐƠN / REF' : 'ORDER ID / REF'}</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">{adminLang === 'vi' ? 'NGÂN HÀNG' : 'BANK'}</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">{adminLang === 'vi' ? 'SỐ TIỀN' : 'AMOUNT'}</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">{adminLang === 'vi' ? 'NỘI DUNG CHUYỂN KHOẢN' : 'TRANSFER MEMO'}</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">{adminLang === 'vi' ? 'KHÓA ẨN DANH NHẬN' : 'RECIPIENT KEY'}</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">{adminLang === 'vi' ? 'GÓI' : 'PLAN'}</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">{adminLang === 'vi' ? 'TRẠNG THÁI' : 'STATUS'}</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">{adminLang === 'vi' ? 'THỜI GIAN' : 'TIMESTAMP'}</th>
                      <th className="py-3.5 px-4 text-right whitespace-nowrap">{adminLang === 'vi' ? 'THAO TÁC' : 'ACTION'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {transactions
                      .filter((t) => {
                        if (filterTxnStatus !== 'all' && t.status !== filterTxnStatus) return false;
                        if (!searchTxn.trim()) return true;
                        const s = searchTxn.toLowerCase();
                        return (
                          t.id.toLowerCase().includes(s) ||
                          t.description.toLowerCase().includes(s) ||
                          t.anonymousKey.toLowerCase().includes(s) ||
                          t.transactionRef.toLowerCase().includes(s)
                        );
                      })
                      .map((txn) => (
                        <tr key={txn.id} className="hover:bg-white/[0.02] transition-colors">
                          <td className="py-3.5 px-4 font-mono font-bold text-white whitespace-nowrap">
                            <div>{txn.id}</div>
                            <span className="text-[10px] text-gray-500 font-normal">{txn.transactionRef}</span>
                          </td>
                          <td className="py-3.5 px-4 font-semibold text-purple-300 whitespace-nowrap">
                            {txn.gateway}
                          </td>
                          <td className="py-3.5 px-4 font-mono font-bold text-emerald-400 whitespace-nowrap">
                            {txn.amount.toLocaleString()} đ
                          </td>
                          <td className="py-3.5 px-4 font-mono text-gray-300 max-w-xs truncate">
                            {txn.description}
                          </td>
                          <td className="py-3.5 px-4 font-mono whitespace-nowrap">
                            {txn.anonymousKey !== 'UNKNOWN' ? (
                              <span className="px-2 py-0.5 rounded-lg bg-purple-500/20 text-purple-200 border border-purple-500/30">
                                {txn.anonymousKey}
                              </span>
                            ) : (
                              <span className="text-rose-400 font-semibold">
                                {adminLang === 'vi' ? 'Chưa rõ mã' : 'Unknown Key'}
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <span className="capitalize font-semibold text-gray-300">
                              {txn.plan === 'yearly'
                                ? (adminLang === 'vi' ? '1 Năm' : '1 Year')
                                : (adminLang === 'vi' ? '1 Tháng' : '1 Month')}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            {txn.status === 'matched' ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[11px] font-bold">
                                <CheckCircle2 className="w-3 h-3" />
                                <span>Matched</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30 text-[11px] font-bold">
                                <AlertCircle className="w-3 h-3" />
                                <span>{adminLang === 'vi' ? 'Cần đối soát' : 'Manual Review'}</span>
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-gray-400 font-mono text-[11px] whitespace-nowrap">
                            {txn.timestamp}
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            {txn.status === 'manual_review' && (
                              <button
                                type="button"
                                onClick={() => {
                                  const key = prompt(
                                    adminLang === 'vi'
                                      ? 'Nhập mã Anonymous Key (PQ-XXXX-XXXX) để gán cho giao dịch này:'
                                      : 'Enter Anonymous Key (PQ-XXXX-XXXX) for this transaction:',
                                    'PQ-D4HT-CEP9'
                                  );
                                  if (key) handleApproveManual(txn.id, key.trim().toUpperCase());
                                }}
                                className="px-3 py-1 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs"
                              >
                                {adminLang === 'vi' ? 'Duyệt tay' : 'Approve'}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ============================================================== */}
        {/* TAB 3: SUBSCRIBERS & ANONYMOUS KEYS REGISTRY */}
        {/* ============================================================== */}
        {activeTab === 'subscribers' && (
          <div className="space-y-5 animate-in fade-in duration-200">
            {/* Search & Filter Bar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#0e0722] p-4 rounded-3xl border border-white/10">
              <div className="flex items-center gap-2 flex-1 max-w-md">
                <Search className="w-4 h-4 text-gray-400" />
                <input
                  type="text"
                  value={searchSub}
                  onChange={(e) => setSearchSub(e.target.value)}
                  placeholder={
                    adminLang === 'vi'
                      ? 'Tìm theo khóa PQ-XXXX-XXXX hoặc @tên_tài_khoản...'
                      : 'Search by PQ- key or @username...'
                  }
                  className="w-full bg-transparent text-xs text-white placeholder-gray-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-2 text-xs">
                <span className="text-gray-400">{adminLang === 'vi' ? 'Trạng thái:' : 'Status:'}</span>
                <select
                  value={filterSubStatus}
                  onChange={(e) => setFilterSubStatus(e.target.value as any)}
                  className="bg-black/40 border border-white/10 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none"
                >
                  <option value="all">
                    {adminLang === 'vi'
                      ? `Tất cả (${subscribers.length + freeAccounts.length})`
                      : `All (${subscribers.length + freeAccounts.length})`}
                  </option>
                  <option value="active_monthly">
                    {adminLang === 'vi'
                      ? `Plus Month (${subscribers.filter((s) => s.status === 'active' && s.plan === 'monthly').length})`
                      : `Plus Month (${subscribers.filter((s) => s.status === 'active' && s.plan === 'monthly').length})`}
                  </option>
                  <option value="active_yearly">
                    {adminLang === 'vi'
                      ? `Plus Year (${subscribers.filter((s) => s.status === 'active' && s.plan === 'yearly').length})`
                      : `Plus Year (${subscribers.filter((s) => s.status === 'active' && s.plan === 'yearly').length})`}
                  </option>
                  <option value="free">
                    {adminLang === 'vi' ? `Free (${freeAccounts.length})` : `Free (${freeAccounts.length})`}
                  </option>
                  <option value="expired">
                    {adminLang === 'vi'
                      ? `Hết hạn (${subscribers.filter((s) => s.status !== 'active').length})`
                      : `Expired (${subscribers.filter((s) => s.status !== 'active').length})`}
                  </option>
                </select>
              </div>
            </div>

            {/* Accounts Table */}
            <div className="rounded-3xl bg-[#0e0722] border border-white/10 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-white/5 border-b border-white/10 text-gray-400 font-mono">
                    <tr>
                      <th className="py-3.5 px-4 whitespace-nowrap">{adminLang === 'vi' ? 'KHÓA ẨN DANH' : 'ANONYMOUS KEY'}</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">{adminLang === 'vi' ? 'TÀI KHOẢN LIÊN KẾT' : 'LINKED USER'}</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">{adminLang === 'vi' ? 'NGÀY ĐĂNG KÝ' : 'REGISTERED DATE'}</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">{adminLang === 'vi' ? 'HẠN DÙNG' : 'EXPIRATION'}</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">{adminLang === 'vi' ? 'GÓI & TRẠNG THÁI' : 'PLAN & STATUS'}</th>
                      <th className="py-3.5 px-4 text-right whitespace-nowrap">{adminLang === 'vi' ? 'THAO TÁC' : 'ACTION'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {[...subscribers, ...freeAccounts]
                      .filter((s) => {
                        if (filterSubStatus === 'active_monthly' && !(s.status === 'active' && s.plan === 'monthly')) return false;
                        if (filterSubStatus === 'active_yearly' && !(s.status === 'active' && s.plan === 'yearly')) return false;
                        if (filterSubStatus === 'free' && s.status !== 'free') return false;
                        if (filterSubStatus === 'expired' && (s.status === 'active' || s.status === 'free')) return false;
                        if (!searchSub.trim()) return true;
                        const q = searchSub.toLowerCase();
                        return (
                          s.anonymousKey.toLowerCase().includes(q) ||
                          (s.username && s.username.toLowerCase().includes(q))
                        );
                      })
                      .map((sub) => (
                        <tr key={sub.id} className="hover:bg-white/[0.02] transition-colors">
                          <td className="py-3.5 px-4 font-mono font-bold text-purple-300 whitespace-nowrap">
                            {sub.anonymousKey}
                          </td>
                          <td className="py-3.5 px-4 text-gray-300 whitespace-nowrap">
                            {sub.username ? (
                              <span className="font-semibold text-white">@{sub.username}</span>
                            ) : (
                              <span className="text-gray-500 italic">
                                {adminLang === 'vi' ? 'Chưa liên kết' : 'Not linked'}
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 font-mono text-gray-400 text-[11px] whitespace-nowrap">
                            {sub.registeredAt}
                          </td>
                          <td className="py-3.5 px-4 font-mono text-gray-400 text-[11px] whitespace-nowrap">
                            {sub.expiresAt}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            {sub.status === 'active' ? (
                              sub.plan === 'yearly' ? (
                                <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold text-[11px]">
                                  Plus Year
                                </span>
                              ) : (
                                <span className="px-2.5 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30 font-bold text-[11px]">
                                  Plus Month
                                </span>
                              )
                            ) : sub.status === 'free' ? (
                              <span className="px-2.5 py-0.5 rounded-full bg-sky-500/20 text-sky-300 border border-sky-500/30 font-bold text-[11px]">
                                Free
                              </span>
                            ) : (
                              <span className="px-2.5 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30 font-bold text-[11px]">
                                Expired
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-right space-x-2">
                            {sub.status === 'free' ? (
                              <span className="text-[11px] text-gray-500 italic">
                                {adminLang === 'vi' ? 'Tài khoản Free' : 'Free tier'}
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={async () => {
                                  const res = await runAdminAction('toggle_subscriber', { subId: sub.id });
                                  if (res?.ok && Array.isArray(res.subscribers)) {
                                    setSubscribers(res.subscribers);
                                    showToast(
                                      adminLang === 'vi'
                                        ? `Đã thay đổi trạng thái của ${sub.anonymousKey}!`
                                        : `Updated status for ${sub.anonymousKey}!`
                                    );
                                  }
                                }}
                                className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-gray-300 hover:text-white text-[11px] cursor-pointer"
                              >
                                {sub.status === 'active'
                                  ? (adminLang === 'vi' ? 'Tạm khóa' : 'Suspend')
                                  : (adminLang === 'vi' ? 'Kích hoạt lại' : 'Reactivate')}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ============================================================== */}
        {/* TAB 4: AFFILIATE COMMISSION TRACKING */}
        {/* ============================================================== */}
        {activeTab === 'affiliate' && (
          <div className="space-y-6 animate-in fade-in duration-200">
            <div className="p-5 rounded-3xl bg-gradient-to-r from-purple-950/60 via-[#160a2b] to-[#0d071f] border border-purple-500/30 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-white">
                  {adminLang === 'vi'
                    ? 'Doanh Số Tiếp Thị Liên Kết'
                    : 'Affiliate Revenue Performance'}
                </h3>
                <p className="text-xs text-gray-400">
                  {adminLang === 'vi'
                    ? 'Hệ thống ghi nhận lượt chuyển đổi từ các sản phẩm gợi ý tại Khối 6 (Trà thảo mộc, Đồng hồ ADHD, Nến thơm, Sách tâm lý).'
                    : 'Conversion tracking for recommended physical products from Block 6 (Herbal tea, ADHD timer, scented candles, psychology books).'}
                </p>
              </div>
              <div className="text-right">
                <span className="text-xs text-gray-400 block font-mono">
                  {adminLang === 'vi' ? 'Tổng hoa hồng ước tính:' : 'Estimated Total Commission:'}
                </span>
                <span className="text-2xl font-extrabold text-brand-teal font-mono">
                  {financialSummary.totalAffiliateCommission.toLocaleString()} đ
                </span>
              </div>
            </div>

            {/* Affiliate Products Table */}
            <div className="rounded-3xl bg-[#0e0722] border border-white/10 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-white/5 border-b border-white/10 text-gray-400 font-mono">
                    <tr>
                      <th className="py-3.5 px-4">{adminLang === 'vi' ? 'TÊN SẢN PHẨM TIẾP THỊ' : 'AFFILIATE PRODUCT'}</th>
                      <th className="py-3.5 px-4">{adminLang === 'vi' ? 'SÀN THƯƠNG MẠI' : 'PLATFORM'}</th>
                      <th className="py-3.5 px-4 text-center">{adminLang === 'vi' ? 'LƯỢT CLICKS' : 'CLICKS'}</th>
                      <th className="py-3.5 px-4 text-center">{adminLang === 'vi' ? 'ĐƠN HÀNG ƯỚC TÍNH' : 'EST. ORDERS'}</th>
                      <th className="py-3.5 px-4 text-right">{adminLang === 'vi' ? 'TỔNG GMV' : 'TOTAL GMV'}</th>
                      <th className="py-3.5 px-4 text-right">{adminLang === 'vi' ? 'HOA HỒNG NHẬN (8-10%)' : 'COMMISSION (8-10%)'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {affiliateProducts.length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-10 px-4 text-center text-gray-500 italic">
                          {adminLang === 'vi'
                            ? 'Chưa có lượt click nào vào sản phẩm gợi ý. Khi khách bấm "Xem gợi ý", dữ liệu sẽ hiện ở đây.'
                            : 'No affiliate clicks yet. Data appears here once visitors click a recommended product.'}
                        </td>
                      </tr>
                    )}
                    {affiliateProducts.map((prod) => (
                      <tr key={prod.id} className="hover:bg-white/[0.02] transition-colors">
                        <td className="py-3.5 px-4 font-bold text-white">
                          {prod.productName}
                        </td>
                        <td className="py-3.5 px-4">
                          <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${
                            prod.retailer === 'Shopee'
                              ? 'bg-orange-500/20 text-orange-300 border border-orange-500/30'
                              : prod.retailer === 'Lazada'
                              ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                              : 'bg-gray-500/20 text-gray-300 border border-gray-500/30'
                          }`}>
                            {prod.retailer}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-center font-mono font-bold text-purple-300">
                          {prod.clicks}
                        </td>
                        <td className="py-3.5 px-4 text-center font-mono font-bold text-emerald-400">
                          {prod.estimatedOrders}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-gray-300">
                          {prod.estimatedGmv.toLocaleString()} đ
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono font-extrabold text-teal-300">
                          +{prod.estimatedCommission.toLocaleString()} đ
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ============================================================== */}
        {/* TAB 5: TRAFFIC & CONVERSION FUNNEL (REAL-TIME LIVE DATA) */}
        {/* ============================================================== */}
        {activeTab === 'traffic' && (
          <div className="space-y-6 animate-in fade-in duration-200">
            {/* Conversion Funnel Visualization */}
            <div className="p-6 rounded-3xl bg-[#0e0722] border border-white/10 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-white">
                    {adminLang === 'vi' ? 'Phễu Chuyển Đổi Người Dùng' : 'Live Conversion Funnel'}
                  </h3>
                  <p className="text-xs text-gray-400">
                    {adminLang === 'vi'
                      ? 'Dữ liệu đo lường thực tế từ các phiên truy cập và hoàn thành test của người dùng trên web'
                      : 'Live measured metrics from user sessions and test completion on the platform'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowFunnelChart((prev) => !prev)}
                  className="px-3.5 py-1.5 rounded-xl bg-purple-600/30 hover:bg-purple-600/50 border border-purple-500/40 text-purple-200 text-xs font-semibold transition-all flex items-center gap-1.5 self-start sm:self-auto cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>
                    {showFunnelChart
                      ? (adminLang === 'vi' ? 'Ẩn Phễu Trực Quan' : 'Hide Visual Funnel')
                      : (adminLang === 'vi' ? 'Xem Phễu Trực Quan' : 'View Visual Funnel')}
                  </span>
                </button>
              </div>

              {(() => {
                const livePageviews = liveData.pageviews || 0;
                const liveUnique = liveData.uniqueVisitors || 0;
                const liveDass = liveData.testsCompleted['dass-21'] || 0;
                const liveAdhd = liveData.testsCompleted['adhd'] || 0;
                const liveEysenck = liveData.testsCompleted['eysenck'] || 0;
                const liveBfi = liveData.testsCompleted['bfi-44'] || 0;
                const totalTests = liveDass + liveAdhd + liveEysenck + liveBfi;
                const aiCount = liveData.totalAiQuestionsAsked || 0;
                const upgradeClicks = liveData.upgradeClicks || 0;
                const paidCount = Math.max(
                  liveData.paymentsSuccess || 0,
                  transactions.filter((t) => t.status === 'matched').length
                );
                const baseTop = Math.max(1, livePageviews);
                const startedTests = Math.max(totalTests, liveData.testsStarted || 0);
                const completionRate = startedTests > 0 ? Math.min(100, Math.round((totalTests / startedTests) * 100)) : 0;
                const conversionRate = upgradeClicks > 0 ? Math.min(100, Math.round((paidCount / upgradeClicks) * 100)) : 0;

                const funnelSteps = [
                  {
                    label: adminLang === 'vi' ? '1. Lượt Xem Trang' : '1. Pageviews',
                    count: livePageviews,
                    pct: 100,
                    color: 'from-slate-500 to-slate-400'
                  },
                  {
                    label: adminLang === 'vi' ? '2. Bắt Đầu Làm Test' : '2. Tests Started',
                    count: startedTests,
                    pct: Math.min(100, Math.round((startedTests / baseTop) * 100)),
                    color: 'from-purple-600 to-purple-400'
                  },
                  {
                    label: adminLang === 'vi' ? '3. Hoàn Thành Bài Test' : '3. Tests Completed',
                    count: totalTests,
                    pct: Math.min(100, Math.round((totalTests / baseTop) * 100)),
                    color: 'from-teal-500 to-cyan-400'
                  },
                  {
                    label: adminLang === 'vi' ? '4. Hỏi Đáp AI' : '4. AI Queries',
                    count: aiCount,
                    pct: Math.min(100, Math.round((aiCount / baseTop) * 100)),
                    color: 'from-amber-500 to-yellow-400'
                  },
                  {
                    label: adminLang === 'vi' ? '5. Chuyển Khoản Thành Công' : '5. Paid Upgrades',
                    count: paidCount,
                    pct: Math.min(100, Math.round((paidCount / baseTop) * 100)),
                    color: 'from-emerald-500 to-green-400'
                  }
                ];

                return (
                  <div className="space-y-5">
                    <div className="grid grid-cols-1 md:grid-cols-5 gap-3 pt-2 text-center">
                      <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/5 space-y-1">
                        <span className="text-[10px] text-gray-400 uppercase tracking-wider block font-mono">
                          {adminLang === 'vi' ? '1. Lượt Xem Trang' : '1. Pageviews'}
                        </span>
                        <span className="text-xl font-extrabold text-white">{livePageviews.toLocaleString()}</span>
                        <span className="text-[10px] text-gray-500 block">
                          {liveUnique.toLocaleString()} {adminLang === 'vi' ? 'khách truy cập' : 'unique visitors'}
                        </span>
                      </div>

                      <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/5 space-y-1">
                        <span className="text-[10px] text-gray-400 uppercase tracking-wider block font-mono">
                          {adminLang === 'vi' ? '2. Bắt Đầu Làm Test' : '2. Tests Started'}
                        </span>
                        <span className="text-xl font-extrabold text-purple-300">
                          {startedTests.toLocaleString()}
                        </span>
                        <span className="text-[10px] text-purple-400 block">
                          {Math.min(100, Math.round((startedTests / baseTop) * 100))}% {adminLang === 'vi' ? 'tỷ lệ' : 'rate'}
                        </span>
                      </div>

                      <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/5 space-y-1">
                        <span className="text-[10px] text-gray-400 uppercase tracking-wider block font-mono">
                          {adminLang === 'vi' ? '3. Hoàn Thành Bài Test' : '3. Tests Completed'}
                        </span>
                        <span className="text-xl font-extrabold text-teal-300">{totalTests.toLocaleString()}</span>
                        <span className="text-[10px] text-teal-400 block">
                          {adminLang === 'vi' ? '4 bài chuẩn hóa' : '4 Standardized Tests'}
                        </span>
                      </div>

                      <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/5 space-y-1">
                        <span className="text-[10px] text-gray-400 uppercase tracking-wider block font-mono">
                          {adminLang === 'vi' ? '4. Hỏi Đáp AI' : '4. AI Queries'}
                        </span>
                        <span className="text-xl font-extrabold text-amber-300">
                          {aiCount.toLocaleString()}
                        </span>
                        <span className="text-[10px] text-amber-400 block">
                          {adminLang === 'vi' ? 'lượt tương tác' : 'interactions'}
                        </span>
                      </div>

                      <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 space-y-1">
                        <span className="text-[10px] text-emerald-300 uppercase tracking-wider block font-mono">
                          {adminLang === 'vi' ? '5. Chuyển Khoản Xong' : '5. Paid Upgrades'}
                        </span>
                        <span className="text-xl font-extrabold text-emerald-300">{paidCount}</span>
                        <span className="text-[10px] text-emerald-400 block">PayOS VietQR</span>
                      </div>
                    </div>

                    {/* Funnel Rates Summary Cards */}
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-center">
                      <div className="p-3.5 rounded-2xl bg-black/40 border border-teal-500/25 space-y-0.5">
                        <span className="text-[10px] text-gray-400 font-mono uppercase">
                          {adminLang === 'vi' ? 'Completion Rate' : 'Completion Rate'}
                        </span>
                        <div className="text-lg font-extrabold text-teal-300">{completionRate}%</div>
                        <span className="text-[10px] text-gray-500">{totalTests}/{startedTests}</span>
                      </div>
                      <div className="p-3.5 rounded-2xl bg-black/40 border border-purple-500/25 space-y-0.5">
                        <span className="text-[10px] text-gray-400 font-mono uppercase">
                          {adminLang === 'vi' ? 'AI Engagement' : 'AI Engagement'}
                        </span>
                        <div className="text-lg font-extrabold text-purple-300">{aiCount}</div>
                        <span className="text-[10px] text-gray-500">{adminLang === 'vi' ? 'lượt hỏi AI' : 'AI turns'}</span>
                      </div>
                      <div className="p-3.5 rounded-2xl bg-black/40 border border-amber-500/25 space-y-0.5">
                        <span className="text-[10px] text-gray-400 font-mono uppercase">
                          {adminLang === 'vi' ? 'Upgrade Clicks' : 'Upgrade Clicks'}
                        </span>
                        <div className="text-lg font-extrabold text-amber-300">{upgradeClicks}</div>
                        <span className="text-[10px] text-gray-500">{adminLang === 'vi' ? 'bấm nâng cấp' : 'upgrade clicks'}</span>
                      </div>
                      <div className="p-3.5 rounded-2xl bg-black/40 border border-emerald-500/25 space-y-0.5">
                        <span className="text-[10px] text-gray-400 font-mono uppercase">
                          {adminLang === 'vi' ? 'Conversion Rate' : 'Conversion Rate'}
                        </span>
                        <div className="text-lg font-extrabold text-emerald-300">{conversionRate}%</div>
                        <span className="text-[10px] text-gray-500">{paidCount}/{upgradeClicks || 0}</span>
                      </div>
                    </div>

                    {showFunnelChart && (
                      <div className="p-5 rounded-2xl bg-black/40 border border-purple-500/30 space-y-3 animate-in fade-in duration-200">
                        <div className="flex items-center justify-between text-xs pb-1 border-b border-white/10">
                          <span className="font-bold text-purple-200">
                            {adminLang === 'vi' ? 'Biểu Đồ Phễu Chuyển Đổi Trực Quan' : 'Visual Conversion Funnel'}
                          </span>
                          <span className="font-mono text-[11px] text-gray-400">
                            {adminLang === 'vi' ? 'Tỷ lệ theo Lượt Xem Trang' : 'Conversion vs Pageviews'}
                          </span>
                        </div>
                        <div className="space-y-3 pt-1">
                          {funnelSteps.map((step) => {
                            const widthPct = Math.max(8, step.pct);
                            return (
                              <div key={step.label} className="space-y-1">
                                <div className="flex items-center justify-between text-[11px]">
                                  <span className="font-semibold text-gray-200">{step.label}</span>
                                  <span className="font-mono text-gray-300">
                                    <strong className="text-white">{step.count.toLocaleString()}</strong> ({step.pct}%)
                                  </span>
                                </div>
                                <div className="w-full h-7 rounded-xl bg-white/[0.04] flex items-center justify-center p-1 overflow-hidden">
                                  <div
                                    className={`h-full rounded-lg bg-gradient-to-r ${step.color} transition-all duration-500 shadow-md`}
                                    style={{ width: `${widthPct}%` }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* Test Popularity Breakdown */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {(() => {
                const liveDass = liveData.testsCompleted['dass-21'] || 0;
                const liveAdhd = liveData.testsCompleted['adhd'] || 0;
                const liveEysenck = liveData.testsCompleted['eysenck'] || 0;
                const liveBfi = liveData.testsCompleted['bfi-44'] || 0;
                const totalTests = Math.max(1, liveDass + liveAdhd + liveEysenck + liveBfi);

                const pDass = ((liveDass / totalTests) * 100).toFixed(1);
                const pAdhd = ((liveAdhd / totalTests) * 100).toFixed(1);
                const pEysenck = ((liveEysenck / totalTests) * 100).toFixed(1);
                const pBfi = ((liveBfi / totalTests) * 100).toFixed(1);

                return (
                  <div className="p-6 rounded-3xl bg-[#0e0722] border border-white/10 space-y-3">
                    <h4 className="text-sm font-bold text-white">
                      {adminLang === 'vi' ? 'Thống Kê 4 Bài Trắc Nghiệm Tâm Lý Chuẩn Hóa' : 'Psychological Assessment Distribution'}
                    </h4>
                    <div className="space-y-3 text-xs pt-1">
                      <div>
                        <div className="flex justify-between font-semibold pb-1">
                          <span>
                            {adminLang === 'vi'
                              ? '1. Thang đo DASS-21 (Trầm cảm, Lo âu, Căng thẳng)'
                              : '1. DASS-21 Scale (Depression, Anxiety, Stress)'}
                          </span>
                          <span className="font-mono text-purple-300">
                            {liveDass} {adminLang === 'vi' ? 'lượt' : 'takes'} ({pDass}%)
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
                          <div className="h-full bg-purple-500 rounded-full" style={{ width: `${pDass}%` }} />
                        </div>
                      </div>

                      <div>
                        <div className="flex justify-between font-semibold pb-1">
                          <span>
                            {adminLang === 'vi'
                              ? '2. Sàng lọc ADHD Người Lớn (ASRS v1.1)'
                              : '2. Adult ADHD Screener (ASRS v1.1)'}
                          </span>
                          <span className="font-mono text-cyan-300">
                            {liveAdhd} {adminLang === 'vi' ? 'lượt' : 'takes'} ({pAdhd}%)
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
                          <div className="h-full bg-cyan-500 rounded-full" style={{ width: `${pAdhd}%` }} />
                        </div>
                      </div>

                      <div>
                        <div className="flex justify-between font-semibold pb-1">
                          <span>
                            {adminLang === 'vi'
                              ? '3. Khí chất Sinh học Eysenck (EPI-57)'
                              : '3. Eysenck Biological Temperament (EPI-57)'}
                          </span>
                          <span className="font-mono text-amber-300">
                            {liveEysenck} {adminLang === 'vi' ? 'lượt' : 'takes'} ({pEysenck}%)
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
                          <div className="h-full bg-amber-500 rounded-full" style={{ width: `${pEysenck}%` }} />
                        </div>
                      </div>

                      <div>
                        <div className="flex justify-between font-semibold pb-1">
                          <span>
                            {adminLang === 'vi'
                              ? '4. Năm Yếu Tố Nhân Cách Big Five (BFI-44)'
                              : '4. Big Five Personality Traits (BFI-44)'}
                          </span>
                          <span className="font-mono text-teal-300">
                            {liveBfi} {adminLang === 'vi' ? 'lượt' : 'takes'} ({pBfi}%)
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
                          <div className="h-full bg-teal-500 rounded-full" style={{ width: `${pBfi}%` }} />
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              <div className="p-6 rounded-3xl bg-[#0e0722] border border-white/10 space-y-3">
                <h4 className="text-sm font-bold text-white">
                  {adminLang === 'vi' ? 'Chỉ Số Tương Tác Nghiên Cứu & Affiliate' : 'Interaction & Affiliate Metrics'}
                </h4>
                <div className="space-y-3 text-xs pt-1">
                  <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/5 flex items-center justify-between">
                    <div>
                      <span className="font-bold text-white block">
                        {adminLang === 'vi' ? 'Tổng câu hỏi AI đã phục vụ' : 'Total AI Questions Served'}
                      </span>
                      <span className="text-[11px] text-gray-400">
                        {adminLang === 'vi' ? 'Bao gồm Free Turns và Plus Unlimited' : 'Free and Plus unlimited queries'}
                      </span>
                    </div>
                    <span className="font-mono font-bold text-lg text-teal-300">
                      {liveData.totalAiQuestionsAsked.toLocaleString()}
                    </span>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/5 flex items-center justify-between">
                    <div>
                      <span className="font-bold text-white block">
                        {adminLang === 'vi' ? 'Tổng lượt click sản phẩm Affiliate' : 'Affiliate Product Clicks'}
                      </span>
                      <span className="text-[11px] text-gray-400">
                        {adminLang === 'vi' ? 'Click gợi ý trà thảo mộc, nến, sách tại Khối 6' : 'Safe Next-Step sensory & mindfulness items'}
                      </span>
                    </div>
                    <span className="font-mono font-bold text-lg text-purple-300">
                      {Object.values(liveData.affiliateClicks).reduce((a, b) => a + b, 0).toLocaleString()}
                    </span>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/5 flex items-center justify-between">
                    <div>
                      <span className="font-bold text-white block">
                        {adminLang === 'vi' ? 'Khách truy cập độc nhất (Unique Visitors)' : 'Unique Visitors'}
                      </span>
                      <span className="text-[11px] text-gray-400">
                        {adminLang === 'vi' ? 'Phân biệt theo phiên trình duyệt' : 'Deduplicated browser sessions'}
                      </span>
                    </div>
                    <span className="font-mono font-bold text-lg text-amber-300">
                      {liveData.uniqueVisitors.toLocaleString()}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ============================================================== */}
        {/* TAB 6: GATEWAY SETTINGS & BANK CONFIG */}
        {/* ============================================================== */}
        {activeTab === 'settings' && (
          <div className="space-y-6 w-full animate-in fade-in duration-200">
            {/* Header Title & Subtitle */}
            <div className="p-6 rounded-3xl bg-[#0e0722] border border-white/10 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold text-white flex items-center gap-2.5">
                  <Building2 className="w-5 h-5 text-teal-300" />
                  <span>
                    {adminLang === 'vi'
                      ? 'Cài Đặt Ngân Hàng Thụ Hưởng'
                      : 'Receiving Bank Management'}
                  </span>
                </h3>
                <p className="text-xs text-gray-400 mt-1">
                  {adminLang === 'vi'
                    ? 'Tài khoản thụ hưởng nhận tiền khi khách hàng nâng cấp gói PsyQuizz Plus qua PayOS VietQR.'
                    : 'Recipient account for automated transfers when users upgrade to PsyQuizz Plus via PayOS VietQR.'}
                </p>
              </div>

              {readiness && (
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                  <span
                    className={`px-3 py-1 rounded-full border font-bold ${
                      readiness.cloudConfigured
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                    }`}
                  >
                    {readiness.cloudConfigured
                      ? (adminLang === 'vi' ? '● Cloud DB Đã Kết Nối' : '● Cloud DB Connected')
                      : (adminLang === 'vi' ? '○ Chưa gắn Cloud DB (Vercel KV/Redis)' : '○ Cloud DB Not Configured')}
                  </span>

                  <span
                    className={`px-3 py-1 rounded-full border font-bold ${
                      readiness.payosConfigured
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                    }`}
                  >
                    {readiness.payosConfigured
                      ? (adminLang === 'vi' ? '● PayOS Đã Kết Nối' : '● PayOS Connected')
                      : (adminLang === 'vi' ? '○ Chưa cài PAYOS Keys' : '○ Missing PAYOS Keys')}
                  </span>

                  <span
                    className={`px-3 py-1 rounded-full border font-bold ${
                      readiness.geminiConfigured
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                    }`}
                  >
                    {readiness.geminiConfigured
                      ? (adminLang === 'vi' ? '● Gemini AI Sẵn Sàng' : '● Gemini AI Ready')
                      : (adminLang === 'vi' ? '○ Chưa cài GEMINI_API_KEY' : '○ Missing GEMINI_API_KEY')}
                  </span>
                </div>
              )}
            </div>

            {/* Bank Details & Pricing Configuration (Full Width) */}
            <div className="rounded-3xl bg-[#0e0722] border border-white/10 p-6 flex flex-col justify-between space-y-6">
              {/* Bank Account Fields */}
              <div className="space-y-4">
                <h4 className="text-xs font-bold text-gray-300 uppercase tracking-wider font-mono border-b border-white/10 pb-2">
                  {adminLang === 'vi' ? 'Thông Tin Tài Khoản Thụ Hưởng' : 'Receiving Bank Details'}
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div className="space-y-1.5">
                    <label className="text-gray-300 font-semibold block">
                      {adminLang === 'vi' ? 'Ngân Hàng Thụ Hưởng' : 'Receiving Bank'}
                    </label>
                    <select
                      value={bankConfig.bankCode}
                      onChange={(e) => {
                        configDirtyRef.current = true;
                        setBankConfig({ ...bankConfig, bankCode: e.target.value });
                      }}
                      className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2.5 text-white focus:outline-none focus:border-purple-400"
                    >
                      <option value="BIDV">BIDV (Ngân hàng TMCP Đầu tư và Phát triển Việt Nam)</option>
                      <option value="VPBank">VPBank (Ngân hàng TMCP Việt Nam Thịnh Vượng)</option>
                      <option value="MB">MBBank (Ngân hàng Quân Đội)</option>
                      <option value="VCB">Vietcombank (Ngoại thương)</option>
                      <option value="TCB">Techcombank (Kỹ thương)</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-gray-300 font-semibold block">
                      {adminLang === 'vi' ? 'Số Tài Khoản Nhận Tiền' : 'Account Number'}
                    </label>
                    <input
                      type="text"
                      value={bankConfig.accountNumber}
                      onChange={(e) => {
                        configDirtyRef.current = true;
                        setBankConfig({ ...bankConfig, accountNumber: e.target.value });
                      }}
                      className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2.5 text-white font-mono focus:outline-none focus:border-purple-400"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-gray-300 font-semibold block">
                      {adminLang === 'vi' ? 'Tên Chủ Tài Khoản (Không dấu)' : 'Account Holder (Uppercase)'}
                    </label>
                    <input
                      type="text"
                      value={bankConfig.accountHolder}
                      onChange={(e) => {
                        configDirtyRef.current = true;
                        setBankConfig({ ...bankConfig, accountHolder: e.target.value.toUpperCase() });
                      }}
                      className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2.5 text-white font-mono focus:outline-none focus:border-purple-400"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-gray-300 font-semibold block">
                      Webhook Destination URL (PayOS / Vercel)
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        readOnly
                        value={`${webhookOrigin}/api/webhook/payos`}
                        className="flex-1 bg-black/60 border border-purple-500/30 rounded-xl px-3 py-2.5 text-teal-300 font-mono text-[11px]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(`${webhookOrigin}/api/webhook/payos`);
                          showToast(adminLang === 'vi' ? 'Đã chép link Webhook URL!' : 'Webhook URL copied!');
                        }}
                        className="p-2.5 rounded-xl bg-purple-500/20 hover:bg-purple-500/30 border border-purple-500/30 text-purple-200 cursor-pointer shrink-0"
                        title="Copy Webhook URL"
                      >
                        <Copy className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Pricing Configuration */}
              <div className="space-y-4 pt-4 border-t border-white/10">
                <h4 className="text-xs font-bold text-gray-300 uppercase tracking-wider font-mono">
                  {adminLang === 'vi' ? 'Cấu Hình Giá Bán Gói Premium' : 'Premium Pricing Configuration'}
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="space-y-1.5">
                    <label className="text-gray-400 block">
                      {adminLang === 'vi' ? 'Gói Tháng (VNĐ)' : 'Monthly Plan'}
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={bankConfig.monthlyPrice || ''}
                      onChange={(e) => {
                        configDirtyRef.current = true;
                        const val = e.target.value === '' ? 0 : Math.max(0, Math.floor(Number(e.target.value)));
                        setBankConfig({ ...bankConfig, monthlyPrice: val });
                      }}
                      className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2.5 text-white font-mono focus:outline-none focus:border-purple-400"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-gray-400 block">
                      {adminLang === 'vi' ? 'Gói 1 Năm (VNĐ)' : 'Yearly Plan'}
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={bankConfig.yearlyPrice || ''}
                      onChange={(e) => {
                        configDirtyRef.current = true;
                        const val = e.target.value === '' ? 0 : Math.max(0, Math.floor(Number(e.target.value)));
                        setBankConfig({ ...bankConfig, yearlyPrice: val });
                      }}
                      className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2.5 text-white font-mono focus:outline-none focus:border-purple-400"
                    />
                  </div>
                </div>

                <div className="pt-2 flex justify-end">
                  <button
                    type="button"
                    onClick={async () => {
                      if (bankConfig.monthlyPrice <= 0 || bankConfig.yearlyPrice <= 0) {
                        showToast(
                          adminLang === 'vi'
                            ? 'Giá bán các gói phải lớn hơn 0đ!'
                            : 'All plan prices must be greater than 0!'
                        );
                        return;
                      }
                      const res = await runAdminAction('save_config', { bankConfig });
                      if (res?.ok && res?.pricingConfig) {
                        configDirtyRef.current = false;
                        savePricingConfig(res.pricingConfig);
                      }
                      showToast(
                        adminLang === 'vi'
                          ? 'Đã lưu cấu hình tài khoản ngân hàng và cập nhật giá bán toàn hệ thống!'
                          : 'Bank settings and system pricing saved successfully!'
                      );
                    }}
                    className="px-6 py-2.5 rounded-xl bg-teal-500 hover:bg-teal-400 text-black font-bold text-xs shadow-lg transition-all cursor-pointer"
                  >
                    {adminLang === 'vi' ? 'Lưu Cấu Hình' : 'Save Configuration'}
                  </button>
                </div>
              </div>
            </div>

            {/* Full-width Danger / Reset Card */}
            <div className="p-6 rounded-3xl bg-[#0e0722] border border-rose-500/20 space-y-3">
              <h4 className="text-xs font-bold text-rose-300 uppercase tracking-wider font-mono">
                {adminLang === 'vi' ? 'Khởi Tạo Lại Dữ Liệu' : 'Wipe & Reset System Data'}
              </h4>
              <p className="text-xs text-gray-400 leading-relaxed max-w-3xl">
                {adminLang === 'vi'
                  ? 'Xóa sạch toàn bộ giao dịch, tài khoản giả lập và lượt tương tác telemetry trên Cloud DB & trình duyệt, đưa hệ thống về trạng thái mới toanh 100%.'
                  : 'Wipe all mock transactions, test subscriptions, and telemetry metrics across Cloud DB to start 100% fresh.'}
              </p>
              <button
                type="button"
                onClick={async () => {
                  await runAdminAction('reset_all');
                  const clean = resetAllSystemTelemetry();
                  setLiveData(clean);
                  setTransactions([]);
                  setSubscribers([]);
                  setAffiliateProducts([]);
                  setAiTokensCost(0);
                  setHostingCost(0);
                  if (typeof window !== 'undefined') {
                    localStorage.removeItem('psyquizz_admin_outflow_ai');
                    localStorage.removeItem('psyquizz_admin_outflow_hosting');
                  }
                  showToast(adminLang === 'vi' ? 'Đã xóa toàn bộ dữ liệu giả lập và đặt lại hệ thống về mới toanh 100%!' : 'System completely reset to clean state (0 everywhere)!');
                }}
                className="px-5 py-2.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 font-bold text-xs transition-all cursor-pointer"
              >
                {adminLang === 'vi' ? 'Xóa Toàn Bộ Data Giả Lập & Reset Về Mới Toanh' : 'Reset Everything to Clean Slate'}
              </button>
            </div>
          </div>
        )}

      </div>

      {/* ============================================================== */}
      {/* MODAL: SIMULATE VIETQR PAYMENT TEST FOR ADMIN */}
      {/* ============================================================== */}
      {showSimulateModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200"
          onClick={() => setShowSimulateModal(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-[#12082b] border border-purple-500/40 p-6 sm:p-7 text-white shadow-2xl space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <QrCode className="w-5 h-5 text-teal-300" />
                <h3 className="text-base font-bold text-white">
                  {adminLang === 'vi' ? 'Mô Phỏng Chuyển Khoản Ngân Hàng' : 'Simulate Bank Transfer'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowSimulateModal(false)}
                className="p-1 rounded-full text-gray-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-gray-300">
              {adminLang === 'vi'
                ? 'Công cụ dành cho Admin kiểm tra tính năng Webhook: Khi một khách chuyển khoản qua VietQR, hệ thống sẽ tự động bóc tách Anonymous Key và kích hoạt Plus ngay tức thì.'
                : 'Admin testing tool for Webhook reconciliation: When a user pays via VietQR, system parses Anonymous Key and activates Plus immediately.'}
            </p>

            <div className="space-y-3 text-xs">
              <div className="space-y-1">
                <label className="text-gray-300 font-semibold">
                  {adminLang === 'vi' ? 'Khóa Ẩn Danh Cần Mua (Anonymous Key)' : 'Target Anonymous Key'}
                </label>
                <input
                  type="text"
                  value={simKey}
                  onChange={(e) => setSimKey(e.target.value)}
                  className="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-white font-mono uppercase"
                />
              </div>

              <div className="space-y-1">
                <label className="text-gray-300 font-semibold">
                  {adminLang === 'vi' ? 'Số tiền chuyển khoản' : 'Transfer Amount'}
                </label>
                <select
                  value={simAmount}
                  onChange={(e) => setSimAmount(Number(e.target.value))}
                  className="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-white font-mono"
                >
                  <option value={49000}>49,000 đ ({adminLang === 'vi' ? 'Gói 1 Tháng' : 'Monthly Plan'})</option>
                  <option value={299000}>299,000 đ ({adminLang === 'vi' ? 'Gói 1 Năm' : 'Yearly Plan'})</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-gray-300 font-semibold">
                  {adminLang === 'vi' ? 'App Ngân hàng chuyển' : 'Sending Bank App'}
                </label>
                <select
                  value={simGateway}
                  onChange={(e) => setSimGateway(e.target.value as any)}
                  className="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-white"
                >
                  <option value="MBBank">MBBank</option>
                  <option value="Vietcombank">Vietcombank</option>
                  <option value="Techcombank">Techcombank</option>
                </select>
              </div>

              <div className="p-3 rounded-xl bg-purple-500/10 border border-purple-500/20 text-[11px] text-purple-200">
                <strong>{adminLang === 'vi' ? 'Nội dung chuyển khoản mô phỏng:' : 'Simulated Transfer Memo:'}</strong>{' '}
                <span className="font-mono text-white">PsyQuizz {simKey.trim().toUpperCase().replace(/^PQ-/, '')} NANG CAP PREMIUM</span>
              </div>
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowSimulateModal(false)}
                className="px-4 py-2 rounded-xl bg-white/10 text-gray-300 hover:text-white text-xs cursor-pointer"
              >
                {adminLang === 'vi' ? 'Hủy' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={handleSimulatePayment}
                className="px-5 py-2 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-500 hover:from-teal-400 hover:to-emerald-400 text-white font-bold text-xs shadow-md cursor-pointer"
              >
                {adminLang === 'vi' ? 'Bắn Webhook Khớp Tiền Ngay' : 'Trigger Webhook & Match'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
