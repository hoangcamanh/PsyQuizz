export interface GeminiPart {
  text?: string;
}

export interface GeminiContent {
  role: 'user' | 'model';
  parts: Array<{ text: string }>;
}

interface CallGeminiOptions {
  apiKey: string;
  systemPrompt: string;
  contents: GeminiContent[];
  temperature?: number;
  maxOutputTokens?: number;
  logPrefix?: string;
}

const DEFAULT_GEMINI_MODEL = 'gemini-flash-lite-latest';
const FALLBACK_GEMINI_MODELS = [
  'gemini-flash-lite-latest',
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash-lite',
  'gemini-3-flash-preview'
];

export interface GeminiCallResult {
  text: string | null;
  model: string | null;
  errorStatus?: number;
  errorReason?: string;
}

/**
 * Calls Gemini generateContent with automatic fallback across supported models
 * and returns structured metadata including error status on failure.
 */
export async function generateGeminiResult({
  apiKey,
  systemPrompt,
  contents,
  temperature = 0.45,
  maxOutputTokens = 1024,
  logPrefix = '[Gemini]'
}: CallGeminiOptions): Promise<GeminiCallResult> {
  const configuredModel = (process.env.GEMINI_MODEL || '').trim();
  const candidates = Array.from(
    new Set(
      [configuredModel || DEFAULT_GEMINI_MODEL, ...FALLBACK_GEMINI_MODELS].filter(Boolean)
    )
  );

  let lastStatus: number | undefined;
  let lastReason = 'No Gemini response returned';

  for (const targetModel of candidates) {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${targetModel}:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(12000),
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents,
            generationConfig: {
              temperature,
              maxOutputTokens
            }
          })
        }
      );

      if (!response.ok) {
        lastStatus = response.status;
        const errBody = await response.text().catch(() => '');
        lastReason = errBody.slice(0, 200) || `HTTP ${response.status}`;
        console.warn(`${logPrefix} Model ${targetModel} failed (${response.status}):`, errBody.slice(0, 300));
        continue;
      }

      const data = await response.json();
      const parts: GeminiPart[] = data?.candidates?.[0]?.content?.parts || [];
      const textPart = parts.find(
        (p) => typeof p.text === 'string' && p.text.trim().length > 0
      );
      if (textPart?.text) {
        return { text: textPart.text, model: targetModel };
      }
      lastReason = 'Empty candidate response from Gemini';
    } catch (err: any) {
      lastReason = err?.name === 'TimeoutError' ? 'Gemini request timed out' : err?.message || 'Network error';
      console.warn(`${logPrefix} Model ${targetModel} threw error:`, err);
    }
  }

  return { text: null, model: null, errorStatus: lastStatus, errorReason: lastReason };
}

export async function generateGeminiText(options: CallGeminiOptions): Promise<string | null> {
  const res = await generateGeminiResult(options);
  return res.text;
}
