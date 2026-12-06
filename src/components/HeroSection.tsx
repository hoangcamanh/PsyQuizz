'use client';

import React from 'react';
import { motion } from 'framer-motion';
import WaveBackground from './WaveBackground';
import { useTranslation } from '@/i18n/I18nContext';

interface HeroSectionProps {
  onOpenTest: () => void;
  onExploreMore?: () => void;
}

const ORBIT_STARS = [
  { color: 'blue', scale: 0.55, dur: 10, begin: 0, twinkleDur: 2.4, twinkleDelay: 0 },
  { color: 'purple', scale: 0.4, dur: 13, begin: -1.625, twinkleDur: 3.1, twinkleDelay: -0.8 },
  { color: 'pink', scale: 0.62, dur: 16, begin: -4, twinkleDur: 2, twinkleDelay: -1.4 },
  { color: 'blue', scale: 0.35, dur: 11, begin: -4.125, twinkleDur: 2.8, twinkleDelay: -2 },
  { color: 'pink', scale: 0.46, dur: 14, begin: -7, twinkleDur: 3.4, twinkleDelay: -0.4 },
  { color: 'purple', scale: 0.5, dur: 12, begin: -7.5, twinkleDur: 2.2, twinkleDelay: -1.1 },
  { color: 'blue', scale: 0.42, dur: 15, begin: -11.25, twinkleDur: 2.6, twinkleDelay: -1.8 },
  { color: 'pink', scale: 0.38, dur: 9, begin: -7.875, twinkleDur: 3, twinkleDelay: -0.2 },
];

