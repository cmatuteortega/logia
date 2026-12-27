import { createClient } from 'npm:@supabase/supabase-js@2.121.0';

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
};

export const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json' } });

export const servir = (fn: (req: Request) => Promise<Response>) =>
  Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    if (req.method !== 'POST') return json(405, { error: 'método no permitido' });
    try {
      return await fn(req);
    } catch (e) {
      console.error(e);
      return json(500, { error: 'error interno' });
    }
  });

/** Client that acts as the caller, so the database applies that person's permissions. */
export const clienteDe = (req: Request) =>
  createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { authorization: req.headers.get('authorization') ?? '' } },
    auth: { persistSession: false },
  });

/** Who is asking. Only once the database has answered something to them (`mi_cadena`,
 *  `soy_oficina`): that is what checks the signature of the token. */
export const usuarioDe = (req: Request): string => {
  const cuerpo = (req.headers.get('authorization') ?? '').split('.')[1] ?? '';
  return JSON.parse(atob(cuerpo.replace(/-/g, '+').replace(/_/g, '/'))).sub;
};

export const clienteAgente = () =>
  createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });

const GEMINI = Deno.env.get('GEMINI_URL') ?? 'https://generativelanguage.googleapis.com/v1beta';
const MODELO = Deno.env.get('GEMINI_MODEL') ?? 'gemini-flash-lite-latest';

export type Parte = { text: string } | { inlineData: { mimeType: string; data: string } };

type ParteModelo = { text?: string; thought?: boolean; functionCall?: Llamada };
export type Llamada = { id?: string; name: string; args?: Record<string, unknown> };
export type Mensaje = { role: 'user' | 'model'; parts: unknown[] };

/** Throws on any doubt: a cut-off answer is not an answer. */
async function generar(cuerpo: Record<string, unknown>, señal: AbortSignal, modelo = MODELO): Promise<ParteModelo[]> {
  const key = Deno.env.get('GEMINI_API_KEY');
  if (!key) throw new Error('GEMINI_API_KEY is not set');
  const res = await fetch(`${GEMINI}/models/${modelo}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    signal: señal,
    body: JSON.stringify(cuerpo),
  });
  if (!res.ok) throw new Error(`Gemini HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const c = (await res.json()).candidates?.[0];
  if (c?.finishReason !== 'STOP') throw new Error(`Gemini stopped: ${c?.finishReason}`);
  return c.content?.parts ?? [];
}

/** Asks Gemini for JSON. */
export async function gemini<T>(sistema: string, partes: Parte[], schema: unknown): Promise<T> {
  const r = await generar(
    {
      systemInstruction: { parts: [{ text: sistema }] },
      contents: [{ parts: partes }],
      generationConfig: { temperature: 0, responseMimeType: 'application/json', responseSchema: schema },
    },
    AbortSignal.timeout(30_000),
  );
  return JSON.parse(r.filter((p) => !p.thought).map((p) => p.text ?? '').join('')) as T;
}

/** One step of a conversation with tools. The model always answers with calls, and its message
 *  goes back untouched on the next step: it may carry signatures Gemini asks for. */
export async function geminiFunciones(
  sistema: string,
  mensajes: Mensaje[],
  funciones: { name: string }[],
  solo: string[] | undefined,
  señal: AbortSignal,
): Promise<{ mensaje: Mensaje; llamadas: Llamada[] }> {
  const parts = await generar(
    {
      systemInstruction: { parts: [{ text: sistema }] },
      contents: mensajes,
      tools: [{ functionDeclarations: funciones }],
      toolConfig: { functionCallingConfig: { mode: 'ANY', ...(solo && { allowedFunctionNames: solo }) } },
      generationConfig: { temperature: 0 },
    },
    señal,
    Deno.env.get('GEMINI_MODEL_ALBA') || MODELO,
  );
  const llamadas = parts.flatMap((p) => (p.functionCall ? [p.functionCall] : []));
  if (!llamadas.length) throw new Error('Gemini called no function');
  return { mensaje: { role: 'model', parts }, llamadas };
}
