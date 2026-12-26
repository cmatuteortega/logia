// The whole path on the local stack: photo without coverage → blind count → closed with the
// server down → app reloaded → claim drafted → sent → credit note seen.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { admin, cliente } from './local.mjs';
import { falso, peticiones } from './gemini-falso.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const APP = process.env.APP ?? 'http://localhost:4173';
const CAPTURAS = process.env.CAPTURAS;

const gemini = falso().listen(9099, '0.0.0.0');
const c = await cliente('e2e');
const nav = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
const errores = [];

async function abrir(persona, viewport = { width: 412, height: 860 }) {
  const ctx = await nav.newContext({ viewport, permissions: ['camera', 'microphone'], deviceScaleFactor: 2 });
  // The functions run straight on Deno (see tests/correr.sh), outside the stack's container.
  for (const [fn, puerto] of [['leer', 9001], ['agente', 9002]])
    await ctx.route(`**/functions/v1/${fn}`, (r) => r.continue({ url: `http://127.0.0.1:${puerto}/` }));
  const page = await ctx.newPage();
  page.setDefaultTimeout(12_000);
  page.on('pageerror', (e) => errores.push(e.message));
  await page.goto(APP);
  await page.getByLabel('Correo').fill(persona.email);
  await page.getByLabel('Contraseña').fill(persona.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  const corte = (r) => r.abort('internetdisconnected');
  return {
    page,
    cortar: () => ctx.route('**://127.0.0.1:54321/**', corte),
    volver: () => ctx.unroute('**://127.0.0.1:54321/**', corte),
    foto: async () => {
      await page.waitForFunction(() => document.querySelector('video')?.videoWidth > 0);
      await page.getByRole('button', { name: 'Hacer foto' }).click();
    },
    ver: (t) => page.getByText(t).first().waitFor(),
    boton: (name) => page.getByRole('button', { name }).click(),
    captura: (n) => CAPTURAS && page.screenshot({ path: `${CAPTURAS}/${n}.png` }),
  };
}
const paso = (t) => console.log('✔', t);

try {
  const t = await abrir(c.personas[0]);
  await t.ver('todo guardado');
  await t.captura('1-hoy');

  await t.cortar();
  await t.boton(/^Recibir/);
  await t.foto();
  await t.ver('La foto ya está guardada');
  assert.equal(await t.page.getByText('Aguacate').count(), 0, 'nothing invented while it cannot be read');
  await t.volver();
  await t.page.evaluate(() => window.dispatchEvent(new Event('online')));
  await t.ver('Huertas del Tajo');
  await t.ver('Cuenta estas 3');
  paso('foto sin cobertura, leída al volver la conexión');

  const lista = await t.page.locator('body').innerText();
  assert.ok(!/\b(10|7|17) cajas/.test(lista), 'expected figures of the blind lines are hidden');
  assert.ok(/41 cajas/.test(lista));
  await t.captura('2-recibir');

  await t.boton('Contar la siguiente');
  await t.ver('Aguacate Hass');
  assert.ok(!(await t.page.locator('body').innerText()).includes('10'), 'nor inside the form');
  await t.captura('3-ciegas');
  await t.boton('Decirlo');
  await t.page.waitForTimeout(700);
  await t.boton('Terminar');
  await t.page.waitForFunction(() => document.querySelector('[aria-label="Cajas que han llegado"]').value === '8');
  const audio = peticiones.at(-1);
  assert.equal(audio.mime, 'audio/wav');
  assert.ok(audio.bytes > 5000, 'the recording has sound in it');
  await t.boton('Comprobar');
  await t.ver('Faltan 2 · 2 mal');
  await t.page.getByText(/Se reclamarán 48,00/).waitFor();
  await t.boton('Hacer foto de la incidencia');
  await t.foto();
  await t.boton('Leer etiqueta');
  await t.foto();
  await t.page.waitForFunction(() => document.querySelector('input[type=date]').value !== '');
  await t.captura('4-incidencia');
  await t.boton('Guardar incidencia');
  for (const n of ['7', '17']) {
    await t.boton('Contar la siguiente');
    await t.page.getByLabel('Cajas que han llegado', { exact: true }).fill(n);
    await t.boton('Comprobar');
  }
  paso('recuento a ciegas por voz y a mano, con foto y caducidad');

  await t.cortar();
  await t.boton('El resto está correcto');
  await t.boton('Cerrar con 1 incidencia');
  await t.ver('Entrega cerrada');
  await t.page.reload();
  await t.ver('Huertas del Tajo');
  await t.ver('1 incidencia');
  assert.equal((await admin.from('entregas').select('id').eq('tienda_id', c.centro).eq('estado', 'cerrada')).data.length, 0);
  await t.volver();
  await t.page.evaluate(() => window.dispatchEvent(new Event('online')));
  await t.ver('todo guardado');
  await t.page.waitForTimeout(500);
  paso('cerrada sin servidor, app recargada y enviada después');

  const { data: es } = await admin.from('entregas').select('*, lineas(*), fotos(*), casos(*)').eq('tienda_id', c.centro);
  assert.equal(es.length, 1);
  assert.equal(es[0].estado, 'cerrada');
  assert.equal(es[0].fotos.length, 3);
  assert.deepEqual(es[0].lineas.sort((a, b) => a.orden - b.orden).map((l) => l.modo), ['ciegas', 'ciegas', 'ciegas', 'bloque', 'bloque']);
  for (const f of es[0].fotos) assert.equal((await admin.storage.from('fotos').download(f.ruta)).error, null);
  paso('entrega, líneas y fotos en el servidor, una sola vez');

  const o = await abrir(c.personas[2], { width: 1100, height: 860 });
  await o.ver('Por aprobar');
  await o.captura('5-casos');
  await o.page.getByText('Huertas del Tajo').click();
  const cuerpo = await o.page.getByLabel('Mensaje').inputValue();
  assert.match(cuerpo, /llegó con faltas y con producto dañado/);
  assert.match(cuerpo, /Aguacate Hass: faltan 2 de 10 y 2 dañadas \(48,00\s€\)/);
  await o.page.getByLabel('Correo del proveedor').fill('proveedor@example.com');
  await o.page.waitForTimeout(600);
  await o.captura('6-caso');
  await o.boton('Aprobar y abrir correo');
  await o.boton('Ya la he enviado');
  await o.ver('Reclamación enviada');
  const enviado = await o.page.getByLabel('Mensaje enviado').inputValue();
  const enlaces = enviado.match(/https?:\S+token=\S+/g);
  assert.equal(enlaces.length, 2, 'the note and the damage, not the label');
  assert.equal((await fetch(enlaces[0])).status, 200, 'the supplier can open the photo');
  await o.boton('Lo prometen');
  await o.ver('aún no cuenta como cobrado');
  await o.page.getByLabel('Factura donde aparece el abono').fill('F-2026/118');
  await o.boton('Abono visto');
  await o.ver('Abonado en F-2026/118');
  paso('la oficina aprueba, envía, espera y cierra con el abono');

  await t.boton(/^Apuntar/);
  await t.boton('Contarlo');
  await t.page.waitForTimeout(600);
  await t.boton('Terminar');
  await t.ver('Comprueba que está bien');
  await t.captura('7-apuntar');
  await t.boton('Confirmar');
  await t.ver('Apuntado');
  await t.page.reload();
  await t.ver('Caduca mañana');
  await t.captura('8-hoy-tarea');
  await t.page.getByText('Caduca mañana').click();
  await t.page.getByLabel('¿Cuántos quedan?', { exact: true }).fill('12');
  await t.boton('Guardar');
  await t.ver('Tarea hecha');
  await t.ver('todo guardado');
  const { data: ap } = await admin.from('apuntes').select('producto, cantidad').eq('tienda_id', c.centro);
  assert.deepEqual(ap, [{ producto: 'Yogur natural', cantidad: 4 }]);
  await t.page.waitForTimeout(500);
  const { data: ta } = await admin.from('tareas').select('quedan, accion').eq('tienda_id', c.centro);
  assert.deepEqual(ta, [{ quedan: 12, accion: 'rebajar' }]);
  paso('merma contada por voz y tarea de caducidad respondida');

  assert.deepEqual(errores, []);
} catch (e) {
  for (const [i, ctx] of nav.contexts().entries()) for (const p of ctx.pages()) await p.screenshot({ path: `${CAPTURAS ?? '.'}/fallo-${i}.png` });
  throw e;
} finally {
  await nav.close();
  gemini.close();
}
