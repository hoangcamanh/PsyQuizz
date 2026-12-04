'use client';

import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Sparkles,
  Network,
  BookOpen,
  Send,
  Loader2,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Lock,
  Printer,
  Crown,
  PhoneCall,
  ShieldAlert
} from 'lucide-react';
import { AssessmentHistoryRecord } from '@/lib/assessmentHistory';
import { useAnonymous } from '@/context/AnonymousContext';
import { useTranslation } from '@/i18n/I18nContext';
import PremiumUpgradeModal from '@/components/PremiumUpgradeModal';
import type { CorrelationPair } from '@/app/api/cross-analysis/route';

interface CrossScaleReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  records: AssessmentHistoryRecord[];
}

interface ChatMsg {
  role: 'user' | 'assistant';
  content: string;
}

function renderFormattedText(text: string) {
  return text.split('\n').map((line, i) => {
    const trimmed = line.trim();
    if (!trimmed) return <div key={i} className="h-1.5" />;
    if (trimmed.startsWith('### ')) {
      return (
        <h4 key={i} className="text-sm font-extrabold text-teal-300 pt-2 pb-0.5">
          {trimmed.replace(/^###\s+/, '')}
        </h4>
      );
    }
    const parts = trimmed.replace(/^\*\s+/, '• ').split(/(\*\*[^*]+\*\*)/g);
    return (
      <p key={i} className="text-xs sm:text-sm text-gray-200 leading-relaxed">
        {parts.map((part, j) =>
          part.startsWith('**') && part.endsWith('**') ? (
            <strong key={j} className="text-white font-bold">
              {part.slice(2, -2)}
            </strong>
          ) : (
            <span key={j}>{part}</span>
          )
        )}
      </p>
    );
  });
}

export default function CrossScaleReportModal({
  isOpen,
  onClose,
  records
}: CrossScaleReportModalProps) {
  const { locale } = useTranslation();
  const isVi = locale === 'vi';
  const { anonymousKey, isPlus, syncUsageFromServer } = useAnonymous();

  const [mounted, setMounted] = useState(false);
  const [loadingReport, setLoadingReport] = useState(false);
  const [reportText, setReportText] = useState('');
  const [matrix, setMatrix] = useState<CorrelationPair[]>([]);
  const [references, setReferences] = useState<string[]>([]);
  const [showRefs, setShowRefs] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Embedded NotebookLM Chat state
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [crisisTriggered, setCrisisTriggered] = useState(false);
  const [crisisHotlines, setCrisisHotlines] = useState<Array<{ name: string; number: string; href: string; desc: string }>>([]);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!isOpen || records.length < 2 || !isPlus) return;

    let cancelled = false;
    setLoadingReport(true);
    setErrorMsg(null);
    setMessages([
      {
        role: 'assistant',
        content: isVi
          ? `Xin chào! Tôi là **NotebookLM Phân Tích Chéo** cho **${records.length} bài test** (${records
              .map((r) => r.code)
              .join(', ')}). Hãy hỏi tôi bất kỳ điều gì về mối liên hệ giữa các thang đo của bạn!`
          : `Hello! I am your **Cross-Scale NotebookLM Assistant** for your **${records.length} tests** (${records
              .map((r) => r.code)
              .join(', ')}). Ask me anything about how your scores interact!`
      }
    ]);

    fetch('/api/cross-analysis', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'report',
        records,
        locale,
        anonymousKey
      })
    })
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        if (data?.error) {
          setErrorMsg(data.error);
          return;
        }
        setReportText(data.answer || '');
        setMatrix(Array.isArray(data.matrix) ? data.matrix : []);
        setReferences(Array.isArray(data.references) ? data.references : []);
      })
      .catch(() => {
        if (!cancelled) {
          setErrorMsg(isVi ? 'Không thể tải báo cáo phân tích chéo.' : 'Failed to load cross-scale report.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingReport(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, records, locale, anonymousKey, isVi]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, chatLoading]);

  const handlePrintReport = () => {
    const win = window.open('', '_blank', 'width=900,height=700');
    if (!win) return;
    const scalesHtml = records
      .map(
        (r) =>
          `<div style="margin-bottom:12px;padding:10px;border:1px solid #ddd;border-radius:8px;">
            <strong>${r.code} — ${r.assessmentName}</strong>
            <div style="font-size:12px;color:#555;margin-top:4px;">${Object.values(r.scores)
              .map((d) => `${d.name}: <b>${d.score}/${d.maxScore}</b>${d.levelLabel ? ` (${d.levelLabel})` : ''}`)
              .join(' • ')}</div>
          </div>`
      )
      .join('');
    const matrixHtml = matrix
      .map(
        (m) =>
          `<div style="margin-bottom:10px;padding:10px;background:#f8f6ff;border-left:4px solid #7c3aed;border-radius:4px;">
            <strong>${m.codeA} × ${m.codeB}</strong> (${isVi ? m.strengthLabelVi : m.strengthLabelEn})
            <p style="margin:4px 0;font-size:13px;">${isVi ? m.mechanismVi : m.mechanismEn}</p>
            <small style="color:#666;">${m.citation}</small>
          </div>`
      )
      .join('');
    const narrativeHtml = reportText
      .replace(/### (.*)/g, '<h3 style="color:#4c1d95;margin-top:16px;">$1</h3>')
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/\n/g, '<br/>');
    win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>PsyQuizz Cross-Scale Report</title>
      <style>body{font-family:system-ui,-apple-system,sans-serif;max-width:800px;margin:24px auto;padding:0 16px;color:#111;line-height:1.6;}@media print{button{display:none;}}</style>
      </head><body>
      <h1>${isVi ? 'Báo Cáo Phân Tích Chéo Đa Thang Đo — PsyQuizz' : 'PsyQuizz Cross-Scale Psychological Report'}</h1>
      <p style="color:#666;font-size:12px;">${new Date().toLocaleString(isVi ? 'vi-VN' : 'en-US')}</p>
      <h2>${isVi ? '1. Hồ sơ các bài test' : '1. Completed Assessments'}</h2>${scalesHtml}
      <h2>${isVi ? '2. Ma trận tương quan tâm lý học' : '2. Psychometric Correlation Matrix'}</h2>${matrixHtml}
      <h2>${isVi ? '3. Phân tích hợp lý hóa tổng thể' : '3. Integrated Synthesis'}</h2><div>${narrativeHtml}</div>
      <h2>${isVi ? '4. Tài liệu tham khảo' : '4. References'}</h2><ul style="font-size:12px;color:#444;">${references.map((r) => `<li>${r}</li>`).join('')}</ul>
      <script>window.onload=function(){window.print();}</script>
      </body></html>`);
    win.document.close();
  };

  const handleAskNotebook = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = input.trim();
    if (!q || chatLoading || !isPlus || crisisTriggered) return;

    const nextMsgs: ChatMsg[] = [...messages, { role: 'user', content: q }];
    setMessages(nextMsgs);
    setInput('');
    setChatLoading(true);

    try {
      const res = await fetch('/api/cross-analysis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'chat',
          records,
          question: q,
          history: nextMsgs.slice(-6),
          locale,
          anonymousKey
        })
      });
      const data = await res.json();

      if (res.status === 402 || data?.error === 'QUOTA_EXCEEDED') {
        syncUsageFromServer(0, false);
        setShowUpgradeModal(true);
        return;
      }

      if (data?.crisis) {
        setCrisisTriggered(true);
        if (Array.isArray(data.hotlines)) setCrisisHotlines(data.hotlines);
      }

      if (typeof data?.remaining === 'number' || typeof data?.isPlus === 'boolean') {
        syncUsageFromServer(data.remaining ?? null, data.isPlus);
      }

      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: data?.answer || (isVi ? 'Không có phản hồi từ máy chủ.' : 'No response from server.')
        }
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: isVi ? 'Lỗi kết nối khi hỏi NotebookLM.' : 'Connection error while asking NotebookLM.'
        }
      ]);
    } finally {
      setChatLoading(false);
    }
  };

  if (!isOpen || !mounted) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      className="fixed inset-0 z-[100000] overflow-y-auto bg-black/85 backdrop-blur-md flex items-center justify-center p-4 py-6 animate-in fade-in duration-200"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-[96vw] xl:max-w-[1400px] my-auto bg-gradient-to-b from-[#160d2e] to-[#0b0618] border border-purple-500/40 rounded-3xl shadow-2xl overflow-hidden flex flex-col h-[92vh] max-h-[92vh]"
      >
        {/* Header */}
        <div className="px-6 py-4 bg-[#1b0f38] border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-gray-300 hover:text-white transition-colors cursor-pointer"
              title={isVi ? 'Quay lại Lịch sử' : 'Back to History'}
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-white flex items-center gap-2">
                <Network className="w-5 h-5 text-brand-teal" />
                <span>
                  {isVi ? 'Báo Cáo Phân Tích Chéo Đa Thang Đo' : 'Cross-Scale Psychological Synthesis'}
                </span>
              </h2>
              <div className="flex flex-wrap items-center gap-1.5 mt-1">
                {records.map((r) => (
                  <span
                    key={r.id}
                    className="px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-200 border border-purple-400/30 font-mono text-[10px] font-bold"
                  >
                    {r.code}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isPlus && !loadingReport && reportText && (
              <button
                type="button"
                onClick={handlePrintReport}
                className="px-3 py-1.5 rounded-xl bg-teal-500/20 hover:bg-teal-500/30 border border-teal-400/40 text-teal-200 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                title={isVi ? 'Lưu PDF / In báo cáo' : 'Save PDF / Print report'}
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{isVi ? 'Lưu / In' : 'Save / Print'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-gray-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto lg:overflow-hidden p-5 sm:p-6 [scrollbar-width:thin]">
          {!isPlus ? (
            <div className="relative h-full overflow-y-auto [scrollbar-width:thin] space-y-5">
              {/* Clear Summary Teaser */}
              <div className="p-5 rounded-2xl bg-[#120829] border border-purple-500/30 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-teal-300 flex items-center gap-1.5">
                    <Network className="w-4 h-4" />
                    {isVi ? 'Bản xem trước Phân tích Chéo' : 'Cross-Scale Synthesis Preview'}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] font-bold">
                    {records.map((r) => r.code).join(' × ')}
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-gray-200 leading-relaxed">
                  {isVi
                    ? `Hệ thống đã sẵn sàng đối chiếu ${records.length} bài đánh giá của bạn (${records.map((r) => r.code).join(', ')}) để giải mã mối liên hệ giữa Trạng thái cảm xúc × Nét tính cách × Khả năng chú ý.`
                    : `Ready to synthesize your ${records.length} assessments (${records.map((r) => r.code).join(', ')}) across Emotional State × Personality Traits × Attention.`}
                </p>
              </div>

              {/* Blurred Teaser Content + Floating Upgrade CTA */}
              <div className="relative rounded-3xl border border-amber-500/30 bg-black/40 overflow-hidden p-6">
                <div className="blur-sm select-none pointer-events-none opacity-65 space-y-5">
                  <div className="space-y-2">
                    <h4 className="text-sm font-bold text-purple-300">
                      {isVi ? '2. Giải mã 3 Lĩnh vực Đời sống' : '2. 3 Life Domains Decoded'}
                    </h4>
                    <p className="text-xs text-gray-300">
                      {isVi
                        ? '• (a) Học tập & Sự nghiệp: Phân tích nhịp làm việc sâu phù hợp với chỉ số Tận tâm và mức độ nhạy cảm áp lực của bạn...'
                        : '• (a) Study & Career: Deep-work rhythm aligned with your Conscientiousness and stress sensitivity...'}
                    </p>
                    <p className="text-xs text-gray-300">
                      {isVi
                        ? '• (b) Giao tiếp & Ranh giới cảm xúc: Cách cân bằng năng lượng xã hội và bảo vệ ranh giới cá nhân...'
                        : '• (b) Relationships & Boundaries: Balancing social energy and protecting personal boundaries...'}
                    </p>
                    <p className="text-xs text-gray-300">
                      {isVi
                        ? '• (c) Cơ chế ứng phó Stress: Nhận diện tác nhân kích hoạt và bài tập hạ tải hệ thần kinh...'
                        : '• (c) Stress Triggers & Coping: Identifying key triggers and nervous system regulation...'}
                    </p>
                  </div>

                  <div className="space-y-2 pt-2 border-t border-white/10">
                    <h4 className="text-sm font-bold text-teal-300">
                      {isVi ? '3. Kế hoạch Hành động 14 Ngày (14-Day Blueprint)' : '3. 14-Day Actionable Blueprint'}
                    </h4>
                    <p className="text-xs text-gray-300">
                      {isVi
                        ? '• Ngày 1–3: Nhật ký nhận diện tác nhân & thở cơ hoành 4-7-8 • Ngày 4–7: Chia khối 15–20 phút • Ngày 8–10: Thiết lập ranh giới • Ngày 11–14: Đánh giá phục hồi...'
                        : '• Days 1–3: Trigger log & 4-7-8 breathing • Days 4–7: 15-min focus sprints • Days 8–10: Boundaries • Days 11–14: Re-test check-in...'}
                    </p>
                  </div>
                </div>

                {/* Floating CTA Card */}
                <div className="absolute inset-0 flex items-center justify-center p-4 bg-gradient-to-t from-[#0b0618]/90 via-[#0b0618]/55 to-transparent">
                  <div className="p-6 rounded-2xl bg-[#140b2b]/95 border border-amber-500/40 text-center space-y-3.5 max-w-md shadow-2xl">
                    <div className="w-11 h-11 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-300 flex items-center justify-center mx-auto">
                      <Lock className="w-5 h-5" />
                    </div>
                    <h3 className="text-base sm:text-lg font-extrabold text-white">
                      {isVi ? 'Mở khóa Báo cáo Phân tích Chéo & Lộ trình 14 Ngày' : 'Unlock Cross-Scale Report & 14-Day Blueprint'}
                    </h3>
                    <p className="text-xs text-gray-300 leading-relaxed">
                      {isVi
                        ? 'Nâng cấp PsyQuizz Plus chỉ 49.000đ/tháng để xem trọn vẹn 3 lĩnh vực đời sống, lộ trình 14 ngày và hỏi đáp NotebookLM không giới hạn.'
                        : 'Upgrade to PsyQuizz Plus for just 49,000đ/month to unlock all 3 life domains, the 14-day blueprint, and unlimited NotebookLM Q&A.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowUpgradeModal(true)}
                      className="px-6 py-3 rounded-xl bg-gradient-to-r from-amber-500 via-purple-600 to-teal-500 hover:opacity-95 text-white font-bold text-xs shadow-lg inline-flex items-center gap-2 cursor-pointer transition-all active:scale-95"
                    >
                      <Crown className="w-4 h-4" />
                      <span>{isVi ? 'Nâng cấp Plus — 49.000đ/tháng' : 'Upgrade Plus — 49,000đ/mo'}</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : loadingReport ? (
            <div className="h-full py-16 flex flex-col items-center justify-center text-center space-y-3">
              <Loader2 className="w-8 h-8 text-brand-teal animate-spin" />
              <p className="text-sm text-gray-300 font-medium">
                {isVi
                  ? 'Đang xây dựng Ma trận Tương quan & Tổng hợp Báo cáo Chéo...'
                  : 'Building Correlation Matrix & Cross-Scale Report...'}
              </p>
            </div>
          ) : errorMsg ? (
            <div className="p-4 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs text-center">
              {errorMsg}
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:h-full">
              {/* Left Column: Correlation Matrix + Synthesized Report */}
              <div className="lg:col-span-7 lg:h-full lg:overflow-y-auto lg:pr-2 space-y-6 [scrollbar-width:thin]">
              {/* 1. Psychological Correlation Matrix */}
              {matrix.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-purple-300 font-mono flex items-center gap-2">
                      <Network className="w-4 h-4 text-brand-teal" />
                      <span>
                        {isVi ? 'Ma Trận Tương Quan Tâm Lý Học' : 'Psychometric Correlation Matrix'}
                      </span>
                    </h3>
                    <span className="text-[11px] text-gray-400 font-mono">
                      {matrix.length} {isVi ? 'trục liên kết' : 'linked axes'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {matrix.map((pair) => {
                      const badgeCls =
                        pair.strengthLevel === 'high'
                          ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                          : pair.strengthLevel === 'moderate'
                          ? 'bg-purple-500/20 text-purple-300 border-purple-500/40'
                          : 'bg-teal-500/20 text-teal-300 border-teal-500/40';

                      return (
                        <div
                          key={pair.id}
                          className="p-4 rounded-2xl bg-black/40 border border-white/10 hover:border-purple-400/40 transition-all space-y-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-extrabold text-white font-mono">
                              {pair.codeA} × {pair.codeB}
                            </span>
                            <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${badgeCls}`}>
                              {isVi ? pair.strengthLabelVi : pair.strengthLabelEn}
                            </span>
                          </div>
                          <p className="text-xs text-gray-300 leading-relaxed">
                            {isVi ? pair.mechanismVi : pair.mechanismEn}
                          </p>
                          <div className="text-[10px] text-gray-400 font-mono pt-1 border-t border-white/5">
                            {isVi ? 'Cơ sở lý thuyết:' : 'Basis:'} {pair.citation}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 2. Synthesized Narrative Report */}
              <div className="p-5 sm:p-6 rounded-2xl bg-[#120829] border border-purple-500/30 space-y-3">
                <div className="flex items-center gap-2 border-b border-white/10 pb-2.5">
                  <Sparkles className="w-4 h-4 text-brand-teal" />
                  <h3 className="text-xs sm:text-sm font-bold text-white uppercase tracking-wider">
                    {isVi ? 'Phân Tích Hợp Lý Hóa Tổng Thể' : 'Integrated Cross-Scale Synthesis'}
                  </h3>
                </div>
                <div className="space-y-1.5">{renderFormattedText(reportText)}</div>

                {references.length > 0 && (
                  <div className="pt-3 border-t border-white/10">
                    <button
                      type="button"
                      onClick={() => setShowRefs((v) => !v)}
                      className="flex items-center gap-1.5 text-xs font-semibold text-purple-300 hover:text-white transition-colors cursor-pointer"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>
                        {isVi
                          ? `Nguồn Tài Liệu Y Văn (${references.length})`
                          : `Academic References (${references.length})`}
                      </span>
                      {showRefs ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                    {showRefs && (
                      <ul className="mt-2.5 space-y-1.5 text-[11px] text-gray-400 font-mono bg-black/40 p-3 rounded-xl border border-white/5">
                        {references.map((ref, idx) => (
                          <li key={idx}>{ref}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>

              </div>

              {/* Right Column: Wide & Tall Embedded NotebookLM Cross-Scale Assistant */}
              <div className="lg:col-span-5 lg:h-full rounded-2xl bg-black/50 border border-teal-500/30 overflow-hidden flex flex-col min-h-[440px]">
                <div className="px-4 py-3.5 bg-[#101c24]/90 border-b border-white/10 flex items-center justify-between shrink-0">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-brand-teal" />
                    <span className="text-xs sm:text-sm font-bold text-white">
                      {isVi ? 'Hỏi NotebookLM về Báo Cáo Chéo này' : 'Ask NotebookLM about this Cross-Scale Report'}
                    </span>
                  </div>
                  <span className="text-[10px] font-mono text-amber-300 flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 shrink-0">
                    <Crown className="w-3 h-3" />
                    Plus Unlimited
                  </span>
                </div>

                <div className="flex-1 p-4 sm:p-5 space-y-3.5 overflow-y-auto [scrollbar-width:thin]">
                  {messages.map((m, idx) => (
                    <div
                      key={idx}
                      className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[92%] rounded-2xl px-4 py-3 text-xs sm:text-sm leading-relaxed ${
                          m.role === 'user'
                            ? 'bg-purple-600/40 border border-purple-400/40 text-white'
                            : 'bg-white/[0.05] border border-white/10 text-gray-200'
                        }`}
                      >
                        {m.role === 'assistant' ? renderFormattedText(m.content) : m.content}
                      </div>
                    </div>
                  ))}
                  {chatLoading && (
                    <div className="flex items-center gap-2 text-xs text-teal-300">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>{isVi ? 'NotebookLM đang đối chiếu tài liệu...' : 'NotebookLM is analyzing...'}</span>
                    </div>
                  )}
                  <div ref={chatEndRef} />
                </div>

                {crisisTriggered && (
                  <div className="mx-3 mb-2 p-3 rounded-xl bg-rose-950/85 border border-rose-500/60 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs font-bold text-rose-200">
                      <span className="flex items-center gap-1.5">
                        <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
                        {isVi ? 'Ưu tiên an toàn — Kết nối hỗ trợ ngay' : 'Safety Priority — Connect Now'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setCrisisTriggered(false)}
                        className="text-[10px] underline text-rose-200/80 hover:text-white cursor-pointer"
                      >
                        {isVi ? 'Tôi đã an toàn' : 'I am safe'}
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-1.5">
                      {crisisHotlines.map((h, i) => (
                        <a
                          key={i}
                          href={h.href}
                          className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-black/40 border border-rose-400/30 text-[11px]"
                        >
                          <span className="font-semibold text-white truncate pr-2">{h.name}</span>
                          <span className="font-mono font-bold text-rose-300 flex items-center gap-1 shrink-0">
                            <PhoneCall className="w-3 h-3" /> {h.number}
                          </span>
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                <form onSubmit={handleAskNotebook} className="p-3.5 border-t border-white/10 flex items-center gap-2 shrink-0 bg-black/40">
                  <input
                    type="text"
                    value={input}
                    disabled={crisisTriggered}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder={
                      crisisTriggered
                        ? (isVi ? 'Chat AI tạm ngưng để ưu tiên an toàn...' : 'AI chat paused for safety...')
                        : isVi
                        ? 'Hỏi về mối liên hệ giữa các bài test của bạn...'
                        : 'Ask how your test scores connect...'
                    }
                    className="flex-1 bg-black/50 border border-white/10 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white placeholder-gray-500 focus:outline-none focus:border-teal-400 disabled:opacity-50"
                  />
                  <button
                    type="submit"
                    disabled={chatLoading || !input.trim() || crisisTriggered}
                    className="px-4 py-2.5 rounded-xl bg-teal-500 hover:bg-teal-400 text-black font-bold text-xs flex items-center gap-1.5 disabled:opacity-40 cursor-pointer shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{isVi ? 'Hỏi' : 'Ask'}</span>
                  </button>
                </form>
              </div>
            </div>
          )}
        </div>
      </div>

      <PremiumUpgradeModal isOpen={showUpgradeModal} onClose={() => setShowUpgradeModal(false)} />
    </div>,
    document.body
  );
}
