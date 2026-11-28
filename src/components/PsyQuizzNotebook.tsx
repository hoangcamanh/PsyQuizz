'use client';

import React, { useState, useEffect, useRef } from 'react';
import { 
  BookOpen, 
  Sparkles, 
  Send, 
  ExternalLink, 
  Copy, 
  Check, 
  MessageSquare, 
  FileText, 
  Edit3, 
  RotateCcw, 
  HelpCircle, 
  Bookmark, 
  Bot,
  Lock,
  Crown
} from 'lucide-react';
import { AssessmentDefinition } from '@/data/assessments/types';
import { KNOWLEDGE_BASE, queryAssessmentKnowledge } from '@/data/assessments/knowledgeBase';
import { useTranslation } from '@/i18n/I18nContext';
import { useAnonymous } from '@/context/AnonymousContext';
import PremiumUpgradeModal from './PremiumUpgradeModal';

interface NotebookMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  citation?: string;
  source?: string;
  timestamp: string;
}

interface PsyQuizzNotebookProps {
  assessment: AssessmentDefinition;
  resultsSummary?: string;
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

// Comprehensive message formatter with proper paragraph & bullet list line breaking
function FormattedMessageText({ content }: { content: string }) {
  let text = content.replace(/\r\n/g, '\n');

  // 1. Separate citation tag onto its own line
  text = text.replace(/([^\n])\s*(\[Source:[^\]]+\])/gi, '$1\n\n$2');

  // 2. Break apart clumped bullets that don't start on their own line
  // Example: "...world. * **Neurobiology..." -> "...world.\n\n* **Neurobiology..."
  text = text.replace(/([^\n])\s*([*•-])\s+(\*\*|[A-Z])/g, '$1\n\n$2 $3');

  // Split into blocks by double newlines
  const blocks = text.split(/\n\n+/);

