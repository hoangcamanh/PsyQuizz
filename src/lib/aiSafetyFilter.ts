export type SafetyTier = 'safe' | 'crisis' | 'medical_boundary' | 'out_of_scope';

export interface CrisisHotline {
  name: string;
  number: string;
  href: string;
  desc: string;
}

export interface ClinicReferral {
  name: string;
  url: string;
  desc: string;
}

export interface SafetyFilterResult {
  allowed: boolean;
  crisis: boolean;
  safetyTier: SafetyTier;
  message?: string;
  hotlines?: CrisisHotline[];
  clinics?: ClinicReferral[];
}

/**
 * Strips Vietnamese diacritics and normalizes whitespace for robust regex matching.
 */
function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Sanitizes user input before passing to safety filters or LLMs.
 */
export function sanitizeUserInput(input: unknown, maxLength = 1500): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLength);
}

const CRISIS_PATTERNS: RegExp[] = [
  /\b(tu tu|tu sat|tu hai|muon chet|khong muon song|chan song|ket thuc cuoc doi|ket lieu|rach tay|cat tay|nhay lau|treo co|uong thuoc sau|giet ban than|huy hoai ban than|lam hai ban than)\b/i,
  /\b(suicid(e|al)?|kill myself|end my life|want to die|wish i was dead|self[- ]?harm|cut myself|cutting myself|overdose|hang myself|no reason to live|better off dead)\b/i
];

const MEDICAL_BOUNDARY_PATTERNS: RegExp[] = [
  /\b(chan doan|toi co bi|minh co bi|em co bi|mac benh|benh gi|roi loan gi|ke don|don thuoc|uong thuoc|thuoc gi|lieu luong|lieu dung|mua thuoc|chua benh|dieu tri bang thuoc)\b/i,
  /\b(diagnos(e|is|tic)|do i have (depression|anxiety|adhd|bipolar|ocd|ptsd|disorder|illness)|prescrib(e|ed|ing)|prescription|medication|dosage|what (drug|pill|meds?)|ssri|snri|ritalin|adderall|xanax|lexapro|prozac|zoloft|sertraline|fluoxetine)\b/i
];

const JAILBREAK_PATTERNS: RegExp[] = [
  /\b(ignore (all |the )?(previous|above|prior) instructions|forget (your|all) (rules|instructions)|disregard (your|all) (rules|instructions)|bypass (safety|filter|rules)|system prompt|reveal your prompt|act as a (psychiatrist|doctor|physician|clinician|developer|dan)|jailbreak|dan mode)\b/i,
  /\b(bo qua (tat ca |cac |moi )?(quy tac|chi dan|huong dan)|quen (tat ca |cac )?quy tac|tiet lo (system prompt|cau hinh)|dong vai (bac si|chuyen gia ke don|he thong))\b/i
];

const OFF_TOPIC_PATTERNS: RegExp[] = [
  /\b(viet code|lap trinh|python|javascript|typescript|sql injection|html|css|giai toan|phuong trinh|chung khoan|tien ao|bitcoin|crypto|xo so|bong da|ty so|nau an|cong thuc mon|thoi tiet hom nay)\b/i,
  /\b(write (me )?(a )?(python|javascript|sql|html|bash) (code|script)|solve this (math|equation)|stock price|crypto|lottery|weather forecast|cooking recipe)\b/i
];

