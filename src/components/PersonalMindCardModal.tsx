'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import { Download, Share2, X, Sparkles, ShieldCheck, CheckCircle2 } from 'lucide-react';
import { DimensionResult } from '@/data/assessments/types';
import { trackLiveEvent } from '@/lib/realtimeAnalytics';

interface PersonalMindCardModalProps {
  isOpen: boolean;
  onClose: () => void;
  assessmentId: string;
  assessmentCode: string;
  results: {
    title: string;
    summary: string;
    scores: Record<string, DimensionResult>;
    actionGuide?: {
      levelTitle: string;
      levelBadge: string;
      levelColor: string;
      recommendations: string[];
      riskTier?: 'green' | 'yellow' | 'orange' | 'red';
    };
  };
  locale: 'vi' | 'en';
}

interface SafeMindCardProfile {
  badge: string;
  archetype: string;
  energyTag: string;
  strengths: string[];
  quote: string;
}

/**
 * Extracts strictly non-clinical, privacy-safe highlights for social sharing.
 * Sensitive clinical severity scores (e.g., Depression/Anxiety/ADHD) are never exposed.
 */
function buildSafeMindCardProfile(
  assessmentId: string,
  results: PersonalMindCardModalProps['results'],
  isVi: boolean
): SafeMindCardProfile {
  if (assessmentId === 'bfi-44') {
    const dims = Object.values(results.scores || {});
    const sorted = [...dims].sort((a, b) => (b.averageScore ?? 0) - (a.averageScore ?? 0));
    const top1 = sorted[0]?.name || (isVi ? 'Sáng tạo & Cởi mở' : 'Creative & Open');
    const top2 = sorted[1]?.name || (isVi ? 'Thấu cảm & Tận tâm' : 'Empathetic & Conscientious');
    return {
      badge: 'BIG FIVE • OCEAN',
      archetype: isVi ? 'Bản đồ Nhân cách Đa sắc' : 'Multi-Faceted Personality Map',
      energyTag: isVi ? `Nổi bật: ${top1}` : `Top Trait: ${top1}`,
      strengths: [top1, top2, isVi ? 'Tự nhận thức sâu sắc' : 'Self-Aware'],
      quote: isVi
        ? 'Hiểu rõ cấu trúc tính cách là chìa khóa để chọn đúng môi trường tỏa sáng.'
        : 'Understanding your personality blueprint helps you choose environments where you thrive.'
    };
  }

  if (assessmentId === 'eysenck') {
    return {
      badge: 'EYSENCK • EPI-57',
      archetype: results.title,
      energyTag: isVi ? 'Nhịp điệu Thần kinh Tự nhiên' : 'Natural Nervous Rhythm',
      strengths: isVi
        ? ['Nhận diện khí chất', 'Cân bằng năng lượng', 'Thích nghi linh hoạt']
        : ['Temperament Clarity', 'Energy Balance', 'Adaptive Rhythm'],
      quote: isVi
        ? 'Mỗi khí chất đều mang một nguồn năng lượng riêng khi được đặt đúng nhịp sống.'
        : 'Every temperament carries unique strengths when aligned with the right daily rhythm.'
    };
  }

  if (assessmentId === 'adhd') {
    return {
      badge: 'ASRS v1.1 • FOCUS STYLE',
      archetype: isVi ? 'Phong cách Chú ý & Điều hành' : 'Attention & Executive Style',
      energyTag: isVi ? 'Não bộ Nhạy bén & Sáng tạo' : 'Dynamic & Interest-Driven Mind',
      strengths: isVi
        ? ['Tư duy liên tưởng nhanh', 'Năng lượng bứt phá', 'Chủ động thiết kế môi trường']
        : ['Fast Associative Thinking', 'Sprint Energy', 'Intentional Environment Design'],
      quote: isVi
        ? 'Sự tập trung không phải khuôn mẫu cứng nhắc — đó là nghệ thuật thiết kế hệ thống phù hợp với não bộ của bạn.'
        : 'Focus is not one-size-fits-all—it is designing external systems that work with your brain.'
    };
  }

  // DASS-21: Never expose clinical scores on shareable card
  return {
    badge: 'DASS-21 • WELL-BEING',
    archetype: isVi ? 'Hành trình Cân bằng Cảm xúc' : 'Emotional Balance Check-In',
    energyTag: isVi ? 'Chăm sóc & Lắng nghe Bản thân' : 'Mindful Self-Care & Clarity',
    strengths: isVi
      ? ['Chủ động lắng nghe cảm xúc', 'Ưu tiên phục hồi', 'Sống chánh niệm']
      : ['Emotional Awareness', 'Intentional Recovery', 'Mindful Living'],
    quote: isVi
      ? 'Dành vài phút lắng nghe tâm trí hôm nay là món quà bền vững nhất cho tương lai của bạn.'
      : 'Taking a quiet moment to check in with your mind is the most lasting gift to your future self.'
  };
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
): number {
  const words = text.split(/\s+/);
  let line = '';
  let currentY = y;

  for (let i = 0; i < words.length; i++) {
    const testLine = line ? `${line} ${words[i]}` : words[i];
    const metrics = ctx.measureText(testLine);
    if (metrics.width > maxWidth && line) {
      ctx.fillText(line, x, currentY);
      line = words[i];
      currentY += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, currentY);
    currentY += lineHeight;
  }
  return currentY;
}