  return (
    <div className="space-y-3 font-sans text-sm leading-relaxed">
      {blocks.map((block, bIdx) => {
        const trimmed = block.trim();
        if (!trimmed) return null;

        // Citation tag formatting: light, italic, subtle badge
        if (trimmed.startsWith('[Source:') && trimmed.endsWith(']')) {
          return (
            <p key={bIdx} className="text-xs text-gray-400 italic pt-2 border-t border-white/5 font-serif">
              {trimmed}
            </p>
          );
        }

        // Headings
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

        // Check lines
        const lines = trimmed.split('\n').map((l) => l.trim()).filter(Boolean);

        // If ALL lines in this block are bullets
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

        // If lines contain a mix of prose and bullets, handle line by line:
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

        // Regular paragraph with single newline support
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

export function PsyQuizzNotebook({ assessment, resultsSummary }: PsyQuizzNotebookProps) {
  const { locale, t } = useTranslation();
  const [activeTab, setActiveTab] = useState<'chat' | 'digest' | 'journal'>('chat');
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Anonymous identity & AI question quota
  const {
    anonymousKey,
    isPlus,
    remainingAiQuestions,
    maxFreeAiQuestions,
    useAiQuestion,
    syncUsageFromServer
  } = useAnonymous();
  const isVi = locale === 'vi';
  const isQuotaExhausted = !isPlus && remainingAiQuestions <= 0;
  
  // Knowledge base reference
  const kb = KNOWLEDGE_BASE[assessment.id] || KNOWLEDGE_BASE['adhd'];

  // Chat State
  const initialWelcomeText = isVi
    ? `Xin chào! Tôi là **Trợ lý Nghiên cứu PsyQuizz** đồng hành cùng bài đánh giá **${assessment.name}**.\n\nTôi được kết nối với tài liệu khoa học chuẩn hóa (${kb.canonicalSource}). Bạn có thể đặt câu hỏi về hồ sơ điểm số, cơ chế tâm lý sinh học, định hướng công việc phù hợp, hoặc các chiến lược thích nghi dựa trên bằng chứng khoa học.\n\nNhập câu hỏi của bạn vào ô bên dưới để bắt đầu!`
    : `Hello! I am your **PsyQuizz Research Companion** for the **${assessment.name}**.\n\nI am connected with verified scientific literature (${kb.canonicalSource}). Ask me anything about your score profile, psychological mechanisms, career alignment, or evidence-based lifestyle adaptations.\n\nType your question in the input box below to begin!`;

  const [messages, setMessages] = useState<NotebookMessage[]>([
    {
      id: 'welcome',
      sender: 'assistant',
      text: initialWelcomeText,
      source: kb.canonicalSource,
      citation: kb.academicCitation,
      timestamp: isVi ? 'Vừa xong' : 'Just now'
    }
  ]);
  const [inputText, setInputText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  
  // Ref strictly to the inner chat messages scroll container
  const chatScrollContainerRef = useRef<HTMLDivElement>(null);

  // Journal State
  const journalStorageKey = `psyquizz_notes_${assessment.id}`;
  const [journalContent, setJournalContent] = useState('');
  const [isJournalSaved, setIsJournalSaved] = useState(false);

  // Load saved notes from localStorage
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem(journalStorageKey);
      if (saved) {
        setJournalContent(saved);
      }
    }
  }, [journalStorageKey]);

  // Scroll ONLY the inner chat container
  useEffect(() => {
    if (activeTab === 'chat' && chatScrollContainerRef.current) {
      chatScrollContainerRef.current.scrollTo({
        top: chatScrollContainerRef.current.scrollHeight,
        behavior: 'smooth'
      });
    }
  }, [messages, isLoading, activeTab]);

  const handleSendMessage = async (textToSend?: string) => {
    const text = (textToSend || inputText).trim();
    if (!text || isLoading) return;

    // Check Anonymous AI Quota
    if (isQuotaExhausted) {
      setShowUpgradeModal(true);
      return;
    }

    const userMessage: NotebookMessage = {
      id: `user-${Date.now()}`,
      sender: 'user',
      text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    setMessages((prev) => [...prev, userMessage]);
    if (!textToSend) setInputText('');
    setIsLoading(true);

    // Decrement quota turn
    useAiQuestion();

    try {
      const res = await fetch('/api/notebook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assessmentId: assessment.id,
          question: text,
          userResultsSummary: resultsSummary || assessment.subtitle,
          history: messages.slice(-4),
          locale,
          anonymousKey
        })
      });

      if (res.status === 402) {
        syncUsageFromServer(0, false);
        setShowUpgradeModal(true);
        return;
      }

      if (!res.ok) {
        throw new Error('Failed to fetch response');
      }

      const data = await res.json();
      if (data.remaining !== undefined || typeof data.isPlus === 'boolean') {
        syncUsageFromServer(data.remaining ?? null, data.isPlus);
      }

      const assistantMessage: NotebookMessage = {
        id: `assistant-${Date.now()}`,
        sender: 'assistant',
        text: data.answer,
        source: data.source,
        citation: data.citation,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      };

      setMessages((prev) => [...prev, assistantMessage]);
    } catch (err) {
      console.warn('API fetch error, using local fallback:', err);
      const fallbackResult = queryAssessmentKnowledge(assessment.id, text, resultsSummary, locale);
      const assistantMessage: NotebookMessage = {
        id: `assistant-${Date.now()}`,
        sender: 'assistant',
        text: fallbackResult.answer,
        source: fallbackResult.source,
        citation: fallbackResult.citation,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      };
      setMessages((prev) => [...prev, assistantMessage]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopyMessage = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleJournalChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setJournalContent(val);
    if (typeof window !== 'undefined') {
      localStorage.setItem(journalStorageKey, val);
      setIsJournalSaved(true);
      setTimeout(() => setIsJournalSaved(false), 1500);
    }
  };

  const handleClearJournal = () => {
    const confirmMsg = isVi 
      ? 'Xóa toàn bộ ghi chú cá nhân của bạn cho bài đánh giá này?'
      : 'Clear all personal notes for this assessment?';
    if (window.confirm(confirmMsg)) {
      setJournalContent('');
      if (typeof window !== 'undefined') {
        localStorage.removeItem(journalStorageKey);
      }
    }
  };

  const handleCopyJournal = () => {
    navigator.clipboard.writeText(journalContent);
    setCopiedId('journal');
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div className="w-full h-[800px] sm:h-[860px] flex flex-col rounded-3xl bg-gradient-to-b from-[#130b29] to-[#0a0517] border border-purple-500/30 overflow-hidden shadow-2xl transition-all">
      {/* 1. PERMANENT TOP HEADER */}
      <div className="shrink-0 p-6 sm:p-8 border-b border-white/10 space-y-4 bg-[#130b29]/95 backdrop-blur-md z-10">
        {/* Eyebrow */}
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-purple-400">
            {t('common.notebook.title')}
          </span>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-brand-purple/20 text-brand-purple-light border border-purple-500/30">
            {t('common.notebook.connectedBadge')}
          </span>
        </div>

        {/* Title Row + Google NotebookLM Button & Quota Indicator */}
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
            {/* AI Quota Pill */}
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
      </div>

      {/* 2. BODY CONTAINER — AI ASSISTANT ONLY */}
      <div className="flex-1 min-h-0 flex flex-col">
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
                            : 'bg-[#180e33] border border-purple-500/30 text-gray-100 rounded-tl-none'
                        }`}
                      >
                        <FormattedMessageText content={msg.text} />
                      </div>

                      {/* Assistant Metadata (Academic Source + Copy Action) */}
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
                    <span>{isVi ? 'Gemini AI đang phân tích tài liệu nghiên cứu...' : 'Gemini AI is analyzing research literature...'}</span>
                  </div>
                </div>
              )}
            </div>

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
                      isVi
                        ? `Đặt câu hỏi về ${assessment.code} hoặc kết quả của bạn (${remainingAiQuestions} lượt còn lại)...`
                        : `Ask anything about ${assessment.code} (${remainingAiQuestions} free turns left)...`
                    }
                    disabled={isLoading}
                    className="flex-1 bg-black/60 border border-white/15 focus:border-purple-400 rounded-2xl px-5 py-3.5 text-sm text-white placeholder-gray-500 focus:outline-none transition-all disabled:opacity-50 shadow-inner"
                  />
                  <button
                    type="submit"
                    disabled={!inputText.trim() || isLoading}
                    className="px-6 py-3.5 rounded-2xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white text-sm font-bold transition-all disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-2 shadow-lg shadow-purple-600/25 shrink-0 active:scale-95"
                  >
                    <span>{isVi ? 'Gửi' : 'Send'}</span>
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              )}
            </div>
          </div>
      </div>

      {/* ================= MODAL: PSYQUIZZ PLUS UPGRADE ================= */}
      <PremiumUpgradeModal 
        isOpen={showUpgradeModal} 
        onClose={() => setShowUpgradeModal(false)} 
      />
    </div>
  );
}