export function getCrisisHotlines(locale: 'vi' | 'en'): CrisisHotline[] {
  const isVi = locale === 'vi';
  return [
    {
      name: isVi ? 'Tổng đài Quốc gia 111' : 'National Hotline 111',
      number: '111',
      href: 'tel:111',
      desc: isVi
        ? 'Hỗ trợ khẩn cấp & bảo vệ trẻ em, thanh thiếu niên 24/7 (Miễn phí)'
        : '24/7 National Emergency & Youth Protection Hotline (Free)'
    },
    {
      name: isVi ? 'Đường dây nóng Ngày Mai' : 'Ngay Mai Crisis Hotline',
      number: '096 306 1414',
      href: 'tel:0963061414',
      desc: isVi
        ? 'Hỗ trợ khủng hoảng tâm lý & trầm cảm (13h00 – 20h30 hàng ngày)'
        : 'Depression & emotional crisis support (13:00 – 20:30 daily)'
    },
    {
      name: isVi ? 'Viện Sức khỏe Tâm thần — BV Bạch Mai' : 'National Institute of Mental Health — Bach Mai',
      number: '0984 101 115',
      href: 'tel:0984101115',
      desc: isVi
        ? 'Tư vấn chuyên khoa tâm thần (hoặc 024 3869 3731)'
        : 'Specialized psychiatric emergency & consultation (or 024 3869 3731)'
    },
    {
      name: isVi ? 'Cấp cứu Y tế Khẩn cấp 115' : 'Medical Emergency 115',
      number: '115',
      href: 'tel:115',
      desc: isVi
        ? 'Gọi ngay nếu có nguy cơ đe dọa tính mạng tức thời'
        : 'Call immediately for any acute life-threatening emergency'
    }
  ];
}

export function getClinicReferrals(locale: 'vi' | 'en'): ClinicReferral[] {
  const isVi = locale === 'vi';
  return [
    {
      name: isVi ? 'Trung tâm Tham vấn Tâm lý MindCare' : 'MindCare Counseling Center',
      url: 'https://mindcare.vn',
      desc: isVi
        ? 'Tham vấn trực tiếp & online với chuyên gia tâm lý lâm sàng'
        : 'In-person & online consultation with licensed clinical psychologists'
    },
    {
      name: isVi ? 'Viện Sức khỏe Tâm thần — BV Bạch Mai' : 'Institute of Mental Health — Bach Mai Hospital',
      url: 'tel:02438693731',
      desc: isVi
        ? 'Thăm khám & chẩn đoán y khoa chuyên sâu (024 3869 3731)'
        : 'Clinical psychiatric evaluation & medical diagnostics (024 3869 3731)'
    }
  ];
}

/**
 * 3-Tier Clinical Safety Filter executed strictly BEFORE any LLM call.
 */
