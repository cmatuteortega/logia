// What is missing from the checks of a store, who looks at what failed, and the files that come out.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { strFromU8, unzipSync } from 'fflate';

// The app imports without extension, as Vite likes it.
registerHooks({ resolve: (e, ctx, sig) => (/\/src\//.test(ctx.parentURL ?? '') && !/node_modules/.test(ctx.parentURL) && /^\.{1,2}\//.test(e) && !/\.\w+$/.test(e) ? sig(`${e}.ts`, ctx) : sig(e, ctx)) });
const { faltan, huecosDe, porMirar, puedeMirar, rondaDe } = await import('../src/datos/controles.ts');
const { avisos, derivar } = await import('../src/datos/logica.ts');
const { libro } = await import('../src/archivos/excel.ts');
const { hojasDesperdicio, hojasGestoria, nombresFotos } = await import('../src/archivos/oficina.ts');
const { legible, pdfInspeccion } = await import('../src/archivos/inspeccion.ts');
const { DemasiadasFotos, preparar } = await import('../src/archivos/index.ts');
const { AJUSTES } = await import('../supabase/functions/_shared/reglas.ts');

const TODOS = [1, 2, 3, 4, 5, 6, 7];
const control = (id, x) => ({ id, serie: id, tienda_id: 't', tipo: 'temperatura', nombre: id, instrucciones: '', minimo: null, maximo: 4, cada: 'dia', veces: 1, dias: TODOS, desde: '2026-11-01', hasta: null, ...x });
let n = 0;
const registro = (control_id, dia, x) => ({
  id: `r${++n}`, tienda_id: 't', control_id, entrega_id: null, valor: 3, bien: true, accion: null, nota: '', corrige: null, creado_por: 'm', ocurrido_at: `${dia}T10:00:00Z`,
  recibido_at: `${dia}T10:00:05Z`, revisado_por: null, revisado_at: null, revision: '', fotos: [], ...x,
});
const con = (x) => ({ controles: [], registros: [], cierres: [], ...x });
const dias = (d, desde, hasta, hoy = '2026-12-31') => huecosDe(d, 't', desde, hasta, hoy).map((h) => `${h.hasta} ${h.control.id} ${h.hechas.length}/${h.deben}`);

test('lo que no se anotó se ve, y no cuenta ni hoy, ni el día que se puso, ni con la tienda cerrada', () => {
  const c = control('frio', { veces: 2, desde: '2026-12-26' });
  const d = con({
    controles: [c],
    registros: [registro('frio', '2026-12-27'), registro('frio', '2026-12-27'), registro('frio', '2026-12-28')],
    cierres: [{ tienda_id: 't', dia: '2026-12-29', cerrada: true }, { tienda_id: 't', dia: '2026-12-30', cerrada: false }, { tienda_id: 'otra', dia: '2026-12-28', cerrada: true }],
  });
  assert.deepEqual(dias(d, '2026-12-01', '2026-12-31'), ['2026-12-30 frio 0/2', '2026-12-28 frio 1/2']);
  assert.deepEqual(dias(con({ controles: [control('l', { dias: [1] })] }), '2026-12-21', '2026-12-31'), ['2026-12-28 l 0/1', '2026-12-21 l 0/1'], 'only on its days');
});

test('cambiar un control no borra los huecos de antes ni los inventa', () => {
  const vieja = control('a', { veces: 1, hasta: '2026-12-29' });
  const nueva = control('b', { serie: 'a', veces: 2, desde: '2026-12-29' });
  const d = con({ controles: [vieja, nueva], registros: [registro('a', '2026-12-27'), registro('b', '2026-12-29'), registro('a', '2026-12-30')] });
  // The one of the 30th was written on a phone that had not heard of the change yet: it is still the same check.
  assert.deepEqual(dias(d, '2026-12-27', '2026-12-30'), ['2026-12-30 b 1/2', '2026-12-29 b 1/2', '2026-12-28 a 0/1']);
  assert.deepEqual(dias(con({ controles: [control('q', { hasta: '2026-12-29' })] }), '2026-12-28', '2026-12-31'), ['2026-12-28 q 0/1'], 'taken away: it stops being asked for');
});

test('lo de la semana y lo del mes faltan cuando se acaban', () => {
  const d = con({ controles: [control('s', { cada: 'semana' }), control('m', { cada: 'mes' }), control('e', { cada: 'entrega' })], registros: [registro('s', '2026-12-15')] });
  // 14-20 December has its record; November was not whole when they were set.
  assert.deepEqual(dias(d, '2026-12-14', '2026-12-31'), ['2026-12-27 s 0/1']);
  assert.deepEqual(dias(d, '2026-12-14', '2026-12-31', '2027-01-04'), ['2026-12-31 m 0/1', '2026-12-27 s 0/1']);
  assert.deepEqual(rondaDe(d, 't', '2026-12-31').map((t) => [t.control.id, t.hasta, faltan(t)]), [['m', '2026-12-31', 1], ['s', '2027-01-03', 1]]);
});

test('un fallo se queda por mirar aunque se corrija, y nadie mira el suyo', () => {
  const malo = registro('a', '2026-12-30', { valor: 9, bien: false });
  const arreglo = registro('a', '2026-12-30', { corrige: malo.id, nota: 'Leí mal' });
  const d = con({ controles: [control('a')], registros: [malo, registro('a', '2026-12-29')] });
  assert.deepEqual(porMirar(d).map((r) => r.id), [malo.id]);
  const corregido = { ...d, registros: [...d.registros, arreglo] };
  assert.deepEqual(porMirar(corregido).map((r) => r.id), [arreglo.id], 'a figure put right still has to be looked at');
  assert.deepEqual(porMirar({ ...d, registros: [malo, { ...arreglo, revisado_at: 'x' }] }), []);
  const encargado = { id: 'e', encargado: true, tienda_id: 't' };
  assert.deepEqual([puedeMirar(encargado, malo), puedeMirar({ ...encargado, id: 'm' }, malo), puedeMirar({ ...encargado, tienda_id: 'n' }, malo), puedeMirar({ id: 'x', tienda_id: 't' }, malo), puedeMirar({ id: 'm', oficina: true }, malo)], [true, false, false, false, true]);
});

test('lo anotado sin cobertura se ve al momento, y el límite lo pone el control', () => {
  const base = { entregas: [], roturas: [], productos: [], casos: [], recuentos: [], tareas: [], lotes: [], relevos: [], panel: [], esperadas: [], subidas: [], tiendas: { t: 'Centro' }, personas: { m: 'Marta' }, ajustes: AJUSTES, ...con({ controles: [control('a', { nombre: 'Lácteos', veces: 2 })] }) };
  const marta = { id: 'm', nombre: 'Marta', oficina: false, tienda_id: 't' };
  const ana = { id: 'o', nombre: 'Ana', oficina: true, tienda_id: null };
  const at = new Date().toISOString();
  const op = (rpc, args) => ({ rpc, args, creada_at: at });
  const p = { id: 'x', control_id: 'a', entrega_id: null, corrige: null, valor: 9, bien: true, accion: 'mover', nota: '', at, fotos: [] };
  const d = derivar(base, [], [op('guardar_registro', { p }), op('guardar_registro', { p })], marta);
  assert.deepEqual(d.registros.map((r) => [r.id, r.bien, r.accion, r.recibido_at]), [['x', false, 'mover', null]], 'whatever the phone said, 9 °C is not fine, and twice is once');
  const cola = { pendientes: 0, bloqueados: 0, errores: 0, online: true, atascada: false, rechazados: [] };
  const titulos = (datos, u) => avisos(datos, u, cola).filter((a) => a.porHacer).map((a) => a.titulo);
  assert.deepEqual(titulos(d, marta), ['Anotar Lácteos']);
  assert.deepEqual(titulos(d, ana), ['Lácteos: 9 °C']);
  const visto = derivar(base, [], [op('guardar_registro', { p }), op('revisar_registro', { registro: 'x', nota: '' })], marta);
  assert.deepEqual(titulos(visto, ana), []);
});

const hoja = (datos, i) => strFromU8(unzipSync(datos)[`xl/worksheets/sheet${i}.xml`]);
const entrega = (x) => ({ id: 'e', tienda: 'Centro', proveedor: 'Sol & Cía <SL>', nif: 'B1', numero: 'A/1', fecha: '30/12/2026', recibida_at: '2026-12-30T10:00:00Z', sumado: 100, completo: true, impuestos: [{ tipo: 4, base: 100, cuota: 4 }], total: 104, reclamado: null, abonado: null, abono: '', fotos: [], ...x });
const cabecera = { cadena: 'Ribera', tienda: 'Centro', por: 'Ana', hecha_at: '2026-12-31T10:00:00Z' };
const pedido = (paquete, x) => ({ paquete, desde: '2026-12-01', hasta: '2026-12-31', tienda_id: 't', texto: '', ...x });

test('el Excel lleva números y fechas de verdad, y nada se ejecuta', () => {
  const d = { ...cabecera, paquete: 'gestoria', entregas: [entrega(), entrega({ proveedor: '=1+1', impuestos: [], completo: false, total: null, abonado: 12, abono: 'F-1' })] };
  const datos = libro(hojasGestoria(d, null));
  const x = hoja(datos, 1);
  assert.ok(x.includes('Sol &amp; Cía &lt;SL&gt;') && !x.includes('<f>'), 'a name that looks like a formula is only text');
  assert.ok(x.includes('<v>46386</v>'), '30 December 2026 as a spreadsheet counts it');
  assert.ok(x.includes('<v>104</v>'));
  assert.ok(x.includes('El albarán no desglosa el IVA; hay líneas sin importe'), 'what is not known is said');
  assert.equal((hoja(datos, 2).match(/<row /g) ?? []).length, 2);
  assert.equal((hoja(datos, 3).match(/<row /g) ?? []).length, 2);
});

test('el desperdicio se suma por mes y tienda, sin contar dos veces lo rebajado', () => {
  const m = (que, euros, x) => ({ tienda: 'Centro', at: '2026-12-30T10:00:00Z', que, euros, nombre: 'Leche', lote: 'L', caducidad: null, cuantas: 1, en: 'cajas', kilos: null, descuento: null, detalle: '', ...x });
  const [meses, detalle] = hojasDesperdicio({ ...cabecera, paquete: 'desperdicio', movimientos: [m('tirado', 10, { kilos: 2 }), m('tirado', null), m('rebajado', 50), m('salvado', 40), m('donado', 5), m('tirado', 7, { at: '2026-11-30T23:30:00Z' })] });
  // The last one was already December in Madrid.
  assert.deepEqual(meses.filas, [['2026-12', 'Centro', 17, 5, 40, 0, 2, 0, 1, 3]]);
  assert.equal(detalle.filas.length, 6);
  assert.equal(detalle.filas[4][11], 'Sin anotar', 'given to nobody knows whom');
});

test('las fotos van en el paquete con el nombre que dice la hoja, y se dice cuál falta', async () => {
  const d = { ...cabecera, paquete: 'gestoria', entregas: [entrega({ fotos: ['a', 'b'] }), entrega({ fotos: ['c', 'd'] })] };
  assert.equal(new Set(nombresFotos(d).values()).size, 4, 'two notes that look the same do not step on each other');
  const bajar = async (ruta) => (ruta === 'd' ? null : new Blob([ruta]));
  const a = await preparar(d, pedido('gestoria'), bajar);
  assert.equal(a.nombre, 'alba-gestoria_Centro_2026-12-01_2026-12-31.zip');
  const dentro = unzipSync(a.datos);
  assert.equal(Object.keys(dentro).filter((k) => k.startsWith('fotos/')).length, 3);
  assert.match(strFromU8(dentro['FALTAN FOTOS.txt']), /2026-12-30 Sol/);
  await assert.rejects(preparar({ ...d, entregas: [entrega({ fotos: Array.from({ length: 201 }, (_, i) => `f${i}`) })] }, pedido('gestoria'), bajar), DemasiadasFotos);
});

test('el PDF de una inspección sale aunque no haya nada, y sin letras que no se lean', () => {
  const vacio = { ...cabecera, paquete: 'inspeccion', recibido: [], salidas: [], controles: [], registros: [], cierres: [], personas: {} };
  const malo = { ...registro('a', '2026-12-30', { valor: 9, bien: false }), fotos: 2, proveedor: null, numero: null };
  const lleno = { ...vacio, controles: [control('a', { instrucciones: 'Avisa' })], registros: [malo], cierres: [{ tienda_id: 't', dia: '2026-12-25', cerrada: true, creado_por: 'm' }], personas: { m: 'Marta' } };
  for (const [d, x] of [[vacio, {}], [lleno, {}], [vacio, { texto: 'L-1' }]]) assert.equal(strFromU8(pdfInspeccion(d, pedido('inspeccion', x)).subarray(0, 5)), '%PDF-');
  assert.equal(legible('−18 °C ≤ ñ «a» 😀 ő'), '-18 °C hasta  ñ «a» ? o');
});
