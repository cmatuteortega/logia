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
const ops = (c, rpc, args) => c.rpc(rpc, args);
const revisar = (c, e, i, resultado, x = {}) => c.rpc('revisar_linea', { linea: e.lineas[i].id, resultado, ...x });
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
    assert.ok((await quien.rpc('guardar_borrador', { caso: c.id, leida: c.version, texto_asunto: '', texto_cuerpo: '', autor_texto: 'ia' })).error);
    assert.ok((await quien.rpc('guardar_fotos', { p: [], cadena: a.cadena.id, tienda: a.centro, entrega: e.id })).error);
  }
  assert.ok((await admin.from('hechos').delete().gt('id', 0)).error, 'history is append-only even for the agent');
});

test('un caso solo se cobra con abono y solo lo mueve la oficina', async () => {
  const e = entrega({ lineas: [linea({ contado: 9 })] });
  await guardar(a.marta, e);
  const [c] = await caso(e.id);
  const mover = (q, x) => q.rpc('mover_caso', { caso: c.id, ...x });
  assert.ok((await mover(a.ana, { a: 'enviada' })).error, 'not drafted yet');
  await admin.rpc('guardar_borrador', { caso: c.id, leida: c.version, texto_asunto: 'A', texto_cuerpo: 'B', autor_texto: 'plantilla' });
  assert.ok((await mover(a.marta, { a: 'enviada' })).error);
  assert.ok((await mover(b.ana, { a: 'enviada' })).error);
  assert.match((await mover(a.ana, { a: 'enviada' })).error.message, /diferencias/, 'nobody has confirmed the difference');
  assert.ok((await revisar(b.marta, e, 0, 'reclamada')).error);
  assert.ok((await revisar(a.luis, e, 0, 'reclamada')).error);
  assert.equal((await revisar(a.marta, e, 0, 'reclamada')).error, null);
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
  const fallos = await a.luis.rpc('historial_proveedor', { nombre_proveedor: 'lácteos uno' });
  assert.deepEqual(fallos.data, [{ clave: 'yogur', faltaron: 1, danadas: 0 }]);
  assert.deepEqual((await b.marta.rpc('historial_proveedor', { nombre_proveedor: 'lácteos uno' })).data, []);
});

test('revisar una diferencia ajusta la reclamación y conserva lo que se contó', async () => {
  const e = entrega({ lineas: [linea({ contado: 7 }), linea({ nombre: 'Mango', contado: 9 }), linea({ nombre: 'Kiwi', contado: 12 })] });
  await guardar(a.marta, e);
  let [c] = await caso(e.id);
  const vieja = c.version;
  assert.equal(c.importe, 48, '4 boxes missing at 12 €');
  await admin.rpc('guardar_borrador', { caso: c.id, leida: c.version, texto_asunto: 'A', texto_cuerpo: 'B', autor_texto: 'plantilla' });
  assert.equal((await revisar(a.marta, e, 0, 'corregida', { hay: 9 })).error, null);
  assert.equal((await revisar(a.marta, e, 0, 'reclamada')).error, null, 'repeating is harmless');
  [c] = await caso(e.id);
  assert.equal(c.importe, 24);
  assert.equal(c.estado, 'por_redactar', 'the old draft had the old figures');
  await admin.rpc('guardar_borrador', { caso: c.id, leida: vieja, texto_asunto: 'viejo', texto_cuerpo: '', autor_texto: 'ia' });
  assert.equal((await caso(e.id))[0].estado, 'por_redactar', 'a draft written meanwhile is not accepted');
  await revisar(a.marta, e, 1, 'rotura', { rotas: 1 });
  [c] = await caso(e.id);
  assert.deepEqual(c.caso_lineas.map((l) => [l.nombre, l.contado, l.danado]).sort(), [['Aguacate', 9, 0], ['Mango', 10, 1]]);
  assert.equal((await revisar(a.marta, e, 2, 'aceptada')).error, null);
  const { data } = await admin.from('lineas').select('contado, revisado, revision').eq('id', e.lineas[0].id).single();
  assert.deepEqual(data, { contado: 7, revisado: 9, revision: 'corregida' });

  const f = entrega({ lineas: [linea({ contado: 9 })] });
  await guardar(a.marta, f);
  await revisar(a.marta, f, 0, 'corregida', { hay: 10 });
  assert.equal((await caso(f.id))[0].estado, 'descartada', 'nothing was missing after all');
  const g = entrega({ lineas: [linea()] });
  await guardar(a.marta, g);
  assert.ok((await revisar(a.marta, g, 0, 'corregida', { hay: 1 })).error, 'there was no difference');
});

