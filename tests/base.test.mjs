import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { before, test } from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { AJUSTES, DESCARGA_DIAS, LIMITES } from '../supabase/functions/_shared/reglas.ts';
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

test('los ajustes de fábrica y sus límites son los de reglas.ts', async () => {
  const leer = async (q) => (await q.from('cadenas').select(Object.keys(AJUSTES).join()).single()).data;
  assert.deepEqual(await leer(b.marta), AJUSTES);
  const poner = (q, p) => q.rpc('guardar_ajustes', { p });
  assert.ok((await poner(b.marta, { rotura_sola: 5 })).error, 'only the office');
  assert.ok((await b.ana.from('cadenas').update({ rotura_sola: 5 }).eq('id', b.cadena.id)).error);
  for (const [k, [min, max]] of Object.entries(LIMITES)) {
    for (const v of [min, max]) assert.equal((await poner(b.ana, { [k]: v })).error, null, `${k} ${v}`);
    for (const v of [min - 1, max + 1]) assert.ok((await poner(b.ana, { [k]: v })).error, `${k} ${v}`);
  }
  assert.ok((await poner(b.ana, { control: 'nada' })).error);
  await poner(b.ana, AJUSTES);
  assert.deepEqual(await leer(b.marta), AJUSTES);
  assert.deepEqual(await leer(a.marta), AJUSTES, 'another chain keeps its own');
  const cuantos = async () => (await b.ana.from('hechos').select('datos').eq('tipo', 'ajustes').order('id')).data;
  const antes = (await cuantos()).length;
  await poner(b.ana, AJUSTES);
  assert.equal((await cuantos()).length, antes, 'saving the same leaves no trace');
  await poner(b.ana, { reclamar_dias: 9 });
  const { datos } = (await cuantos()).at(-1);
  assert.deepEqual([datos.antes.reclamar_dias, datos.ahora.reclamar_dias], [4, 9]);
});

test('la base aplica los ajustes de cada cadena', async () => {
  const c = await cliente('ajustes');
  await c.ana.rpc('guardar_ajustes', { p: { rotura_sola: 2, reclamar_dias: 10, subida_pct: 25, caducidad_dias: 5, caducidad_tareas: 2 } });
  const rota = (cajas) => ({ id: randomUUID(), origen: 'balda', nombre: 'Aguacate', ean: '', motivo: 'Merma', cajas, ocurrida_at: new Date().toISOString(), fotos: [] });
  const [poca, mucha] = [rota(2), rota(2.5)];
  for (const p of [poca, mucha, poca]) assert.equal((await ops(c.marta, 'guardar_rotura', { p })).error, null);
  const estado = async (r) => (await c.marta.from('roturas').select('estado, decidida_por').eq('id', r.id)).data;
  assert.deepEqual(await estado(poca), [{ estado: 'aprobada', decidida_por: null }]);
  assert.deepEqual(await estado(mucha), [{ estado: 'pendiente', decidida_por: null }]);
  const { data: h } = await c.ana.from('hechos').select('tipo, autor, motivo').eq('entidad_id', poca.id).order('id');
  assert.deepEqual(h.map((x) => x.tipo), ['rotura', 'rotura_aprobada']);
  assert.deepEqual([h[1].autor, h[1].motivo], [null, 'Se aprueban solas hasta 2 cajas']);

  const e = entrega({ cerrada_at: '2026-12-01T10:00:00Z', lineas: [linea({ contado: 9 })] });
  await guardar(c.marta, e);
  assert.equal((await caso(e.id))[0].plazo, '2026-12-11');
  for (const importe of [100, 120, 160]) await guardar(c.marta, entrega({ proveedor: 'Lácteos', lineas: [linea({ nombre: 'Yogur', importe })] }));
  const { data: subidas } = await c.ana.from('subidas_precio').select('antes, ahora');
  assert.deepEqual(subidas, [{ antes: 12, ahora: 16 }], '20 % is not enough, 33 % is');

  await guardar(c.luis, entrega({ lineas: [5, 6, 5, 5].map((n, i) => linea({ nombre: `P${i}`, caducidad: dia(n), importe: 10 + i })) }));
  await admin.rpc('preparar_dia');
  const { data: tareas } = await c.luis.from('tareas').select('producto, motivo').order('producto');
  assert.deepEqual(tareas.map((t) => t.producto), ['P2', 'P3']);
  assert.match(tareas[0].motivo, /^Caduca en [45] días/);
});

