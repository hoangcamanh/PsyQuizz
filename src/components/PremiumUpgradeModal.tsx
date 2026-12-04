'use client';

import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, ExternalLink, Loader2, Check, Copy } from 'lucide-react';
import { useAnonymous } from '@/context/AnonymousContext';
import { useTranslation } from '@/i18n/I18nContext';
import { trackLiveEvent } from '@/lib/realtimeAnalytics';
import { getPricingConfig, savePricingConfig, SystemPricingConfig } from '@/config/pricing';

interface PremiumUpgradeModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface PayOSData {
  checkoutUrl: string;
  qrCode: string;
  qrImageUrl: string | null;
  orderCode: number;
  amount: number;
  accountNumber?: string;
  accountName?: string;
  description?: string;
}

export default function PremiumUpgradeModal({ isOpen, onClose }: PremiumUpgradeModalProps) {
  const { anonymousKey, isPlus, verifyEntitlement } = useAnonymous();
  const { locale } = useTranslation();
  const isVi = locale === 'vi';

  const [pricingConfig, setPricingConfig] = useState<SystemPricingConfig>(() => getPricingConfig());
  const [upgradePlan, setUpgradePlan] = useState<'monthly' | 'yearly'>('monthly');
  const [paymentLoading, setPaymentLoading] = useState(false);
  const [payosData, setPayosData] = useState<PayOSData | null>(null);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [paySuccessMsg, setPaySuccessMsg] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    setPricingConfig(getPricingConfig());

    if (!isOpen) {
      setPayosData(null);
      setPaymentError(null);
      setPaymentLoading(false);
      return;
    }

    fetch('/api/config', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.pricingConfig) {
          setPricingConfig(data.pricingConfig);
          savePricingConfig(data.pricingConfig);
        }
      })
      .catch(() => {});
  }, [isOpen]);

  const planAmount = upgradePlan === 'monthly' ? pricingConfig.monthly.price : pricingConfig.yearly.price;

  const handleCreatePayment = async () => {
    if (!anonymousKey || anonymousKey === 'PQ-LOADING') return;
    trackLiveEvent('click_upgrade', { plan: upgradePlan });
    setPaymentLoading(true);
    setPaymentError(null);

    try {
      const res = await fetch('/api/payment/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan: upgradePlan, anonymousKey })
      });
      const data = await res.json();
      if (!res.ok) {
        setPaymentError(
          data?.error || (isVi ? 'Không thể tạo liên kết thanh toán' : 'Could not create payment link')
        );
        return;
      }
      setPayosData(data);
    } catch {
      setPaymentError(isVi ? 'Lỗi kết nối máy chủ' : 'Server connection error');
    } finally {
      setPaymentLoading(false);
    }
  };

  // Radar polling for real-time PayOS webhook activation
  useEffect(() => {
    if (!isOpen || isPlus || !anonymousKey || anonymousKey === 'PQ-LOADING' || !payosData) return;

    const checkStatus = async () => {
      try {
        const verified = await verifyEntitlement(anonymousKey);
        if (verified) {
          setPaySuccessMsg(
            isVi
              ? 'Thanh toán thành công! Chào mừng bạn đến với PsyQuizz Plus!'
              : 'Payment received! Welcome to PsyQuizz Plus!'
          );
          setTimeout(() => {
            onClose();
            setPaySuccessMsg(null);
            setPayosData(null);
          }, 2500);
        }
      } catch {
        // silent polling
      }
    };

    const interval = setInterval(checkStatus, 3000);
    return () => clearInterval(interval);
  }, [isOpen, isPlus, anonymousKey, isVi, verifyEntitlement, onClose, payosData]);

  const copyToClipboard = (text: string, field: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 2000);
  };

  if (!isOpen || !mounted) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-200 overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-xl my-auto rounded-3xl bg-gradient-to-b from-[#180e33] to-[#0c0618] border border-purple-500/40 p-6 sm:p-8 text-white shadow-2xl space-y-5 max-h-[92vh] overflow-y-auto [scrollbar-width:thin]"
      >
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-5 right-5 p-2 rounded-xl text-gray-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          aria-label="Close"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="space-y-1.5 text-center sm:text-left pr-8">
          <h3 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
            {isVi ? 'Nâng cấp Gói PsyQuizz Plus' : 'Upgrade to PsyQuizz Plus'}
          </h3>
          <p className="text-xs text-gray-300 leading-relaxed">
            {isVi
              ? 'Mở khóa toàn bộ quyền lợi hỏi đáp AI không giới hạn và phân tích đa thang đo.'
              : 'Unlock unlimited AI questions and complete cross-scale psychology analysis.'}
          </p>
        </div>

        {/* Plan Selector */}
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => {
              setUpgradePlan('monthly');
              setPayosData(null);
              setPaymentError(null);
            }}
            disabled={!!payosData}
            className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
              upgradePlan === 'monthly'
                ? 'bg-purple-600/30 border-purple-400 ring-2 ring-purple-500/50'
                : 'bg-black/30 border-white/10 hover:border-white/20'
            } ${payosData ? 'opacity-50 pointer-events-none' : ''}`}
          >
            <span className="text-[11px] text-gray-400 block font-semibold">
              {isVi ? pricingConfig.monthly.labelVi : pricingConfig.monthly.labelEn}
            </span>
            <div className="pt-0.5">
              <span className="text-lg font-black text-white font-mono">
                {pricingConfig.monthly.price.toLocaleString()} đ
              </span>
            </div>
            <span className="text-[10px] text-purple-300 block pt-0.5">
              {pricingConfig.monthly.durationDays} {isVi ? 'ngày sử dụng' : 'days access'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setUpgradePlan('yearly');
              setPayosData(null);
              setPaymentError(null);
            }}
            disabled={!!payosData}
            className={`p-3.5 rounded-2xl border text-left transition-all relative cursor-pointer ${
              upgradePlan === 'yearly'
                ? 'bg-purple-600/30 border-purple-400 ring-2 ring-purple-500/50'
                : 'bg-black/30 border-white/10 hover:border-white/20'
            } ${payosData ? 'opacity-50 pointer-events-none' : ''}`}
          >
            <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded-full bg-emerald-500 text-black font-extrabold text-[10px]">
              -{pricingConfig.yearly.discountPercent}%
            </span>
            <span className="text-[11px] text-gray-400 block font-semibold">
              {isVi ? pricingConfig.yearly.labelVi : pricingConfig.yearly.labelEn}
            </span>
            <div className="flex items-baseline gap-1.5 pt-0.5">
              <span className="text-xs text-gray-400 line-through font-mono">
                {pricingConfig.yearly.originalPrice.toLocaleString()} đ
              </span>
              <span className="text-lg font-black text-teal-300 font-mono">
                {pricingConfig.yearly.price.toLocaleString()} đ
              </span>
            </div>
            <span className="text-[10px] text-teal-200 block pt-0.5">
              {pricingConfig.yearly.durationDays} {isVi ? 'ngày sử dụng' : 'days access'}
            </span>
          </button>
        </div>

        {/* Payment Section */}
        {!payosData ? (
          <div className="space-y-3">
            <button
              type="button"
              onClick={handleCreatePayment}
              disabled={paymentLoading || !anonymousKey || anonymousKey === 'PQ-LOADING'}
              className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-purple-600 via-indigo-600 to-teal-500 hover:from-purple-500 hover:to-teal-400 text-white font-bold text-sm shadow-lg shadow-purple-600/30 transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {paymentLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{isVi ? 'Đang tạo mã QR thanh toán...' : 'Creating payment QR...'}</span>
                </>
              ) : (
                <span>
                  {isVi ? `Thanh toán ${planAmount.toLocaleString()} đ ngay` : `Pay ${planAmount.toLocaleString()} đ now`}
                </span>
              )}
            </button>

            {paymentError && (
              <div className="p-3 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs text-center">
                {paymentError}
              </div>
            )}

            <p className="text-xs text-center text-gray-400 leading-relaxed">
              {isVi
                ? 'Thanh toán tự động qua PayOS — quét mã VietQR bằng app ngân hàng hoặc ví điện tử bất kỳ, tự mở khóa sau 3 giây.'
                : 'Automated payment via PayOS — scan VietQR with any banking app or e-wallet, unlocks automatically in 3 seconds.'}
            </p>
          </div>
        ) : (
          <div className="p-4 sm:p-5 rounded-2xl bg-black/50 border border-purple-500/30 space-y-4">
            <div className="flex flex-col sm:flex-row items-center gap-5">
              {/* PayOS VietQR Image */}
              {payosData.qrImageUrl && (
                <div className="w-52 h-52 sm:w-56 sm:h-56 shrink-0 rounded-2xl bg-white p-2.5 shadow-2xl flex items-center justify-center overflow-hidden border-2 border-purple-400/70">
                  <img
                    src={payosData.qrImageUrl}
                    alt="PayOS VietQR Payment Code"
                    className="w-full h-full object-contain"
                  />
                </div>
              )}

              {/* Order Details */}
              <div className="flex-1 w-full space-y-2.5 text-xs">
                <div className="p-2.5 rounded-xl bg-white/[0.04] border border-white/5 flex items-center justify-between">
                  <div>
                    <span className="text-[10px] text-gray-400 block">
                      {isVi ? 'Số tiền cần chuyển' : 'Amount'}
                    </span>
                    <strong className="text-teal-300 font-mono text-base">
                      {payosData.amount.toLocaleString()} đ
                    </strong>
                  </div>
                </div>

                {payosData.accountNumber && (
                  <div className="p-2.5 rounded-xl bg-white/[0.04] border border-white/5 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] text-gray-400 block">
                        {isVi ? 'Số tài khoản' : 'Account Number'}
                      </span>
                      <strong className="text-white font-mono text-sm">{payosData.accountNumber}</strong>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(payosData.accountNumber!, 'account')}
                      className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-gray-200 transition-colors cursor-pointer"
                      title="Copy"
                    >
                      {copiedField === 'account' ? (
                        <Check className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                )}

                {payosData.description && (
                  <div className="p-2.5 rounded-xl bg-purple-500/15 border border-purple-400/40 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] text-purple-300 block font-semibold">
                        {isVi ? 'Nội dung chuyển khoản' : 'Transfer Note'}
                      </span>
                      <strong className="text-white font-mono text-sm">{payosData.description}</strong>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(payosData.description!, 'desc')}
                      className="p-1.5 rounded-lg bg-purple-500/30 hover:bg-purple-500/50 text-white transition-colors cursor-pointer"
                      title="Copy"
                    >
                      {copiedField === 'desc' ? (
                        <Check className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                )}

                <a
                  href={payosData.checkoutUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-2.5 rounded-xl bg-purple-600/30 border border-purple-400/50 hover:bg-purple-600/50 text-purple-200 text-xs font-bold text-center transition-colors flex items-center justify-center gap-2"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{isVi ? 'Mở trang thanh toán PayOS' : 'Open PayOS checkout page'}</span>
                </a>
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => {
                  setPayosData(null);
                  setPaymentError(null);
                }}
                className="text-xs text-gray-400 hover:text-white transition-colors cursor-pointer"
              >
                {isVi ? '← Chọn gói khác' : '← Choose different plan'}
              </button>

              <div className="flex items-center gap-2 text-[11px] text-amber-300 font-medium">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500" />
                </span>
                <span>{isVi ? 'Đang chờ xác nhận thanh toán...' : 'Waiting for confirmation...'}</span>
              </div>
            </div>
          </div>
        )}

        {paySuccessMsg && (
          <div className="p-3 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-bold text-center animate-in fade-in">
            {paySuccessMsg}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
