import type { VercelRequest, VercelResponse } from '@vercel/node';

// Uses the public key: it can add rows to `leads` (supabase/migrations/*_leads.sql) and nothing else.
const BUSINESS_TYPES = ['supermercado', 'especializada', 'obrador', 'distribuidor'];
const STORE_COUNTS = ['1', '2-3', '4-10', '10+'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Método no permitido.' });
    return;
  }

  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const field = (key: string, max: number) => {
    const v = body[key];
    return typeof v === 'string' ? v.trim().slice(0, max) : '';
  };
  const name = field('name', 120);
  const email = field('email', 200);
  const businessType = field('businessType', 40);
  const storeCount = field('storeCount', 10);

  if (!name || !EMAIL_RE.test(email) || !BUSINESS_TYPES.includes(businessType) || !STORE_COUNTS.includes(storeCount)) {
    res.status(400).json({ error: 'Revisa el nombre, el email, el tipo de negocio y el número de centros.' });
    return;
  }

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;
  const failed = () => res.status(500).json({ error: 'No se ha podido enviar. Inténtalo de nuevo en unos minutos.' });
  if (!url || !key) {
    console.error('SUPABASE_URL or SUPABASE_ANON_KEY is not set');
    failed();
    return;
  }

  try {
    const saved = await fetch(`${url.replace(/\/$/, '')}/rest/v1/leads`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', apikey: key, authorization: `Bearer ${key}`, prefer: 'return=minimal' },
      body: JSON.stringify({
        name,
        email,
        phone: field('phone', 40) || null,
        business_type: businessType,
        store_count: storeCount,
      }),
    });
    if (!saved.ok) throw new Error(`Supabase HTTP ${saved.status}`);
    res.status(200).json({ ok: true });
  } catch (e) {
    console.error('could not save lead', e);
    failed();
  }
}
