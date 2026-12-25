// `gemini-flash-latest` hung past the 60s function limit; the lite model answers in ~1s.
const MODEL = 'gemini-flash-lite-latest';
const TIMEOUT_MS = 20_000;

// Empty on the web (same origin). The Android build has no server of its own, so it
// points at the deployed function. This is a public URL — never put the key here.
const API_BASE = import.meta.env.VITE_API_BASE ?? '';

export type Part = { text: string } | { inlineData: { mimeType: string; data: string } };

type Schema = Record<string, unknown>;

export class GeminiUnavailable extends Error {}

/** Rejects after TIMEOUT_MS. A race, not only an abort signal: the native HTTP bridge
 *  used in the Android build does not honour signals. */
function withTimeout<T>(work: Promise<T>): Promise<T> {
  let timer: number | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = window.setTimeout(() => reject(new GeminiUnavailable('Gemini timed out')), TIMEOUT_MS);
  });
  return Promise.race([work, limit]).finally(() => window.clearTimeout(timer));
}

async function request(parts: Part[], schema?: Schema, system?: string): Promise<string> {
  const res = await fetch(`${API_BASE}/api/gemini`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model: MODEL,
      contents: [{ parts }],
      ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
      generationConfig: {
        temperature: 0,
        ...(schema ? { responseMimeType: 'application/json', responseSchema: schema } : {}),
      },
    }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok || body?.error) {
    throw new GeminiUnavailable(body?.error?.message ?? `Gemini HTTP ${res.status}`);
  }
  const candidate = body?.candidates?.[0];
  if (candidate?.finishReason && candidate.finishReason !== 'STOP') {
    throw new GeminiUnavailable(`Gemini stopped early: ${candidate.finishReason}`);
  }
  // One answer can arrive split across several parts; reading only the first cuts it off.
  const chunks: Array<{ text?: string; thought?: boolean }> = candidate?.content?.parts ?? [];
  const text = chunks
    .filter((p) => !p.thought)
    .map((p) => p.text ?? '')
    .join('');
  if (!text) throw new GeminiUnavailable('empty Gemini response');
  return text;
}

const generate = (parts: Part[], schema?: Schema, system?: string) => withTimeout(request(parts, schema, system));

export async function generateJson<T>(parts: Part[], schema: Schema, system?: string): Promise<T> {
  const raw = await generate(parts, schema, system);
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new GeminiUnavailable('Gemini returned malformed JSON');
  }
}

export function generateText(parts: Part[], system?: string): Promise<string> {
  return generate(parts, undefined, system);
}

export const imagePart = (dataUrl: string): Part => {
  const [head, data] = dataUrl.split(',');
  const mimeType = /:(.*?);/.exec(head)?.[1] ?? 'image/jpeg';
  return { inlineData: { mimeType, data } };
};
