import { NextRequest, NextResponse } from 'next/server';
import { KNOWLEDGE_BASE, queryAssessmentKnowledge } from '@/data/assessments/knowledgeBase';
import {
  getAiUsage,
  getEntitlement,
  incrementAiUsage,
  isEntitlementActive,
  recordTelemetryEvent
} from '@/lib/cloudStore';

const MAX_FREE_AI_TURNS = 3;

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { assessmentId, question, userResultsSummary, history, locale, anonymousKey } = body;

    if (!assessmentId || !question) {
      return NextResponse.json(
        { error: 'assessmentId and question are required' },
        { status: 400 }
      );
    }

    // Determine key for server-side quota & Plus entitlement verification
    const rawKey = typeof anonymousKey === 'string' ? anonymousKey.trim().toUpperCase() : '';
    const clientIp = (req.headers.get('x-forwarded-for') || 'unknown').split(',')[0].trim();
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

    const kb = KNOWLEDGE_BASE[assessmentId];
    const apiKey = process.env.GEMINI_API_KEY;
    const modelName = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
    const hasViChars =
      /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(
        String(question || '')
      );
    const effectiveLocale = hasViChars ? 'vi' : locale === 'vi' ? 'vi' : 'en';
    const isVi = effectiveLocale === 'vi';

    // If Gemini API key is available, call Gemini with strict grounding prompt
    if (apiKey && apiKey !== 'your-gemini-api-key') {
      try {
        const langDirective = isVi
          ? '3. LANGUAGE: The user is asking in Vietnamese. Respond 100% in natural, empathetic, and academically rigorous VIETNAMESE (Tiếng Việt). Do NOT apologize or mention language rules.'
          : '3. LANGUAGE: The user is asking in English. Respond 100% in clear, accessible, and compassionate English. Do NOT apologize or mention language rules.';

        const systemPrompt = `You are the PsyQuizz In-App Academic Research Assistant.
Your task is to provide compassionate, scientifically rigorous, and strictly grounded psychological answers based on the curated literature of:
Assessment: ${kb?.title || assessmentId}
Foundational Source: ${kb?.canonicalSource || 'Standard Psychometric Framework'}
Academic Citation: ${kb?.academicCitation || 'Curated Psychometric Research'}
Theoretical Foundation: ${kb?.foundationalTheory || 'Established Psychometric Science'}
Neurobiology / Mechanisms: ${kb?.neurobiologyNote || 'Cognitive and psychological science'}

STRICT RULES:
1. DO NOT HALLUCINATE OR INVENT FACTS. Strictly ground your response in the theoretical and empirical literature of this assessment.
2. The user recently took this assessment and their profile summary is: "${userResultsSummary || 'Completed test'}".
${langDirective}
4. NEVER say "I apologize, but as the PsyQuizz Research Assistant, I am required to provide all academic insights in 100% English" or mention any language restrictions.
5. Emphasize that psychometric scores describe current patterns, tendencies, and adaptations—not categorical medical diseases or unalterable flaws.
6. Provide actionable, evidence-based coping or development strategies.
7. FORMATTING: Use clean markdown. Use double newlines before and after headings. Put each bullet point on its own separate line starting with "* **Title:** description". NEVER clump multiple bullet points together on the same line.
8. Always end with a citation on its own line: "[Source: ${kb?.academicCitation || 'Psychological Literature'}]".
9. Keep answers structured, insightful, and under 250 words.`;

        const callGemini = async (targetModel: string) => {
          const cleanedHistory: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];
          if (Array.isArray(history)) {
            for (const h of history.slice(-8)) {
              const txt = String(h?.content || '').trim();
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
            cleanedHistory[cleanedHistory.length - 1].parts[0].text.trim() === String(question).trim()
          ) {
            cleanedHistory.pop();
          }
          cleanedHistory.push({ role: 'user', parts: [{ text: String(question) }] });

          return fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${targetModel}:generateContent?key=${apiKey}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                systemInstruction: { parts: [{ text: systemPrompt }] },
                contents: cleanedHistory,
                generationConfig: {
                  temperature: 0.35,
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
          const textPart = parts.find((p: any) => p.text && typeof p.text === 'string' && p.text.trim().length > 0);
          const generatedText = textPart?.text;

          if (generatedText) {
            return NextResponse.json({
              answer: generatedText,
              source: kb?.canonicalSource || 'PsyQuizz Research Library',
              citation: kb?.academicCitation || 'Curated Peer-Reviewed Literature',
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

    // Grounded Local Knowledge Synthesizer (Zero-latency, 100% grounded, no hallucinations)
    const result = queryAssessmentKnowledge(assessmentId, question, userResultsSummary, effectiveLocale);

    return NextResponse.json({
      answer: result.answer,
      source: result.source,
      citation: result.citation,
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
