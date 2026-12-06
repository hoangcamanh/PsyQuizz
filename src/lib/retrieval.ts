import { RetrievedCitationChunk } from '@/data/assessments/knowledgeBase';

export type SupportedAssessmentId = 'dass-21' | 'bfi-44' | 'eysenck' | 'adhd';

export interface DimensionMetadata {
  id: string;
  nameEn: string;
  nameVi: string;
  scoreRange: string;
}

export interface AssessmentMetadataRecord {
  assessmentId: SupportedAssessmentId;
  code: string;
  officialNameEn: string;
  officialNameVi: string;
  numberOfItems: number;
  assessmentType: 'emotional_screening' | 'personality_traits' | 'biological_temperament' | 'executive_screening';
  assessmentTypeEn: string;
  assessmentTypeVi: string;
  responseScaleEn: string;
  responseScaleVi: string;
  scoringMethodEn: string;
  scoringMethodVi: string;
  dimensions: DimensionMetadata[];
  verifiedReferences: string[];
  interpretationLimitationsEn: string;
  interpretationLimitationsVi: string;
}

export const ASSESSMENT_METADATA: Record<SupportedAssessmentId, AssessmentMetadataRecord> = {
  'dass-21': {
    assessmentId: 'dass-21',
    code: 'DASS-21',
    officialNameEn: 'Depression, Anxiety and Stress Scales (DASS-21)',
    officialNameVi: 'Thang đo Trầm cảm, Lo âu và Căng thẳng (DASS-21)',
    numberOfItems: 21,
    assessmentType: 'emotional_screening',
    assessmentTypeEn: 'Educational emotional state screening over the past 7 days (non-diagnostic)',
    assessmentTypeVi: 'Sàng lọc trạng thái cảm xúc trong 7 ngày qua (phi lâm sàng, không phải chẩn đoán bệnh)',
    responseScaleEn: '4-point severity/frequency scale (0 = Did not apply to me at all, to 3 = Applied to me very much)',
    responseScaleVi: 'Thang 4 mức độ (0 = Không đúng với tôi chút nào, đến 3 = Hoàn toàn đúng với tôi)',
    scoringMethodEn: '3 subscales of 7 items each (raw score 0-21), multiplied by 2 to produce final scores on the 0-42 DASS-42 scale.',
    scoringMethodVi: 'Gồm 3 thang phụ (mỗi thang 7 câu, điểm thô 0-21), sau đó nhân đôi (×2) để quy đổi về thang chuẩn DASS-42 (0-42 điểm/thang).',
    dimensions: [
      { id: 'depression', nameEn: 'Depression', nameVi: 'Trầm cảm', scoreRange: '0–42' },
      { id: 'anxiety', nameEn: 'Anxiety', nameVi: 'Lo âu', scoreRange: '0–42' },
      { id: 'stress', nameEn: 'Stress', nameVi: 'Căng thẳng (Stress)', scoreRange: '0–42' }
    ],
    verifiedReferences: [
      'Lovibond, S. H., & Lovibond, P. F. (1995). Manual for the Depression Anxiety Stress Scales (2nd ed.). Psychology Foundation of Australia.'
    ],
    interpretationLimitationsEn:
      'DASS-21 reflects emotional strain during the past week; elevated scores are screening indicators and not a clinical psychiatric diagnosis.',
    interpretationLimitationsVi:
      'DASS-21 phản ánh mức độ căng thẳng cảm xúc trong 7 ngày gần nhất; điểm cao là chỉ báo sàng lọc chứ không phải chẩn đoán bệnh lý y khoa.'
  },
  'bfi-44': {
    assessmentId: 'bfi-44',
    code: 'BFI-44',
    officialNameEn: 'Big Five Inventory (BFI-44)',
    officialNameVi: 'Bảng kiểm 5 Yếu tố Nhân cách Lớn (BFI-44)',
    numberOfItems: 44,
    assessmentType: 'personality_traits',
    assessmentTypeEn: 'Dimensional personality trait assessment (Five-Factor Model / OCEAN, non-clinical)',
    assessmentTypeVi: 'Đo lường xu hướng tính cách đa chiều theo mô hình Năm Yếu tố Lớn (OCEAN, phi lâm sàng)',
    responseScaleEn: '5-point Likert agreement scale (1 = Disagree strongly to 5 = Agree strongly), with reverse-scored items.',
    responseScaleVi: 'Thang Likert 5 mức độ đồng ý (1 = Rất không đồng ý đến 5 = Rất đồng ý), có tính đảo điểm ở các câu nghịch.',
    scoringMethodEn: 'Average item score (1.0–5.0) across each of the 5 personality dimensions after reverse-scoring.',
    scoringMethodVi: 'Tính điểm trung bình (1.0–5.0) cho từng yếu tố trong 5 chiều kích nhân cách sau khi quy đổi các câu đảo điểm.',
    dimensions: [
      { id: 'extraversion', nameEn: 'Extraversion', nameVi: 'Hướng ngoại (Extraversion)', scoreRange: '1.0–5.0' },
      { id: 'agreeableness', nameEn: 'Agreeableness', nameVi: 'Dễ chịu / Hòa thuận (Agreeableness)', scoreRange: '1.0–5.0' },
      { id: 'conscientiousness', nameEn: 'Conscientiousness', nameVi: 'Tận tâm (Conscientiousness)', scoreRange: '1.0–5.0' },
      { id: 'neuroticism', nameEn: 'Neuroticism', nameVi: 'Nhạy cảm cảm xúc (Neuroticism)', scoreRange: '1.0–5.0' },
      { id: 'openness', nameEn: 'Openness to Experience', nameVi: 'Cởi mở với trải nghiệm (Openness)', scoreRange: '1.0–5.0' }
    ],
    verifiedReferences: [
      'John, O. P., Donahue, E. M., & Kentle, R. L. (1991). The Big Five Inventory—Versions 4a and 54. UC Berkeley.',
      'John, O. P., & Srivastava, S. (1999). The Big-Five trait taxonomy: History, measurement, and theoretical perspectives.'
    ],
    interpretationLimitationsEn:
      'BFI-44 measures continuous personality tendencies rather than symptom severity or psychological disorders; there are no "good" or "bad" personality types.',
    interpretationLimitationsVi:
      'BFI-44 đo xu hướng tính cách tự nhiên chứ không đo mức độ triệu chứng hay bệnh lý tâm thần; mỗi nét tính cách đều có thế mạnh và điểm cần lưu ý riêng.'
  },
  eysenck: {
    assessmentId: 'eysenck',
    code: 'EPI-57',
    officialNameEn: 'Eysenck Personality Inventory (EPI-57)',
    officialNameVi: 'Bảng kiểm Khí chất & Nhân cách Eysenck (EPI-57)',
    numberOfItems: 57,
    assessmentType: 'biological_temperament',
    assessmentTypeEn: 'Biological temperament & cortical arousal assessment (non-clinical)',
    assessmentTypeVi: 'Đánh giá khí chất sinh học & hưng phấn hệ thần kinh (phi lâm sàng)',
    responseScaleEn: 'Binary Yes / No forced-choice responses.',
    responseScaleVi: 'Câu hỏi nhị phân Có / Không.',
    scoringMethodEn: 'Counts matching items for Extraversion (0–24), Neuroticism (0–24), and Lie/Social Desirability scale (0–9) to map 4 classical temperaments.',
    scoringMethodVi: 'Tổng điểm Hướng ngoại (0–24), Bất ổn cảm xúc (0–24) và thang Chân thật / Lie (0–9) để định vị 4 kiểu khí chất: Hoạt bát, Nóng nảy, Điềm đạm, U sầu.',
    dimensions: [
      { id: 'extraversion', nameEn: 'Extraversion (E)', nameVi: 'Hướng ngoại (E)', scoreRange: '0–24' },
      { id: 'neuroticism', nameEn: 'Neuroticism (N)', nameVi: 'Nhạy cảm thần kinh (N)', scoreRange: '0–24' },
      { id: 'lie', nameEn: 'Social Desirability / Lie (L)', nameVi: 'Thang Chân thật (L)', scoreRange: '0–9' }
    ],
    verifiedReferences: [
      'Eysenck, H. J., & Eysenck, S. B. G. (1964). Manual of the Eysenck Personality Inventory. University of London Press.'
    ],
    interpretationLimitationsEn:
      'EPI assesses baseline nervous system temperament rather than medical illness; habits and coping skills remain adaptable over time.',
    interpretationLimitationsVi:
      'EPI mô tả khí chất nền tảng của hệ thần kinh chứ không phải chẩn đoán bệnh lý; thói quen ứng phó vẫn có thể rèn luyện theo thời gian.'
  },
  adhd: {
    assessmentId: 'adhd',
    code: 'ASRS v1.1',
    officialNameEn: 'WHO Adult ADHD Self-Report Scale (ASRS v1.1)',
    officialNameVi: 'Thang Tự Đánh giá ADHD Người lớn của WHO (ASRS v1.1)',
    numberOfItems: 18,
    assessmentType: 'executive_screening',
    assessmentTypeEn: 'Adult attention & executive-function screening (non-diagnostic)',
    assessmentTypeVi: 'Sàng lọc dấu hiệu chú ý & chức năng điều hành ở người trưởng thành (phi lâm sàng)',
    responseScaleEn: '5-point frequency scale over the past 6 months (Never, Rarely, Sometimes, Often, Very Often).',
    responseScaleVi: 'Thang tần suất 5 mức trong 6 tháng qua (Không bao giờ, Hiếm khi, Thỉnh thoảng, Thường xuyên, Rất thường xuyên).',
    scoringMethodEn: 'Part A (items 1–6) checks >= 4 shaded-threshold responses for screening indication; Part B (items 7–18) assesses Inattention (0–36) and Hyperactivity-Impulsivity (0–36).',
    scoringMethodVi: 'Phần A (6 câu đầu) kiểm tra ngưỡng >= 4 ô tô đậm; Phần B (12 câu sau) và tổng hợp đo Giảm chú ý (0–36) và Tăng động-Bốc đồng (0–36).',
    dimensions: [
      { id: 'screeningPartA', nameEn: 'Part A Core Screen', nameVi: 'Sàng lọc Phần A', scoreRange: '0–6' },
      { id: 'inattention', nameEn: 'Inattention', nameVi: 'Giảm chú ý', scoreRange: '0–36' },
      { id: 'hyperactivity', nameEn: 'Hyperactivity-Impulsivity', nameVi: 'Tăng động – Bốc đồng', scoreRange: '0–36' }
    ],
    verifiedReferences: [
      'Kessler, R. C., Adler, L., Ames, M., et al. (2005). The World Health Organization Adult ADHD Self-Report Scale (ASRS). Psychological Medicine, 35(2), 245–256.'
    ],
    interpretationLimitationsEn:
      'A positive ASRS screen is not a diagnosis of ADHD; sleep deprivation, chronic anxiety, or medical factors can produce similar symptoms and require specialist evaluation.',
    interpretationLimitationsVi:
      'Kết quả sàng lọc ASRS dương tính không đồng nghĩa chẩn đoán ADHD; thiếu ngủ hoặc lo âu kéo dài cũng có thể gây biểu hiện tương tự và cần chuyên gia đánh giá trực tiếp.'
  }
};

