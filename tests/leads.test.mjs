import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import handler from '../api/leads.ts';

const body = { name: 'Ana\nRuiz', email: 'ana@tienda.test', phone: '', businessType: 'obrador', storeCount: '2-3' };
const clave = { RESEND_API_KEY: 're_falsa', LEADS_EMAIL: 'yo@logia.test' };
let llamadas;

// Answers for Supabase and Resend; a function may throw to act as a network failure.
async function enviar(respuestas, datos = body) {
  llamadas = [];
  globalThis.fetch = async (url, init) => {
    const quien = url.includes('resend') ? 'resend' : 'supabase';
    llamadas.push([quien, JSON.parse(init.body)]);
    return respuestas[quien]();
  };
  const res = { status(c) { this.codigo = c; return this; }, json(j) { this.cuerpo = j; } };
  await handler({ method: 'POST', body: datos }, res);
  return res;
}
const bien = () => new Response(null, { status: 201 });
const mal = () => new Response('no', { status: 403 });
const quienes = () => llamadas.map(([q]) => q);

beforeEach(() => {
  console.error = console.warn = () => {};
  Object.assign(process.env, { SUPABASE_URL: 'https://x.test', SUPABASE_ANON_KEY: 'publica', ...clave });
});

test('guarda la solicitud y después avisa por correo', async () => {
  assert.equal((await enviar({ supabase: bien, resend: bien })).codigo, 200);
  assert.deepEqual(quienes(), ['supabase', 'resend']);
  const correo = llamadas[1][1];
  assert.equal(correo.to, 'yo@logia.test');
  assert.equal(correo.reply_to, 'ana@tienda.test');
  assert.equal(correo.subject, 'Demo: Ana Ruiz');
  assert.match(correo.text, /Teléfono: no lo ha dejado\nNegocio: obrador\nCentros: 2-3/);
});

test('si el correo falla, la solicitud sigue siendo válida', async () => {
  for (const resend of [mal, () => { throw new TypeError('sin red'); }]) {
    assert.equal((await enviar({ supabase: bien, resend })).codigo, 200);
  }
  delete process.env.RESEND_API_KEY;
  assert.equal((await enviar({ supabase: bien })).codigo, 200);
  assert.deepEqual(quienes(), ['supabase']);
});

test('sin guardar no hay correo', async () => {
  assert.equal((await enviar({ supabase: mal })).codigo, 500);
  assert.deepEqual(quienes(), ['supabase']);
  assert.equal((await enviar({}, { ...body, email: 'nada' })).codigo, 400);
  assert.deepEqual(quienes(), []);
});
