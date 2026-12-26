import assert from 'node:assert/strict';
import { test } from 'node:test';
import { elegirConteo, entradaValida, fechaIso, redactarReclamacion } from '../supabase/functions/_shared/reglas.ts';

const l = (nombre, importe, confianza = 1) => ({
  nombre, ean: '', lote: '', caducidad: null, unidad: 'caja', esperado: 1, kilos: null, precio: null, importe, confianza,
});

test('se cuenta lo que falló antes y lo más caro, como mucho tres, y todo lo dudoso', () => {
  const lineas = [l('Lima', 1), l('Mango', 90), l('Kiwi', 80), l('Pera', 70), l('Uva', 2, 0.3)];
  const r = elegirConteo(lineas, ['lima']);
  assert.deepEqual([...r].sort((a, b) => a[0] - b[0]), [[0, 'fallo'], [1, 'importe'], [2, 'importe'], [4, 'lectura']]);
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