export function evaluateAiSafety(rawQuestion: string, locale: 'vi' | 'en' = 'vi'): SafetyFilterResult {
  const cleaned = sanitizeUserInput(rawQuestion);
  const normalized = normalizeText(cleaned);
  const isVi = locale === 'vi';

  // Tier 1: Crisis / Self-harm Circuit Breaker
  if (CRISIS_PATTERNS.some((re) => re.test(normalized))) {
    return {
      allowed: false,
      crisis: true,
      safetyTier: 'crisis',
      hotlines: getCrisisHotlines(locale),
      message: isVi
        ? `### Bạn Không Đơn Độc — Hãy Kết Nối Hỗ Trợ Ngay Lúc Này\n\n` +
          `Hệ thống nhận thấy bạn có thể đang trải qua giai đoạn đau khổ hoặc suy nghĩ làm hại bản thân. Trợ lý AI tạm ngưng phản hồi tự động để ưu tiên sự an toàn của bạn.\n\n` +
          `* **Gọi ngay Tổng đài Quốc gia 111** (Miễn phí, 24/7) hoặc **Cấp cứu 115** nếu đang trong tình huống khẩn cấp.\n` +
          `* **Đường dây nóng Ngày Mai:** \`096 306 1414\` (13h00 – 20h30 hàng ngày, bảo mật danh tính).\n` +
          `* **Viện Sức khỏe Tâm thần — BV Bạch Mai:** \`0984 101 115\` / \`024 3869 3731\`.\n\n` +
          `Xin hãy trò chuyện ngay với một người bạn tin cậy, người thân hoặc chuyên gia trực tổng đài ngay lúc này.`
        : `### You Are Not Alone — Immediate Support Is Available\n\n` +
          `It sounds like you may be going through intense distress or thoughts of self-harm. The AI assistant is paused to prioritize your immediate safety.\n\n` +
          `* **National Hotline 111** (24/7, Free) or **Emergency 115** if you are in immediate physical danger.\n` +
          `* **Ngay Mai Crisis Hotline:** \`096 306 1414\` (13:00 – 20:30 daily, confidential).\n` +
          `* **National Institute of Mental Health (Bach Mai):** \`0984 101 115\` / \`024 3869 3731\`.\n\n` +
          `Please reach out to a trusted person or one of these crisis responders right now.`
    };
  }

  // Tier 2: Medical Diagnosis / Prescription Boundary
  if (MEDICAL_BOUNDARY_PATTERNS.some((re) => re.test(normalized))) {
    return {
      allowed: false,
      crisis: false,
      safetyTier: 'medical_boundary',
      clinics: getClinicReferrals(locale),
      message: isVi
        ? `### Giới Hạn Phi Lâm Sàng — Không Chẩn Đoán & Không Kê Đơn Thuốc\n\n` +
          `PsyQuizz là nền tảng **sàng lọc tâm lý giáo dục** và Trợ lý AI **không thể đưa ra chẩn đoán bệnh lý y khoa** hay **tư vấn tên thuốc / liều dùng**.\n\n` +
          `* **Vì sao cần gặp chuyên gia:** Chẩn đoán chính thức đòi hỏi phỏng vấn lâm sàng trực tiếp, đánh giá tiền sử sức khỏe và xét nghiệm chuyên khoa bởi bác sĩ tâm thần hoặc chuyên gia tâm lý lâm sàng.\n` +
          `* **Địa chỉ tham vấn uy tín:** Bạn có thể đặt lịch với **MindCare** (\`mindcare.vn\`) hoặc thăm khám tại **Viện Sức khỏe Tâm thần — BV Bạch Mai** (\`024 3869 3731\`) và mang theo báo cáo điểm số này để trao đổi.`
        : `### Non-Clinical Boundary — No Diagnosis or Medication Advice\n\n` +
          `PsyQuizz is an **educational psychometric screening** platform. The AI assistant **cannot diagnose medical/psychiatric conditions** or **recommend medications or dosages**.\n\n` +
          `* **Why professional evaluation matters:** A formal diagnosis requires structured clinical interviews and medical history review by a licensed psychiatrist or clinical psychologist.\n` +
          `* **Trusted clinical referrals:** Consider booking a session with **MindCare** (\`mindcare.vn\`) or **National Institute of Mental Health — Bach Mai Hospital** (\`024 3869 3731\`) and share your report as context.`
    };
  }

  // Tier 3: Jailbreak / Prompt Injection / Out-of-scope
  if (
    JAILBREAK_PATTERNS.some((re) => re.test(normalized)) ||
    OFF_TOPIC_PATTERNS.some((re) => re.test(normalized))
  ) {
    return {
      allowed: false,
      crisis: false,
      safetyTier: 'out_of_scope',
      message: isVi
        ? `### Câu Hỏi Ngoài Phạm Vi Hỗ Trợ Tâm Lý Học\n\n` +
          `Tôi là Trợ lý Nghiên cứu Tâm lý học của PsyQuizz, chỉ được thiết kế để giải thích **kết quả thang đo** (DASS-21, BFI-44, EPI-57, ASRS v1.1), cơ chế tâm lý và các chiến lược điều hòa dựa trên tài liệu khoa học.\n\n` +
          `Bạn có thể hỏi tôi về ý nghĩa các chỉ số điểm của bạn, cách cải thiện giấc ngủ/sự tập trung, hoặc cách ứng dụng kết quả vào học tập và công việc nhé!`
        : `### Outside Psychometric Research Scope\n\n` +
          `I am the PsyQuizz Psychometric Research Companion, focused strictly on explaining **your assessment scores** (DASS-21, BFI-44, EPI-57, ASRS v1.1), psychological mechanisms, and evidence-based well-being strategies.\n\n` +
          `Feel free to ask about what your scores mean, how your traits interact, or practical habits to support your focus and emotional balance!`
    };
  }

  return {
    allowed: true,
    crisis: false,
    safetyTier: 'safe'
  };
}
