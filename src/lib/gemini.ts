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

const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const FALLBACK_GEMINI_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-3-flash-preview',
  'gemini-flash-lite-latest'
];

/**
 * Calls Gemini generateContent with automatic fallback across supported models
 * if the configured GEMINI_MODEL is retired, unavailable, or returns an error.
 */
export async function generateGeminiText({
  apiKey,
  systemPrompt,
  contents,
  temperature = 0.2,
  maxOutputTokens = 2048,
  logPrefix = '[Gemini]'
}: CallGeminiOptions): Promise<string | null> {
  const configuredModel = (process.env.GEMINI_MODEL || '').trim();
  const candidates = Array.from(
    new Set(
      [configuredModel || DEFAULT_GEMINI_MODEL, ...FALLBACK_GEMINI_MODELS].filter(Boolean)
    )
  );

  for (const targetModel of candidates) {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${targetModel}:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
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
        const errBody = await response.text().catch(() => '');
        console.warn(`${logPrefix} Model ${targetModel} failed (${response.status}):`, errBody.slice(0, 300));
        continue;
      }

      const data = await response.json();
      const parts: GeminiPart[] = data?.candidates?.[0]?.content?.parts || [];
      const textPart = parts.find(
        (p) => typeof p.text === 'string' && p.text.trim().length > 0
      );
      if (textPart?.text) {
        return textPart.text;
      }
    } catch (err) {
      console.warn(`${logPrefix} Model ${targetModel} threw error:`, err);
    }
  }

  return null;
}