test('la oficina da de alta, cambia la tarjeta y da de baja', async () => {
  const c = await cliente('equipo');
  const llamar = async (fn, puerto, q, body) => {
    const token = q ? (await q.auth.getSession()).data.session.access_token : ANON;
    return fetch(`http://127.0.0.1:${puerto}/`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.status);
  };
  const equipo = (q, body) => llamar('equipo', 9005, q, body);
  const nueva = () => {
    const codigo = randomBytes(32).toString('base64url');
    return { codigo, huella: createHash('sha256').update(codigo).digest('hex') };
  };
  /** Status of the badge function, and the session it opens. */
  const entrar = async (codigo) => {
    const r = await fetch('http://127.0.0.1:9004/', { method: 'POST', body: JSON.stringify({ codigo }) });
    if (!r.ok) return null;
    const q = createClient(URL, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
    assert.equal((await q.auth.verifyOtp({ token_hash: (await r.json()).token_hash, type: 'magiclink' })).error, null);
    return q;
  };

  const una = nueva();
  const alta = { accion: 'alta', id: randomUUID(), nombre: ' Nuria ', tienda_id: c.centro, huella: una.huella };
  assert.equal(await equipo(null, alta), 403);
  assert.equal(await equipo(c.marta, alta), 403, 'store staff cannot');
  assert.equal(await equipo(c.ana, { ...alta, tienda_id: b.centro }), 400, 'nor into another chain');
  assert.equal(await equipo(c.ana, { ...alta, nombre: ' ' }), 400);
  assert.equal((await admin.auth.admin.getUserById(alta.id)).data.user, null, 'and no account is left behind');
  assert.equal(await equipo(c.ana, alta), 200);
  assert.equal(await equipo(c.ana, alta), 200, 'the answer got lost and it is sent again');
  const lista = async (q) => (await q.rpc('equipo')).data.map((p) => [p.nombre, p.oficina, !!p.tarjeta_desde]);
  assert.deepEqual(await lista(c.ana), [['Ana', true, false], ['Luis', false, true], ['Marta', false, true], ['Nuria', false, true]]);
  assert.deepEqual(await lista(c.marta), []);
  assert.ok((await c.ana.rpc('alta_persona', { quien: c.accesos[2].id, persona: alta.id, nombre_persona: 'X', en_tienda: c.centro, resumen: una.huella })).error);

  const nuria = await entrar(una.codigo);
  const e = entrega();
  assert.equal((await guardar(nuria, e)).error, null);

  const otra = nueva();
  const cambiar = (q, persona, resumen) => q.rpc('nueva_tarjeta', { persona, resumen });
  assert.ok((await cambiar(c.marta, alta.id, otra.huella)).error);
  assert.ok((await cambiar(a.ana, alta.id, otra.huella)).error, 'another chain');
  assert.ok((await cambiar(c.ana, c.accesos[2].id, otra.huella)).error, 'the office signs in with a password');
  for (let i = 0; i < 2; i++) assert.equal((await cambiar(c.ana, alta.id, otra.huella)).error, null);
  assert.equal(await entrar(una.codigo), null, 'the lost one no longer works');
  assert.ok(await entrar(otra.codigo));

  const baja = { accion: 'baja', id: alta.id };
  assert.equal(await equipo(c.marta, baja), 403);
  assert.equal(await equipo(a.ana, baja), 403, 'another chain');
  assert.equal(await equipo(c.ana, { ...baja, id: c.accesos[2].id }), 403, 'nor the office itself');
  for (let i = 0; i < 2; i++) assert.equal(await equipo(c.ana, baja), 200);
  assert.equal(await entrar(otra.codigo), null);
  assert.deepEqual((await nuria.from('entregas').select('id')).data, [], 'the session that was open sees nothing');
  assert.deepEqual((await nuria.from('perfiles').select('id')).data, []);
  assert.ok((await guardar(nuria, entrega())).error, 'nor writes');
  assert.ok((await nuria.auth.refreshSession()).error, 'nor lasts');
  assert.ok((await cambiar(c.ana, alta.id, nueva().huella)).error, 'nor comes back with a badge');
  assert.equal((await lista(c.ana)).length, 3);
  const { data: quien } = await c.ana.from('perfiles').select('nombre').eq('id', alta.id).single();
  assert.equal(quien.nombre, 'Nuria', 'the history keeps the name');
  const { data: h } = await c.ana.from('hechos').select('tipo').eq('entidad_id', alta.id).order('id');
  assert.deepEqual(h.map((x) => x.tipo), ['persona_alta', 'tarjeta_nueva', 'persona_baja']);
});

const lote = (x) => ({ id: randomUUID(), at: new Date().toISOString(), ...x });
const preguntas = async (c, col = 'producto, motivo, linea_id, lote_id, id') => (await c.from('tareas').select(col).eq('estado', 'pendiente').order('producto')).data;

test('lo caducado se sigue preguntando hasta que alguien dice qué ha sido de ello', async () => {
  const c = await cliente('caducado');
  const lineas = [
    linea({ nombre: 'Ayer', caducidad: dia(-1) }), linea({ nombre: 'Hoy', caducidad: dia(0), lote: '' }), linea({ nombre: 'Sin contar', caducidad: dia(1), contado: null, modo: null }),
    linea({ nombre: 'Viejo', caducidad: dia(-9) }),
  ];
  await guardar(c.marta, entrega({ lineas }));
  await admin.rpc('preparar_dia');
  const ts = await preguntas(c.marta);
  assert.deepEqual(ts.map((t) => [t.producto, t.motivo]), [['Ayer', 'Caducó ayer · lote L1'], ['Hoy', 'Caduca hoy'], ['Sin contar', 'Caduca mañana · lote L1']]);
  const de = (n) => ts.find((t) => t.producto === n);
  const { error } = await c.marta.rpc('responder_lote', { p: lote({ tarea_id: de('Ayer').id, cuantas: 2, que: 'rebajar', descuento: 30 }) });
  assert.match(error.message, /ya ha caducado/);
  const tirar = lote({ tarea_id: de('Ayer').id, cuantas: 2, que: 'tirar' });
  assert.ok((await c.luis.rpc('responder_lote', { p: tirar })).error, 'another store');
  for (let i = 0; i < 2; i++) assert.equal((await c.marta.rpc('responder_lote', { p: tirar })).error, null);
  const vivos = async () => (await c.marta.from('lotes_vivos').select('nombre').order('nombre')).data.map((x) => x.nombre);
  assert.deepEqual(await vivos(), ['Hoy', 'Sin contar', 'Viejo']);
  // Nobody had asked about this one: it is said all the same.
  await c.marta.rpc('responder_lote', { p: lote({ linea_id: lineas[3].id, cuantas: 0 }) });
  assert.deepEqual(await vivos(), ['Hoy', 'Sin contar']);
});

test('lo rebajado se vuelve a mirar y se sabe cuánto se ha salvado', async () => {
  const c = await cliente('rebaja');
  const l = linea({ nombre: 'Yogur', caducidad: dia(1), uds_caja: 10, contado: 10, importe: 100 });
  await guardar(c.marta, entrega({ lineas: [l] }));
  const ayer = new Date(Date.now() - 86_400_000).toISOString();
  const rebaja = lote({ linea_id: l.id, cuantas: 30, en: 'uds', que: 'rebajar', descuento: 40, at: ayer });
  for (let i = 0; i < 2; i++) assert.equal((await c.marta.rpc('responder_lote', { p: rebaja })).error, null);
  await admin.rpc('preparar_dia');
  const [t] = await preguntas(c.marta);
  assert.equal(t.motivo, 'Caduca mañana · lote L1 · quedaban 30 uds al −40 %');
  await c.marta.rpc('responder_lote', { p: lote({ tarea_id: t.id, cuantas: 5, en: 'uds', que: 'tirar' }) });
  const { data } = await c.ana.rpc('panel');
  const centro = data.find((f) => f.periodo === 'semana' && f.tienda_id === c.centro);
  // A box costs 10 € and has 10 units: 25 left the shelf and 5 were thrown away.
  assert.deepEqual([centro.salvado, centro.tirado, centro.entregas], [25, 5, 1]);
  assert.equal(data.length, 6, 'two stores, three periods');
  assert.deepEqual((await c.marta.rpc('panel')).data, [], 'store staff get no figures');
});

test('un producto puede tener varias fechas, del albarán o de la balda', async () => {
  const c = await cliente('fechas');
  const otra = { id: randomUUID(), lote: 'L2', caducidad: dia(2), cajas: 4 };
  const l = linea({ nombre: 'Queso', caducidad: dia(1), lotes: [otra] });
  const e = entrega({ estado: 'en_curso', cerrada_at: null, lineas: [l] });
  await guardar(c.marta, e);
  assert.deepEqual((await c.marta.from('lotes_vivos').select()).data, [], 'not until it is closed');
  for (const rev of [2, 2, 3]) assert.equal((await guardar(c.marta, { ...e, rev, estado: 'cerrada', cerrada_at: new Date().toISOString(), impuestos: [{ tipo: 4, base: 120, cuota: 4.8 }], total: 124.8 })).error, null);
  const p = { id: randomUUID(), nombre: 'Queso', ean: '', caducidad: dia(0), cuantas: 12, en: 'uds', ocurrido_at: new Date().toISOString() };
  for (let i = 0; i < 2; i++) assert.equal((await c.marta.rpc('guardar_lote', { p })).error, null);
  assert.ok((await c.ana.rpc('guardar_lote', { p: { ...p, id: randomUUID() } })).error, 'only a store');
  const { data } = await c.marta.from('lotes_vivos').select('lote, cuantas, en, producto_id').order('caducidad');
  assert.deepEqual(data.map((x) => [x.lote, x.cuantas, x.en]), [['', 12, 'uds'], ['L1', 6, 'cajas'], ['L2', 4, 'cajas']]);
  assert.equal(new Set(data.map((x) => x.producto_id)).size, 1);
  assert.deepEqual((await c.luis.from('lotes').select()).data, []);
  const { data: g } = await c.ana.from('entregas').select('impuestos, total').eq('id', e.id).single();
  assert.deepEqual(g, { impuestos: [{ tipo: 4, base: 120, cuota: 4.8 }], total: 124.8 });
  assert.equal((await admin.from('recuentos').select('id').eq('cadena_id', c.cadena.id)).data.length, 0);
});

test('el encargado decide en su tienda lo que la cadena le deja', async () => {
  const c = await cliente('encargado');
  const id = c.accesos.find((x) => x.nombre === 'Luis').id ?? (await admin.from('perfiles').select('id').eq('cadena_id', c.cadena.id).eq('nombre', 'Luis').single()).data.id;
  const e = entrega({ lineas: [linea({ contado: 9 }), linea({ nombre: 'Lima', contado: 9 })] });
  await guardar(c.luis, e);
  assert.equal((await revisar(c.luis, e, 0, 'reclamada')).error, null, 'by default, anybody');
  assert.equal((await c.ana.rpc('guardar_ajustes', { p: { revisa: 'encargado' } })).error, null);
  assert.match((await revisar(c.luis, e, 1, 'reclamada')).error.message, /las decide el encargado/);
  assert.ok((await c.luis.rpc('cambiar_rol', { persona: id, a: 'encargado' })).error, 'nobody promotes themselves');
  assert.ok((await b.ana.rpc('cambiar_rol', { persona: id, a: 'encargado' })).error, 'nor from another chain');
  assert.ok((await c.ana.rpc('cambiar_rol', { persona: id, a: 'oficina' })).error);
  assert.equal((await c.ana.rpc('cambiar_rol', { persona: id, a: 'encargado' })).error, null);
  assert.equal((await revisar(c.luis, e, 1, 'reclamada')).error, null);
  const rota = async (q) => {
    const p = { id: randomUUID(), origen: 'balda', nombre: 'Lima', ean: '', motivo: 'Merma', cajas: 2, ocurrida_at: new Date().toISOString(), fotos: [] };
    await q.rpc('guardar_rotura', { p });
    return (await c.luis.rpc('decidir_rotura', { rotura: p.id, aprobar: true })).error;
  };
  assert.ok(await rota(c.luis), 'not their own');
  assert.ok(await rota(c.marta), 'nor of another store');
  assert.deepEqual((await c.luis.from('casos').select('id')).data, [], 'nor the claims');
  assert.equal((await c.ana.rpc('equipo')).data.find((x) => x.id === id).encargado, true);
});

test('un turno deja una nota y el siguiente dice que la ha visto', async () => {
  const c = await cliente('relevo');
  const p = { id: randomUUID(), texto: ' La cámara pita ', ocurrido_at: new Date().toISOString() };
  for (let i = 0; i < 2; i++) assert.equal((await c.marta.rpc('guardar_relevo', { p })).error, null);
  assert.ok((await c.marta.rpc('guardar_relevo', { p: { ...p, id: randomUUID(), texto: ' ' } })).error);
  assert.ok((await c.luis.rpc('ver_relevo', { relevo: p.id })).error, 'another store');
  assert.deepEqual((await c.luis.from('relevos').select()).data, []);
  assert.equal((await c.marta.rpc('ver_relevo', { relevo: p.id })).error, null);
  const { data } = await c.marta.from('relevos').select('texto, visto_por, creado_por');
  assert.deepEqual(data.map((r) => [r.texto, r.visto_por === r.creado_por]), [['La cámara pita', true]]);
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

// ---- The supplier's answer --------------------------------------------------
const huella = (codigo) => createHash('sha256').update(codigo).digest('hex');
const pedir = async (codigo, respuesta) => {
  const r = await fetch('http://127.0.0.1:9006/', { method: 'POST', body: JSON.stringify({ codigo, respuesta }) });
  return { status: r.status, ...(await r.json()) };
};
/** A claim of two lines, 5 € and 3 boxes of 10 €, with its link. */
async function reclamada({ enviar = true } = {}) {
  const e = entrega({ lineas: [linea({ nombre: 'Uno', contado: 9, importe: 50 }), linea({ nombre: 'Tres', contado: 7, importe: 100 }), linea({ nombre: 'Bien' })] });
  assert.equal((await guardar(a.marta, e)).error, null);
  for (const i of [0, 1]) assert.equal((await revisar(a.marta, e, i, 'reclamada')).error, null);
  const [c] = await caso(e.id);
  await admin.rpc('guardar_borrador', { caso: c.id, leida: c.version, texto_asunto: 'A', texto_cuerpo: 'B', autor_texto: 'plantilla' });
  const codigo = randomBytes(32).toString('base64url');
  assert.equal((await a.ana.rpc('crear_enlace', { caso: c.id, resumen: huella(codigo) })).error, null);
  if (enviar) assert.equal((await a.ana.rpc('mover_caso', { caso: c.id, a: 'enviada' })).error, null);
  const lineas = (uno, tres) => [{ linea_id: e.lineas[0].id, aceptada: uno, motivo: 'No' }, { linea_id: e.lineas[1].id, aceptada: tres, motivo: 'No' }];
  return { e, id: c.id, codigo, lineas, ver: async () => (await caso(e.id))[0], dar: (uno, tres, x) => pedir(codigo, { de: 'Pedro', como: 'factura', ref: 'R-1', lineas: lineas(uno, tres), ...x }) };
}

test('el proveedor ve su reclamación desde el enlace, y nada más', async () => {
  const r = await reclamada();
  const v = await pedir(r.codigo);
  assert.equal(v.status, 200);
  assert.deepEqual([v.estado, v.importe, v.lineas.length, v.lineas_albaran, v.respuesta], ['abierta', 35, 2, 3, null]);
  assert.ok(!/\b(Marta|Ana|cadena_id|tienda_id|ruta)\b/.test(JSON.stringify(v)), 'no names and no ids of the chain');
  assert.equal((await pedir('x'.repeat(43))).status, 404);
  assert.equal((await pedir("' or 1=1")).status, 404);
  assert.equal((await pedir(huella(r.codigo))).status, 404, 'the digest is not the link');
  await admin.from('enlaces').update({ caduca_at: new Date(0).toISOString() }).eq('huella', huella(r.codigo));
  assert.equal((await pedir(r.codigo)).status, 404, 'expired');
});

test('solo la oficina de la cadena abre y anula enlaces, y nadie responde por otro lado', async () => {
  const r = await reclamada();
  const p = { de: 'P', lineas: r.lineas(1, 3) };
  const anon = createClient(URL, ANON, { auth: { persistSession: false } });
  for (const q of [a.marta, b.ana, anon]) {
    assert.ok((await q.rpc('crear_enlace', { caso: r.id, resumen: huella('otro') })).error);
    assert.ok((await q.rpc('anular_enlaces', { caso: r.id })).error);
    assert.ok((await q.rpc('aceptar_respuesta', { caso: r.id, vista: new Date().toISOString() })).error);
  }
  for (const q of [a.ana, anon]) {
    assert.ok((await q.rpc('ver_enlace', { resumen: huella(r.codigo) })).error);
    assert.ok((await q.rpc('responder_enlace', { resumen: huella(r.codigo), p })).error);
    assert.ok((await q.rpc('caso_de_enlace', { resumen: huella(r.codigo) })).error);
    assert.ok((await q.from('enlaces').select('*')).error);
  }
  assert.equal((await a.ana.rpc('anular_enlaces', { caso: r.id })).error, null);
  assert.equal((await pedir(r.codigo)).status, 404);
  assert.equal((await r.dar(1, 3)).status, 404);
});

test('una respuesta incompleta o imposible no se guarda', async () => {
  const r = await reclamada();
  for (const [uno, tres] of [[1, 4], [-1, 3], [null, 3], ['1', 3]]) assert.equal((await r.dar(uno, tres)).status, 400);
  assert.equal((await r.dar(1, 3, { lineas: r.lineas(1, 3).slice(1) })).status, 400, 'a line is missing');
  assert.equal((await r.dar(1, 3, { lineas: [...r.lineas(1, 3).slice(1), { linea_id: r.e.lineas[2].id, aceptada: 0, motivo: 'x' }] })).status, 400, 'a line nobody claims');
  assert.equal((await r.dar(1, 2, { lineas: r.lineas(1, 2).map((l) => ({ ...l, motivo: ' ' })) })).status, 400, 'no reason');
  assert.equal((await r.dar(1, 3, { de: ' ' })).status, 400);
  assert.equal((await r.dar(1, 3, { fotos: [Buffer.from('<svg/>').toString('base64')] })).status, 400, 'not a photo');
  assert.equal((await r.ver()).respuesta_at, null);
});

test('la oficina acepta lo que vio, y la reclamación queda por esa cantidad', async () => {
  const r = await reclamada();
  const v = await r.dar(1, 1);
  assert.deepEqual([v.status, v.estado, v.respuesta.importe], [200, 'respondida', 15]);
  const antes = (await r.ver()).respuesta_at;
  assert.equal((await r.dar(0, 2)).respuesta.importe, 20, 'they can change it meanwhile');
  assert.match((await a.ana.rpc('aceptar_respuesta', { caso: r.id, vista: antes })).error.message, /ha cambiado/);
  assert.match((await a.ana.rpc('insistir_caso', { caso: r.id, vista: antes })).error.message, /ha cambiado/);
  const { respuesta_at: vista } = await r.ver();
  for (let i = 0; i < 2; i++) assert.equal((await a.ana.rpc('aceptar_respuesta', { caso: r.id, vista })).error, null, 'safe to repeat');
  const c = await r.ver();
  assert.deepEqual([c.estado, c.importe, c.reclamado, c.respuesta_ref], ['prometida', 20, 35, 'R-1']);
  assert.equal((await r.dar(1, 3)).status, 409, 'settled');
  const despues = await pedir(r.codigo);
  assert.deepEqual([despues.estado, despues.importe, despues.pactado], ['aceptada', 35, 20]);
  const { data } = await admin.from('hechos').select('tipo').eq('entidad_id', r.id).order('id');
  assert.deepEqual(data.map((h) => h.tipo), ['caso_abierto', 'caso_redactado', 'enlace_creado', 'caso_enviada', 'caso_respondida', 'caso_respondida', 'caso_prometida']);
  // Turned down later, it starts over from what was asked for.
  for (const a_ of ['rechazada', 'por_aprobar']) assert.equal((await a.ana.rpc('mover_caso', { caso: r.id, a: a_ })).error, null);
  const otra = await r.ver();
  assert.deepEqual([otra.importe, otra.reclamado, otra.respuesta_at, otra.respuesta_importe, otra.caso_lineas[0].aceptada], [35, null, null, null, null]);
  assert.equal((await pedir(r.codigo)).status, 404);
});

test('si no aceptan nada no hay qué aceptar; se insiste y responden otra vez', async () => {
  const r = await reclamada();
  await r.dar(0, 0);
  const { respuesta_at: vista, respuesta_como } = await r.ver();
  assert.equal(respuesta_como, null);
  assert.match((await a.ana.rpc('aceptar_respuesta', { caso: r.id, vista })).error.message, /no aceptan/);
  for (let i = 0; i < 2; i++) assert.equal((await a.ana.rpc('insistir_caso', { caso: r.id, vista })).error, null);
  const v = await pedir(r.codigo);
  assert.deepEqual([v.estado, v.insistida, v.lineas[0].motivo], ['abierta', true, 'No']);
  assert.equal((await r.dar(1, 3)).estado, 'respondida');
  assert.equal((await r.ver()).caso_lineas.find((l) => l.linea_id === r.e.lineas[1].id).motivo, '', 'nothing to explain when it is all accepted');
});

test('responder antes de que la oficina diga que lo envió la da por enviada', async () => {
  const r = await reclamada({ enviar: false });
  assert.equal((await r.dar(1, 3)).estado, 'respondida');
  const c = await r.ver();
  assert.equal(c.estado, 'enviada');
  assert.ok(c.aprobada_por && c.enviada_at);
  assert.equal((await a.ana.rpc('mover_caso', { caso: r.id, a: 'enviada', texto_cuerpo: 'x' })).error, null, 'and saying it later changes nothing');
  assert.ok((await r.ver()).respuesta_at);
});

test('las fotos del proveedor no se duplican, tienen un tope y solo las ve la oficina', async () => {
  const r = await reclamada();
  const jpeg = () => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), randomBytes(50)]).toString('base64');
  const fotos = [jpeg(), jpeg()];
  await r.dar(1, 3, { fotos });
  const v = await r.dar(1, 3, { fotos });
  assert.equal(v.fotos.filter((f) => f.tipo === 'respuesta').length, 2);
  assert.equal((await fetch(v.fotos.at(-1).url)).status, 200);
  assert.equal((await r.dar(1, 3, { fotos: [jpeg(), jpeg(), jpeg(), jpeg()] })).status, 400, 'three at a time');
  assert.equal((await r.dar(1, 3, { fotos: [jpeg(), jpeg(), jpeg()] })).status, 200);
  assert.equal((await r.dar(1, 3, { fotos: [jpeg(), jpeg()] })).status, 400, 'six in all');
  const ve = async (q) => (await q.from('fotos').select('ruta').eq('caso_id', r.id)).data.length;
  assert.deepEqual([await ve(a.ana), await ve(a.marta), await ve(b.ana)], [5, 0, 0]);
  const { data } = await a.ana.from('fotos').select('ruta').eq('caso_id', r.id).limit(1).single();
  assert.equal((await a.ana.storage.from('fotos').download(data.ruta)).error, null);
});

