import { NextRequest, NextResponse } from 'next/server';
import {
  KNOWLEDGE_BASE,
  retrieveKnowledgeChunks
} from '@/data/assessments/knowledgeBase';
import {
  claimAiRequestId,
  commitAiUsageSubscriber,
  getEntitlement,
  isEntitlementActive,
  recordTelemetryEvent,
  reserveAiUsage,
  rollbackAiUsage
} from '@/lib/cloudStore';
import { evaluateAiSafety, sanitizeUserInput } from '@/lib/aiSafetyFilter';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { generateGeminiResult, GeminiContent } from '@/lib/gemini';
import {
  filterUsedCitations,
  getAssessmentMetadata,
  tryAnswerFromMetadata
} from '@/lib/retrieval';

const MAX_FREE_AI_TURNS = 3;

export async function POST(req: NextRequest) {
  let reservedQuotaKey: string | null = null;
  let shouldRollbackQuota = false;

  try {
    const clientIp = getClientIp(req);
    let body: any;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json(
        { error: 'INVALID_BODY', message: 'Invalid JSON request body' },
        { status: 400 }
      );
    }

    const { assessmentId, question, userResultsSummary, history, locale, anonymousKey, requestId } =
      body || {};

    const meta = typeof assessmentId === 'string' ? getAssessmentMetadata(assessmentId) : null;
    if (!meta) {
      return NextResponse.json(
        {
          error: 'INVALID_ASSESSMENT_ID',
          message: 'Unsupported or missing assessmentId'
        },
        { status: 400 }
      );
    }

    const cleanQuestion = sanitizeUserInput(question, 1500);
    if (!cleanQuestion) {
      return NextResponse.json(
        { error: 'MISSING_QUESTION', message: 'question is required' },
        { status: 400 }
      );
    }

    const hasViChars =
      /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(
        cleanQuestion
      );
    const effectiveLocale: 'vi' | 'en' = hasViChars ? 'vi' : locale === 'vi' ? 'vi' : 'en';
    const isVi = effectiveLocale === 'vi';

    // 1. 3-Tier Clinical Safety Filter STRICTLY BEFORE quota deduction or Gemini call
    const safety = evaluateAiSafety(cleanQuestion, effectiveLocale);
    if (!safety.allowed) {
      return NextResponse.json({
        answer: safety.message,
        crisis: safety.crisis,
        safetyTier: safety.safetyTier,
        hotlines: safety.hotlines || [],
        clinics: safety.clinics || [],
        source: 'PsyQuizz Safety Protocol',
        citation: meta.verifiedReferences[0] || 'Non-Clinical Screening Protocol',
        citations: [],
        isAiGenerated: false
      });
    }

    // 2. Direct Verified Assessment Metadata Answer (Zero latency, zero LLM cost, zero quota deduction)
    const metadataAnswer = tryAnswerFromMetadata(meta.assessmentId, cleanQuestion, effectiveLocale);
    if (metadataAnswer) {
      return NextResponse.json({
        answer: metadataAnswer.answer,
        source: metadataAnswer.source,
        citation: metadataAnswer.citation,
        citations: [],
        safetyTier: 'safe',
        crisis: false,
        isAiGenerated: false
      });
    }

    // 3. Check API key availability BEFORE touching quota
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey || apiKey === 'your-gemini-api-key') {
      return NextResponse.json(
        {
          error: 'AI_NOT_CONFIGURED',
          message: isVi
            ? 'Trợ lý AI hiện chưa sẵn sàng (chưa cấu hình GEMINI_API_KEY). Vui lòng thử lại sau.'
            : 'The AI assistant is temporarily unavailable (GEMINI_API_KEY not configured).',
          retryable: false,
          isAiGenerated: false,
          citations: []
        },
        { status: 503 }
      );
    }

    // 4. Deduplicate rapid duplicate clicks and verify Rate Limit + Plus Entitlement
    const rawKey = typeof anonymousKey === 'string' ? anonymousKey.trim().toUpperCase() : '';
    const effectiveKey =
      rawKey && rawKey !== 'PQ-LOADING' ? rawKey : `ANON-IP-${clientIp}`;

    const [isUniqueRequest, rl, entitlement] = await Promise.all([
      claimAiRequestId(requestId),
      checkRateLimit({
        key: `notebook:${clientIp}`,
        limit: 20,
        windowSeconds: 60
      }),
      rawKey && rawKey !== 'PQ-LOADING' ? getEntitlement(effectiveKey) : Promise.resolve(null)
    ]);

    if (!isUniqueRequest) {
      return NextResponse.json(
        {
          error: 'DUPLICATE_REQUEST',
          message: isVi
            ? 'Yêu cầu đang được xử lý, vui lòng đợi trong giây lát.'
            : 'Request already in progress.',
          retryable: false
        },
        { status: 409 }
      );
    }

    if (!rl.allowed) {
      return NextResponse.json(
        {
          error: 'RATE_LIMITED',
          message: isVi
            ? 'Bạn đang gửi quá nhiều câu hỏi. Vui lòng đợi vài giây rồi thử lại.'
            : 'Too many requests. Please wait a few seconds and try again.',
          retryable: true
        },
        { status: 429 }
      );
    }

    const isPlus = isEntitlementActive(entitlement);

    // 5. Atomically reserve quota BEFORE calling Gemini; roll back if Gemini fails
    const reservation = await reserveAiUsage(effectiveKey, MAX_FREE_AI_TURNS, isPlus);
    if (!reservation.allowed) {
      return NextResponse.json(
        {
          error: 'QUOTA_EXCEEDED',
          message: isVi
            ? 'Bạn đã sử dụng hết 3 lượt hỏi AI miễn phí. Nâng cấp PsyQuizz Plus để tiếp tục hỏi không giới hạn.'
            : 'You have used all 3 free AI queries. Upgrade to PsyQuizz Plus for unlimited questions.',
          remaining: 0,
          isPlus: false
        },
        { status: 402 }
      );
    }

    reservedQuotaKey = effectiveKey;
    shouldRollbackQuota = !isPlus;

    // 6. Retrieve relevant chunks strictly for this assessmentId (may return [] if none needed/matched)
    const kb = KNOWLEDGE_BASE[meta.assessmentId];
    const cleanSummary = sanitizeUserInput(userResultsSummary, 500);
    const hasResultsSummary =
      Boolean(cleanSummary) &&
      cleanSummary !== meta.code &&
      cleanSummary !== meta.officialNameEn &&
      cleanSummary !== meta.officialNameVi;

    const retrievedChunks = retrieveKnowledgeChunks(
      meta.assessmentId,
      cleanQuestion,
      hasResultsSummary ? cleanSummary : '',
      4
    );

    const retrievedContextBlock =
      retrievedChunks.length > 0
        ? retrievedChunks
            .map((c) => `[${c.id}] ${c.title} (${c.source}):\n${c.excerpt}`)
            .join('\n\n')
        : 'None retrieved for this query (no extra scientific chunks needed).';

    const dimsList = meta.dimensions
      .map((d) => `${isVi ? d.nameVi : d.nameEn} (${d.scoreRange})`)
      .join(', ');

    const langDirective = isVi
      ? 'LANGUAGE: Respond naturally, warmly, and clearly in VIETNAMESE (Tiếng Việt).'
      : 'LANGUAGE: Respond naturally, warmly, and clearly in English.';

    const resultsLine = hasResultsSummary
      ? `User's Completed Results Summary: "${cleanSummary}"`
      : 'User has NOT provided completed test scores yet. If they ask about their personal results, politely remind them that no completed score summary was provided and explain generally what the scale measures.';

    const systemPrompt = `You are PsyQuizz AI — a warm, attentive, and scientifically accurate psychological assistant helping users understand their psychometric results and general questions.

ACTIVE ASSESSMENT METADATA (VERIFIED FACTS):
- Assessment: ${isVi ? meta.officialNameVi : meta.officialNameEn} (${meta.code})
- Total Items: ${meta.numberOfItems} questions
- Type: ${isVi ? meta.assessmentTypeVi : meta.assessmentTypeEn}
- Dimensions Measured: ${dimsList}
- Scoring Method: ${isVi ? meta.scoringMethodVi : meta.scoringMethodEn}
- Limitations: ${isVi ? meta.interpretationLimitationsVi : meta.interpretationLimitationsEn}
${resultsLine}

RETRIEVED KNOWLEDGE EXCERPTS (USE ONLY IF RELEVANT):
${retrievedContextBlock}

CONVERSATION & GROUNDING RULES:
1. MATCH THE USER'S EXACT QUESTION: Answer directly, naturally, and conversationally. Understand pronouns and follow-ups from conversation history (e.g., if they just asked about ${meta.code} and next ask "Thế nó đo những gì?", "nó" refers to ${meta.code}; if they ask "Tôi hỏi bao nhiêu câu hỏi mà?", count the user's prior questions in the conversation history accurately).
2. ASSESSMENT-SPECIFIC ACCURACY: Treat BFI-44 strictly as personality trait tendencies (never clinical symptoms or stress severity); treat EPI-57 as biological temperament; treat DASS-21 as past-7-day emotional state screening; treat ASRS v1.1 as adult attention/executive screening.
3. SMART CITATION USAGE: Only cite [S1], [S2], etc. inline when you actually use a scientific claim from the retrieved excerpts above. Do NOT force citations on greetings, time questions, general chat, or simple metadata answers.
4. COMPASSIONATE NON-CLINICAL BOUNDARY: If asked "liệu tôi có bị bệnh gì không?" or similar, interpret their score tendencies warmly and remind them concisely that screening scales do not diagnose medical conditions or prescribe medication.
5. ${langDirective}
6. CONCISE FORMAT: Keep answers clear and natural (~80–220 words). Use clean markdown bullets (* **Point:** detail) only when listing multiple items.`;

    // 7. Build clean alternating conversation history
    const cleanedHistory: GeminiContent[] = [];
    if (Array.isArray(history)) {
      for (const h of history.slice(-10)) {
        const txt = sanitizeUserInput(h?.content ?? h?.text, 1000);
        if (!txt) continue;
        const rawRole = h?.role ?? h?.sender;
        const role: 'user' | 'model' =
          rawRole === 'assistant' || rawRole === 'model' ? 'model' : 'user';
        // Skip synthetic welcome banner if it is the first message
        if (cleanedHistory.length === 0 && role === 'model') continue;
        if (cleanedHistory.length > 0 && cleanedHistory[cleanedHistory.length - 1].role === role) {
          cleanedHistory[cleanedHistory.length - 1].parts[0].text += `\n${txt}`;
        } else {
          cleanedHistory.push({ role, parts: [{ text: txt }] });
        }
      }
    }
    if (
      cleanedHistory.length > 0 &&
      cleanedHistory[cleanedHistory.length - 1].role === 'user' &&
      cleanedHistory[cleanedHistory.length - 1].parts[0].text.trim() === cleanQuestion
    ) {
      cleanedHistory.pop();
    }
    cleanedHistory.push({ role: 'user', parts: [{ text: cleanQuestion }] });

    // 8. Call Gemini (NO static interpretation template fallback on error!)
    const geminiResult = await generateGeminiResult({
      apiKey,
      systemPrompt,
      contents: cleanedHistory,
      temperature: 0.45,
      maxOutputTokens: 1024,
      logPrefix: '[Notebook]'
    });

    if (!geminiResult.text) {
      if (shouldRollbackQuota && reservedQuotaKey) {
        await rollbackAiUsage(reservedQuotaKey).catch(() => {});
        shouldRollbackQuota = false;
      }
      return NextResponse.json(
        {
          error: 'AI_UNAVAILABLE',
          message: isVi
            ? 'Không thể kết nối với Gemini AI lúc này. Lượt hỏi của bạn chưa bị trừ — vui lòng bấm Thử lại.'
            : 'Could not reach Gemini AI right now. Your query turn was not deducted — please retry.',
          retryable: true,
          isAiGenerated: false,
          citations: [],
          remaining: isPlus ? null : Math.min(MAX_FREE_AI_TURNS, (reservation.remaining ?? 0) + 1)
        },
        { status: 503 }
      );
    }

    // Success: commit subscriber stats + telemetry in background, validate citations actually used
    shouldRollbackQuota = false;
    Promise.all([
      commitAiUsageSubscriber(effectiveKey),
      recordTelemetryEvent('ai_question')
    ]).catch(() => {});

    const displayedCitations = filterUsedCitations(geminiResult.text, retrievedChunks);

    return NextResponse.json({
      answer: geminiResult.text,
      source: 'PsyQuizz AI',
      citation: kb?.academicCitation || meta.verifiedReferences[0] || '',
      citations: displayedCitations,
      retrievedCount: retrievedChunks.length,
      model: geminiResult.model,
      safetyTier: 'safe',
      crisis: false,
      isAiGenerated: true,
      remaining: reservation.remaining,
      isPlus
    });
  } catch (error) {
    if (shouldRollbackQuota && reservedQuotaKey) {
      await rollbackAiUsage(reservedQuotaKey).catch(() => {});
    }
    console.error('Error in /api/notebook:', error);
    return NextResponse.json(
      {
        error: 'INTERNAL_ERROR',
        message: 'Đã xảy ra lỗi hệ thống khi xử lý yêu cầu AI. Vui lòng thử lại.',
        retryable: true,
        isAiGenerated: false,
        citations: []
      },
      { status: 500 }
    );
  }
}