export function resolveMetadataId(rawId: string): SupportedAssessmentId | null {
  const norm = (rawId || '').toLowerCase().trim();
  if (norm === 'dass-21' || norm === 'dass21') return 'dass-21';
  if (norm === 'bfi-44' || norm === 'bfi44') return 'bfi-44';
  if (norm === 'eysenck' || norm === 'epi' || norm === 'epi-57') return 'eysenck';
  if (norm === 'adhd' || norm === 'asrs') return 'adhd';
  return null;
}

export function getAssessmentMetadata(assessmentId: string): AssessmentMetadataRecord | null {
  const resolved = resolveMetadataId(assessmentId);
  return resolved ? ASSESSMENT_METADATA[resolved] : null;
}

/**
 * Strips Vietnamese diacritics and normalizes whitespace.
 */
export function normalizeForMatching(input: string): string {
  return (input || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Answers pure structural metadata queries (e.g., item count, dimensions) directly
 * from verified ASSESSMENT_METADATA without invoking Gemini or RAG.
 * Carefully avoids hijacking conversational meta-questions (e.g., "Tôi hỏi bao nhiêu câu hỏi mà?").
 */
export function tryAnswerFromMetadata(
  assessmentId: string,
  question: string,
  locale: 'vi' | 'en'
): { answer: string; source: string; citation: string } | null {
  const meta = getAssessmentMetadata(assessmentId);
  if (!meta) return null;

  const qNorm = normalizeForMatching(question);
  const isVi = locale === 'vi';

  // Never intercept conversation-history meta-questions ("tôi đã hỏi bao nhiêu câu...")
  if (/\b(toi (da )?hoi|minh (da )?hoi|how many questions (did|have) i)\b/.test(qNorm)) {
    return null;
  }

  // Pure item-count questions
  const asksItemCount =
    (/\b(bao nhieu cau|may cau|so luong cau|tong so cau|how many (items|questions)|number of (items|questions))\b/.test(
      qNorm
    ) &&
      !/\b(diem|score|thang|ket qua|result|y nghia|meaning|tai sao|why|khac)\b/.test(qNorm)) ||
    /^(bo|bai)( trac nghiem)?( nay)? co bao nhieu cau\??$/.test(qNorm);

  if (asksItemCount) {
    const dimsText = meta.dimensions
      .map((d) => (isVi ? d.nameVi : d.nameEn))
      .join(', ');
    const answer = isVi
      ? `**${meta.officialNameVi}** gồm tổng cộng **${meta.numberOfItems} câu hỏi**.\n\n` +
        `* **Các chiều kích đo lường:** ${dimsText}.\n` +
        `* **Cách tính điểm:** ${meta.scoringMethodVi}`
      : `**${meta.officialNameEn}** contains **${meta.numberOfItems} items** in total.\n\n` +
        `* **Dimensions measured:** ${dimsText}.\n` +
        `* **Scoring:** ${meta.scoringMethodEn}`;
    return {
      answer,
      source: 'PsyQuizz Assessment Metadata',
      citation: meta.verifiedReferences[0] || meta.code
    };
  }

  return null;
}

/**
 * Extracts citation IDs like [S1], [S2] that were actually referenced in the generated text.
 */
export function filterUsedCitations(
  generatedText: string,
  retrievedChunks: RetrievedCitationChunk[]
): RetrievedCitationChunk[] {
  if (!generatedText || !retrievedChunks.length) return [];
  const usedIds = new Set<string>();
  const regex = /\[(S\d+)\]/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(generatedText)) !== null) {
    usedIds.add(match[1]);
  }
  if (usedIds.size === 0) return [];
  return retrievedChunks.filter((c) => usedIds.has(c.id));
}