test('la oficina busca en todo el histórico y nadie más', async () => {
  const c = await cliente('historico');
  const hace = (n) => new Date(Date.now() - n * 86_400_000).toISOString();
  const vieja = entrega({
    numero: 'ALB-0071', iniciada_at: hace(200), cerrada_at: hace(200),
    lineas: [
      linea({ nombre: 'Jamón cocido', ean: '8412345678904', lote: 'L-22 60', contado: 8, danado: 1, lotes: [{ id: randomUUID(), lote: 'ZZ-9', caducidad: dia(-190), cajas: 2 }] }),
      linea({ nombre: 'Lima', importe: 30 }),
    ],
  });
  const nueva = entrega({ proveedor: 'Lácteos Coval', numero: 'B-2', lineas: [linea({ nombre: 'Yogur', lote: '', importe: null })] });
  const norte = entrega({ numero: 'N-1' });
  for (const [quien, e] of [[c.marta, vieja], [c.marta, nueva], [c.luis, norte], [c.marta, entrega({ estado: 'en_curso', cerrada_at: null })]]) assert.equal((await guardar(quien, e)).error, null);
  const buscar = async (x = {}, quien = c.ana) => {
    const { data, error } = await quien.rpc('historico', { desde: dia(-365), hasta: dia(1), ...x });
    assert.equal(error, null);
    return data;
  };
  const ids = async (x) => (await buscar(x)).map((e) => e.id);

  assert.deepEqual(new Set(await ids()), new Set([vieja.id, nueva.id, norte.id]), 'only closed ones');
  assert.deepEqual(await ids({ desde: dia(-30) }).then((x) => x.includes(vieja.id)), false);
  for (const texto of ['ALB 0071', 'jamon', '8412345678904', 'l2260', 'zz9']) assert.deepEqual(await ids({ texto }), [vieja.id], texto);
  assert.deepEqual(await ids({ texto: 'lacteos' }), [nueva.id]);
  assert.deepEqual(await ids({ en_tienda: c.norte }), [norte.id]);
  assert.deepEqual(await ids({ solo_incidencias: true }), [vieja.id]);
  assert.deepEqual(await ids({ texto: '%' }), [], 'nothing is a wildcard');

  const [v] = await buscar({ texto: 'zz9' });
  assert.deepEqual([v.coincide, v.lineas, v.incidencias, v.importe, v.total], ['Jamón cocido · lote ZZ-9', 2, 1, 150, 1]);
  assert.equal((await buscar({ texto: 'frutas' }))[0].coincide, null);
  assert.equal((await buscar({ texto: 'coval' }))[0].importe, null, 'an amount that is not known is not made up');
  const una = await buscar({ tope: 1 });
  assert.deepEqual([una.length, una[0].total], [1, 3]);

  assert.deepEqual(await buscar({}, c.marta), []);
  assert.ok((await buscar({ tope: 300 }, a.ana)).every((e) => [a.centro, a.norte].includes(e.tienda_id)), 'only their own chain');
  assert.deepEqual(await buscar({ en_tienda: c.centro }, a.ana), [], 'nor by asking for the store of another');
  const anon = createClient(URL, ANON, { auth: { persistSession: false } });
  assert.ok((await anon.rpc('historico', { desde: dia(-1), hasta: dia(1) })).error);
  for (const fn of ['movimientos', 'recibidas']) assert.ok((await c.ana.rpc(fn, fn === 'recibidas' ? { desde: dia(-1), hasta: dia(1), en_tienda: null } : {})).error, `${fn} is not for the app`);
});