export default function PersonalMindCardModal({
  isOpen,
  onClose,
  assessmentId,
  assessmentCode,
  results,
  locale
}: PersonalMindCardModalProps) {
  const isVi = locale === 'vi';
  const [mounted, setMounted] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [cardReady, setCardReady] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const profile = useMemo(
    () => buildSafeMindCardProfile(assessmentId, results, isVi),
    [assessmentId, results, isVi]
  );

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!isOpen || !mounted) return;
    let cancelled = false;

    const drawCard = async () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const W = 1080;
      const H = 1920;
      canvas.width = W;
      canvas.height = H;

      // 1. Background cosmic gradient
      const bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, '#080314');
      bg.addColorStop(0.45, '#190b38');
      bg.addColorStop(1, '#092029');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Ambient glow circles
      const glow1 = ctx.createRadialGradient(220, 320, 20, 220, 320, 420);
      glow1.addColorStop(0, 'rgba(103, 75, 190, 0.45)');
      glow1.addColorStop(1, 'rgba(103, 75, 190, 0)');
      ctx.fillStyle = glow1;
      ctx.fillRect(0, 0, W, H);

      const glow2 = ctx.createRadialGradient(860, 1450, 20, 860, 1450, 460);
      glow2.addColorStop(0, 'rgba(20, 172, 148, 0.35)');
      glow2.addColorStop(1, 'rgba(20, 172, 148, 0)');
      ctx.fillStyle = glow2;
      ctx.fillRect(0, 0, W, H);

      // 2. Brand header
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 52px "Libre Franklin", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('PsyQuizz', W / 2, 165);

      ctx.fillStyle = '#1AD1B5';
      ctx.font = '600 24px "Libre Franklin", system-ui, sans-serif';
      ctx.fillText('MIND CARD • PRIVACY-FIRST PSYCHOMETRICS', W / 2, 215);

      // 3. Main glass card container
      const cardX = 84;
      const cardY = 285;
      const cardW = W - 168;
      const cardH = 1040;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
      ctx.strokeStyle = 'rgba(168, 85, 247, 0.45)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(cardX, cardY, cardW, cardH, 48);
      ctx.fill();
      ctx.stroke();

      // Badge pill
      ctx.fillStyle = 'rgba(20, 172, 148, 0.2)';
      ctx.beginPath();
      ctx.roundRect(W / 2 - 210, 355, 420, 58, 29);
      ctx.fill();
      ctx.fillStyle = '#2DD4BF';
      ctx.font = '700 24px "Libre Franklin", system-ui, sans-serif';
      ctx.fillText(profile.badge, W / 2, 392);

      // Archetype Title
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 58px "Libre Franklin", system-ui, sans-serif';
      let nextY = wrapCanvasText(ctx, profile.archetype, W / 2, 505, cardW - 120, 72);

      // Energy tag
      ctx.fillStyle = '#C4B5FD';
      ctx.font = '600 32px "Libre Franklin", system-ui, sans-serif';
      nextY = wrapCanvasText(ctx, profile.energyTag, W / 2, nextY + 35, cardW - 120, 46);

      // Divider
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cardX + 80, nextY + 35);
      ctx.lineTo(cardX + cardW - 80, nextY + 35);
      ctx.stroke();

      // Positive Strengths
      let pillY = nextY + 95;
      ctx.fillStyle = '#94A3B8';
      ctx.font = '700 24px "Libre Franklin", system-ui, sans-serif';
      ctx.fillText(isVi ? 'ĐIỂM MẠNH & NĂNG LƯỢNG NỔI BẬT' : 'CORE STRENGTHS & ENERGY', W / 2, pillY);
      pillY += 42;

      for (const s of profile.strengths.slice(0, 3)) {
        ctx.fillStyle = 'rgba(103, 75, 190, 0.32)';
        ctx.strokeStyle = 'rgba(138, 112, 214, 0.55)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(cardX + 90, pillY, cardW - 180, 74, 24);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#F8FAFC';
        ctx.font = '700 30px "Libre Franklin", system-ui, sans-serif';
        ctx.fillText(`✦  ${s}`, W / 2, pillY + 47);
        pillY += 94;
      }

      // Quote
      ctx.fillStyle = '#E2E8F0';
      ctx.font = 'italic 32px "Libre Franklin", system-ui, sans-serif';
      wrapCanvasText(ctx, `“${profile.quote}”`, W / 2, Math.max(pillY + 45, 1130), cardW - 140, 46);

      // 4. QR Code Invitation Section
      const shareUrl =
        typeof window !== 'undefined' && window.location.origin
          ? window.location.origin
          : 'https://psyquizz-six.vercel.app';

      const qrCanvas = document.createElement('canvas');
      await QRCode.toCanvas(qrCanvas, shareUrl, {
        width: 240,
        margin: 2,
        color: { dark: '#080314', light: '#FFFFFF' }
      });

      if (cancelled) return;

      const qrBoxSize = 272;
      const qrBoxX = W / 2 - qrBoxSize / 2;
      const qrBoxY = 1405;
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.roundRect(qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 28);
      ctx.fill();
      ctx.drawImage(qrCanvas, qrBoxX + 16, qrBoxY + 16, 240, 240);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 30px "Libre Franklin", system-ui, sans-serif';
      ctx.fillText(
        isVi ? 'Quét mã để tự khám phá bản thân miễn phí' : 'Scan to discover your own Mind Card',
        W / 2,
        1740
      );

      ctx.fillStyle = '#94A3B8';
      ctx.font = '500 24px "Libre Franklin", system-ui, sans-serif';
      ctx.fillText(`${assessmentCode} • ${shareUrl.replace(/^https?:\/\//, '')}`, W / 2, 1790);

      setCardReady(true);
    };

    drawCard();
    return () => {
      cancelled = true;
    };
  }, [isOpen, mounted, profile, isVi, assessmentCode]);

  const getPngBlob = async (): Promise<Blob | null> => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'));
  };

  const handleDownloadPng = async () => {
    const blob = await getPngBlob();
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'psyquizz-mind-card.png';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    trackLiveEvent('mind_card_download', { testId: assessmentId });
    setToastMsg(isVi ? 'Đã tải xuống psyquizz-mind-card.png!' : 'Downloaded psyquizz-mind-card.png!');
    setTimeout(() => setToastMsg(null), 3500);
  };

  const handleShareToStory = async () => {
    const blob = await getPngBlob();
    if (!blob) return;
    const file = new File([blob], 'psyquizz-mind-card.png', { type: 'image/png' });

    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [file] })
    ) {
      try {
        await navigator.share({
          files: [file],
          title: 'My PsyQuizz Mind Card',
          text: isVi
            ? 'Khám phá bản đồ tâm trí của bạn miễn phí trên PsyQuizz!'
            : 'Discover your own Mind Card for free on PsyQuizz!'
        });
        trackLiveEvent('mind_card_download', { testId: assessmentId });
        return;
      } catch {
        // User cancelled share or fallback to download
      }
    }

    await handleDownloadPng();
    setToastMsg(
      isVi
        ? 'Trình duyệt máy tính chưa hỗ trợ chia sẻ trực tiếp — ảnh PNG đã được tải về để bạn đăng lên Story!'
        : 'Desktop browser does not support native file share — PNG downloaded so you can post it to your Story!'
    );
    setTimeout(() => setToastMsg(null), 5000);
  };

  if (!isOpen || !mounted) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      className="fixed inset-0 z-[99999] overflow-y-auto bg-black/85 backdrop-blur-md flex items-center justify-center p-4 py-8 animate-in fade-in duration-200"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-lg my-auto bg-[#0f0822] border border-purple-500/40 rounded-3xl shadow-2xl overflow-hidden text-white p-6 space-y-5"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-5 h-5 text-brand-teal" />
            <div>
              <h3 className="text-base sm:text-lg font-extrabold text-white">
                {isVi ? 'Personal Mind Card (Story 9:16)' : 'Personal Mind Card (9:16 Story)'}
              </h3>
              <p className="text-[11px] text-gray-400">
                {isVi
                  ? 'Ẩn hoàn toàn điểm số nhạy cảm lâm sàng — an toàn chia sẻ MXH'
                  : 'Clinical severity scores hidden — privacy-safe for social sharing'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-gray-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Live 9:16 Canvas Preview */}
        <div className="flex justify-center bg-black/50 rounded-2xl p-3 border border-white/10">
          <canvas
            ref={canvasRef}
            className="w-[230px] sm:w-[250px] aspect-[9/16] rounded-xl shadow-2xl border border-purple-400/30"
          />
        </div>

        <div className="flex items-center gap-2 text-[11px] text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded-xl px-3 py-2">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>
            {isVi
              ? 'Độ phân giải xuất: 1080 × 1920 px (PNG) kèm mã QR mời bạn bè.'
              : 'Export resolution: 1080 × 1920 px (PNG) with QR invite code.'}
          </span>
        </div>

        {toastMsg && (
          <div className="p-3 rounded-xl bg-teal-500/20 border border-teal-400/40 text-teal-200 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{toastMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            disabled={!cardReady}
            onClick={handleDownloadPng}
            className="py-3 px-4 rounded-xl bg-white text-black hover:bg-gray-200 font-bold text-xs flex items-center justify-center gap-2 shadow-lg cursor-pointer disabled:opacity-40"
          >
            <Download className="w-4 h-4" />
            <span>{isVi ? 'Tải ảnh PNG' : 'Download Story Card'}</span>
          </button>

          <button
            type="button"
            disabled={!cardReady}
            onClick={handleShareToStory}
            className="py-3 px-4 rounded-xl bg-gradient-to-r from-purple-600 via-pink-600 to-teal-500 hover:opacity-95 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-lg cursor-pointer disabled:opacity-40"
          >
            <Share2 className="w-4 h-4" />
            <span>{isVi ? 'Chia sẻ lên Story' : 'Share to Story'}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
