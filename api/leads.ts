import type { VercelRequest, VercelResponse } from '@vercel/node';

// Uses the public key: it can add rows to `leads` (supabase/migrations/*_leads.sql) and nothing else.
const BUSINESS_TYPES = ['supermercado', 'especializada', 'obrador', 'distribuidor'];
const STORE_COUNTS = ['1', '2-3', '4-10', '10+'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Tells whoever looks after the demos. The request is already saved, so a failure is only logged.
async function avisar(lead: { name: string; email: string; phone: string; businessType: string; storeCount: string }) {
  const key = process.env.RESEND_API_KEY;
  const to = process.env.LEADS_EMAIL;
  if (!key || !to) {
    console.warn('RESEND_API_KEY or LEADS_EMAIL is not set: nobody is told about this lead');
    return;
  }
  try {
    const sent = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      // resend.dev only delivers to the address of the Resend account itself.
      body: JSON.stringify({
        from: 'ailelog <onboarding@resend.dev>',
        to,
        reply_to: lead.email,
        subject: `Demo: ${lead.name.replace(/\s+/g, ' ')}`,
        text: [
          `Nombre: ${lead.name}`,
          `Email: ${lead.email}`,
          `Teléfono: ${lead.phone || 'no lo ha dejado'}`,
          `Negocio: ${lead.businessType}`,
          `Centros: ${lead.storeCount}`,
          '',
          'Responde a este correo para escribirle.',
        ].join('\n'),
      }),
      signal: AbortSignal.timeout(5000),
    });
    if (!sent.ok) throw new Error(`Resend HTTP ${sent.status}: ${(await sent.text()).slice(0, 300)}`);
  } catch (e) {
    console.error('lead saved, but the email failed', e);
  }
}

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
  const phone = field('phone', 40);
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
        phone: phone || null,
        business_type: businessType,
        store_count: storeCount,
      }),
    });
    if (!saved.ok) throw new Error(`Supabase HTTP ${saved.status}`);
  } catch (e) {
    console.error('could not save lead', e);
    failed();
    return;
  }
  await avisar({ name, email, phone, businessType, storeCount });
  res.status(200).json({ ok: true });
}