test('los datos de un periodo cuadran con sus entregas', async () => {
  const c = await cliente('datos');
  const ayer = new Date(Date.now() - 86_400_000).toISOString();
  const mala = entrega({ cerrada_at: ayer, iniciada_at: ayer, lineas: [linea({ caducidad: dia(1), contado: 8 }), linea({ nombre: 'Mango', caducidad: null })] });
  const buena = entrega({ proveedor: 'Lácteos Coval', numero: 'B-2', lineas: [linea({ nombre: 'Yogur', importe: null, precio: null })] });
  for (const e of [mala, buena]) assert.equal((await guardar(c.marta, e)).error, null);
  await c.marta.rpc('responder_lote', { p: { id: randomUUID(), tarea_id: null, linea_id: mala.lineas[0].id, lote_id: null, cuantas: 3, en: 'cajas', que: 'tirar', descuento: null, at: new Date().toISOString() } });
  const ver = async (x = {}, quien = c.ana) => (await quien.rpc('datos_historico', { desde: dia(-3), hasta: dia(1), ...x })).data;

  const d = await ver();
  assert.deepEqual([d.entregas, d.incidencias, d.comprado, d.sin_importe], [2, 1, 240, 1]);
  assert.deepEqual([d.tirado, d.reclamado, d.cobrado], [36, 0, 0], 'nothing has been sent yet');
  assert.deepEqual(d.productos, [{ nombre: 'Aguacate', veces: 1, cajas: 2 }]);
  assert.deepEqual(d.proveedores.map((p) => [p.proveedor, p.entregas, p.incidencias, p.comprado]), [['Frutas Sol', 1, 1, 240], ['Lácteos Coval', 1, 0, 0]]);
  assert.equal(d.meses.reduce((t, m) => t + m.comprado, 0), 240);
  assert.equal(d.meses.reduce((t, m) => t + m.tirado, 0), 36);

  const [k] = await caso(mala.id);
  await admin.from('casos').update({ estado: 'cobrada', enviada_at: ayer, reclamado: 24, importe: 12 }).eq('id', k.id);
  const e = await ver();
  assert.deepEqual([e.reclamado, e.cobrado], [24, 12], 'what was asked for at first and what came back');
  assert.deepEqual([e.proveedores[0].reclamado, e.proveedores[0].cobrado], [24, 12]);

  const norte = await ver({ en_tienda: c.norte });
  assert.deepEqual([norte.entregas, norte.comprado, norte.tirado, norte.meses, norte.proveedores], [0, 0, 0, [], []]);
  assert.equal((await ver({}, c.marta)).entregas, 0, 'store staff get no figures');
  const ajena = await ver({ en_tienda: c.centro }, a.ana);
  assert.deepEqual([ajena.entregas, ajena.tirado, ajena.productos], [0, 0, []], 'another chain');
});

