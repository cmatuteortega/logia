import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import handler from '../api/respuesta.ts';

let llamada;
async function enviar(respuesta, req = { method: 'POST', body: { codigo: 'c', respuesta: { de: 'P' }, otra: 1 } }) {
  llamada = null;
  globalThis.fetch = async (url, init) => {
    llamada = { url, headers: init.headers, body: JSON.parse(init.body) };
    return respuesta();
  };
  const res = { cabeceras: {}, setHeader(k, v) { this.cabeceras[k] = v; }, status(c) { this.codigo = c; return this; }, json(j) { this.cuerpo = j; } };
  await handler(req, res);
  return res;
}

beforeEach(() => {
  console.error = () => {};
  Object.assign(process.env, { SUPABASE_URL: 'https://x.test/', SUPABASE_ANON_KEY: 'publica' });
});

test('lleva el código a la función y devuelve lo que diga, sin guardarlo en ninguna caché', async () => {
  const r = await enviar(() => Response.json({ error: 'enlace' }, { status: 404 }));
  assert.deepEqual([r.codigo, r.cuerpo, r.cabeceras['cache-control']], [404, { error: 'enlace' }, 'no-store']);
  assert.equal(llamada.url, 'https://x.test/functions/v1/respuesta');
  assert.equal(llamada.headers.authorization, 'Bearer publica');
  assert.deepEqual(llamada.body, { codigo: 'c', respuesta: { de: 'P' } });
});

test('si Supabase no responde o falta la configuración, lo dice', async () => {
  assert.equal((await enviar(() => { throw new Error('red'); })).codigo, 502);
  assert.equal((await enviar(() => new Response('<html>'))).codigo, 502);
  assert.equal((await enviar(() => Response.json({}), { method: 'GET' })).codigo, 405);
  delete process.env.SUPABASE_URL;
  assert.equal((await enviar(() => Response.json({}))).codigo, 500);
  assert.equal(llamada, null);
});
