// What the phone works out by itself, without a server.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

// The app imports without extension, as Vite likes it.
registerHooks({ resolve: (e, ctx, sig) => (/^\.{1,2}\/.*\/?[\w-]+$/.test(e) && !/\.\w+$/.test(e) ? sig(`${e}.ts`, ctx) : sig(e, ctx)) });
const { alLeer, conPaginas, paginasPorLeer, lineaVacia } = await import('../src/datos/lectura.ts');
const { avisos, caducidades, lotesDe, recordatoriosDe, resumenDe } = await import('../src/datos/logica.ts');
const { AJUSTES } = await import('../supabase/functions/_shared/reglas.ts');

const dia = (n) => new Date(Date.now() + n * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });
const cola = { pendientes: 0, bloqueados: 0, errores: 0, online: true, atascada: false };
const marta = { id: 'm', nombre: 'Marta', oficina: false, tienda_id: 't' };
const linea = (x) => ({ ...lineaVacia(), esperado: 10, contado: 10, ...x });
const entrega = (x) => ({ id: 'e', tienda_id: 't', estado: 'cerrada', proveedor: 'Sol', iniciada_at: new Date().toISOString(), cerrada_at: new Date().toISOString(), lineas: [], fotos: [], creada_por: 'm', ...x });
const datos = (x) => ({ entregas: [], roturas: [], productos: [], casos: [], recuentos: [], tareas: [], lotes: [], relevos: [], controles: [], registros: [], cierres: [], panel: [], esperadas: [], tiendas: { t: 'Centro', n: 'Norte' }, personas: { l: 'Luis' }, ajustes: AJUSTES, ...x });
const tarea = (x) => ({ id: 'k', linea_id: null, lote_id: null, tienda_id: 't', producto_id: null, producto: 'Leche', dia: dia(0), estado: 'pendiente', quedan: null, en: 'cajas', accion: null, descuento: null, hecha_at: null, ...x });
const foto = (id, x) => ({ id, tipo: 'albaran', ...x });
const leido = (nombre) => ({ proveedor: 'Sol', numero: 'A', fecha: '', palets: null, impuestos: [], total: 50, historial: [], lineas: [{ ...linea({ nombre, confianza: 0.9 }) }] });

test('una página añadida suma sus líneas y no toca lo contado', () => {
  const vieja = entrega({ estado: 'por_leer', fotos: [foto('a')] });
  assert.deepEqual(paginasPorLeer(vieja).map((f) => f.id), ['a'], 'from the previous version');
  let e = { ...vieja, ...conPaginas(vieja, [foto('b')], true) };
  assert.deepEqual(paginasPorLeer(e).map((f) => f.id), ['a', 'b']);
  e = { ...e, ...alLeer(e, ['a', 'b'], leido('Lima')) };
  assert.equal(e.estado, 'en_curso');
  e.lineas[0].contado = 7;
  e = { ...e, ...conPaginas(e, [foto('c')], true) };
  assert.deepEqual(paginasPorLeer(e).map((f) => f.id), ['c'], 'what was read is not read again');
  e = { ...e, ...alLeer(e, ['c'], leido('Kiwi')) };
  assert.deepEqual(e.lineas.map((l) => [l.nombre, l.contado]), [['Lima', 7], ['Kiwi', null]]);
});

test('un lote se sigue hasta que alguien lo zanja', () => {
  const l = linea({ id: 'l', nombre: 'Leche', caducidad: dia(-1), lotes: [{ id: 'x', lote: 'B', caducidad: dia(3), cajas: 4 }] });
  const con = (tareas) => datos({ entregas: [entrega({ lineas: [l] })], tareas });
  assert.deepEqual(lotesDe(con([])).map((v) => [v.clave, v.cuantas, v.dias]), [['l', 6, -1], ['x', 4, 3]]);
  const hecha = (x) => tarea({ linea_id: 'l', estado: 'hecha', hecha_at: new Date().toISOString(), quedan: 3, ...x });
  assert.equal(lotesDe(con([hecha({ accion: 'rebajar' })])).length, 2);
  for (const x of [{ accion: 'tirar' }, { accion: 'donar' }, { quedan: 0 }, { accion: 'nada' }]) assert.deepEqual(lotesDe(con([hecha(x)])).map((v) => v.clave), ['x']);
  const [c] = caducidades(con([]));
  assert.equal(c.estado, 'Retirar');
  assert.ok(!c.detalle.includes('Centro'), 'only one store: its name says nothing');
  assert.equal(caducidades(datos({ entregas: [entrega({ lineas: [linea({ caducidad: dia(-8) })] })] })).length, 0);
});

test('en el inicio sale primero lo del turno anterior y nada que no pueda decidir quien mira', () => {
  const d = datos({
    ajustes: { ...AJUSTES, revisa: 'encargado' },
    relevos: [{ id: 'r', tienda_id: 't', texto: 'La cámara pita', creado_por: 'l', ocurrido_at: new Date().toISOString(), visto_por: null }],
    entregas: [entrega({ lineas: [linea({ id: 'l', nombre: 'Leche', contado: 8, caducidad: dia(1) })] })],
    tareas: [tarea({ linea_id: 'l' })],
  });
  const hacer = (u) => avisos(d, u, cola).filter((a) => a.porHacer).map((a) => a.titulo);
  assert.deepEqual(hacer(marta), ['Nota de Luis', '¿Cuántas quedan de Leche?']);
  assert.deepEqual(hacer({ ...marta, encargado: true }), ['Nota de Luis', '¿Cuántas quedan de Leche?', 'Discrepancia sin revisar']);
  assert.equal(resumenDe(d, marta, cola), 'Tienes una nota del turno anterior y una caducidad que mirar.');
  assert.equal(resumenDe(datos(), marta, cola), 'No hay nada pendiente.');
});

test('el móvil avisa por su cuenta el día que toca', () => {
  const d = datos({ entregas: [entrega({ lineas: [linea({ nombre: 'Leche', caducidad: dia(2) })] })] });
  const ahora = new Date();
  ahora.setHours(10, 0, 0, 0);
  const rs = recordatoriosDe(d, marta, 8, ahora);
  assert.deepEqual(rs.map((r) => r.titulo), ['Mañana caduca Leche', 'Hoy caduca Leche']);
  assert.ok(rs.every((r) => r.at > ahora && r.at.getHours() === 8));
  const oficina = recordatoriosDe(d, { ...marta, oficina: true, tienda_id: null }, 8, ahora);
  assert.deepEqual([...new Set(oficina.map((r) => [r.at.getDay(), r.ir].join()))], ['1,semana'], 'the owner, only the Monday summary');
});
