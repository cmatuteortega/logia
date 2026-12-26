import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, test } from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { admin, ANON, cliente, URL } from './local.mjs';

let a, b;
before(async () => {
  [a, b] = await Promise.all([cliente('a'), cliente('b')]);
});

const dia = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const linea = (x) => ({
  id: randomUUID(), nombre: 'Aguacate', ean: '', lote: 'L1', caducidad: null, unidad: 'caja 4 kg', esperado: 10,
  kilos: 40, precio: 3, importe: 120, confianza: 0.9, contado: 10, danado: 0, modo: 'ciegas', corregida: false, ...x,
});
const entrega = (x) => ({
  id: randomUUID(), proveedor: 'Frutas Sol', numero: 'A-1', fecha: '26/12/2026', estado: 'cerrada', rev: 1,
  iniciada_at: new Date(Date.now() - 120_000).toISOString(), cerrada_at: new Date().toISOString(), lineas: [linea()], fotos: [], ...x,
});
const guardar = (c, p) => c.rpc('guardar_entrega', { p });
const caso = async (id) => (await admin.from('casos').select('*, caso_lineas(*)').eq('entrega_id', id)).data;

test('faltas y daños abren un caso con el importe del albarán', async () => {
  const e = entrega({
    lineas: [
      linea({ contado: 8, danado: 2 }), // 2 missing + 2 damaged at 12 € a box
      linea({ nombre: 'Lima', contado: 5, esperado: 6, importe: null, precio: null }),
      linea({ nombre: 'Mango' }),
      linea({ nombre: 'Kiwi', contado: null, modo: null }),
    ],
  });
  assert.equal((await guardar(a.marta, e)).error, null);
  const [c] = await caso(e.id);
  assert.equal(c.importe, 48);
  assert.equal(c.sin_precio, 1);
  assert.equal(c.estado, 'por_redactar');
  assert.deepEqual(c.caso_lineas.map((l) => l.nombre).sort(), ['Aguacate', 'Lima']);
});

test('una entrega correcta no abre caso', async () => {
  const e = entrega();
  await guardar(a.marta, e);
  assert.deepEqual(await caso(e.id), []);
});

test('repetir el envío no duplica y una entrega cerrada no se cambia', async () => {
  const e = entrega({ lineas: [linea({ contado: 9 })] });
  await Promise.all([guardar(a.marta, e), guardar(a.marta, e)]);
  await guardar(a.marta, { ...e, rev: 9, lineas: [linea({ contado: 1 })] });
  const cs = await caso(e.id);
  assert.equal(cs.length, 1);
  assert.equal(cs[0].importe, 12);
  const { data } = await admin.from('lineas').select('contado').eq('entrega_id', e.id);
  assert.deepEqual(data, [{ contado: 9 }]);
});

test('una revisión vieja que llega tarde no pisa la nueva', async () => {
  const e = entrega({ estado: 'en_curso', cerrada_at: null, rev: 5 });
  await guardar(a.marta, e);
  await guardar(a.marta, { ...e, rev: 3, numero: 'viejo' });
  const { data } = await admin.from('entregas').select('numero').eq('id', e.id).single();
  assert.equal(data.numero, 'A-1');
});

test('cada tienda ve lo suyo, la oficina su cadena y nadie la de otro', async () => {
  const e = entrega({ lineas: [linea({ contado: 9 })] });
  await guardar(a.marta, e);
  const ve = async (c, tabla, col = 'id', v = e.id) => (await c.from(tabla).select('*').eq(col, v)).data?.length;
  assert.equal(await ve(a.marta, 'entregas'), 1);
  assert.equal(await ve(a.luis, 'entregas'), 0);
  assert.equal(await ve(a.ana, 'entregas'), 1);
  assert.equal(await ve(b.ana, 'entregas'), 0);
  assert.equal(await ve(a.luis, 'lineas', 'entrega_id'), 0);
  assert.equal(await ve(b.marta, 'lineas', 'entrega_id'), 0);
  assert.equal(await ve(a.ana, 'casos', 'entrega_id'), 1);
  assert.equal(await ve(a.marta, 'casos', 'entrega_id'), 0);
  assert.equal(await ve(b.ana, 'casos', 'entrega_id'), 0);
  assert.ok((await guardar(a.luis, { ...e, rev: 2 })).error, 'another store cannot write it');
  assert.ok((await guardar(b.marta, { ...e, rev: 2 })).error, 'another chain cannot write it');
  const anon = createClient(URL, ANON, { auth: { persistSession: false } });
  assert.ok((await anon.from('entregas').select('*')).error);
  assert.ok((await guardar(anon, entrega())).error);
});

test('nadie escribe en las tablas ni usa las funciones del agente', async () => {
  const e = entrega({ lineas: [linea({ contado: 9 })] });
  await guardar(a.marta, e);
  const [c] = await caso(e.id);
  for (const quien of [a.marta, a.ana]) {
    assert.ok((await quien.from('casos').update({ importe: 9999 }).eq('id', c.id)).error);
    assert.ok((await quien.from('lineas').update({ contado: 0 }).eq('entrega_id', e.id)).error);
    assert.ok((await quien.from('hechos').delete().gt('id', 0)).error);
    assert.ok((await quien.rpc('preparar_dia')).error);
    assert.ok((await quien.rpc('guardar_borrador', { caso: c.id, texto_asunto: '', texto_cuerpo: '', autor_texto: 'ia' })).error);
    assert.ok((await quien.rpc('guardar_fotos', { p: [], cadena: a.cadena.id, tienda: a.centro, entrega: e.id, apunte: null })).error);
  }
  assert.ok((await admin.from('hechos').delete().gt('id', 0)).error, 'history is append-only even for the agent');
});

