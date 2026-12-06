'use client';

import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import WaveBackground from '@/components/WaveBackground';
import { 
  ArrowLeft, 
  ArrowRight, 
  CheckCircle2, 
  RotateCcw, 
  ShieldAlert, 
  Heart,
  Download,
  History,
  FileText,
  Sparkles,
  Trash2
} from 'lucide-react';
import { getAssessmentById } from '@/data/assessments';
import { useTranslation } from '@/i18n/I18nContext';
import { trackLiveEvent } from '@/lib/realtimeAnalytics';
import { useAnonymous } from '@/context/AnonymousContext';
import { saveAssessmentToHistory } from '@/lib/assessmentHistory';

const AssessmentVisualizer = dynamic(
  () => import('@/components/visualizations/AssessmentVisualizer'),
  { ssr: false }
);
const PsyQuizzNotebook = dynamic(
  () => import('@/components/PsyQuizzNotebook').then((m) => m.PsyQuizzNotebook),
  { ssr: false }
);
const SafeNextStepRouting = dynamic(() => import('@/components/SafeNextStepRouting'), {
  ssr: false
});
const ExportReportModal = dynamic(() => import('@/components/ExportReportModal'), { ssr: false });
const AssessmentHistoryModal = dynamic(() => import('@/components/AssessmentHistoryModal'), { ssr: false });
const PersonalMindCardModal = dynamic(() => import('@/components/PersonalMindCardModal'), { ssr: false });

const QuestionDotGrid = React.memo(function QuestionDotGrid({
  questions,
  answers,
  currentIndex,
  onSelectIndex
}: {
  questions: Array<{ id: number }>;
  answers: Record<number, number>;
  currentIndex: number;
  onSelectIndex: (idx: number) => void;
}) {
  return (
    <div className="pt-4 flex flex-wrap gap-1.5 justify-center max-h-24 overflow-y-auto border-t border-white/5">
      {questions.map((q, idx) => {
        const isAnswered = answers[q.id] !== undefined;
        const isCurrent = idx === currentIndex;
        return (
          <button
            key={q.id}
            onClick={() => onSelectIndex(idx)}
            className={`w-7 h-7 rounded-lg text-xs font-semibold transition-colors ${
              isCurrent
                ? 'bg-white text-black font-bold ring-1 ring-white'
                : isAnswered
                ? 'bg-purple-900/60 border border-purple-500/50 text-purple-200'
                : 'bg-white/5 text-gray-500 hover:text-gray-300'
            }`}
          >
            {idx + 1}
          </button>
        );
      })}
    </div>
  );
});