const mide = (x) => ({ id: randomUUID(), sustituye: null, tienda_id: null, tipo: 'temperatura', nombre: 'Lácteos', instrucciones: '', minimo: null, maximo: 8, cada: 'dia', veces: 2, dias: [1, 2, 3, 4, 5, 6, 7], ...x });
const anota = (control, x) => ({ id: randomUUID(), control_id: control.id, entrega_id: null, corrige: null, valor: null, bien: null, accion: null, nota: '', at: new Date().toISOString(), fotos: [], ...x });

test('los controles los pone la oficina y cambiarlos no toca lo anotado', async () => {
  const c = await cliente('controles');
  const uno = mide({ tienda_id: c.centro });
  assert.ok((await c.marta.rpc('guardar_controles', { p: [uno] })).error, 'the store does not set its own');
  assert.ok((await a.ana.rpc('guardar_controles', { p: [uno] })).error, 'nor does another chain');
  for (let i = 0; i < 2; i++) assert.equal((await c.ana.rpc('guardar_controles', { p: [uno] })).error, null);
  const r = anota(uno, { valor: 7 });
  assert.equal((await c.marta.rpc('guardar_registro', { p: r })).error, null);

  const dos = mide({ sustituye: uno.id, tienda_id: c.norte, maximo: 5 });
  for (let i = 0; i < 2; i++) assert.equal((await c.ana.rpc('guardar_controles', { p: [dos] })).error, null);
  const { data: filas } = await c.ana.from('controles').select('id, serie, tienda_id, maximo, hasta').order('hasta', { nullsFirst: false });
  assert.deepEqual(filas.map((f) => [f.id, f.serie, f.tienda_id, Number(f.maximo), f.hasta !== null]), [[uno.id, uno.id, c.centro, 8, true], [dos.id, uno.id, c.centro, 5, false]]);
  assert.match((await c.ana.rpc('guardar_controles', { p: [mide({ sustituye: uno.id })] })).error.message, /otra persona/);
  // Written down without coverage before the change arrived: it goes by the limit it was seen with.
  const tarde = anota(uno, { valor: 7 });
  assert.equal((await c.marta.rpc('guardar_registro', { p: tarde })).error, null);
  assert.deepEqual((await c.marta.from('registros').select('bien')).data, [{ bien: true }, { bien: true }]);
  assert.deepEqual((await c.luis.from('controles').select('id')).data, [], 'the other store does not see them');

  assert.ok((await c.marta.rpc('quitar_control', { control: dos.id })).error);
  assert.equal((await c.ana.rpc('quitar_control', { control: dos.id })).error, null);
  assert.equal((await c.ana.from('controles').select('id').is('hasta', null)).data.length, 0);
  assert.ok((await c.ana.rpc('guardar_controles', { p: [mide({ tienda_id: c.centro, minimo: 9 })] })).error, 'a limit nothing can meet');
});

