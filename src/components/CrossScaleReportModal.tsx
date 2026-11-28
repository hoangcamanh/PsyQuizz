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
  Crown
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
    if (!q || chatLoading || !isPlus) return;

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
        className="relative w-full max-w-4xl my-auto bg-gradient-to-b from-[#160d2e] to-[#0b0618] border border-purple-500/40 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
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

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6 [scrollbar-width:thin]">
          {!isPlus ? (
            <div className="py-12 px-6 flex flex-col items-center justify-center text-center space-y-4 rounded-2xl bg-black/40 border border-amber-500/30">
              <div className="p-4 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-300">
                <Lock className="w-8 h-8" />
              </div>
              <div className="space-y-1.5 max-w-md">
                <h3 className="text-lg font-extrabold text-white">
                  {isVi ? 'Tính năng dành riêng cho PsyQuizz Plus' : 'Exclusive to PsyQuizz Plus'}
                </h3>
                <p className="text-xs text-gray-300 leading-relaxed">
                  {isVi
                    ? 'Chỉ tài khoản đã nâng cấp PsyQuizz Plus mới có thể tạo Báo cáo Phân tích Chéo đa thang đo, xem Ma trận Tương quan Tâm lý học và hỏi đáp trực tiếp với NotebookLM.'
                    : 'Upgrade to PsyQuizz Plus to unlock Cross-Scale Psychological Synthesis, the Correlation Matrix, and interactive NotebookLM Q&A.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowUpgradeModal(true)}
                className="px-6 py-3 rounded-xl bg-gradient-to-r from-amber-500 via-purple-600 to-teal-500 hover:opacity-95 text-white font-bold text-xs shadow-lg flex items-center gap-2 cursor-pointer"
              >
                <Crown className="w-4 h-4" />
                <span>{isVi ? 'Nâng cấp PsyQuizz Plus ngay' : 'Upgrade to PsyQuizz Plus'}</span>
              </button>
            </div>
          ) : loadingReport ? (
            <div className="py-16 flex flex-col items-center justify-center text-center space-y-3">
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
            <>
              {/* 0. Visual Cross-Scale Dimension Overview Chart */}
              <div className="p-5 rounded-2xl bg-black/40 border border-white/10 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-teal-300 font-mono">
                    {isVi ? 'Biểu Đồ Đối Chiếu Các Thang Đo' : 'Cross-Scale Dimension Comparison'}
                  </h3>
                  <span className="text-[11px] text-gray-400 font-mono">
                    {records.length} {isVi ? 'bài test' : 'assessments'}
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {records.map((rec) => (
                    <div key={rec.id} className="p-3.5 rounded-xl bg-white/[0.03] border border-white/5 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold text-white">{rec.code}</span>
                        <span className="text-[10px] text-gray-400 truncate max-w-[180px]">{rec.assessmentName}</span>
                      </div>
                      <div className="space-y-2">
                        {Object.values(rec.scores).map((dim) => {
                          const pct = dim.maxScore > 0 ? Math.min(100, Math.round((dim.score / dim.maxScore) * 100)) : 0;
                          const barColor = dim.levelColor || (pct >= 65 ? '#f43f5e' : pct >= 40 ? '#f59e0b' : '#2dd4bf');
                          return (
                            <div key={dim.id} className="space-y-1">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="text-gray-300 truncate pr-2">{dim.name}</span>
                                <span className="font-mono font-bold text-white shrink-0">
                                  {dim.score}/{dim.maxScore} ({pct}%)
                                </span>
                              </div>
                              <div className="w-full h-2 rounded-full bg-black/60 overflow-hidden">
                                <div
                                  className="h-full rounded-full transition-all duration-500"
                                  style={{ width: `${pct}%`, backgroundColor: barColor }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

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

              {/* 3. Embedded NotebookLM Cross-Scale Assistant */}
              <div className="rounded-2xl bg-black/50 border border-teal-500/30 overflow-hidden flex flex-col">
                <div className="px-4 py-3 bg-[#101c24]/80 border-b border-white/10 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-brand-teal" />
                    <span className="text-xs font-bold text-white">
                      {isVi ? 'Hỏi NotebookLM về Báo Cáo Chéo này' : 'Ask NotebookLM about this Cross-Scale Report'}
                    </span>
                  </div>
                  <span className="text-[10px] font-mono text-amber-300 flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30">
                    <Crown className="w-3 h-3" />
                    Plus Unlimited
                  </span>
                </div>

                <div className="p-4 space-y-3 max-h-64 overflow-y-auto [scrollbar-width:thin]">
                  {messages.map((m, idx) => (
                    <div
                      key={idx}
                      className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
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

                <form onSubmit={handleAskNotebook} className="p-3 border-t border-white/10 flex items-center gap-2">
                  <input
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder={
                      isVi
                        ? 'Hỏi về mối liên hệ giữa các bài test của bạn (ví dụ: Stress có làm tăng điểm ADHD không?)...'
                        : 'Ask how your test scores connect...'
                    }
                    className="flex-1 bg-black/50 border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-teal-400"
                  />
                  <button
                    type="submit"
                    disabled={chatLoading || !input.trim()}
                    className="px-3.5 py-2 rounded-xl bg-teal-500 hover:bg-teal-400 text-black font-bold text-xs flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{isVi ? 'Hỏi' : 'Ask'}</span>
                  </button>
                </form>
              </div>
            </>
          )}
        </div>
      </div>

      <PremiumUpgradeModal isOpen={showUpgradeModal} onClose={() => setShowUpgradeModal(false)} />
    </div>,
    document.body
  );
}
