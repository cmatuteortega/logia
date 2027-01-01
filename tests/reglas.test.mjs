import assert from 'node:assert/strict';
import { test } from 'node:test';
import { accionesValidas, AJUSTES, cifrasRespaldadas, conEnlace, dentroDeLimite, DESCARGA_DIAS, descuadre, eanDeBarras, eanValido, elegirPeticiones, entradaValida, faltaLote, fechaIso, importeAceptado, impuestosValidos, LIMITES, limiteTexto, MARCA_ENLACE, PLANTILLAS, redactarAviso, redactarReclamacion, sugerenciasValidas } from '../supabase/functions/_shared/reglas.ts';

const l = (nombre, importe, x = {}) => ({
  nombre, ean: '', lote: '', caducidad: null, unidad: 'caja', esperado: 1, kilos: null, precio: null, importe, uds_caja: null, fresco: false, confianza: 1, ...x,
});

const pide = (lineas, historial = []) =>
  [...elegirPeticiones(lineas, historial)].sort((a, b) => a[0] - b[0]).map(([i, p]) => [i, p.tipo]);

test('el agente pide lo que falló, la fecha de lo fresco y contar algo caro', () => {
  const lineas = [l('Lima', 1), l('Mango', 90), l('Kiwi', 80, { fresco: true }), l('Pera', 70), l('Uva', 2, { confianza: 0.3 })];
  assert.deepEqual(pide(lineas), [[1, 'contar'], [2, 'caducidad'], [4, 'contar']]);
  const historial = [{ clave: 'lima', faltaron: 2, danadas: 0 }, { clave: 'pera', faltaron: 0, danadas: 3 }];
  assert.deepEqual(pide(lineas, historial), [[0, 'contar'], [2, 'caducidad'], [3, 'foto'], [4, 'contar']]);
  assert.match(elegirPeticiones(lineas, historial).get(0).motivo, /faltaron 2/);
});

test('lo de origen animal sin lote se pide antes que una fecha', () => {
  const lineas = [l('Lomo', 20, { animal: true }), l('Kiwi', 80, { fresco: true }), l('Queso', 90, { animal: true, lote: 'Q1' }), l('Huevos', 10, { animal: true, caducidad: '2027-01-20' }), l('Salmón', 5, { animal: true, fresco: true })];
  const p = elegirPeticiones(lineas, []);
  assert.deepEqual([...p].map(([i, x]) => [i, x.tipo]), [[2, 'contar'], [0, 'caducidad'], [3, 'caducidad']]);
  assert.match(p.get(0).motivo, /no trae lote ni fecha/);
  assert.match(p.get(3).motivo, /no trae el lote/);
  assert.ok(faltaLote({ animal: true, lote: ' ' }) && !faltaLote({ lote: '' }), 'a line from before says nothing about it');
});

test('una temperatura no pierde el signo, y solo se ofrece la que se ha dicho', () => {
  const datos = 'Arcón: hasta −18 °C; lo último, −19,5 °C. Lácteos: 4,2 °C. Hielo: −1 °C y 1 °C';
  for (const t of ['El arcón está a −19,5 °C', 'Marca -19,5 grados', 'Está a 19,5 grados bajo cero', 'Los lácteos, a 4,2 °C', 'Entre −1 °C y 1 °C']) assert.ok(cifrasRespaldadas(t, datos), t);
  for (const t of ['El arcón está a 19,5 °C', 'Los lácteos, a −4,2 °C', 'Está a 20 °C']) assert.ok(!cifrasRespaldadas(t, datos), t);

  const c = (k) => ({ c1: { id: 'x', nombre: 'Arcón', mide: true }, c2: { id: 'y', nombre: 'Suelos', mide: false } })[k];
  const de = (a, dicho, u = { enTienda: true, oficina: false, controles: true }) => accionesValidas([{ tipo: 'anotar', ...a }], u, () => undefined, dicho, undefined, c);
  assert.deepEqual(de({ control: 'c1', valor: -18.5 }, 'el arcón marca 18,5 bajo cero'), [{ tipo: 'anotar', control: 'x', nombre: 'Arcón', valor: -18.5 }]);
  assert.equal(de({ control: 'c1', valor: -21 }, 'apunta el arcón')[0].valor, null, 'never a figure they did not give');
  assert.equal(de({ control: 'c2', valor: 3 }, 'suelos, 3')[0].valor, null);
  assert.deepEqual(de({ control: 'c9' }, ''), []);
  assert.deepEqual(de({ control: 'c1' }, '', { enTienda: true, oficina: false }), [], 'an app from before would not know how to open it');
  assert.deepEqual(de({ control: 'c1' }, '', { enTienda: false, oficina: true, controles: true }), []);
});