test('un registro no se cambia ni se borra: se corrige al lado, y un fallo lo mira otra persona', async () => {
  const c = await cliente('registros');
  const k = mide({ tienda_id: c.centro });
  const hecho = mide({ tienda_id: c.centro, tipo: 'hecho', nombre: 'Suelos', maximo: null, veces: 1 });
  await c.ana.rpc('guardar_controles', { p: [k, hecho] });
  const malo = anota(k, { valor: 9.44, bien: true, accion: 'mover', at: new Date(Date.now() + 9e6).toISOString(), fotos: [{ id: randomUUID(), tipo: 'control', ruta: `${c.cadena.id}/${c.centro}/x.jpg` }] });
  for (let i = 0; i < 2; i++) assert.equal((await c.marta.rpc('guardar_registro', { p: malo })).error, null);
  const ver = async (cual) => (await c.marta.from('registros').select('*, fotos(tipo)').eq('id', cual).single()).data;
  const m = await ver(malo.id);
  assert.deepEqual([Number(m.valor), m.bien, m.accion, m.fotos], [9.4, false, 'mover', [{ tipo: 'control' }]], 'the limit decides, not the phone');
  assert.ok(Date.parse(m.ocurrido_at) <= Date.now() + 2_000, 'nothing is written in the future');

  assert.ok((await c.luis.rpc('guardar_registro', { p: anota(k, { valor: 3 }) })).error, 'another store');
  assert.ok((await c.ana.rpc('guardar_registro', { p: anota(k, { valor: 3 }) })).error, 'the office is not there to see it');
  for (const x of [{}, { valor: 400 }]) assert.ok((await c.marta.rpc('guardar_registro', { p: anota(k, x) })).error);
  assert.ok((await c.marta.rpc('guardar_registro', { p: anota(hecho) })).error, 'done or not has to be said');
  for (const op of [c.marta.from('registros').update({ valor: 3 }).eq('id', malo.id), c.marta.from('registros').delete().eq('id', malo.id), c.ana.from('controles').delete().eq('id', k.id)]) assert.ok((await op).error);

  assert.ok((await c.marta.rpc('guardar_registro', { p: anota(k, { valor: 4, corrige: malo.id }) })).error, 'without saying why');
  const arreglo = anota(k, { valor: 4, corrige: malo.id, nota: 'Leí mal' });
  assert.equal((await c.ana.rpc('guardar_registro', { p: arreglo })).error, null);
  const n = await ver(arreglo.id);
  assert.deepEqual([n.ocurrido_at, n.bien, n.corrige], [m.ocurrido_at, true, malo.id], 'it talks about the same moment');
  assert.equal(Number((await ver(malo.id)).valor), 9.4);

  const mirar = (quien, registro) => quien.rpc('revisar_registro', { registro, nota: 'Visto' });
  assert.ok((await mirar(c.marta, malo.id)).error, 'nobody signs their own');
  const { data: perfiles } = await admin.from('perfiles').select('id, nombre').eq('cadena_id', c.cadena.id);
  const marta = perfiles.find((x) => x.nombre === 'Marta').id;
  await admin.from('perfiles').update({ rol: 'encargado' }).eq('id', marta);
  assert.ok((await mirar(c.marta, malo.id)).error, 'not even running the store');
  assert.ok((await mirar(a.ana, malo.id)).error);
  assert.equal((await mirar(c.ana, malo.id)).error, null);
  assert.equal((await ver(malo.id)).revision, 'Visto');

  const cierre = (quien, d) => quien.rpc('marcar_cierre', { p: { tienda_id: c.centro, dia: d, cerrada: true } });
  assert.ok((await cierre(c.luis, dia(-1))).error);
  assert.ok((await cierre(c.marta, dia(3))).error, 'a day that has not come');
  for (let i = 0; i < 2; i++) assert.equal((await cierre(c.marta, dia(-1))).error, null);
  assert.equal((await c.marta.from('cierres').select('dia')).data.length, 1);
});

