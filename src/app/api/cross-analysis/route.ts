import { NextRequest, NextResponse } from 'next/server';
import { AssessmentHistoryRecord } from '@/lib/assessmentHistory';
import { getEntitlement, isEntitlementActive } from '@/lib/cloudStore';

export const dynamic = 'force-dynamic';

export interface CorrelationPair {
  id: string;
  scaleA: string;
  scaleB: string;
  codeA: string;
  codeB: string;
  strengthLabelVi: string;
  strengthLabelEn: string;
  strengthLevel: 'high' | 'moderate' | 'complementary';
  mechanismVi: string;
  mechanismEn: string;
  citation: string;
}

const ACADEMIC_REFERENCES = [
  '[1] Lovibond, S. H., & Lovibond, P. F. (1995). Manual for the Depression Anxiety Stress Scales (2nd ed.). Psychology Foundation of Australia.',
  '[2] Kessler, R. C., Adler, L., Ames, M., et al. (2005). The World Health Organization Adult ADHD Self-Report Scale (ASRS). Psychological Medicine, 35(2), 245-256.',
  '[3] Eysenck, M. W., Derakshan, N., Santos, R., & Calvo, M. G. (2007). Anxiety and cognitive performance: Attentional control theory. Emotion, 7(2), 336-353.',
  '[4] Kotov, R., Gamez, W., Schmidt, F., & Watson, D. (2010). Linking "big" personality traits to anxiety, depressive, and substance use disorders: A meta-analysis. Psychological Bulletin, 136(5), 768-821.',
  '[5] Eysenck, H. J. (1967). The Biological Basis of Personality. Charles C. Thomas.',
  '[6] Nigg, J. T., John, O. P., Blaskey, L. G., et al. (2002). Big Five dimensions and ADHD symptoms: Links between personality traits and clinical symptoms. Journal of Personality and Social Psychology, 83(2), 451-469.',
  '[7] Costa, P. T., & McCrae, R. R. (1995). Primary traits of Eysenck’s P-E-N system: Three- and five-factor solutions. Journal of Personality and Social Psychology, 69(2), 308-317.'
];

function avgRatio(rec: AssessmentHistoryRecord | undefined): number {
  if (!rec) return 0;
  const dims = Object.values(rec.scores || {});
  if (!dims.length) return 0;
  return dims.reduce((acc, d) => acc + (d.maxScore > 0 ? d.score / d.maxScore : 0), 0) / dims.length;
}

function normalizeScaleKey(r: AssessmentHistoryRecord): 'dass-21' | 'adhd' | 'bfi-44' | 'eysenck' | string {
  const id = (r.assessmentId || '').toLowerCase();
  const code = (r.code || '').toLowerCase();
  if (id.includes('dass') || code.includes('dass')) return 'dass-21';
  if (id.includes('adhd') || code.includes('adhd') || code.includes('asrs')) return 'adhd';
  if (id.includes('bfi') || id.includes('big') || code.includes('bfi')) return 'bfi-44';
  if (id.includes('eysenck') || id.includes('epi') || code.includes('epi') || code.includes('eysenck')) return 'eysenck';
  return id;
}

