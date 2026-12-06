'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  BookOpen,
  Sparkles,
  Send,
  ExternalLink,
  Copy,
  Check,
  MessageSquare,
  FileText,
  Bot,
  Lock,
  Crown,
  PhoneCall,
  ShieldAlert,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { AssessmentDefinition, DimensionResult } from '@/data/assessments/types';
import {
  KNOWLEDGE_BASE,
  RetrievedCitationChunk
} from '@/data/assessments/knowledgeBase';
import { useTranslation } from '@/i18n/I18nContext';
import { useAnonymous } from '@/context/AnonymousContext';
import PremiumUpgradeModal from './PremiumUpgradeModal';

interface HotlineItem {
  name: string;
  number: string;
  href: string;
  desc: string;
}

interface ClinicItem {
  name: string;
  url: string;
  desc: string;
}

interface NotebookMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  citation?: string;
  source?: string;
  citations?: RetrievedCitationChunk[];
  clinics?: ClinicItem[];
  safetyTier?: string;
  isAiGenerated?: boolean;
  errorRetryQuestion?: string;
  timestamp: string;
}

interface PsyQuizzNotebookProps {
  assessment: AssessmentDefinition;
  resultsSummary?: string;
  scores?: Record<string, DimensionResult>;
}

function buildPersonalizedPromptStarters(
  assessmentId: string,
  scores: Record<string, DimensionResult> | undefined,
  isVi: boolean
): string[] {
  if (!scores) {
    return isVi
      ? [
          'Điểm số này phản ánh xu hướng tâm lý gì của tôi?',
          'Các chiến lược thực chứng nào giúp cải thiện sự cân bằng hàng ngày?',
          'Khi nào tôi nên cân nhắc gặp chuyên gia tâm lý?'
        ]
      : [
          'What key psychological tendencies do these scores reflect?',
          'Which evidence-based habits support daily balance?',
          'When should I consider consulting a mental health professional?'
        ];
  }

  if (assessmentId === 'dass-21') {
    const dep = scores.depression?.score ?? 0;
    const anx = scores.anxiety?.score ?? 0;
    const str = scores.stress?.score ?? 0;
    const prompts: string[] = [];

    if (str >= 15 && anx <= 9) {
      prompts.push(
        isVi
          ? `Vì sao điểm Stress (${str}/42) của tôi cao hơn Lo âu (${anx}/42)?`
          : `Why is my Stress (${str}/42) higher than my Anxiety (${anx}/42)?`
      );
    } else if (anx >= 10) {
      prompts.push(
        isVi
          ? `Kỹ thuật nào giúp làm dịu nhanh phản ứng lo âu cơ thể ở mức ${anx}/42?`
          : `Which techniques quickly calm physical anxiety symptoms at ${anx}/42?`
      );
    }
    if (dep >= 14) {
      prompts.push(
        isVi
          ? `Làm sao để phục hồi động lực khi chỉ số Trầm cảm ở mức ${dep}/42?`
          : `How can I rebuild motivation when my Depression score is ${dep}/42?`
      );
    }
    prompts.push(
      isVi
        ? 'Tại sao DASS-21 lại nhân đôi điểm thô và đây có phải chẩn đoán bệnh không?'
        : 'Why does DASS-21 double raw scores, and is this a medical diagnosis?'
    );
    prompts.push(
      isVi
        ? 'Những thói quen ngủ và nghỉ ngơi nào giúp hạ tải hệ thần kinh trong 2 tuần tới?'
        : 'What sleep and recovery habits help lower nervous strain over the next 2 weeks?'
    );
    return prompts.slice(0, 4);
  }

  if (assessmentId === 'bfi-44') {
    const dims = Object.values(scores);
    const sorted = [...dims].sort((a, b) => (b.averageScore ?? 0) - (a.averageScore ?? 0));
    const top = sorted[0];
    const neu = scores.neuroticism;
    const con = scores.conscientiousness;
    const prompts: string[] = [];

    if (top) {
      prompts.push(
        isVi
          ? `Điểm ${top.name} (${top.averageScore}/5.0) phù hợp với môi trường làm việc nào?`
          : `Which work environments fit my high ${top.name} (${top.averageScore}/5.0)?`
      );
    }
    if (neu && (neu.averageScore ?? 0) >= 3.4) {
      prompts.push(
        isVi
          ? 'Làm sao để chuyển hóa sự nhạy cảm cảm xúc (Neuroticism) thành thế mạnh?'
          : 'How can I channel high emotional sensitivity (Neuroticism) into a strength?'
      );
    }
    if (con && (con.averageScore ?? 0) < 3.2) {
      prompts.push(
        isVi
          ? 'Chiến lược thực tế nào giúp rèn luyện tính Tận tâm (Conscientiousness) mỗi ngày?'
          : 'What practical habits help build Conscientiousness over time?'
      );
    }
    prompts.push(
      isVi
        ? 'Các nét tính cách Big Five có thể thay đổi theo thời gian không?'
        : 'Can Big Five personality traits change over time through neuroplasticity?'
    );
    return prompts.slice(0, 4);
  }

  if (assessmentId === 'eysenck') {
    const ext = scores.extraversion?.score ?? 12;
    const neu = scores.neuroticism?.score ?? 12;
    const lie = scores.lie?.score ?? 0;
    const prompts: string[] = [];

    if (lie >= 5) {
      prompts.push(
        isVi
          ? `Thang đo độ chân thật (Lie Scale) của tôi đạt ${lie}/9 nghĩa là gì?`
          : `What does my Lie Scale score of ${lie}/9 indicate?`
      );
    }
    prompts.push(
      isVi
        ? `Với Hướng ngoại ${ext}/24 và Nhạy cảm ${neu}/24, hệ thần kinh của tôi phản ứng với stress thế nào?`
        : `With Extraversion ${ext}/24 and Neuroticism ${neu}/24, how does my nervous system react to stress?`
    );
    prompts.push(
      isVi
        ? 'Khí chất sinh học Eysenck có thể rèn luyện để thích nghi tốt hơn không?'
        : 'Can biological Eysenck temperament be shaped through behavioral habits?'
    );
    return prompts.slice(0, 4);
  }

  // ADHD (ASRS v1.1)
  const partA = scores.screeningPartA?.score ?? 0;
  const inatt = scores.inattention?.score ?? 0;
  const hyper = scores.hyperactivity?.score ?? 0;
  const prompts: string[] = [];

  if (partA >= 4) {
    prompts.push(
      isVi
        ? `Kết quả Phần A dương tính (${partA}/6) có nghĩa là gì và có phải chẩn đoán ADHD không?`
        : `What does a positive Part A score (${partA}/6) mean, and is it an ADHD diagnosis?`
    );
  }
  prompts.push(
    isVi
      ? `Với Giảm chú ý (${inatt}/36) và Tăng động (${hyper}/36), chiến lược chống trì hoãn nào hiệu quả nhất?`
      : `With Inattention (${inatt}/36) and Hyperactivity (${hyper}/36), what strategies help procrastination?`
  );
  prompts.push(
    isVi
      ? 'Giấc ngủ, vận động và môi trường làm việc ảnh hưởng thế nào đến sự tập trung?'
      : 'How do sleep, exercise, and environment design affect ADHD focus?'
  );
  return prompts.slice(0, 4);
}