test('cada uno descarga lo suyo, sin importes para la tienda', async () => {
  const c = await cliente('descarga');
  const e = entrega({ proveedor: 'Lácteos Coval', numero: 'LC 77', impuestos: [{ tipo: 4, base: 240, cuota: 9.6 }], total: 249.6, lineas: [linea({ nombre: 'Yogur', lote: 'Y-1', caducidad: dia(2), contado: 8 }), linea({ nombre: 'Leche', lote: 'L-2', caducidad: dia(3) })] });
  const otra = entrega({ proveedor: 'Huertas', numero: 'H1', lineas: [linea({ nombre: 'Tomate', lote: 'T-1', importe: null, precio: null })] });
  for (const x of [e, otra]) assert.equal((await guardar(c.marta, x)).error, null);
  const da = { id: randomUUID(), tarea_id: null, linea_id: e.lineas[0].id, lote_id: null, cuantas: 3, en: 'cajas', que: 'donar', descuento: null, entidad: 'Banco de Alimentos', at: new Date().toISOString() };
  assert.equal((await c.marta.rpc('responder_lote', { p: da })).error, null);
  const { data: [prov] } = await admin.from('proveedores').select('id, nombre').eq('cadena_id', c.cadena.id).eq('nombre', 'Lácteos Coval');
  assert.ok((await c.marta.rpc('guardar_proveedor', { p: { id: prov.id, nif: 'x' } })).error, 'only the office');
  assert.equal((await c.ana.rpc('guardar_proveedor', { p: { id: prov.id, correo: 'a@example.com', nif: 'b123', direccion: 'Calle 1' } })).error, null);
  assert.equal((await c.ana.rpc('guardar_proveedor', { p: { id: prov.id, correo: 'b@example.com' } })).error, null);
  assert.deepEqual((await c.ana.from('proveedores').select('email, nif, direccion').eq('id', prov.id).single()).data, { email: 'b@example.com', nif: 'B123', direccion: 'Calle 1' }, 'what is not sent stays');
  const k = mide({ tienda_id: c.centro });
  await c.ana.rpc('guardar_controles', { p: [k] });
  await c.marta.rpc('guardar_registro', { p: anota(k, { valor: 9, accion: 'tirar', entrega_id: e.id }) });

  const baja = (quien, paquete, x = {}) => quien.rpc('descarga', { paquete, desde: dia(-2), hasta: dia(1), en_tienda: c.centro, ...x });
  const { data: d, error } = await baja(c.ana, 'inspeccion');
  assert.equal(error, null);
  assert.deepEqual(d.recibido.map((l) => [l.proveedor, l.direccion, l.nombre, l.lote, l.cuantas]).sort(), [['Huertas', '', 'Tomate', 'T-1', 10], ['Lácteos Coval', 'Calle 1', 'Leche', 'L-2', 10], ['Lácteos Coval', 'Calle 1', 'Yogur', 'Y-1', 8]].sort());
  assert.deepEqual(d.salidas.map((s) => [s.nombre, s.lote, s.que, s.cuantas, s.detalle]), [['Yogur', 'Y-1', 'donar', 3, 'Banco de Alimentos']]);
  assert.deepEqual([d.controles.length, d.registros.length, d.registros[0].numero, Object.values(d.personas)], [1, 1, 'LC 77', ['Marta']]);
  assert.ok(!/importe|euros|precio|total|coste/.test(JSON.stringify(d)), 'no amounts');
  for (const texto of ['lacteos', 'LC77', 'y1', 'yogur']) {
    const { data: t } = await baja(c.ana, 'inspeccion', { texto });
    assert.ok(t.recibido.some((l) => l.lote === 'Y-1') && !t.recibido.some((l) => l.lote === 'T-1'), texto);
    assert.deepEqual([t.salidas.length, t.registros.length, t.controles.length], [1, 0, 0], texto);
  }

  const { data: g } = await baja(c.ana, 'gestoria', { en_tienda: null });
  const de = (n) => g.entregas.find((x) => x.numero === n);
  assert.deepEqual([de('LC 77').nif, de('LC 77').total, de('LC 77').impuestos[0].cuota, de('LC 77').completo, de('H1').completo, g.tienda], ['B123', 249.6, 9.6, true, false, 'Todas las tiendas']);
  const { data: w } = await baja(c.ana, 'desperdicio');
  assert.deepEqual(w.movimientos.map((m) => [m.que, m.euros, m.cuantas, m.kilos, m.detalle]), [['donado', 36, 3, 12, 'Banco de Alimentos']]);

  for (const p of ['inspeccion', 'gestoria', 'desperdicio']) assert.ok((await baja(c.marta, p)).error, `staff: ${p}`);
  const { data: marta } = await admin.from('perfiles').update({ rol: 'encargado' }).eq('cadena_id', c.cadena.id).eq('nombre', 'Marta').select('id');
  assert.equal(marta.length, 1);
  assert.equal((await baja(c.marta, 'inspeccion')).error, null, 'whoever runs the store can show it');
  assert.ok((await baja(c.marta, 'inspeccion', { en_tienda: c.norte })).error);
  for (const p of ['gestoria', 'desperdicio']) assert.ok((await baja(c.marta, p)).error);
  assert.ok((await baja(a.ana, 'inspeccion')).error, 'another chain');
  assert.ok((await baja(c.ana, 'inspeccion', { en_tienda: null })).error, 'it is about one store');
  assert.ok((await baja(c.ana, 'otra cosa')).error);
  const anon = createClient(URL, ANON, { auth: { persistSession: false } });
  assert.ok((await baja(anon, 'gestoria')).error);
  assert.equal((await admin.from('hechos').select('id').eq('cadena_id', c.cadena.id).eq('tipo', 'descarga')).data.length, 8, 'who downloaded what stays written');

  for (const [p, b] of [['inspeccion', false], ['inspeccion', true], ['gestoria', false], ['desperdicio', false]]) {
    const n = DESCARGA_DIAS(p, b);
    assert.equal((await admin.rpc('descarga_dias', { paquete: p, buscando: b })).data, n, 'the phone and the database agree');
    const x = { hasta: dia(0), texto: b ? 'yogur' : '' };
    assert.equal((await baja(c.ana, p, { ...x, desde: dia(-n + 1) })).error, null);
    assert.ok((await baja(c.ana, p, { ...x, desde: dia(-n) })).error);
  }
});