function buildCorrelationMatrix(records: AssessmentHistoryRecord[]): CorrelationPair[] {
  const byId = new Map<string, AssessmentHistoryRecord>();
  for (const r of records) {
    const norm = normalizeScaleKey(r);
    if (!byId.has(norm)) {
      byId.set(norm, r);
    }
  }

  const pairs: CorrelationPair[] = [];
  const dass = byId.get('dass-21');
  const adhd = byId.get('adhd');
  const bfi = byId.get('bfi-44');
  const epi = byId.get('eysenck');

  if (dass && adhd) {
    const dassHigh = avgRatio(dass) >= 0.45;
    const adhdHigh = avgRatio(adhd) >= 0.45;
    pairs.push({
      id: 'dass-adhd',
      scaleA: 'DASS-21',
      scaleB: 'ASRS v1.1 (ADHD)',
      codeA: 'DASS-21',
      codeB: 'ASRS',
      strengthLevel: dassHigh && adhdHigh ? 'high' : 'moderate',
      strengthLabelVi: dassHigh && adhdHigh ? 'Cộng hưởng mạnh (Cần phân tách)' : 'Tương tác điều tiết',
      strengthLabelEn: dassHigh && adhdHigh ? 'Strong Overlap (Differentiate)' : 'Modulating Interaction',
      mechanismVi:
        dassHigh && adhdHigh
          ? 'Điểm Lo âu/Stress (DASS-21) và Giảm chú ý (ASRS) cùng ở mức cao. Theo Thuyết Kiểm soát Chú ý [3], lo âu kéo dài chiếm dụng bộ nhớ làm việc, có thể giả lập hoặc khuếch đại triệu chứng giống ADHD [2][3].'
          : 'Mối liên hệ giữa trạng thái cảm xúc DASS-21 và khả năng điều hành ASRS ở mức vừa phải, giúp phân tách rõ yếu tố cảm xúc tức thời với thói quen chú ý nền tảng [2][3].',
      mechanismEn:
        dassHigh && adhdHigh
          ? 'Both DASS-21 emotional distress and ASRS inattention are elevated. Under Attentional Control Theory [3], chronic anxiety taxes working memory and can mimic or amplify ADHD-like executive lapses [2][3].'
          : 'Emotional state scores (DASS-21) and executive attention (ASRS) show moderate coupling, helping separate transient stress from baseline attentional traits [2][3].',
      citation: 'Eysenck et al. (2007) [3]; Kessler et al. (2005) [2]'
    });
  }

  if (dass && bfi) {
    const neuro = Object.values(bfi.scores).find((d) => d.id.toLowerCase().includes('neuro')) || Object.values(bfi.scores)[4];
    const neuroRatio = neuro && neuro.maxScore > 0 ? neuro.score / neuro.maxScore : 0.5;
    pairs.push({
      id: 'dass-bfi',
      scaleA: 'DASS-21',
      scaleB: 'BFI-44 (Big Five)',
      codeA: 'DASS-21',
      codeB: 'BFI-44',
      strengthLevel: neuroRatio >= 0.55 ? 'high' : 'moderate',
      strengthLabelVi: neuroRatio >= 0.55 ? 'Nhạy cảm cảm xúc nền cao' : 'Cân bằng tính cách - trạng thái',
      strengthLabelEn: neuroRatio >= 0.55 ? 'Elevated Trait Vulnerability' : 'Balanced Trait-State Link',
      mechanismVi:
        'Phân tích gộp Big Five [4] chỉ ra nét tính cách Nhạy cảm cảm xúc (Neuroticism) cao kết hợp Tận tâm (Conscientiousness) thấp thường dự báo phản ứng Stress và Lo âu mạnh hơn khi gặp áp lực [1][4].',
      mechanismEn:
        'Meta-analytic evidence [4] links higher Neuroticism and lower Conscientiousness to stronger DASS-21 stress/anxiety reactivity under environmental load [1][4].',
      citation: 'Kotov et al. (2010) [4]; Lovibond & Lovibond (1995) [1]'
    });
  }

  if (dass && epi) {
    pairs.push({
      id: 'dass-epi',
      scaleA: 'DASS-21',
      scaleB: 'Eysenck (EPI-57)',
      codeA: 'DASS-21',
      codeB: 'EPI-57',
      strengthLevel: avgRatio(dass) >= 0.45 ? 'high' : 'complementary',
      strengthLabelVi: 'Trục hưng phấn thần kinh - Stress',
      strengthLabelEn: 'Arousal–Stress Reactivity Axis',
      mechanismVi:
        'Theo mô hình sinh học Eysenck [5], ngưỡng hưng phấn vỏ não (Hướng nội/Hướng ngoại) và độ bất ổn cảm xúc (N) quyết định tốc độ hồi phục hệ thần kinh giao cảm khi đối mặt với tác nhân gây Stress [1][5].',
      mechanismEn:
        'In Eysenck’s biological arousal framework [5], baseline cortical arousal (E/I) and emotional lability (N) shape how rapidly autonomic stress escalates and recovers [1][5].',
      citation: 'Eysenck (1967) [5]; Lovibond & Lovibond (1995) [1]'
    });
  }

  if (adhd && bfi) {
    pairs.push({
      id: 'adhd-bfi',
      scaleA: 'ASRS v1.1 (ADHD)',
      scaleB: 'BFI-44 (Big Five)',
      codeA: 'ASRS',
      codeB: 'BFI-44',
      strengthLevel: 'moderate',
      strengthLabelVi: 'Tính cách Tận tâm & Điều hành',
      strengthLabelEn: 'Conscientiousness–Executive Axis',
      mechanismVi:
        'Nghiên cứu của Nigg và cộng sự [6] cho thấy nhóm khó khăn chú ý trên ASRS thường tương quan nghịch với điểm Tận tâm (Conscientiousness) và tương quan thuận với tính Cởi mở trải nghiệm (Openness) [2][6].',
      mechanismEn:
        'Nigg et al. [6] demonstrated that adult ADHD inattentive patterns inversely track trait Conscientiousness while often pairing with high Openness to Experience [2][6].',
      citation: 'Nigg et al. (2002) [6]; Kessler et al. (2005) [2]'
    });
  }

  if (adhd && epi) {
    pairs.push({
      id: 'adhd-epi',
      scaleA: 'ASRS v1.1 (ADHD)',
      scaleB: 'Eysenck (EPI-57)',
      codeA: 'ASRS',
      codeB: 'EPI-57',
      strengthLevel: 'complementary',
      strengthLabelVi: 'Xung động & Tìm kiếm kích thích',
      strengthLabelEn: 'Impulsivity & Stimulation Seeking',
      mechanismVi:
        'Xu hướng Hướng ngoại cao hoặc Bất ổn cảm xúc trên EPI-57 [5] giúp giải thích nhu cầu kích thích mới và hành vi bốc đồng/hiếu động được phản ánh qua phần B của thang ASRS [2][5].',
      mechanismEn:
        'EPI-57 Extraversion and Neuroticism [5] contextualize stimulation-seeking and impulsive tendencies captured in ASRS Part B [2][5].',
      citation: 'Eysenck (1967) [5]; Kessler et al. (2005) [2]'
    });
  }

  if (bfi && epi) {
    pairs.push({
      id: 'bfi-epi',
      scaleA: 'BFI-44 (Big Five)',
      scaleB: 'Eysenck (EPI-57)',
      codeA: 'BFI-44',
      codeB: 'EPI-57',
      strengthLevel: 'complementary',
      strengthLabelVi: 'Đối chứng chéo độ tin cậy',
      strengthLabelEn: 'Convergent Trait Validation',
      mechanismVi:
        'Theo Costa & McCrae [7], hai trục Hướng ngoại (E) và Bất ổn cảm xúc (N) trên BFI-44 và EPI-57 đo cùng cấu trúc khí chất nền, giúp kiểm chứng độ nhất quán câu trả lời của bạn [7].',
      mechanismEn:
        'Costa & McCrae [7] established strong convergent validity between Big Five E/N and Eysenck’s E/N axes, validating cross-test response consistency [7].',
      citation: 'Costa & McCrae (1995) [7]'
    });
  }

  return pairs;
}

