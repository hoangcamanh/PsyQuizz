import { NextRequest, NextResponse } from 'next/server';
import {
  KNOWLEDGE_BASE,
  queryAssessmentKnowledge,
  retrieveKnowledgeChunks
} from '@/data/assessments/knowledgeBase';
import {
  getAiUsage,
  getEntitlement,
  incrementAiUsage,
  isEntitlementActive,
  recordTelemetryEvent
} from '@/lib/cloudStore';
import { evaluateAiSafety, sanitizeUserInput } from '@/lib/aiSafetyFilter';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';

const MAX_FREE_AI_TURNS = 3;

export async function POST(req: NextRequest) {
  try {
    const clientIp = getClientIp(req);
    const rl = await checkRateLimit({
      key: `notebook:${clientIp}`,
      limit: 20,
      windowSeconds: 60
    });
    if (!rl.allowed) {
      return NextResponse.json(
        {
          error: 'RATE_LIMITED',
          message: 'Bạn đang gửi quá nhiều câu hỏi. Vui lòng đợi vài giây rồi thử lại.'
        },
        { status: 429 }
      );
    }

    const body = await req.json();
    const { assessmentId, question, userResultsSummary, history, locale, anonymousKey } = body;

    const cleanQuestion = sanitizeUserInput(question, 1500);
    if (!assessmentId || !cleanQuestion) {
      return NextResponse.json(
        { error: 'assessmentId and question are required' },
        { status: 400 }
      );
    }

    const kb = KNOWLEDGE_BASE[assessmentId];
    const hasViChars =
      /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(
        cleanQuestion
      );
    const effectiveLocale: 'vi' | 'en' = hasViChars ? 'vi' : locale === 'vi' ? 'vi' : 'en';
    const isVi = effectiveLocale === 'vi';

    // 3-Tier Clinical Safety Filter STRICTLY BEFORE quota deduction or Gemini call
    const safety = evaluateAiSafety(cleanQuestion, effectiveLocale);
    if (!safety.allowed) {
      return NextResponse.json({
        answer: safety.message,
        crisis: safety.crisis,
        safetyTier: safety.safetyTier,
        hotlines: safety.hotlines || [],
        clinics: safety.clinics || [],
        source: 'PsyQuizz Clinical Safety Protocol',
        citation: kb?.academicCitation || 'Non-Clinical Screening Protocol',
        citations: [],
        isAiGenerated: false
      });
    }

    // Determine key for server-side quota & Plus entitlement verification
    const rawKey = typeof anonymousKey === 'string' ? anonymousKey.trim().toUpperCase() : '';
    const effectiveKey =
      rawKey && rawKey !== 'PQ-LOADING' ? rawKey : `ANON-IP-${clientIp}`;

    const entitlement =
      rawKey && rawKey !== 'PQ-LOADING' ? await getEntitlement(effectiveKey) : null;
    const isPlus = isEntitlementActive(entitlement);

    if (!isPlus) {
      const currentUsage = await getAiUsage(effectiveKey);
      if (currentUsage >= MAX_FREE_AI_TURNS) {
        return NextResponse.json(
          {
            error: 'QUOTA_EXCEEDED',
            remaining: 0,
            isPlus: false
          },
          { status: 402 }
        );
      }
    }

    const updatedUsage = await incrementAiUsage(effectiveKey);
    await recordTelemetryEvent('ai_question');
    const remaining = isPlus ? null : Math.max(0, MAX_FREE_AI_TURNS - updatedUsage);

    // Retrieve top grounded knowledge chunks from knowledgeBase.ts
    const citations = retrieveKnowledgeChunks(
      assessmentId,
      cleanQuestion,
      typeof userResultsSummary === 'string' ? userResultsSummary : '',
      4
    );
    const retrievedContextBlock = citations
      .map((c) => `[${c.id}] ${c.title} (Source: ${c.source}):\n${c.excerpt}`)
      .join('\n\n');

    const apiKey = process.env.GEMINI_API_KEY;
    const modelName = process.env.GEMINI_MODEL || 'gemini-2.5-flash';

    // If Gemini API key is available, call Gemini with strict RAG grounding prompt
    if (apiKey && apiKey !== 'your-gemini-api-key') {
      try {
        const langDirective = isVi
          ? '3. LANGUAGE: The user is asking in Vietnamese. Respond 100% in natural, empathetic, and academically rigorous VIETNAMESE (Tiếng Việt).'
          : '3. LANGUAGE: The user is asking in English. Respond 100% in clear, accessible, and compassionate English.';

        const systemPrompt = `You are the PsyQuizz In-App Academic Research Assistant.
Assessment: ${kb?.title || assessmentId}
Foundational Source: ${kb?.canonicalSource || 'Standard Psychometric Framework'}
Academic Citation: ${kb?.academicCitation || 'Curated Psychometric Research'}
User's Current Assessment Summary: "${sanitizeUserInput(userResultsSummary, 500) || 'Completed test'}"

RETRIEVED KNOWLEDGE BASE EXCERPTS (YOUR ONLY AUTHORIZED SOURCES):
${retrievedContextBlock}

STRICT RAG & CLINICAL BOUNDARY RULES:
1. GROUNDING ONLY: Answer strictly using the retrieved excerpts [S1]..[S${citations.length}] above. Do NOT invent statistics, external studies, or clinical diagnoses.
2. INLINE CITATIONS: Cite the matching source IDs inline using [S1], [S2], etc. at the end of claims supported by that excerpt.
${langDirective}
4. OUT OF EXCERPTS: If the user asks something not covered by [S1]..[S${citations.length}], explicitly state that the curated literature does not cover that specific detail and suggest consulting a qualified mental health professional.
5. NON-CLINICAL BOUNDARY: Emphasize that psychometric scores describe patterns/tendencies, never medical diseases, and never prescribe medication.
6. FORMATTING: Use clean markdown. Put each bullet point on its own line starting with "* **Title:** description". Keep answers concise and under 250 words.`;

        const callGemini = async (targetModel: string) => {
          const cleanedHistory: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];
          if (Array.isArray(history)) {
            for (const h of history.slice(-8)) {
              const txt = sanitizeUserInput(h?.content, 1000);
              if (!txt) continue;
              const role: 'user' | 'model' = h.role === 'assistant' || h.role === 'model' ? 'model' : 'user';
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

          return fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${targetModel}:generateContent?key=${apiKey}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                systemInstruction: { parts: [{ text: systemPrompt }] },
                contents: cleanedHistory,
                generationConfig: {
                  temperature: 0.2,
                  maxOutputTokens: 2048
                }
              })
            }
          );
        };

        let response = await callGemini(modelName);
        if (!response.ok && modelName !== 'gemini-2.5-flash') {
          console.warn('[Notebook] Primary model failed:', modelName, response.status);
          response = await callGemini('gemini-2.5-flash');
        }

        if (!response.ok) {
          console.warn('[Notebook] Gemini API error:', response.status, await response.text());
        } else {
          const data = await response.json();
          const parts = data.candidates?.[0]?.content?.parts || [];
          const textPart = parts.find((p: { text?: string }) => p.text && typeof p.text === 'string' && p.text.trim().length > 0);
          const generatedText = textPart?.text;

          if (generatedText) {
            return NextResponse.json({
              answer: generatedText,
              source: kb?.canonicalSource || 'PsyQuizz Research Library',
              citation: kb?.academicCitation || 'Curated Peer-Reviewed Literature',
              citations,
              safetyTier: 'safe',
              crisis: false,
              isAiGenerated: true,
              remaining,
              isPlus
            });
          }
        }
      } catch (err) {
        console.warn('Gemini API call failed, falling back to local knowledge base:', err);
      }
    }

    // Grounded Local Knowledge Synthesizer (Zero-latency, 100% grounded)
    const result = queryAssessmentKnowledge(assessmentId, cleanQuestion, userResultsSummary, effectiveLocale);

    return NextResponse.json({
      answer: result.answer,
      source: result.source,
      citation: result.citation,
      citations,
      safetyTier: 'safe',
      crisis: false,
      isAiGenerated: false,
      remaining,
      isPlus
    });
  } catch (error) {
    console.error('Error in /api/notebook:', error);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 }
    );
  }
}