test('como mucho cuatro peticiones, sin contar lo que no se lee', () => {
  const frescas = Array.from({ length: 12 }, (_, i) => l(`F${i}`, i, { fresco: true }));
  const historial = frescas.map((x) => ({ clave: x.nombre.toLowerCase(), faltaron: 1, danadas: 0 }));
  assert.equal(pide(frescas, historial).length, 4);
  assert.equal(pide(frescas.map((x) => ({ ...x, confianza: 0.1 }))).length, 12);
});

test('la oficina elige cuánto pide el agente, y siempre se cuenta algo', () => {
  const lineas = Array.from({ length: 12 }, (_, i) => l(`F${i}`, i + 1, { fresco: true }));
  const tipos = (control, historial = []) => [...elegirPeticiones(lineas, historial, control).values()].map((p) => p.tipo).sort();
  assert.deepEqual(tipos('poco'), ['caducidad', 'contar']);
  assert.deepEqual(tipos('normal'), tipos(undefined));
  assert.deepEqual(tipos('mucho'), [...Array(4).fill('caducidad'), ...Array(3).fill('contar')]);
  const falla = lineas.map((x) => ({ clave: x.nombre.toLowerCase(), faltaron: 1, danadas: 0 }));
  assert.deepEqual(tipos('poco', falla), ['caducidad', 'contar']);
  assert.equal(elegirPeticiones(lineas, [falla[0]], 'poco').get(0).tipo, 'contar', 'what failed goes before what is dear');
  for (const [k, [min, max]] of Object.entries(LIMITES)) assert.ok(AJUSTES[k] >= min && AJUSTES[k] <= max, k);
});

test('un código de barras mal leído no pasa y una cifra inventada tampoco', () => {
  for (const t of ['8412345678905', '96385074']) assert.ok(eanValido(t));
  for (const t of ['8412345678906', '123', '']) assert.ok(!eanValido(t));
  assert.equal(eanDeBarras('8412345678905', false), '8412345678905');
  assert.equal(eanDeBarras('0036000291452', false), '036000291452', 'a UPC-A is filed with 12 digits');
  assert.equal(eanDeBarras('18412345678902', true), '18412345678902');
  assert.equal(eanDeBarras('96385074', true), '', 'part of an ITF is not an EAN-8');
  const datos = 'Mango: llegaron 9 de 10. Por enviar: 1.248,50 €. Factura 05';
  for (const t of ['Faltó mango: 9 de 10.', 'Son 1248,50 €', 'Nada pendiente', 'La 5']) assert.ok(cifrasRespaldadas(t, datos), t);
  for (const t of ['Faltan 3 cajas', 'Son 1.249 €']) assert.ok(!cifrasRespaldadas(t, datos), t);
});

test('las cifras con letra cuentan igual, y las ambiguas solo para quien pregunta', () => {
  assert.ok(cifrasRespaldadas('Son 2 cajas', 'hay dos leches rotas'));
  assert.ok(cifrasRespaldadas('Hay una rotura y dos faltas', 'ROTURAS: 1. FALTAS: 2'));
  assert.ok(cifrasRespaldadas('Mira una cosa', ''));
  assert.ok(!cifrasRespaldadas('Hay siete roturas', 'ROTURAS: 1'));
});