function formatRecordsSummary(records: AssessmentHistoryRecord[]): string {
  return records
    .map((r) => {
      const dims = Object.values(r.scores || {})
        .map((d) => `${d.name}: ${d.score}/${d.maxScore}${d.levelLabel ? ` (${d.levelLabel})` : ''}`)
        .join(', ');
      return `- ${r.code} (${r.assessmentName}) — "${r.title}": ${dims}`;
    })
    .join('\n');
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      mode = 'report',
      records = [],
      question = '',
      history = [],
      locale = 'vi',
      anonymousKey
    } = body as {
      mode?: 'report' | 'chat';
      records: AssessmentHistoryRecord[];
      question?: string;
      history?: Array<{ role: string; content: string }>;
      locale?: string;
      anonymousKey?: string;
    };

    if (!Array.isArray(records) || records.length < 2) {
      return NextResponse.json(
        { error: 'Cần ít nhất 2 bài test khác nhau để tạo phân tích chéo.' },
        { status: 400 }
      );
    }

    const matrix = buildCorrelationMatrix(records);
    const profileSummary = formatRecordsSummary(records);

    // Cross-Scale Report & Cross-Scale NotebookLM are exclusive to PsyQuizz Plus
    const normKey = typeof anonymousKey === 'string' ? anonymousKey.trim().toUpperCase() : '';
    const entitlement = normKey && normKey !== 'PQ-LOADING' ? await getEntitlement(normKey) : null;
    const isPlus = isEntitlementActive(entitlement);

    if (!isPlus) {
      return NextResponse.json(
        {
          error: 'PLUS_REQUIRED',
          message: 'Tính năng Báo cáo Phân tích Chéo chỉ dành riêng cho tài khoản PsyQuizz Plus.',
          isPlus: false
        },
        { status: 402 }
      );
    }

    const remaining: number | null = null;
    if (mode === 'chat' && !question.trim()) {
      return NextResponse.json({ error: 'Missing question' }, { status: 400 });
    }

    // Detect language from question in chat mode, or locale in report mode
    const hasViChars =
      /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(
        String(question || '')
      );
    const isVi = mode === 'chat' ? (hasViChars || locale === 'vi') && !/^[a-zA-Z0-9\s?!.,'"-]+$/.test(question) : locale === 'vi';

    const apiKey = process.env.GEMINI_API_KEY;
    const modelName = process.env.GEMINI_MODEL || 'gemini-2.5-flash';

    if (apiKey && apiKey !== 'your-gemini-api-key') {
      try {
        const matrixContext = matrix
          .map((m) => `- ${m.scaleA} × ${m.scaleB}: ${isVi ? m.mechanismVi : m.mechanismEn}`)
          .join('\n');

        const systemPrompt =
          mode === 'report'
            ? `You are a senior psychometric research psychologist writing an integrated Cross-Scale Psychological Synthesis Report.
USER'S COMPLETED ASSESSMENTS:
${profileSummary}

VERIFIED CORRELATION MATRIX & THEORIES:
${matrixContext}

AVAILABLE ACADEMIC REFERENCES (USE ONLY THESE, NEVER INVENT OTHERS):
${ACADEMIC_REFERENCES.join('\n')}

TASK:
Write a cohesive, insightful, empathetic, and non-diagnostic Cross-Scale Synthesis Report in ${isVi ? 'VIETNAMESE (Tiếng Việt)' : 'ENGLISH'} with 3 clear markdown sections:
### 1. ${isVi ? 'Bức Tranh Tâm Lý Tổng Thể' : 'Integrated Psychological Profile'}
### 2. ${isVi ? 'Cơ Chế Tương Tác & Lý Giải Nguyên Nhân' : 'Cross-Scale Interaction Mechanisms'}
### 3. ${isVi ? 'Lộ Trình Hành Động Thực Chứng' : 'Evidence-Based Action Plan'}

RULES:
- Cite inline [1], [2], etc. ONLY from the reference list above. Never fabricate citations.
- Explain clearly how the scales link together and reinforce or modulate each other.
- Keep it concise (under 350 words), structured with bullet points, and non-diagnostic.`
            : `You are the PsyQuizz Cross-Scale NotebookLM Research Assistant.
USER'S MULTI-TEST PROFILE:
${profileSummary}

VERIFIED CORRELATION MATRIX:
${matrixContext}

AVAILABLE ACADEMIC REFERENCES (CITE ONLY FROM THESE, NEVER INVENT):
${ACADEMIC_REFERENCES.join('\n')}

RULES:
1. Respond 100% in ${isVi ? 'VIETNAMESE (Tiếng Việt)' : 'ENGLISH'} matching the user's question language.
2. Every clinical/theoretical claim MUST include an inline citation [1]..[7] from the list above. Never fabricate sources.
3. Directly connect the user's actual scores across their tests when answering.
4. Keep answers clear, empathetic, structured, under 230 words, and non-diagnostic.`;

        const contents =
          mode === 'report'
            ? [{ role: 'user', parts: [{ text: isVi ? 'Hãy tổng hợp báo cáo phân tích chéo cho hồ sơ của tôi.' : 'Generate my cross-scale psychological synthesis report.' }] }]
            : [
                ...(Array.isArray(history) ? history : []).slice(-6).map((h) => ({
                  role: h.role === 'assistant' ? 'model' : 'user',
                  parts: [{ text: h.content }]
                })),
                { role: 'user', parts: [{ text: question }] }
              ];

        const geminiRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemPrompt }] },
              contents,
              generationConfig: {
                temperature: 0.3,
                maxOutputTokens: 4096,
                thinkingConfig: { thinkingBudget: 0 }
              }
            })
          }
        );

        if (geminiRes.ok) {
          const gData = await geminiRes.json();
          const answerText = gData?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (answerText) {
            return NextResponse.json({
              answer: answerText,
              matrix,
              references: ACADEMIC_REFERENCES,
              remaining,
              isPlus
            });
          }
        }
      } catch (err) {
        console.error('[Cross-Analysis] Gemini fallback:', err);
      }
    }

    // Deterministic grounded fallback
    const fallbackText = isVi
      ? `### 1. Bức Tranh Tâm Lý Tổng Thể\nHệ thống đã liên kết **${records.length} thang đo** của bạn gồm ${records.map((r) => r.code).join(', ')}.\n\n### 2. Cơ Chế Tương Tác Giữa Các Thang Đo\n${matrix.map((m) => `* **${m.scaleA} × ${m.scaleB}:** ${m.mechanismVi}`).join('\n')}\n\n### 3. Khuyến Nghị Thực Chứng\n* Tách biệt áp lực cảm xúc tức thời (DASS-21) với đặc điểm khí chất/chú ý nền tảng [3][4].\n* Ưu tiên ổn định giấc ngủ, nhịp sinh học và kỹ thuật chia nhỏ nhiệm vụ trước khi đánh giá lại sau 2 tuần [1][2].`
      : `### 1. Integrated Psychological Profile\nSynthesizing **${records.length} completed scales**: ${records.map((r) => r.code).join(', ')}.\n\n### 2. Cross-Scale Interaction Mechanisms\n${matrix.map((m) => `* **${m.scaleA} × ${m.scaleB}:** ${m.mechanismEn}`).join('\n')}\n\n### 3. Evidence-Based Recommendations\n* Distinguish transient emotional load from baseline temperament and executive traits [3][4].\n* Stabilize sleep hygiene and externalize working-memory cues before re-testing in 2 weeks [1][2].`;

    return NextResponse.json({
      answer: fallbackText,
      matrix,
      references: ACADEMIC_REFERENCES,
      remaining,
      isPlus
    });
  } catch (error: unknown) {
    const errMsg = error instanceof Error ? error.message : 'Internal Server Error';
    return NextResponse.json({ error: errMsg }, { status: 500 });
  }
}
