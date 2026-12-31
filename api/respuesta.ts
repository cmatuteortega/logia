import type { VercelRequest, VercelResponse } from '@vercel/node';

// Takes the supplier's page (landing/responder.html) to the `respuesta` function in Supabase, with the
// public key. It decides nothing and keeps nothing: the function checks the link.
export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('cache-control', 'no-store');
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'método' });
    return;
  }
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;
  if (!url || !key) {
    console.error('SUPABASE_URL or SUPABASE_ANON_KEY is not set');
    res.status(500).json({ error: 'servidor' });
    return;
  }
  const { codigo, respuesta } = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  try {
    const r = await fetch(`${url.replace(/\/$/, '')}/functions/v1/respuesta`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', apikey: key, authorization: `Bearer ${key}` },
      body: JSON.stringify({ codigo, respuesta }),
      signal: AbortSignal.timeout(25_000),
    });
    res.status(r.status).json(await r.json());
  } catch (e) {
    console.error('could not reach Supabase', e);
    res.status(502).json({ error: 'servidor' });
  }
}