export default function AssessmentRunnerPage() {
  const params = useParams();
  const router = useRouter();
  const { locale, t } = useTranslation();
  const { anonymousKey, purgeAllSessionData } = useAnonymous();
  const assessmentId = params?.id as string;
  const assessment = useMemo(() => getAssessmentById(assessmentId, locale), [assessmentId, locale]);

  const draftStorageKey = `psyquizz_draft_${assessmentId}`;
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isCompleted, setIsCompleted] = useState(false);
  const [isConsentChecked, setIsConsentChecked] = useState(false);
  const [isAdultConfirmed, setIsAdultConfirmed] = useState(false);
  const [gatePassed, setGatePassed] = useState(false);
  const [draftRestored, setDraftRestored] = useState(false);
  const [startTracked, setStartTracked] = useState(false);
  const [showExitModal, setShowExitModal] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [showMindCardModal, setShowMindCardModal] = useState(false);

  const advanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const draftTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingDraftRef = useRef<{ answers: Record<number, number>; currentIndex: number } | null>(null);

  const clearPendingDraftSave = useCallback(() => {
    if (draftTimerRef.current) {
      clearTimeout(draftTimerRef.current);
      draftTimerRef.current = null;
    }
    pendingDraftRef.current = null;
  }, []);

  const flushPendingDraftSync = useCallback(() => {
    if (typeof window === 'undefined' || !pendingDraftRef.current) return;
    const payload = pendingDraftRef.current;
    clearPendingDraftSave();
    try {
      localStorage.setItem(
        draftStorageKey,
        JSON.stringify({ answers: payload.answers, currentIndex: payload.currentIndex, updatedAt: Date.now() })
      );
    } catch {
      // Ignore storage unavailable / quota exceeded
    }
  }, [clearPendingDraftSave, draftStorageKey]);

  useEffect(() => {
    return () => {
      if (advanceTimerRef.current) clearTimeout(advanceTimerRef.current);
      flushPendingDraftSync();
    };
  }, [flushPendingDraftSync]);

  // Warn before browser unload/refresh & flush pending draft only if still in progress
  React.useEffect(() => {
    if (isCompleted || Object.keys(answers).length === 0) return;

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      flushPendingDraftSync();
      e.preventDefault();
      e.returnValue = '';
    };

    const handlePageHide = () => {
      flushPendingDraftSync();
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [isCompleted, answers, flushPendingDraftSync]);

  useEffect(() => {
    trackLiveEvent('pageview');
    if (typeof window === 'undefined') return;

    const sp = new URLSearchParams(window.location.search);
    const hasConsentParam = sp.get('consented') === '1';
    const hasAdultParam = sp.get('adult') === '1';

    if (hasConsentParam && (assessmentId !== 'adhd' || hasAdultParam)) {
      setIsConsentChecked(true);
      if (hasAdultParam) setIsAdultConfirmed(true);
      setGatePassed(true);
    }

    // Restore autosaved draft if available
    try {
      const rawDraft = localStorage.getItem(draftStorageKey);
      if (rawDraft) {
        const parsed = JSON.parse(rawDraft);
        if (parsed && typeof parsed.answers === 'object' && Object.keys(parsed.answers).length > 0) {
          setAnswers(parsed.answers);
          if (typeof parsed.currentIndex === 'number') {
            setCurrentIndex(parsed.currentIndex);
          }
          setDraftRestored(true);
          setGatePassed(true);
          setIsConsentChecked(true);
          if (assessmentId === 'adhd') setIsAdultConfirmed(true);
        }
      }
    } catch {
      // Ignore corrupt draft
    }
  }, [assessmentId, draftStorageKey]);

  // Track start_test once when user enters the quiz
  useEffect(() => {
    if (gatePassed && !startTracked && assessment?.id) {
      setStartTracked(true);
      trackLiveEvent('start_test', { testId: assessment.id });
    }
  }, [gatePassed, startTracked, assessment?.id]);

  // Coalesced autosave draft on answer/step change (avoids double JSON.stringify + localStorage write per click)
  useEffect(() => {
    if (typeof window === 'undefined' || isCompleted || Object.keys(answers).length === 0) return;
    pendingDraftRef.current = { answers, currentIndex };
    if (draftTimerRef.current) clearTimeout(draftTimerRef.current);
    draftTimerRef.current = setTimeout(() => {
      draftTimerRef.current = null;
      const payload = pendingDraftRef.current;
      pendingDraftRef.current = null;
      if (!payload) return;
      try {
        localStorage.setItem(
          draftStorageKey,
          JSON.stringify({ answers: payload.answers, currentIndex: payload.currentIndex, updatedAt: Date.now() })
        );
      } catch {
        // Ignore storage unavailable / quota errors
      }
    }, 260);
  }, [answers, currentIndex, isCompleted, draftStorageKey]);

  useEffect(() => {
    if (isCompleted && assessment?.id) {
      clearPendingDraftSave();
      trackLiveEvent('test_complete', { testId: assessment.id });
      if (typeof window !== 'undefined') {
        try {
          localStorage.removeItem(draftStorageKey);
        } catch {
          // Ignore storage error
        }
      }
    }
  }, [isCompleted, assessment?.id, draftStorageKey, clearPendingDraftSave]);

  const handleAttemptExit = () => {
    if (!isCompleted && Object.keys(answers).length > 0) {
      setShowExitModal(true);
    } else {
      router.push('/');
    }
  };

  const handleConfirmExit = () => {
    setShowExitModal(false);
    router.push('/');
  };

  if (!assessment) {
    return (
      <div className="min-h-screen bg-[#080314] text-white flex flex-col justify-between selection:bg-brand-purple selection:text-white relative">
        <Header onOpenAuth={() => {}} onOpenTest={() => router.push('/')} />
        <main className="flex-1 flex items-center justify-center p-6 text-center z-10">
          <div className="p-8 rounded-2xl bg-[#0d0818] border border-white/15 max-w-md space-y-4 shadow-2xl">
            <ShieldAlert className="w-12 h-12 text-amber-400 mx-auto" />
            <h2 className="text-xl font-bold text-white">{t('common.runner.notFoundTitle')}</h2>
            <p className="text-gray-400 text-sm">
              {t('common.runner.notFoundMessage', { id: assessmentId })}
            </p>
            <Link
              href="/"
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-white text-black hover:bg-gray-200 font-semibold text-sm transition-all"
            >
              <ArrowLeft className="w-4 h-4" /> {t('common.runner.backHome')}
            </Link>
          </div>
        </main>
        <Footer onOpenTest={() => router.push('/')} />
      </div>
    );
  }

  const questions = assessment.questions;
  const currentQuestion = questions[currentIndex];
  const totalQuestions = questions.length;
  const answeredCount = Object.keys(answers).length;
  const progressPercent = Math.round((answeredCount / totalQuestions) * 100);

  const handleSelectOption = (value: number) => {
    if (advanceTimerRef.current) {
      clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }

    const updatedAnswers = {
      ...answers,
      [currentQuestion.id]: value
    };
    setAnswers(updatedAnswers);

    const isAllComplete = Object.keys(updatedAnswers).length >= totalQuestions;

    if (isAllComplete) {
      clearPendingDraftSave();
      advanceTimerRef.current = setTimeout(() => {
        advanceTimerRef.current = null;
        setIsCompleted(true);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }, 200);
      return;
    }

    // Find the NEXT unanswered question forward from currentIndex + 1
    let nextUnansweredIndex = -1;
    for (let i = currentIndex + 1; i < totalQuestions; i++) {
      if (updatedAnswers[questions[i].id] === undefined) {
        nextUnansweredIndex = i;
        break;
      }
    }

    // If none found ahead, wrap around from 0 up to currentIndex - 1
    if (nextUnansweredIndex === -1) {
      for (let i = 0; i < currentIndex; i++) {
        if (updatedAnswers[questions[i].id] === undefined) {
          nextUnansweredIndex = i;
          break;
        }
      }
    }

    if (nextUnansweredIndex !== -1) {
      advanceTimerRef.current = setTimeout(() => {
        advanceTimerRef.current = null;
        setCurrentIndex(nextUnansweredIndex);
      }, 150);
    } else {
      clearPendingDraftSave();
      advanceTimerRef.current = setTimeout(() => {
        advanceTimerRef.current = null;
        setIsCompleted(true);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }, 200);
    }
  };

  const handlePrevious = () => {
    if (currentIndex > 0) setCurrentIndex(prev => prev - 1);
  };

  const handleNext = () => {
    if (currentIndex < totalQuestions - 1) setCurrentIndex(prev => prev + 1);
  };

  const handleFinish = () => {
    if (advanceTimerRef.current) {
      clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    clearPendingDraftSave();
    setIsCompleted(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleReset = () => {
    if (advanceTimerRef.current) {
      clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    clearPendingDraftSave();
    setAnswers({});
    setCurrentIndex(0);
    setIsCompleted(false);
    setDraftRestored(false);
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem(draftStorageKey);
      } catch {
        // Ignore storage error
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const results = useMemo(() => {
    if (!isCompleted) return null;
    return assessment.calculateResults(answers);
  }, [assessment, answers, isCompleted]);

  // Auto-save completed assessment into History
  useEffect(() => {
    if (isCompleted && results && assessment) {
      let dassMetrics = undefined;
      if (assessment.id === 'dass-21') {
        dassMetrics = {
          depression: results.scores.depression?.score ?? 0,
          anxiety: results.scores.anxiety?.score ?? 0,
          stress: results.scores.stress?.score ?? 0
        };
      }
      saveAssessmentToHistory({
        assessmentId: assessment.id,
        code: assessment.code,
        assessmentName: assessment.name,
        title: results.title,
        summary: results.summary,
        riskTier: results.actionGuide?.riskTier,
        scores: Object.fromEntries(
          Object.entries(results.scores).map(([k, v]) => [
            k,
            {
              id: v.id,
              name: v.name,
              score: v.score,
              maxScore: v.maxScore,
              levelLabel: v.levelLabel,
              levelColor: v.levelColor
            }
          ])
        ),
        dassMetrics
      });
    }
  }, [isCompleted, results, assessment]);

  return (
    <div className="min-h-screen bg-[#080314] text-white flex flex-col justify-between selection:bg-brand-purple selection:text-white relative overflow-hidden">
      
      {/* Silky Wave WebGL Background */}
      <WaveBackground />

      {/* Dark overlay & zero-blur radial ambient cosmic glows */}
      <div className="absolute inset-0 pointer-events-none z-[1] bg-gradient-to-b from-black/50 via-black/30 to-black/60" />
      <div className="absolute inset-0 pointer-events-none overflow-hidden z-[2]">
        <div
          className="absolute -top-40 -left-40 w-[650px] h-[650px] rounded-full"
          style={{ background: 'radial-gradient(circle, rgba(147, 51, 234, 0.24) 0%, rgba(147, 51, 234, 0) 68%)' }}
        />
        <div
          className="absolute top-1/4 -right-40 w-[600px] h-[600px] rounded-full"
          style={{ background: 'radial-gradient(circle, rgba(236, 72, 153, 0.18) 0%, rgba(236, 72, 153, 0) 68%)' }}
        />
      </div>

      {/* Navigation Header */}
      <div className="relative z-20">
        <Header 
          onOpenAuth={() => {}} 
          onOpenTest={handleAttemptExit} 
          onLogoClick={handleAttemptExit}
          logoHref="/"
        />
      </div>

      {/* Dedicated Questionnaire Runner Container */}
      <main className={`flex-1 w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 relative z-10 flex flex-col justify-center transition-[max-width] duration-300 ${
        isCompleted ? 'max-w-[95vw] min-w-[320px]' : 'max-w-4xl'
      }`}>
        {!gatePassed && !isCompleted ? (
          /* ================= UNIVERSAL CONSENT, DISCLAIMER & ADHD 18+ GATE ================= */
          <div className="w-full rounded-3xl bg-[#0d0818]/92 backdrop-blur-sm border border-purple-500/30 text-white shadow-2xl p-6 sm:p-10 space-y-6">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-purple-500/15 border border-purple-500/30 text-purple-300 shrink-0">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <span className="text-xs font-bold uppercase tracking-wider text-purple-300 block">
                  {assessment.code} • {t('common.modal.notice')}
                </span>
                <h1 className="text-xl sm:text-2xl font-bold text-white">
                  {assessment.name}
                </h1>
                <p className="text-xs sm:text-sm text-gray-300 leading-relaxed">
                  {assessment.disclaimer}
                </p>
              </div>
            </div>

            {assessment.id === 'adhd' && (
              <div className="p-4 sm:p-5 rounded-2xl bg-amber-500/10 border border-amber-500/30 space-y-1.5">
                <h2 className="text-sm font-bold text-amber-300">
                  {t('common.modal.adhdConfoundTitle')}
                </h2>
                <p className="text-xs sm:text-sm text-amber-100/90 leading-relaxed">
                  {t('common.modal.adhdConfoundDesc')}
                </p>
              </div>
            )}

            <div className="space-y-3">
              <label className="flex items-start gap-3 p-4 rounded-2xl bg-white/5 border border-white/10 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={isConsentChecked}
                  onChange={(e) => setIsConsentChecked(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-purple-400/50 bg-white/10 accent-purple-500 cursor-pointer"
                />
                <span className="text-xs sm:text-sm text-gray-200 leading-relaxed">
                  {t('common.modal.acknowledge')}
                </span>
              </label>

              {assessment.id === 'adhd' && (
                <label className="flex items-start gap-3 p-4 rounded-2xl bg-white/5 border border-amber-500/20 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={isAdultConfirmed}
                    onChange={(e) => setIsAdultConfirmed(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-amber-400/50 bg-white/10 accent-amber-500 cursor-pointer"
                  />
                  <span className="text-xs sm:text-sm text-amber-200 leading-relaxed">
                    {t('common.modal.adhdAgeConfirm')}
                  </span>
                </label>
              )}
            </div>

            <div className="flex items-center justify-between gap-3 pt-2">
              <Link
                href="/"
                className="px-5 py-2.5 rounded-xl border border-white/20 text-gray-300 hover:text-white hover:bg-white/5 text-xs sm:text-sm font-medium transition-colors"
              >
                {t('common.modal.back')}
              </Link>
              <button
                type="button"
                disabled={!isConsentChecked || (assessment.id === 'adhd' && !isAdultConfirmed)}
                onClick={() => setGatePassed(true)}
                className={`px-6 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all ${
                  isConsentChecked && (assessment.id !== 'adhd' || isAdultConfirmed)
                    ? 'bg-white hover:bg-gray-200 text-black shadow-lg cursor-pointer'
                    : 'bg-white/15 text-gray-500 cursor-not-allowed'
                }`}
              >
                {t('common.modal.understand')}
              </button>
            </div>
          </div>
        ) : !isCompleted ? (
          /* ================= QUESTIONNAIRE CARD ================= */
          <div className="w-full rounded-3xl bg-[#0d0818]/95 backdrop-blur-sm border border-white/15 text-white shadow-2xl shadow-black overflow-hidden flex flex-col">
            
            {/* Header */}
            <div className="px-6 sm:px-10 py-5 border-b border-white/10 bg-[#090512]/90 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleAttemptExit}
                  className="text-gray-400 hover:text-white text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> {t('common.runner.back')}
                </button>
                <span className="text-white/20">|</span>
                <div>
                  <span className="text-xs text-purple-300 font-semibold uppercase tracking-wider block">
                    {assessment.code} • Scientific Psychometrics
                  </span>
                  <h1 className="text-lg sm:text-xl font-bold text-white tracking-tight">
                    {assessment.name}
                  </h1>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <span className="text-xs text-purple-300 bg-purple-950/70 border border-purple-800/40 px-3 py-1 rounded-full font-mono font-bold">
                  {currentIndex + 1} / {totalQuestions}
                </span>
                <button
                  onClick={handleReset}
                  title="Reset quiz"
                  className="p-2 rounded-xl text-gray-400 hover:text-white bg-white/5 hover:bg-white/10 transition-colors"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Progress bar */}
            <div className="w-full h-1 bg-white/10">
              <div 
                className="h-full bg-gradient-to-r from-purple-500 via-pink-500 to-teal-400 transition-all duration-300"
                style={{ width: `${progressPercent}%` }}
              />
            </div>

            {draftRestored && (
              <div className="px-6 sm:px-10 py-2.5 bg-teal-500/10 border-b border-teal-500/25 flex items-center justify-between gap-2 text-xs text-teal-200">
                <span>
                  {locale === 'vi'
                    ? `Đã tự động khôi phục tiến độ làm bài (${answeredCount}/${totalQuestions} câu).`
                    : `Restored your saved progress (${answeredCount}/${totalQuestions} items).`}
                </span>
                <button
                  type="button"
                  onClick={handleReset}
                  className="font-bold underline hover:text-white cursor-pointer shrink-0"
                >
                  {locale === 'vi' ? 'Làm lại từ đầu' : 'Start over'}
                </button>
              </div>
            )}

            {/* Body */}
            <div className="p-6 sm:p-10 space-y-8">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">
                    {locale === 'vi' ? `CÂU ${currentQuestion.id}` : `STATEMENT #${currentQuestion.id}`}
                  </span>
                  <span className="text-xs text-brand-teal font-medium font-mono">
                    {t('common.runner.percentComplete', { percent: progressPercent })}
                  </span>
                </div>

                <div className="min-h-[90px] p-6 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center text-center">
                  <h2 className="text-xl sm:text-2xl font-medium text-white leading-relaxed max-w-2xl">
                    &ldquo;{currentQuestion.text}&rdquo;
                  </h2>
                </div>
              </div>

              {/* Options */}
              <div className={`grid gap-3.5 pt-1 ${
                assessment.options.length <= 4 
                  ? 'grid-cols-1 sm:grid-cols-2' 
                  : 'grid-cols-1 sm:grid-cols-5'
              }`}>
                {assessment.options.map((opt) => {
                  const isSelected = answers[currentQuestion.id] === opt.value;
                  return (
                    <button
                      key={opt.value}
                      onClick={() => handleSelectOption(opt.value)}
                      className={`text-left p-4 sm:p-5 rounded-2xl border transition-[transform,background-color,border-color,box-shadow] duration-150 flex sm:flex-col sm:items-center sm:text-center items-start gap-3 min-h-[72px] sm:min-h-[88px] justify-center ${
                        isSelected
                          ? 'bg-white text-black border-white shadow-xl scale-[1.02]'
                          : 'bg-white/5 border-white/10 hover:bg-white/10 hover:border-white/30 text-gray-200'
                      }`}
                    >
                      <div
                        className={`w-7 h-7 rounded-lg text-xs font-bold flex items-center justify-center shrink-0 ${
                          isSelected
                            ? 'bg-black text-white'
                            : 'bg-white/10 text-gray-300'
                        }`}
                      >
                        {opt.label}
                      </div>
                      <span className={`text-xs sm:text-sm ${isSelected ? 'font-bold text-black' : 'text-gray-300'} leading-tight`}>
                        {opt.description}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Quick Jump Dots */}
              <QuestionDotGrid
                questions={questions}
                answers={answers}
                currentIndex={currentIndex}
                onSelectIndex={setCurrentIndex}
              />
            </div>

            {/* Footer Controls */}
            <div className="px-6 sm:px-10 py-5 border-t border-white/10 bg-[#090512]/90 flex items-center justify-between">
              <button
                type="button"
                onClick={handlePrevious}
                disabled={currentIndex === 0}
                className="px-5 py-2.5 rounded-xl border border-white/20 text-gray-300 hover:text-white hover:bg-white/5 text-xs font-medium transition-colors disabled:opacity-30 disabled:pointer-events-none flex items-center gap-1.5"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> {t('common.runner.prev')}
              </button>

              {answeredCount === totalQuestions ? (
                <button
                  type="button"
                  onClick={handleFinish}
                  className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-white font-bold text-xs shadow-md hover:scale-105 active:scale-95 transition-all flex items-center gap-1.5 animate-pulse"
                >
                  <CheckCircle2 className="w-4 h-4" /> {t('common.runner.viewResults')}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleNext}
                  disabled={currentIndex === totalQuestions - 1}
                  className="px-5 py-2.5 rounded-xl bg-white/10 text-white hover:bg-white/20 text-xs font-medium transition-colors disabled:opacity-30 disabled:pointer-events-none flex items-center gap-1.5"
                >
                  {t('common.runner.next')} <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

          </div>
        ) : (
          /* ================= RESULTS DASHBOARD ================= */
          results && (
            <div className="w-full rounded-3xl bg-[#0d0818]/95 backdrop-blur-sm border border-white/15 text-white shadow-2xl shadow-black overflow-hidden flex flex-col space-y-10 p-8 sm:p-12 lg:p-14 animate-in fade-in duration-300">
              
              {/* Header */}
              <div className="border-b border-white/10 pb-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <span className="text-xs text-purple-300 font-semibold uppercase tracking-wider block">
                    {t('common.runner.reportTitle', { code: assessment.code })}
                  </span>

                  {/* Top Action Buttons: Mind Card, PDF Report & History */}
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setShowMindCardModal(true)}
                      className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-purple-500/25 to-pink-500/25 hover:from-purple-500/35 hover:to-pink-500/35 border border-purple-400/50 text-purple-200 text-xs font-bold transition-all flex items-center gap-1.5 shadow-sm active:scale-95 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-pink-300" />
                      <span>{locale === 'vi' ? 'Tạo Mind Card chia sẻ' : 'Create Mind Card'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowExportModal(true)}
                      className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-teal-500/20 to-emerald-500/20 hover:from-teal-500/30 hover:to-emerald-500/30 border border-teal-500/40 text-teal-300 text-xs font-bold transition-all flex items-center gap-1.5 shadow-sm active:scale-95 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{locale === 'vi' ? 'Tải Báo Cáo PDF' : 'Download PDF Report'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowHistoryModal(true)}
                      className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-gray-300 hover:text-white text-xs font-medium transition-all flex items-center gap-1.5 cursor-pointer"
                    >
                      <History className="w-3.5 h-3.5 text-purple-400" />
                      <span>{locale === 'vi' ? 'Lịch Sử' : 'My History'}</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-white tracking-tight">
                    {results.title}
                  </h1>
                  <p className="text-sm sm:text-base text-gray-300 leading-relaxed w-full">
                    {results.summary}
                  </p>
                </div>
              </div>

              {/* Data Visualization Chart: Radar (BFI-44), Quadrant Plane (Eysenck), or Gauge Meters (DASS-21 / ADHD) */}
              <AssessmentVisualizer
                assessmentId={assessment.id}
                scores={results.scores}
                locale={locale}
              />

              {/* Dimension Score Cards (3-2 Balanced Layout for 5-KPI Assessments like BFI-44) */}
              {(() => {
                const scoreEntries = Object.values(results.scores);
                const renderCard = (dim: typeof scoreEntries[0]) => {
                  const percent = Math.min(100, Math.round((dim.score / dim.maxScore) * 100));
                  return (
                    <div
                      key={dim.id}
                      className="p-6 sm:p-7 rounded-2xl bg-[#140b26]/80 border border-white/10 space-y-4 flex flex-col justify-between hover:border-purple-500/30 transition-all shadow-sm"
                    >
                      <div className="space-y-2.5">
                        <div className="flex justify-between items-start gap-2">
                          <h3 className="text-sm sm:text-base font-bold text-white leading-snug">{dim.name}</h3>
                          {dim.levelLabel && (
                            <span 
                              className="px-2.5 py-0.5 rounded-full text-[11px] font-bold border shrink-0"
                              style={{
                                color: dim.levelColor || '#a855f7',
                                borderColor: `${dim.levelColor || '#a855f7'}40`,
                                backgroundColor: `${dim.levelColor || '#a855f7'}15`
                              }}
                            >
                              {dim.levelLabel}
                            </span>
                          )}
                        </div>

                        <div className="flex items-baseline gap-1.5">
                          <span className="text-2xl sm:text-3xl font-extrabold text-white">{dim.score}</span>
                          <span className="text-xs text-gray-400">/ {dim.maxScore}</span>
                          {dim.averageScore !== undefined && (
                            <span className="text-xs text-brand-teal ml-auto font-mono">
                              Avg: {dim.averageScore}/5.0
                            </span>
                          )}
                        </div>

                        {/* Progress Bar */}
                        <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{
                              width: `${percent}%`,
                              backgroundColor: dim.levelColor || '#a855f7'
                            }}
                          />
                        </div>
                      </div>

                      <p className="text-xs sm:text-sm text-gray-300 leading-relaxed pt-3 border-t border-white/5">
                        {dim.description}
                      </p>
                    </div>
                  );
                };

                if (scoreEntries.length === 5) {
                  // Balanced 3-2 Split: Row 1 has 3 cards, Row 2 has 2 centered cards
                  const row1 = scoreEntries.slice(0, 3);
                  const row2 = scoreEntries.slice(3, 5);
                  return (
                    <div className="space-y-6">
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                        {row1.map(renderCard)}
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl mx-auto w-full">
                        {row2.map(renderCard)}
                      </div>
                    </div>
                  );
                }

                return (
                  <div className={`grid gap-6 ${
                    scoreEntries.length === 2 
                      ? 'grid-cols-1 md:grid-cols-2 max-w-4xl mx-auto w-full' 
                      : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
                  }`}>
                    {scoreEntries.map(renderCard)}
                  </div>
                );
              })()}

              {/* ADHD Confounding Factors Notice on Results Page */}
              {assessment.id === 'adhd' && (
                <div className="p-5 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-3">
                  <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <h4 className="text-sm font-bold text-amber-300">
                      {t('common.modal.adhdConfoundTitle')}
                    </h4>
                    <p className="text-xs sm:text-sm text-amber-100/90 leading-relaxed">
                      {t('common.modal.adhdConfoundDesc')}
                    </p>
                  </div>
                </div>
              )}

              {/* Safe Next-Step Routing (Khối 6: Điều hướng an toàn theo tầng rủi ro) */}
              <SafeNextStepRouting
                scores={results.scores}
                actionGuide={results.actionGuide}
                assessmentTitle={results.title}
                assessmentId={assessmentId}
              />

              {/* PsyQuizz In-App Research Notebook & Academic Companion */}
              <PsyQuizzNotebook 
                assessment={assessment} 
                resultsSummary={`${results.title}: ${results.summary}`}
                scores={results.scores}
              />

              {/* Bottom Buttons */}
              <div className="flex flex-wrap justify-between items-center gap-3 pt-4 border-t border-white/10">
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleReset}
                    className="px-5 py-2.5 rounded-xl border border-white/20 text-gray-300 hover:text-white hover:bg-white/5 text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> {t('common.runner.retake')}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const msg =
                        locale === 'vi'
                          ? 'Xóa toàn bộ phiên, lịch sử bài test, bản nháp và ghi chú trên trình duyệt này?'
                          : 'Purge entire session, test history, drafts, and notes on this browser?';
                      if (window.confirm(msg)) {
                        purgeAllSessionData();
                        router.push('/');
                      }
                    }}
                    className="px-4 py-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{locale === 'vi' ? 'Xóa toàn bộ phiên' : 'Purge Session'}</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setShowMindCardModal(true)}
                    className="px-4 py-2.5 rounded-xl bg-purple-500/20 hover:bg-purple-500/30 border border-purple-400/40 text-purple-200 font-bold text-xs shadow-md transition-all flex items-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-pink-300" />
                    <span>{locale === 'vi' ? 'Tạo Mind Card' : 'Mind Card'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowExportModal(true)}
                    className="px-4 py-2.5 rounded-xl bg-teal-500/20 hover:bg-teal-500/30 border border-teal-500/40 text-teal-300 font-bold text-xs shadow-md transition-all flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{locale === 'vi' ? 'Tải Báo Cáo PDF' : 'Download PDF Report'}</span>
                  </button>

                  <Link
                    href="/"
                    className="px-6 py-2.5 rounded-xl bg-white text-black hover:bg-gray-200 text-xs font-semibold transition-colors"
                  >
                    {t('common.runner.backHome')}
                  </Link>
                </div>
              </div>

            </div>
          )
        )}
      </main>

      {/* Footer */}
      <div className="relative z-20">
        <Footer onOpenTest={() => router.push('/')} />
      </div>

      {/* Export Report PDF Modal */}
      {results && showExportModal && (
        <ExportReportModal
          assessment={{
            id: assessment.id,
            code: assessment.code,
            name: assessment.name,
            subtitle: assessment.subtitle,
            disclaimer: assessment.disclaimer
          }}
          results={results}
          locale={locale}
          anonymousKey={anonymousKey}
          isOpen={showExportModal}
          onClose={() => setShowExportModal(false)}
        />
      )}

      {/* Assessment History Modal */}
      {showHistoryModal && (
        <AssessmentHistoryModal
          isOpen={showHistoryModal}
          onClose={() => setShowHistoryModal(false)}
        />
      )}

      {/* Personal Mind Card Story Modal */}
      {results && showMindCardModal && (
        <PersonalMindCardModal
          isOpen={showMindCardModal}
          onClose={() => setShowMindCardModal(false)}
          assessmentId={assessment.id}
          assessmentCode={assessment.code}
          results={results}
          locale={locale}
        />
      )}

      {/* Exit Confirmation Dialog */}
      {showExitModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-200"
        >
          <div className="w-full max-w-md rounded-2xl bg-[#0e071e] border border-white/20 p-6 sm:p-7 shadow-2xl text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-400 flex items-center justify-center mx-auto">
              <ShieldAlert className="w-6 h-6" />
            </div>

            <div className="space-y-1.5">
              <h3 className="text-lg font-bold text-white">
                {t('common.runner.exitTitle')}
              </h3>
              <p className="text-xs sm:text-sm text-gray-300 leading-relaxed">
                {t('common.runner.exitMessage')}
              </p>
            </div>

            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowExitModal(false)}
                className="flex-1 px-4 py-2.5 rounded-xl bg-white text-black hover:bg-gray-200 text-xs font-bold transition-all shadow"
              >
                {t('common.runner.continueTest')}
              </button>
              <button
                type="button"
                onClick={handleConfirmExit}
                className="flex-1 px-4 py-2.5 rounded-xl border border-white/20 text-gray-300 hover:text-white hover:bg-white/10 text-xs font-semibold transition-all"
              >
                {t('common.runner.confirmLeave')}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