test('Alba solo ofrece lo que esa persona puede hacer y no inventa cantidades', () => {
  const p = (k) => (k === 'p1' ? { id: 'x', nombre: 'Leche', ean: '' } : undefined);
  const tienda = { enTienda: true, oficina: false };
  const rotura = { tipo: 'rotura', producto: 'p1', cajas: 3, motivo: 'Otro' };
  const [a] = accionesValidas([rotura, rotura], tienda, p, 'se me han caído tres');
  assert.deepEqual([a.producto_id, a.cajas, a.motivo], ['x', 3, null]);
  assert.equal(accionesValidas([rotura, rotura], tienda, p, '').length, 1);
  assert.equal(accionesValidas([rotura], tienda, p, 'se ha roto leche')[0].cajas, null);
  assert.deepEqual(accionesValidas([rotura, { tipo: 'recepcionar' }, { tipo: 'reclamaciones' }], { enTienda: false, oficina: true }, p, ''), [{ tipo: 'reclamaciones' }]);
  assert.deepEqual(sugerenciasValidas(['Son 3', 'La fresca', 'La fresca', '', 7, 'x'.repeat(60)], 'hay dos'), ['La fresca']);
  assert.deepEqual(accionesValidas([{ tipo: 'contar', producto: 'p9' }, { tipo: 'reclamaciones' }, null], tienda, p, ''), []);
});

test('una fecha que no existe o no se entiende queda sin leer', () => {
  assert.equal(fechaIso('5/8/26'), '2026-08-05');
  assert.equal(fechaIso('2026-08-05'), '2026-08-05');
  for (const t of ['31/02/26', 'agosto', '', null, '13/2026']) assert.equal(fechaIso(t), null);
});

test('la reclamación lleva las cifras del código y no las de la IA', () => {
  const { cuerpo } = redactarReclamacion({
    proveedor: 'P', numero: 'A-1', fecha: '', tienda: 'Centro', cadena: 'Super', importe: 48,
    lineas: [
      { nombre: 'Aguacate', unidad: 'caja', esperado: 10, contado: 8, danado: 2, importe: 48 },
      { nombre: 'Lima', unidad: 'caja', esperado: 6, contado: 5, danado: 0, importe: null },
    ],
  });
  assert.match(cuerpo, /Aguacate: faltan 2 de 10 y 2 dañadas \(48,00\s€\)/);
  assert.match(cuerpo, /Lima: falta 1 de 6 \(sin precio en el albarán\)/);
  assert.match(cuerpo, /sin contar las líneas sin precio: 48,00\s€/);
  assert.ok(entradaValida('La entrega de esta mañana llegó con faltas en varios productos.'));
  assert.ok(!entradaValida('Nos debéis 900 euros por la entrega de esta mañana.'));
});

test('el albarán que no suma lo que dice se señala, y un IVA mal leído se descarta', () => {
  const ls = [{ importe: 60 }, { importe: 40 }];
  assert.equal(descuadre(ls, [{ tipo: 4, base: 70, cuota: 2.8 }, { tipo: 10, base: 30.01, cuota: 3 }], 120), null, 'rounding is fine');
  assert.deepEqual(descuadre(ls, [{ tipo: 10, base: 150, cuota: 15 }], 165), { suman: 100, dice: 150 });
  assert.deepEqual(descuadre(ls, [], 180), { suman: 100, dice: 180 });
  assert.equal(descuadre([...ls, { importe: null }], [], 180), null, 'cannot be told');
  assert.deepEqual(impuestosValidos([{ tipo: 10, base: 100, cuota: 10 }, { tipo: 10, base: 100, cuota: 21 }]), [{ tipo: 10, base: 100, cuota: 10 }]);
});