test('un producto es el mismo por su código y no se duplica', async () => {
  const ean = '8412345678905';
  const e = () => entrega({ lineas: [linea({ nombre: 'Tomate rama', ean }), linea({ nombre: 'Tomate RAMA' }), linea({ nombre: 'tomate de rama', ean })] });
  const [x, y] = [e(), e()];
  await Promise.all([guardar(a.marta, x), guardar(a.luis, y)]);
  const { data } = await admin.from('lineas').select('producto_id').in('entrega_id', [x.id, y.id]);
  assert.equal(new Set(data.map((l) => l.producto_id)).size, 1);
  const id = data[0].producto_id;
  assert.ok(id);
  const p = (q, x) => ops(q, 'guardar_producto', { p: { producto_id: id, ...x } });
  assert.equal((await p(a.marta, { nuevo_ean: '96385074' })).error, null);
  assert.equal((await p(a.marta, { nuevo_ean: '96385074' })).error, null);
  await ops(b.marta, 'guardar_producto', { p: { ean, nombre: 'Otro' } });
  assert.equal((await a.marta.from('producto_eans').select('*').eq('producto_id', id)).data.length, 2);
  assert.equal((await b.marta.from('producto_eans').select('*').eq('producto_id', id)).data.length, 0);
  const r = { id: randomUUID(), producto_id: id, cajas: 6, ocurrido_at: new Date().toISOString() };
  await ops(a.marta, 'guardar_recuento', { p: r });
  assert.equal((await ops(a.marta, 'guardar_recuento', { p: r })).error, null);
  assert.equal((await a.marta.from('recuentos').select('*').eq('producto_id', id)).data.length, 1);
  assert.equal((await a.luis.from('recuentos').select('*').eq('producto_id', id)).data.length, 0);
});

test('una rotura queda pendiente hasta que la oficina decide', async () => {
  const e = entrega();
  await guardar(a.marta, e);
  const p = { id: randomUUID(), origen: 'balda', nombre: 'Aguacate', ean: '', motivo: 'Merma', cajas: 2, ocurrida_at: new Date().toISOString(), entrega_id: e.id, fotos: [] };
  assert.equal((await ops(a.marta, 'guardar_rotura', { p })).error, null);
  assert.equal((await ops(a.marta, 'guardar_rotura', { p })).error, null);
  assert.ok((await ops(a.luis, 'guardar_rotura', { p: { ...p, id: randomUUID() } })).error, 'delivery of another store');
  assert.ok((await ops(a.marta, 'decidir_rotura', { rotura: p.id, aprobar: true })).error);
  assert.ok((await ops(b.ana, 'decidir_rotura', { rotura: p.id, aprobar: true })).error);
  assert.equal((await ops(a.ana, 'decidir_rotura', { rotura: p.id, aprobar: true })).error, null);
  await ops(a.ana, 'decidir_rotura', { rotura: p.id, aprobar: false });
  const { data } = await a.marta.from('roturas').select('estado, producto_id').eq('id', p.id);
  assert.equal(data.length, 1);
  assert.equal(data[0].estado, 'aprobada');
  assert.ok(data[0].producto_id);
});

test('se espera a quien suele venir el mismo día de la semana', async () => {
  const c = await cliente('esperadas');
  const hace = (d) => new Date(Date.now() - d * 86_400_000).toISOString();
  const viene = (proveedor, d) => guardar(c.marta, entrega({ proveedor, iniciada_at: hace(d), cerrada_at: hace(d) }));
  for (const d of [7, 14, 21]) await viene('Pan Diario', d);
  for (const d of [1, 8]) await viene('Otro Día', d);
  await viene('Solo Una Vez', 7);
  const { data } = await c.marta.rpc('entregas_esperadas');
  assert.deepEqual(data.map((x) => [x.proveedor, x.veces, x.semanas, x.lineas]), [['Pan Diario', 3, 3, 1]]);
  await viene('Pan Diario', 0);
  assert.deepEqual((await c.marta.rpc('entregas_esperadas')).data, [], 'it has already come');
});

test('la landing solo puede añadir solicitudes, y nadie las lee desde fuera', async () => {
  const web = createClient(URL, ANON, { auth: { persistSession: false } });
  const email = `${randomUUID()}@lead.test`;
  const lead = { name: 'Prueba', email, phone: null, business_type: 'supermercado', store_count: '1' };
  assert.equal((await web.from('leads').insert(lead)).error, null);
  assert.ok((await web.from('leads').insert({ ...lead, business_type: 'otro' })).error);
  assert.ok((await web.from('leads').insert({ ...lead, name: 'x'.repeat(121) })).error);
  assert.ok((await web.from('leads').insert({ ...lead, created_at: '2020-01-01' })).error);
  for (const c of [web, a.ana]) {
    assert.ok((await c.from('leads').select('email')).error);
    assert.ok((await c.from('leads').update({ name: 'x' }).eq('email', email)).error);
    assert.ok((await c.from('leads').delete().eq('email', email)).error);
  }
  const { data } = await admin.from('leads').select('name').eq('email', email);
  assert.deepEqual(data, [{ name: 'Prueba' }]);
  await admin.from('leads').delete().eq('email', email);
});
