'use client';

import React, { useState, useEffect } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import Header from '@/components/Header';
import HeroSection from '@/components/HeroSection';
import PurposeSection from '@/components/PurposeSection';
import ExploreSection from '@/components/ExploreSection';
import TechnologySection from '@/components/TechnologySection';
import FloatingWidgets from '@/components/FloatingWidgets';
import Footer from '@/components/Footer';
import { getLocalizedAssessments, AssessmentData } from '@/config/assessments';
import { useTranslation } from '@/i18n/I18nContext';
import { trackLiveEvent } from '@/lib/realtimeAnalytics';
import { getDaysSinceLastDass21 } from '@/lib/assessmentHistory';

const AssessmentModal = dynamic(() => import('@/components/AssessmentModal'), { ssr: false });

export default function HomePage() {
  const { locale } = useTranslation();
  const [dassReminderDays, setDassReminderDays] = useState<number | null>(null);

  useEffect(() => {
    trackLiveEvent('pageview');
    setDassReminderDays(getDaysSinceLastDass21());
  }, []);
  const [selectedAssessmentId, setSelectedAssessmentId] = useState<string | null>(null);
  const [assessmentModalOpen, setAssessmentModalOpen] = useState(false);

  const localizedAssessments = getLocalizedAssessments(locale);
  const selectedAssessment = selectedAssessmentId
    ? localizedAssessments.find(a => a.id === selectedAssessmentId) || null
    : null;

  const handleSelectAssessment = (assessment: AssessmentData) => {
    setSelectedAssessmentId(assessment.id);
    setAssessmentModalOpen(true);
  };

  const handleOpenTest = () => {
    // When clicking "Take a Test" from Header or Footer, smooth scroll to assessments section
    const el = document.getElementById('assessments');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    } else {
      setSelectedAssessmentId('dass-21');
      setAssessmentModalOpen(true);
    }
  };

  return (
    <div id="top" className="min-h-screen flex flex-col bg-[#080314] text-white selection:bg-brand-purple selection:text-white relative">
      
      {/* Top Header */}
      <Header
        onOpenTest={handleOpenTest}
      />

      {/* Main Content Sections */}
      <main className="flex-1 -mt-20">
        
        {/* Section 1: Hero */}
        <HeroSection
          onOpenTest={handleOpenTest}
          onExploreMore={() => {
            const el = document.getElementById('assessments');
            if (el) el.scrollIntoView({ behavior: 'smooth' });
          }}
        />

        {/* Continuous Pastel Gradient Container for Assessments (1) and Explore World (2) */}
        <div
          className="relative z-20 overflow-hidden deferred-section"
          style={{
            background:
              'linear-gradient(135deg, #c7c0ff 0%, #e2dfff 20%, #ffffff 50%, #fcd6ed 80%, #f6aada 100%)',
          }}
        >
          {/* Subtle ambient light glows using zero-blur radial gradients */}
          <div
            className="absolute top-0 left-0 w-96 h-96 rounded-full pointer-events-none"
            style={{ background: 'radial-gradient(circle, rgba(165, 180, 252, 0.32) 0%, rgba(165, 180, 252, 0) 70%)' }}
          />
          <div
            className="absolute top-1/2 right-0 w-96 h-96 rounded-full pointer-events-none"
            style={{ background: 'radial-gradient(circle, rgba(249, 168, 212, 0.35) 0%, rgba(249, 168, 212, 0) 70%)' }}
          />

          {/* Section (1): Core Psychological Assessments */}
          {dassReminderDays !== null && (
            <div className="max-w-5xl mx-auto px-4 pt-8 -mb-16 relative z-30">
              <div className="p-4 sm:p-5 rounded-2xl bg-[#110726]/95 border border-teal-400/50 text-white shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <span className="text-xs font-bold text-teal-300 uppercase tracking-wider block">
                    {locale === 'vi'
                      ? `Nhắc nhở định kỳ 14 ngày (${dassReminderDays} ngày đã qua)`
                      : `14-Day Check-In Reminder (${dassReminderDays} days elapsed)`}
                  </span>
                  <p className="text-xs sm:text-sm text-gray-200">
                    {locale === 'vi'
                      ? 'Đã hơn 2 tuần kể từ lần đo DASS-21 gần nhất. Hãy dành 3 phút cập nhật biểu đồ cảm xúc của bạn.'
                      : 'It has been over 2 weeks since your last DASS-21. Take 3 minutes to update your well-being trend.'}
                  </p>
                </div>
                <Link
                  href="/assessment/dass-21"
                  className="px-4 py-2 rounded-xl bg-teal-500 hover:bg-teal-400 text-black font-bold text-xs shrink-0 text-center"
                >
                  {locale === 'vi' ? 'Làm lại DASS-21' : 'Retake DASS-21'}
                </Link>
              </div>
            </div>
          )}

          <PurposeSection
            onSelectAssessment={handleSelectAssessment}
          />

          {/* Spacing Gap: Giữa (1) và (2) kéo dài background cách nhau một khoảng */}
          <div className="h-10 sm:h-14 md:h-20" />

          {/* Section (2): Explore the World Within You */}
          <ExploreSection />
        </div>

        {/* Section 3: Technology Grid */}
        <TechnologySection />

      </main>

      {/* Footer */}
      <Footer onOpenTest={handleOpenTest} />

      {/* Reusable Pre-Test Modal (only mounted & loaded when opened) */}
      {assessmentModalOpen && (
        <AssessmentModal
          isOpen={assessmentModalOpen}
          assessment={selectedAssessment}
          onClose={() => setAssessmentModalOpen(false)}
        />
      )}

      {/* Floating Bottom Widgets */}
      <FloatingWidgets />

    </div>
  );
}