test('un caso solo se cobra con abono y solo lo mueve la oficina', async () => {
  const e = entrega({ lineas: [linea({ contado: 9 })] });
  await guardar(a.marta, e);
  const [c] = await caso(e.id);
  const mover = (q, x) => q.rpc('mover_caso', { caso: c.id, ...x });
  assert.ok((await mover(a.ana, { a: 'enviada' })).error, 'not drafted yet');
  await admin.rpc('guardar_borrador', { caso: c.id, texto_asunto: 'A', texto_cuerpo: 'B', autor_texto: 'plantilla' });
  assert.ok((await mover(a.marta, { a: 'enviada' })).error);
  assert.ok((await mover(b.ana, { a: 'enviada' })).error);
  assert.equal((await mover(a.ana, { a: 'enviada', texto_cuerpo: 'C' })).error, null);
  assert.equal((await mover(a.ana, { a: 'prometida' })).error, null);
  assert.ok((await mover(a.ana, { a: 'cobrada' })).error, 'a promise is not money');
  assert.equal((await mover(a.ana, { a: 'cobrada', ref_abono: 'F-22' })).error, null);
  const { data } = await a.ana.from('hechos').select('tipo').eq('entidad_id', c.id).order('id');
  assert.deepEqual(data.map((h) => h.tipo), ['caso_abierto', 'caso_redactado', 'caso_enviada', 'caso_prometida', 'caso_cobrada']);
});

test('las fotos son privadas y no se pueden sustituir', async () => {
  const jpg = new Blob([new Uint8Array([255, 216, 255])], { type: 'image/jpeg' });
  const ruta = `${a.cadena.id}/${a.centro}/${randomUUID()}.jpg`;
  const subir = (c, r, o) => c.storage.from('fotos').upload(r, jpg, { contentType: 'image/jpeg', ...o });
  assert.equal((await subir(a.marta, ruta)).error, null);
  const repetida = (await subir(a.marta, ruta)).error;
  assert.equal(String(repetida.statusCode), '409', 'the app relies on this code to know it had arrived');
  assert.ok((await subir(a.marta, ruta, { upsert: true })).error);
  assert.ok((await subir(b.marta, `${a.cadena.id}/${a.centro}/${randomUUID()}.jpg`)).error);
  assert.ok((await subir(a.marta, `${a.cadena.id}/${a.norte}/${randomUUID()}.jpg`)).error);
  assert.equal((await a.ana.storage.from('fotos').download(ruta)).error, null);
  assert.ok((await a.luis.storage.from('fotos').download(ruta)).error);
  assert.ok((await b.ana.storage.from('fotos').download(ruta)).error);
  assert.ok((await fetch(`${URL}/storage/v1/object/public/fotos/${ruta}`)).status >= 400);
  const ajena = { id: randomUUID(), tipo: 'incidencia', ruta, linea_id: null };
  assert.ok((await guardar(b.marta, entrega({ fotos: [ajena] }))).error, 'nor attached to another chain');
});

test('como mucho cinco tareas al día, las más urgentes, y sin repetir', async () => {
  const lineas = [2, 2, 2, 2, 1, 0].map((n, i) => linea({ nombre: `P${i}`, caducidad: dia(n), importe: 10 + i }));
  lineas.push(linea({ nombre: 'Lejano', caducidad: dia(20) }), linea({ nombre: 'Roto', caducidad: dia(1), danado: 10 }));
  await guardar(a.luis, entrega({ lineas }));
  await admin.rpc('preparar_dia');
  await admin.rpc('preparar_dia');
  const { data } = await a.luis.from('tareas').select('*').order('caducidad');
  assert.equal(data.length, 5);
  assert.deepEqual(data.slice(0, 2).map((t) => t.producto), ['P5', 'P4']);
  assert.ok(!data.some((t) => ['P0', 'Lejano', 'Roto'].includes(t.producto)));
  const r = { tarea: data[0].id, cuantas: 0, que: 'nada' };
  assert.ok((await a.marta.rpc('responder_tarea', r)).error, 'another store');
  assert.equal((await a.luis.rpc('responder_tarea', r)).error, null);
  assert.equal((await a.luis.rpc('responder_tarea', { ...r, cuantas: 7 })).error, null);
  const { data: t } = await a.luis.from('tareas').select('quedan, estado').eq('id', data[0].id).single();
  assert.deepEqual(t, { quedan: 0, estado: 'hecha' });
});

test('avisa de una subida de precio y recuerda los fallos del proveedor', async () => {
  const e = (importe, contado = 10) => entrega({ proveedor: 'Lácteos Uno', lineas: [linea({ nombre: 'Yogur', importe, contado })] });
  await guardar(a.marta, e(100));
  await guardar(a.marta, e(101));
  await guardar(a.marta, e(120, 9));
  const { data } = await a.ana.from('subidas_precio').select('antes, ahora').eq('nombre', 'Yogur');
  assert.deepEqual(data, [{ antes: 10.1, ahora: 12 }]);
  const fallos = await a.luis.rpc('fallos_proveedor', { nombre_proveedor: 'lácteos uno' });
  assert.deepEqual(fallos.data.map((f) => f.clave ?? f), ['yogur']);
  assert.deepEqual((await b.marta.rpc('fallos_proveedor', { nombre_proveedor: 'lácteos uno' })).data, []);
});
