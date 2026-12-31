// What the browser tests share: a phone with a camera, a microphone and a connection to cut.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';

const { chromium } = createRequire(import.meta.url)('playwright');
const APP = process.env.APP ?? 'http://localhost:4173';
const CAPTURAS = process.env.CAPTURAS;
const API = '**://127.0.0.1:54321/**';
const FUNCIONES = { leer: 9001, agente: 9002, alba: 9003, tarjeta: 9004, equipo: 9005 };
export const RESPUESTA = 'http://127.0.0.1:9006/';

export const navegadores = [];
export const navegador = async (videoFalso) => {
  const n = await chromium.launch({
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', ...(videoFalso ? [`--use-file-for-fake-video-capture=${videoFalso}`] : [])],
  });
  navegadores.push(n);
  return n;
};
export const nav = await navegador();
export const errores = [];

/** Without a person it stays at the login screen. */
export async function abrir({ persona, viewport = { width: 390, height: 844 }, en = nav, url = APP }) {
  const ctx = await en.newContext({ viewport, permissions: ['camera', 'microphone'], deviceScaleFactor: 2 });
  // The functions run straight on Deno (see tests/correr.sh), outside the stack's container.
  for (const [fn, puerto] of Object.entries(FUNCIONES)) await ctx.route(`**/functions/v1/${fn}`, (r) => r.continue({ url: `http://127.0.0.1:${puerto}/` }));
  await ctx.route('**/api/respuesta', (r) => r.continue({ url: RESPUESTA }));
  const page = await ctx.newPage();
  page.setDefaultTimeout(9_000);
  page.on('pageerror', (e) => errores.push(e.message));
  const pedidas = [];
  page.on('request', (r) => pedidas.push(r.url()));
  await page.goto(url);
  const corte = (r) => r.abort('internetdisconnected');
  const t = {
    page,
    pedidas,
    cortar: () => ctx.route(API, corte),
    volver: async () => {
      await ctx.unroute(API, corte);
      await page.evaluate(() => window.dispatchEvent(new Event('online')));
    },
    foto: async () => {
      await page.waitForFunction(() => document.querySelector('video')?.videoWidth > 0);
      await page.getByRole('button', { name: 'Hacer foto', exact: true }).last().click();
    },
    ver: (x) => page.getByText(x).first().waitFor(),
    boton: (name, o) => page.getByRole('button', { name, ...o }).first().click(),
    atras: () => page.getByRole('button', { name: 'Volver' }).click(),
    texto: () => page.locator('body').innerText(),
    captura: async (n) => {
      if (!CAPTURAS) return;
      await page.waitForTimeout(350);
      await page.screenshot({ path: `${CAPTURAS}/${n}.png` });
    },
  };
  if (persona) {
    await t.boton('Entrar con correo y contraseña');
    await page.getByLabel('Correo').fill(persona.email);
    await page.getByLabel('Contraseña').fill(persona.password);
    await t.boton('Entrar', { exact: true });
    await page.getByRole('button', { name: /^Revisar/ }).waitFor();
  }
  return t;
}
export const paso = (t) => console.log('✔', t);
/** Waits until the server has what the screens already show. */
export async function hasta(fn, que) {
  for (let i = 0; i < 60; i++) {
    if (await fn()) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  assert.fail(`no ha llegado: ${que}`);
}

/** Leaves a picture of every open screen when something fails. */
export async function recorrido(fn) {
  try {
    await fn();
    assert.deepEqual(errores, []);
  } catch (err) {
    let i = 0;
    for (const n of navegadores)
      for (const ctx of n.contexts())
        for (const p of ctx.pages()) await p.screenshot({ path: `${CAPTURAS ?? tmpdir()}/fallo-${process.pid}-${i++}.png` }).catch(() => {});
    throw err;
  } finally {
    await Promise.all(navegadores.map((n) => n.close()));
  }
}