// =========================================================================
// MODULAR RETRIEVER INTERFACES (Prepared for Future Vector RAG)
// =========================================================================
export interface DocumentMetadata {
  assessmentId: SupportedAssessmentId;
  docType: 'article' | 'faq' | 'dimension' | 'strategy' | 'theory';
  source: string;
  language: 'en' | 'bilingual';
}

export interface RetrieverQuery {
  assessmentId: string;
  question: string;
  userResultsSummary?: string;
  maxChunks?: number;
  minScore?: number;
}

export interface AssessmentRetriever {
  readonly mode: 'keyword' | 'vector' | 'hybrid';
  retrieve(query: RetrieverQuery): Promise<RetrievedCitationChunk[]> | RetrievedCitationChunk[];
}

export class VectorRetriever implements AssessmentRetriever {
  readonly mode = 'vector' as const;
  async retrieve(_query: RetrieverQuery): Promise<RetrievedCitationChunk[]> {
    // Future integration point: Gemini text-embedding-004 + Upstash Vector with assessmentId metadata filter
    return [];
  }
}

export class HybridRetriever implements AssessmentRetriever {
  readonly mode = 'hybrid' as const;
  constructor(
    private readonly keyword: AssessmentRetriever,
    private readonly vector: AssessmentRetriever
  ) {}
  async retrieve(query: RetrieverQuery): Promise<RetrievedCitationChunk[]> {
    const [kwResults, vecResults] = await Promise.all([
      Promise.resolve(this.keyword.retrieve(query)),
      Promise.resolve(this.vector.retrieve(query))
    ]);
    const seen = new Set<string>();
    const merged: RetrievedCitationChunk[] = [];
    for (const chunk of [...vecResults, ...kwResults]) {
      if (!seen.has(chunk.title)) {
        seen.add(chunk.title);
        merged.push(chunk);
      }
    }
    return merged.slice(0, query.maxChunks ?? 4);
  }
}