// Inline Markdown parser for clean bold, italics, and code formatting
function renderInlineText(str: string): React.ReactNode[] {
  const regex = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  const parts = str.split(regex);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={i} className="font-bold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('*') && part.endsWith('*')) {
      return (
        <em key={i} className="italic text-purple-200">
          {part.slice(1, -1)}
        </em>
      );
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code key={i} className="px-1.5 py-0.5 rounded bg-black/40 text-purple-300 font-mono text-xs">
          {part.slice(1, -1)}
        </code>
      );
    }
    return part;
  });
}

function FormattedMessageText({ content }: { content: string }) {
  let text = content.replace(/\r\n/g, '\n');
  text = text.replace(/([^\n])\s*(\[Source:[^\]]+\])/gi, '$1\n\n$2');
  text = text.replace(/([^\n])\s*([*•-])\s+(\*\*|[A-Z])/g, '$1\n\n$2 $3');
  const blocks = text.split(/\n\n+/);

  return (
    <div className="space-y-3 font-sans text-sm leading-relaxed">
      {blocks.map((block, bIdx) => {
        const trimmed = block.trim();
        if (!trimmed) return null;

        if (trimmed.startsWith('[Source:') && trimmed.endsWith(']')) {
          return (
            <p key={bIdx} className="text-xs text-gray-400 italic pt-2 border-t border-white/5 font-serif">
              {trimmed}
            </p>
          );
        }

        if (trimmed.startsWith('### ')) {
          return (
            <h4 key={bIdx} className="font-bold text-base text-purple-200 pt-1">
              {renderInlineText(trimmed.replace(/^###\s+/, ''))}
            </h4>
          );
        }
        if (trimmed.startsWith('## ')) {
          return (
            <h3 key={bIdx} className="font-bold text-lg text-white pt-1">
              {renderInlineText(trimmed.replace(/^##\s+/, ''))}
            </h3>
          );
        }

        const lines = trimmed.split('\n').map((l) => l.trim()).filter(Boolean);
        const isAllBullets = lines.length > 0 && lines.every((l) => /^[-*•]\s+/.test(l));
        if (isAllBullets) {
          return (
            <ul key={bIdx} className="space-y-2 list-none pl-1">
              {lines.map((line, lIdx) => {
                const cleanLine = line.replace(/^[-*•]\s+/, '');
                return (
                  <li key={lIdx} className="flex items-start gap-2.5">
                    <span className="text-purple-400 text-base leading-tight select-none mt-0.5">•</span>
                    <span className="flex-1 leading-relaxed">
                      {renderInlineText(cleanLine)}
                    </span>
                  </li>
                );
              })}
            </ul>
          );
        }

        const hasAnyBullets = lines.some((l) => /^[-*•]\s+/.test(l));
        if (hasAnyBullets) {
          return (
            <div key={bIdx} className="space-y-2">
              {lines.map((line, lIdx) => {
                if (/^[-*•]\s+/.test(line)) {
                  const cleanLine = line.replace(/^[-*•]\s+/, '');
                  return (
                    <div key={lIdx} className="flex items-start gap-2.5 pl-1">
                      <span className="text-purple-400 text-base leading-tight select-none mt-0.5">•</span>
                      <span className="flex-1 leading-relaxed">{renderInlineText(cleanLine)}</span>
                    </div>
                  );
                }
                return (
                  <p key={lIdx} className="leading-relaxed">
                    {renderInlineText(line)}
                  </p>
                );
              })}
            </div>
          );
        }

        return (
          <p key={bIdx} className="leading-relaxed">
            {lines.map((line, lIdx) => (
              <React.Fragment key={lIdx}>
                {lIdx > 0 && <br />}
                {renderInlineText(line)}
              </React.Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}

export function PsyQuizzNotebook({ assessment, resultsSummary, scores }: PsyQuizzNotebookProps) {
  const { locale, t } = useTranslation();
  const [activeTab, setActiveTab] = useState<'chat' | 'digest'>('chat');
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);

  const {
    anonymousKey,
    isPlus,
    remainingAiQuestions,
    maxFreeAiQuestions,
    syncUsageFromServer
  } = useAnonymous();
  const isVi = locale === 'vi';
  const isQuotaExhausted = !isPlus && remainingAiQuestions <= 0;

  const kb = KNOWLEDGE_BASE[assessment.id] || KNOWLEDGE_BASE['adhd'];

  const promptStarters = useMemo(
    () => buildPersonalizedPromptStarters(assessment.id, scores, isVi),
    [assessment.id, scores, isVi]
  );

  const initialWelcomeText = isVi
    ? `Xin chào! Tôi là **Trợ lý Nghiên cứu PsyQuizz AI** đồng hành cùng bài đánh giá **${assessment.name}**.\n\nTôi hỗ trợ giải thích kết quả, trả lời câu hỏi tiếp nối theo ngữ cảnh và đối chiếu tài liệu khoa học chuẩn hóa khi cần. Bạn có thể chọn gợi ý bên dưới hoặc đặt câu hỏi tự nhiên.`
    : `Hello! I am **PsyQuizz AI**, your psychological research assistant for **${assessment.name}**.\n\nI can explain your scores, answer natural follow-up questions, and ground claims in peer-reviewed literature when relevant. Choose a starter below or ask anything.`;

  const [messages, setMessages] = useState<NotebookMessage[]>([
    {
      id: 'welcome',
      sender: 'assistant',
      text: initialWelcomeText,
      source: 'PsyQuizz AI',
      citation: kb.academicCitation,
      timestamp: isVi ? 'Vừa xong' : 'Just now'
    }
  ]);
  const [inputText, setInputText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedCitationKey, setExpandedCitationKey] = useState<string | null>(null);
  const [crisisHotlines, setCrisisHotlines] = useState<HotlineItem[]>([]);
  const [crisisTriggered, setCrisisTriggered] = useState(false);

  const chatScrollContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (activeTab === 'chat' && chatScrollContainerRef.current) {
      chatScrollContainerRef.current.scrollTo({
        top: chatScrollContainerRef.current.scrollHeight,
        behavior: 'smooth'
      });
    }
  }, [messages, isLoading, activeTab]);

  const handleSendMessage = async (textToSend?: string, isRetry = false) => {
    const text = (textToSend || inputText).trim();
    if (!text || isLoading || crisisTriggered) return;

    if (isQuotaExhausted) {
      setShowUpgradeModal(true);
      return;
    }

    if (!isRetry) {
      const userMessage: NotebookMessage = {
        id: `user-${Date.now()}`,
        sender: 'user',
        text,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      };
      setMessages((prev) => [...prev, userMessage]);
    } else {
      setMessages((prev) => prev.filter((m) => !m.errorRetryQuestion));
    }

    if (!textToSend) setInputText('');
    setIsLoading(true);

    const requestId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const cleanHistory = messages
      .filter((m) => m.id !== 'welcome' && !m.errorRetryQuestion)
      .slice(-8)
      .map((m) => ({ role: m.sender, content: m.text }));

    try {
      const res = await fetch('/api/notebook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assessmentId: assessment.id,
          question: text,
          userResultsSummary: resultsSummary || '',
          history: cleanHistory,
          locale,
          anonymousKey,
          requestId
        })
      });

      const data = await res.json().catch(() => ({}));

      if (res.status === 402) {
        syncUsageFromServer(0, false);
        setMessages((prev) => [
          ...prev,
          {
            id: `quota-${Date.now()}`,
            sender: 'assistant',
            text:
              data?.message ||
              (isVi
                ? 'Bạn đã sử dụng hết 3 lượt hỏi AI miễn phí. Vui lòng nâng cấp **PsyQuizz Plus** để tiếp tục.'
                : 'You have used all 3 free AI queries. Upgrade to **PsyQuizz Plus** to continue.'),
            source: 'PsyQuizz Quota',
            isAiGenerated: false,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          }
        ]);
        setShowUpgradeModal(true);
        return;
      }

      if (!res.ok) {
        const errMsg =
          data?.message ||
          (isVi
            ? 'Trợ lý AI hiện đang gặp sự cố kết nối. Lượt hỏi của bạn không bị trừ — vui lòng bấm Thử lại.'
            : 'The AI assistant is temporarily unavailable. Your query turn was not deducted — please retry.');
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            sender: 'assistant',
            text: errMsg,
            source: 'PsyQuizz AI Status',
            isAiGenerated: false,
            errorRetryQuestion: data?.retryable !== false ? text : undefined,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          }
        ]);
        if (data?.remaining !== undefined) {
          syncUsageFromServer(data.remaining, data.isPlus);
        }
        return;
      }

      // Handle 3-Tier Clinical Safety Filter responses WITHOUT deducting quota
      if (data.crisis) {
        setCrisisTriggered(true);
        if (Array.isArray(data.hotlines)) {
          setCrisisHotlines(data.hotlines);
        }
      }

      // Authoritatively sync remaining quota from server ONLY when server reports it
      if (data.remaining !== undefined || typeof data.isPlus === 'boolean') {
        syncUsageFromServer(data.remaining ?? null, data.isPlus);
      }

      const assistantMessage: NotebookMessage = {
        id: `assistant-${Date.now()}`,
        sender: 'assistant',
        text: data.answer,
        source: data.source || (data.isAiGenerated ? 'PsyQuizz AI' : 'PsyQuizz Assessment Info'),
        citation: data.citation,
        citations: Array.isArray(data.citations) ? data.citations : [],
        clinics: Array.isArray(data.clinics) ? data.clinics : [],
        safetyTier: data.safetyTier,
        isAiGenerated: Boolean(data.isAiGenerated),
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      };

      setMessages((prev) => [...prev, assistantMessage]);
    } catch (err) {
      console.warn('API fetch error:', err);
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          sender: 'assistant',
          text: isVi
            ? 'Mất kết nối tới máy chủ AI. Lượt hỏi của bạn chưa bị trừ — vui lòng kiểm tra mạng và bấm Thử lại.'
            : 'Network error reaching the AI server. Your query turn was not deducted — please check your connection and retry.',
          source: 'PsyQuizz AI Status',
          isAiGenerated: false,
          errorRetryQuestion: text,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        }
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopyMessage = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div className="w-full h-[800px] sm:h-[860px] flex flex-col rounded-3xl bg-gradient-to-b from-[#130b29] to-[#0a0517] border border-purple-500/30 overflow-hidden shadow-2xl transition-all">
      {/* 1. PERMANENT TOP HEADER */}
      <div className="shrink-0 p-6 sm:p-8 border-b border-white/10 space-y-4 bg-[#130b29]/95 backdrop-blur-md z-10">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-purple-400">
            {t('common.notebook.title')}
          </span>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-brand-purple/20 text-brand-purple-light border border-purple-500/30">
            {t('common.notebook.connectedBadge')}
          </span>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-gradient-to-br from-purple-600/30 to-brand-teal/20 border border-purple-400/40 text-brand-teal shrink-0 shadow-lg">
              <BookOpen className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight leading-none">
                PsyQuizz Research Notebook
              </h3>
              <p className="text-xs text-gray-400 mt-1 line-clamp-1">
                {isVi ? `Tài liệu khoa học chuẩn hóa cho ${assessment.name}` : `Grounded academic companion for ${assessment.name}`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap self-start sm:self-auto">
            {isPlus ? (
              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-bold shadow-sm">
                <Crown className="w-3.5 h-3.5 text-amber-400" />
                <span>Plus Unlimited</span>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setShowUpgradeModal(true)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all ${
                  remainingAiQuestions > 0
                    ? 'bg-purple-950/60 text-purple-300 border-purple-500/30 hover:border-purple-400'
                    : 'bg-red-950/70 text-red-300 border-red-500/50 hover:bg-red-900/60 animate-pulse'
                }`}
                title={isVi ? 'Nhấp để xem gói PsyQuizz Plus' : 'Click to view PsyQuizz Plus'}
              >
                <Sparkles className={`w-3.5 h-3.5 ${remainingAiQuestions > 0 ? 'text-brand-teal' : 'text-red-400'}`} />
                <span>
                  {isVi
                    ? `${remainingAiQuestions}/${maxFreeAiQuestions} lượt hỏi AI`
                    : `${remainingAiQuestions}/${maxFreeAiQuestions} free AI queries`}
                </span>
                {remainingAiQuestions === 0 && (
                  <span className="text-[10px] bg-red-500 text-white px-1.5 py-0.2 rounded-full font-bold ml-0.5">
                    Hết
                  </span>
                )}
              </button>
            )}

            {assessment.notebookLmUrl && (
              <a
                href={assessment.notebookLmUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 hover:border-purple-400/60 text-xs font-semibold text-gray-200 hover:text-white transition-all shrink-0 shadow-sm"
              >
                <Sparkles className="w-3.5 h-3.5 text-brand-teal" />
                <span>Google NotebookLM</span>
                <ExternalLink className="w-3.5 h-3.5 text-gray-400" />
              </a>
            )}
          </div>
        </div>

        {/* 2-Tab Navigation: AI Assistant & Academic Digest */}
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => setActiveTab('chat')}
            className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
              activeTab === 'chat'
                ? 'bg-purple-600 text-white shadow-md'
                : 'bg-white/5 text-gray-300 hover:text-white hover:bg-white/10 border border-white/10'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>{isVi ? 'Trợ lý AI' : 'AI Assistant'}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('digest')}
            className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
              activeTab === 'digest'
                ? 'bg-teal-500/25 text-teal-200 border border-teal-400/40 shadow-md'
                : 'bg-white/5 text-gray-300 hover:text-white hover:bg-white/10 border border-white/10'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>{isVi ? 'Kho tài liệu chuẩn' : 'Academic Digest'}</span>
          </button>
        </div>
      </div>

      {/* 2. BODY CONTAINER */}
      {activeTab === 'chat' ? (
        <div className="flex-1 min-h-0 flex flex-col">
          {/* Scrollable Conversation Stream */}
          <div
            ref={chatScrollContainerRef}
            className="flex-1 min-h-0 p-6 sm:p-9 space-y-6 overflow-y-auto"
          >
            {messages.map((msg) => (
              <div key={msg.id} className="space-y-4">
                <div className={`flex gap-3 sm:gap-4 ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}>
                  {msg.sender === 'assistant' && (
                    <div className="w-8 h-8 rounded-full bg-brand-purple/30 border border-purple-400/40 flex items-center justify-center shrink-0 text-brand-teal mt-1 shadow-sm">
                      <Bot className="w-4 h-4" />
                    </div>
                  )}

                  <div className={`space-y-2 max-w-[88%] sm:max-w-[80%] min-w-0 ${msg.sender === 'user' ? 'items-end' : 'items-start'}`}>
                    <div
                      className={`p-4 sm:p-5 rounded-2xl text-sm leading-relaxed shadow-md min-w-0 break-words [overflow-wrap:anywhere] ${
                        msg.sender === 'user'
                          ? 'bg-gradient-to-r from-purple-600 to-indigo-600 text-white rounded-tr-none'
                          : msg.safetyTier === 'crisis'
                          ? 'bg-rose-950/60 border border-rose-500/50 text-rose-100 rounded-tl-none'
                          : 'bg-[#180e33] border border-purple-500/30 text-gray-100 rounded-tl-none'
                      }`}
                    >
                      <FormattedMessageText content={msg.text} />

                      {/* Retry action when AI request fails without deducting quota */}
                      {msg.errorRetryQuestion && (
                        <div className="mt-3 pt-2.5 border-t border-white/10">
                          <button
                            type="button"
                            disabled={isLoading}
                            onClick={() => handleSendMessage(msg.errorRetryQuestion, true)}
                            className="px-3.5 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-40"
                          >
                            {isVi ? 'Thử lại' : 'Retry'}
                          </button>
                        </div>
                      )}

                      {/* Clinic referral buttons for medical boundary */}
                      {msg.clinics && msg.clinics.length > 0 && (
                        <div className="mt-3 pt-3 border-t border-white/10 flex flex-wrap gap-2">
                          {msg.clinics.map((c, idx) => (
                            <a
                              key={idx}
                              href={c.url}
                              target={c.url.startsWith('http') ? '_blank' : undefined}
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-teal-500/20 hover:bg-teal-500/30 border border-teal-400/40 text-teal-200 text-xs font-semibold transition-all"
                            >
                              <span>{c.name}</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Interactive Citation Pills (Expandable Excerpts) */}
                    {msg.sender === 'assistant' && msg.citations && msg.citations.length > 0 && (
                      <div className="space-y-2 pt-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[10px] uppercase tracking-wider text-gray-400 font-semibold mr-1">
                            {isVi ? 'Nguồn trích dẫn:' : 'Citations:'}
                          </span>
                          {msg.citations.map((cit) => {
                            const citKey = `${msg.id}-${cit.id}`;
                            const isExpanded = expandedCitationKey === citKey;
                            return (
                              <button
                                key={cit.id}
                                type="button"
                                onClick={() => setExpandedCitationKey(isExpanded ? null : citKey)}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer ${
                                  isExpanded
                                    ? 'bg-teal-500/25 border-teal-400 text-teal-200'
                                    : 'bg-purple-950/70 border-purple-500/30 text-purple-200 hover:border-purple-400'
                                }`}
                              >
                                <span className="font-mono font-bold">[{cit.id}]</span>
                                <span className="max-w-[160px] truncate">{cit.title}</span>
                                {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                              </button>
                            );
                          })}
                        </div>

                        {msg.citations.map((cit) => {
                          const citKey = `${msg.id}-${cit.id}`;
                          if (expandedCitationKey !== citKey) return null;
                          return (
                            <div
                              key={citKey}
                              className="p-3.5 rounded-xl bg-black/50 border border-teal-500/30 text-xs space-y-1.5 animate-in fade-in duration-150"
                            >
                              <div className="font-bold text-teal-300 flex items-center justify-between gap-2">
                                <span>[{cit.id}] {cit.title}</span>
                              </div>
                              <p className="text-gray-200 leading-relaxed">{cit.excerpt}</p>
                              <p className="text-[11px] text-gray-400 font-mono pt-1 border-t border-white/5">
                                {cit.source}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Assistant Metadata */}
                    {msg.sender === 'assistant' && (
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-gray-400 pl-1">
                        {msg.source && (
                          <span className="px-2 py-0.5 rounded-md bg-purple-950/60 border border-purple-800/40 text-purple-300 font-mono text-[10px]">
                            {msg.source}
                          </span>
                        )}
                        <span>•</span>
                        <span>{msg.timestamp}</span>
                        <button
                          onClick={() => handleCopyMessage(msg.id, msg.text)}
                          className="ml-auto text-gray-400 hover:text-white flex items-center gap-1 text-[11px] p-1 rounded hover:bg-white/5 transition-colors"
                          title="Copy answer"
                        >
                          {copiedId === msg.id ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-400" />
                              <span className="text-emerald-400">{t('common.notebook.btnCopied')}</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>{t('common.notebook.btnCopy')}</span>
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}

            {isLoading && (
              <div className="flex gap-3 items-center pl-1">
                <div className="w-8 h-8 rounded-full bg-brand-purple/30 border border-purple-400/40 flex items-center justify-center shrink-0 text-brand-teal shadow-sm">
                  <Bot className="w-4 h-4" />
                </div>
                <div className="px-4 py-3 rounded-2xl rounded-tl-none bg-[#180e33] border border-purple-500/30 text-xs text-purple-300 flex items-center gap-2.5">
                  <span className="w-2 h-2 rounded-full bg-purple-400 animate-ping" />
                  <span>{isVi ? 'Gemini AI đang đối chiếu tài liệu nghiên cứu...' : 'Gemini AI is grounding response in literature...'}</span>
                </div>
              </div>
            )}
          </div>

          {/* Crisis Protocol Banner when triggered */}
          {crisisTriggered && (
            <div className="shrink-0 mx-4 mb-3 p-4 rounded-2xl bg-rose-950/85 border border-rose-500/60 space-y-3 shadow-xl">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2 text-rose-200 font-bold text-xs sm:text-sm">
                  <ShieldAlert className="w-5 h-5 text-rose-400 shrink-0" />
                  <span>
                    {isVi
                      ? 'Giao thức An toàn Khủng hoảng: Phản hồi AI đã tạm ngưng để ưu tiên hỗ trợ bạn.'
                      : 'Crisis Safety Protocol: AI responses paused to prioritize your safety.'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setCrisisTriggered(false)}
                  className="text-[11px] text-rose-200/80 hover:text-white underline shrink-0 cursor-pointer"
                >
                  {isVi ? 'Tôi đã an toàn' : 'I am safe'}
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {crisisHotlines.map((h, i) => (
                  <a
                    key={i}
                    href={h.href}
                    className="flex items-center justify-between p-2.5 rounded-xl bg-black/40 border border-rose-400/30 hover:border-rose-300 text-xs transition-all"
                  >
                    <div className="pr-2">
                      <p className="font-bold text-white">{h.name}</p>
                      <p className="text-[10px] text-gray-300">{h.desc}</p>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-mono font-bold flex items-center gap-1 shrink-0">
                      <PhoneCall className="w-3 h-3" />
                      {h.number}
                    </span>
                  </a>
                ))}
              </div>
            </div>
          )}

          {/* Personalized Prompt Starters */}
          {!isQuotaExhausted && !crisisTriggered && (
            <div className="shrink-0 px-4 sm:px-6 pt-3 pb-1 border-t border-white/5 bg-[#0c061c]/80 flex flex-wrap gap-2">
              {promptStarters.map((prompt, idx) => (
                <button
                  key={idx}
                  type="button"
                  disabled={isLoading}
                  onClick={() => handleSendMessage(prompt)}
                  className="text-left px-3 py-1.5 rounded-xl bg-purple-950/50 hover:bg-purple-800/50 border border-purple-500/30 hover:border-purple-400 text-[11px] text-purple-200 hover:text-white transition-all cursor-pointer disabled:opacity-40"
                >
                  {prompt}
                </button>
              ))}
            </div>
          )}

          {/* Bottom Input Bar or Quota Upgrade Banner */}
          <div className="shrink-0 p-4 sm:p-5 bg-[#0f0822] border-t border-purple-500/20">
            {isQuotaExhausted ? (
              <div className="p-4 rounded-2xl bg-gradient-to-r from-purple-950/90 via-indigo-950/80 to-[#180e33] border border-purple-500/40 flex flex-col sm:flex-row items-center justify-between gap-3 shadow-lg animate-in fade-in">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
                    <Lock className="w-5 h-5" />
                  </div>
                  <div className="space-y-0.5 text-center sm:text-left">
                    <h4 className="text-sm font-bold text-white flex items-center gap-2 justify-center sm:justify-start">
                      <span>{isVi ? 'Đã sử dụng hết 3 lượt hỏi AI miễn phí' : 'Used all 3 free AI queries'}</span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-red-500/20 text-red-300 border border-red-500/30 font-bold">
                        0/3
                      </span>
                    </h4>
                    <p className="text-xs text-gray-300 leading-relaxed">
                      {isVi
                        ? 'Mở khóa PsyQuizz Plus để hỏi đáp vô hạn với Trợ lý AI và đối chiếu chéo chuyên sâu.'
                        : 'Upgrade to PsyQuizz Plus for unlimited grounded AI research and cross-scale insights.'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setShowUpgradeModal(true)}
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 via-pink-500 to-purple-600 hover:from-amber-400 hover:to-purple-500 text-white font-bold text-xs shadow-md transition-all shrink-0 active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Crown className="w-3.5 h-3.5" />
                  <span>{isVi ? 'Mở khóa PsyQuizz Plus' : 'Unlock PsyQuizz Plus'}</span>
                </button>
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendMessage();
                }}
                className="flex items-center gap-3 w-full"
              >
                <input
                  type="text"
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder={
                    crisisTriggered
                      ? (isVi ? 'Trò chuyện AI đang tạm ngưng để ưu tiên an toàn...' : 'AI chat paused for your safety...')
                      : isVi
                      ? `Đặt câu hỏi về ${assessment.code} hoặc kết quả của bạn (${remainingAiQuestions} lượt còn lại)...`
                      : `Ask anything about ${assessment.code} (${remainingAiQuestions} free turns left)...`
                  }
                  disabled={isLoading || crisisTriggered}
                  className="flex-1 bg-black/60 border border-white/15 focus:border-purple-400 rounded-2xl px-5 py-3.5 text-sm text-white placeholder-gray-500 focus:outline-none transition-all disabled:opacity-50 shadow-inner"
                />
                <button
                  type="submit"
                  disabled={!inputText.trim() || isLoading || crisisTriggered}
                  className="px-6 py-3.5 rounded-2xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white text-sm font-bold transition-all disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-2 shadow-lg shadow-purple-600/25 shrink-0 active:scale-95"
                >
                  <span>{isVi ? 'Gửi' : 'Send'}</span>
                  <Send className="w-4 h-4" />
                </button>
              </form>
            )}
          </div>
        </div>
      ) : (
        /* TAB 2: ACADEMIC DIGEST (CURATED LITERATURE FROM KNOWLEDGE BASE) */
        <div className="flex-1 min-h-0 overflow-y-auto p-6 sm:p-9 space-y-6">
          <div className="p-5 rounded-2xl bg-purple-950/40 border border-purple-500/30 space-y-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-teal-300">
              {isVi ? 'Nguồn học thuật gốc' : 'Canonical Academic Source'}
            </span>
            <h4 className="text-base sm:text-lg font-bold text-white">{kb.title}</h4>
            <p className="text-xs sm:text-sm text-gray-300 leading-relaxed">{kb.foundationalTheory}</p>
            {kb.neurobiologyNote && (
              <p className="text-xs text-purple-200/90 leading-relaxed pt-2 border-t border-white/10">
                <strong>{isVi ? 'Cơ chế sinh học & Thần kinh:' : 'Neurobiological Mechanism:'}</strong> {kb.neurobiologyNote}
              </p>
            )}
            <p className="text-[11px] font-mono text-gray-400 pt-1">{kb.academicCitation}</p>
          </div>

          <div className="space-y-4">
            <h4 className="text-sm font-bold uppercase tracking-wider text-purple-300">
              {isVi ? 'Bài tổng hợp nghiên cứu' : 'Curated Research Articles'}
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {kb.articles.map((art, i) => (
                <div key={i} className="p-5 rounded-2xl bg-[#180e33] border border-white/10 space-y-3">
                  <span className="px-2.5 py-0.5 rounded-full bg-teal-500/15 border border-teal-500/30 text-teal-300 text-[10px] font-bold">
                    {art.category}
                  </span>
                  <h5 className="text-sm sm:text-base font-bold text-white leading-snug">{art.title}</h5>
                  <p className="text-xs text-gray-300 leading-relaxed">{art.content}</p>
                  <ul className="space-y-1.5 pt-2 border-t border-white/5 text-xs text-purple-200">
                    {art.keyTakeaways.map((tk, kIdx) => (
                      <li key={kIdx} className="flex items-start gap-2">
                        <span className="text-teal-400">•</span>
                        <span>{tk}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <h4 className="text-sm font-bold uppercase tracking-wider text-purple-300">
              {isVi ? 'Câu hỏi khoa học thường gặp (FAQ)' : 'Evidence-Based FAQ'}
            </h4>
            <div className="space-y-3">
              {kb.faq.map((item, idx) => (
                <div key={idx} className="p-4 rounded-2xl bg-black/40 border border-white/10 space-y-1.5">
                  <h5 className="text-xs sm:text-sm font-bold text-white">{item.question}</h5>
                  <p className="text-xs text-gray-300 leading-relaxed">{item.answer}</p>
                  <span className="text-[10px] font-mono text-gray-400 block pt-1">{item.citation}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL: PSYQUIZZ PLUS UPGRADE ================= */}
      {showUpgradeModal && (
        <PremiumUpgradeModal
          isOpen={showUpgradeModal}
          onClose={() => setShowUpgradeModal(false)}
        />
      )}
    </div>
  );
}