const EN_TIENDA = { enTienda: true, oficina: false };
test('Alba solo rellena de un lote o una fecha lo que la persona ha dicho', () => {
  const p = (k) => (k === 'p1' ? { id: 'x', nombre: 'Leche', ean: '' } : undefined);
  const l = (k) => (k === 't1' ? { id: 'y', nombre: 'Leche' } : undefined);
  const una = (a, dicho, u = EN_TIENDA) => accionesValidas([a], u, p, dicho, l)[0];
  const lote = { tipo: 'lote', lote: 't1', cuantas: 0, en: 'uds', que: 'rebajar', descuento: 50 };
  assert.deepEqual([una(lote, 'mira la leche').cuantas, una(lote, 'mira la leche').descuento], [null, null]);
  assert.equal(una(lote, 'ya no queda ninguna').cuantas, 0);
  assert.equal(una({ ...lote, cuantas: 8 }, 'quedan ocho, al 50').descuento, 50);
  assert.equal(una({ ...lote, lote: 't2' }, ''), undefined);
  assert.equal(una({ ...lote, cuantas: 12 }, 'mira\n[Manda una foto: lote 12]').cuantas, null, 'printed is not counted');
  const fecha = { tipo: 'fecha', producto: 'p1', caducidad: '2027-01-05' };
  assert.equal(una(fecha, 'caduca el 5 de enero').caducidad, '2027-01-05');
  assert.equal(una(fecha, 'caduca el 5 de marzo').caducidad, null);
  assert.equal(una(fecha, 'caduca el 5 de enero', { enTienda: false, oficina: true }), undefined, 'the office has no shelves');
});

test('el enlace va antes de la despedida, una sola vez', () => {
  const con = conEnlace('Hola:\n\nFalta algo.\n\nUn saludo,\nSuper');
  assert.match(con, /Falta algo\.\n\nPodéis ver[^\n]*\n\[enlace de respuesta\]\n\nUn saludo,\nSuper$/);
  assert.equal(conEnlace(con), con);
  assert.ok(conEnlace('Otro texto').endsWith(MARCA_ENLACE));
});

test('lo que se acepta de una línea se redondea al céntimo', () => {
  const linea = (importe) => ({ esperado: 10, contado: 8, danado: 1, importe });
  assert.equal(importeAceptado(linea(10), 1), 3.33);
  assert.equal(importeAceptado(linea(10), 3), 10);
  assert.equal(importeAceptado(linea(0.15), 1.5), 0.08);
  assert.equal(importeAceptado(linea(null), 1), null);
});

test('al insistir se dice qué se pedía y qué ofrecen', () => {
  const c = { numero: 'A-1', cadena: 'Super', importe: 48, ofrecido: 36 };
  assert.match(redactarAviso('insistir', c), /Pedíamos 48,00\s€ y aceptáis 36,00\s€\./);
  assert.ok(!/36/.test(redactarAviso('recordar', c)));
  assert.ok(!/€/.test(redactarAviso('insistir', { ...c, importe: 0, ofrecido: 0 })), 'no prices, no figures');
});

test('los controles preparados traen el límite de la norma y se entienden', () => {
  const todos = PLANTILLAS.flatMap((g) => g.controles);
  const de = (n) => todos.find((c) => c.nombre === n);
  // RD 1021/2022, article 4.
  assert.deepEqual(['Carne fresca', 'Aves y conejo', 'Preparados de carne', 'Carne picada', 'Despojos', 'Pescado y marisco fresco', 'Congelados'].map((n) => de(n).maximo), [7, 4, 4, 2, 3, 4, -18]);
  assert.equal(new Set(todos.map((c) => c.nombre)).size, todos.length, 'the name is what tells them apart when adding them');
  for (const c of todos) {
    assert.ok(c.nombre.length <= 80 && c.instrucciones.length <= 600, c.nombre);
    assert.equal(c.tipo === 'temperatura', c.minimo !== null || c.maximo !== null, c.nombre);
  }
  assert.equal(limiteTexto(de('Congelados')), 'hasta −18 °C');
  assert.equal(limiteTexto({ minimo: 0, maximo: 4.5 }), 'entre 0 °C y 4,5 °C');
  assert.deepEqual([-18, -17.9, -30].map((v) => dentroDeLimite(de('Congelados'), v)), [true, false, true]);
  assert.deepEqual([-0.1, 0, 4, 4.1].map((v) => dentroDeLimite(de('Pescado y marisco fresco'), v)), [false, true, true, false]);
  assert.deepEqual([DESCARGA_DIAS('inspeccion'), DESCARGA_DIAS('inspeccion', true), DESCARGA_DIAS('gestoria', true), DESCARGA_DIAS('desperdicio')], [100, 400, 100, 400]);
});