export default function HeroSection({ onOpenTest, onExploreMore }: HeroSectionProps) {
  const { t } = useTranslation();

  const orbitBubbles = [
    {
      id: 'tech-ai-hands',
      name: t('landing.hero.badgeAi'),
      logo: '/orbit/tech-ai-hands-white.png',
      color: '#a855f7',
      staticOffset: '28%',
    },
    {
      id: 'tech-atom',
      name: t('landing.hero.badgeBfi'),
      logo: '/orbit/tech-atom-white.png',
      color: '#ec4899',
      staticOffset: '68%',
    },
    {
      id: 'tech-network-node',
      name: t('landing.hero.badgePrivacy'),
      logo: '/orbit/tech-network-node-white.png',
      color: '#6366f1',
      staticOffset: '0%',
    },
  ];

  return (
    <section className="relative min-h-[100vh] lg:min-h-[114vh] flex items-center justify-center overflow-hidden px-4 sm:px-6 lg:px-8 pt-28 sm:pt-36 pb-28 sm:pb-36 lg:pb-44 bg-[#080314]">
      
      {/* 1:1 Silky Wave WebGL Background (matching sparklingtech.es) */}
      <WaveBackground />

      {/* Dark gradient overlay layer */}
      <div className="absolute inset-0 pointer-events-none z-[1] bg-gradient-to-b from-black/40 via-black/20 to-black/45" />

      {/* Ambient background glows using zero-blur radial gradients for 60fps compositing */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden z-[2]">
        <div
          className="absolute -top-40 -left-40 w-[680px] h-[680px] rounded-full"
          style={{ background: 'radial-gradient(circle, rgba(147, 51, 234, 0.28) 0%, rgba(147, 51, 234, 0) 68%)' }}
        />
        <div
          className="absolute top-1/4 -right-40 w-[640px] h-[640px] rounded-full"
          style={{ background: 'radial-gradient(circle, rgba(236, 72, 153, 0.22) 0%, rgba(236, 72, 153, 0) 68%)' }}
        />
        <div
          className="absolute -bottom-20 left-1/4 w-[600px] h-[600px] rounded-full"
          style={{ background: 'radial-gradient(circle, rgba(37, 99, 235, 0.22) 0%, rgba(37, 99, 235, 0) 68%)' }}
        />
      </div>

      <div className="max-w-7xl mx-auto w-full grid grid-cols-1 lg:grid-cols-12 gap-8 sm:gap-10 lg:gap-8 items-center relative z-10">
        
        {/* Left Column: Headlines & Call to Action */}
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          className="lg:col-span-7 text-left space-y-4 sm:space-y-6"
        >
          {/* Main Headline */}
          <h1 className="text-3xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-white leading-[1.15]">
            {t('landing.hero.titleLine1')}
            <br />
            {t('landing.hero.titleLine2')}
          </h1>

          {/* Subheadline */}
          <h2 className="text-lg sm:text-2xl font-semibold text-transparent bg-clip-text bg-gradient-to-r from-purple-300 via-pink-300 to-teal-200">
            {t('landing.hero.subtitle')}
          </h2>

          {/* Description Paragraph */}
          <p className="text-sm sm:text-lg text-gray-300 max-w-xl font-normal leading-relaxed">
            {t('landing.hero.description')}
          </p>

          {/* Primary Action Button */}
          <div className="pt-2 sm:pt-3">
            <button
              onClick={() => {
                if (onExploreMore) {
                  onExploreMore();
                } else {
                  document.getElementById('assessments')?.scrollIntoView({ behavior: 'smooth' });
                }
              }}
              className="px-7 sm:px-8 py-3 sm:py-3.5 rounded-2xl border-2 border-purple-500/70 hover:border-purple-400 text-white font-semibold text-sm sm:text-base bg-[#0f0724]/85 hover:bg-[#1a0c3b] shadow-[0_0_24px_rgba(168,85,247,0.3)] hover:shadow-[0_0_38px_rgba(168,85,247,0.55)] transition-[transform,border-color,background-color,box-shadow] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5 active:scale-95 cursor-pointer"
            >
              {t('landing.hero.cta')}
            </button>
          </div>
        </motion.div>

        {/* Right Column: Exact Sparklingtech 3D Orbit & Traveling Glass Bubbles */}
        <motion.div
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1], delay: 0.1 }}
          className="lg:col-span-5 flex items-center justify-center relative min-h-[260px] sm:min-h-[380px] lg:min-h-[440px]"
        >
          <div className="hero-orbit">
            <div className="hero-orbit-scaler">
              
              {/* SVG Orbit Ellipse & Twinkling Traveling Stars */}
              <svg
                className="hero-orbit-svg"
                width="440"
                height="280"
                viewBox="0 0 440 280"
                aria-hidden="true"
                focusable="false"
              >
                <defs>
                  <linearGradient id="hero-ellipse-gradient" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#6366f1" />
                    <stop offset="30%" stopColor="#818cf8" />
                    <stop offset="55%" stopColor="#c084fc" />
                    <stop offset="80%" stopColor="#ec4899" />
                    <stop offset="100%" stopColor="#6366f1" />
                  </linearGradient>
                </defs>

                {/* Tilted Ellipse Track */}
                <path
                  id="hero-ellipse"
                  className="hero-ellipse-path"
                  d="M 417.34 68.18 A 210 95 -20 1 1 417.05 67.41 Z"
                />

                {/* 8 Traveling & Twinkling 4-Point Stars */}
                {ORBIT_STARS.map((star, idx) => (
                  <g
                    key={idx}
                    className={`hero-track-star hero-track-star--${star.color}`}
                    style={{
                      animationDuration: `${star.twinkleDur}s`,
                      animationDelay: `${star.twinkleDelay}s`,
                    }}
                  >
                    <animateMotion
                      dur={`${star.dur}s`}
                      begin={`${star.begin}s`}
                      repeatCount="indefinite"
                      rotate="auto"
                    >
                      <mpath href="#hero-ellipse" xlinkHref="#hero-ellipse" />
                    </animateMotion>
                    <path
                      d="M12 0C12 4.2 4.2 12 0 12C4.2 12 12 19.8 12 24C12 19.8 19.8 12 24 12C19.8 12 12 4.2 12 0Z"
                      transform={`scale(${star.scale}) translate(-12,-12)`}
                    />
                  </g>
                ))}
              </svg>

              {/* 3 Static Glass Glowing Bubbles resting along the Orbit */}
              {orbitBubbles.map((bubble) => (
                <div
                  key={bubble.id}
                  className="hero-bubble-wrap pointer-events-none select-none"
                  style={
                    {
                      '--bubble-color': bubble.color,
                      offsetDistance: bubble.staticOffset,
                      animation: 'none',
                    } as React.CSSProperties
                  }
                  title={bubble.name}
                >
                  <span className="hero-bubble">
                    <span className="hero-bubble-glow" aria-hidden="true" />
                    <span className="hero-bubble-glass">
                      <span className="hero-bubble-rim" aria-hidden="true" />
                      <img src={bubble.logo} alt={bubble.name} />
                    </span>
                  </span>
                </div>
              ))}

            </div>
          </div>
        </motion.div>

      </div>
    </section>
  );
}
