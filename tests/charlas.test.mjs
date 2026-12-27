import assert from 'node:assert/strict';
import { test } from 'node:test';
import { agrupar, nueva, porResumir, recientes, repasar, retomable, sinContestar } from '../src/datos/charlas.ts';

const AHORA = new Date('2026-12-27T15:00:00').getTime();
const DIA = 86_400_000;
const charla = (id, dias, x = {}) => ({ ...nueva(`Pregunta ${id}`, id, AHORA - dias * DIA), ...x });
const turnos = (n) => Array.from({ length: n }, (_, i) => ({ role: i % 2 ? 'ai' : 'user', text: `t${i}` }));

test('las conversaciones sin usar se borran al mes, menos las fijadas', () => {
  const { quedan, sobran } = repasar([charla('hoy', 0), charla('29', 29), charla('31', 31), charla('fija', 90, { fijada: true })], AHORA);
  assert.deepEqual(quedan.map((c) => c.id), ['hoy', '29', 'fija']);
  assert.deepEqual(sobran.map((c) => c.id), ['31']);
  const muchas = Array.from({ length: 70 }, (_, i) => charla(String(i), i / 10));
  assert.equal(repasar([...muchas, charla('fija', 90, { fijada: true })], AHORA).quedan.length, 61);
});

test('al volver enseguida se sigue; más tarde se empieza otra', () => {
  assert.ok(retomable(charla('a', 10 / 1440), AHORA));
  assert.ok(!retomable(charla('a', 40 / 1440), AHORA));
  assert.ok(!retomable(undefined, AHORA));
});

test('una conversación larga se resume sin perder los últimos turnos ni repetir los resumidos', () => {
  assert.equal(porResumir(charla('a', 0, { turnos: turnos(16) })), null);
  const c = charla('a', 0, { turnos: turnos(18) });
  const p = porResumir(c);
  assert.deepEqual([p.turnos.length, p.hasta], [10, 10]);
  const resumida = { ...c, resumidos: p.hasta, resumen: 'algo' };
  assert.equal(recientes(resumida)[0].text, 't10');
  assert.equal(recientes(resumida)[0].role, 'user', 'what is sent starts with the person');
  assert.equal(porResumir(resumida), null);
});

test('lo que se quedó sin respuesta se puede reintentar y no cuenta como conversación', () => {
  const c = sinContestar(charla('a', 0, { turnos: turnos(3) }), 'A medias');
  assert.deepEqual(c.turnos.slice(-2).map((t) => [t.role, t.fallo]), [['user', true], ['ai', true]]);
  assert.equal(recientes(c).length, 2);
  assert.equal(sinContestar(c, 'A medias'), c);
});

test('se agrupan por día y se buscan por lo que se dijo', () => {
  const cs = [charla('a', 0), charla('b', 1), charla('c', 3), charla('d', 20, { turnos: [{ role: 'ai', text: 'Plátano canario' }] }), charla('e', 5, { fijada: true })];
  assert.deepEqual(agrupar(cs, '', AHORA).map((g) => [g.nombre, g.charlas.length]), [['Fijadas', 1], ['Hoy', 1], ['Ayer', 1], ['Últimos 7 días', 1], ['Anteriores', 1]]);
  assert.deepEqual(agrupar(cs, 'platano', AHORA).flatMap((g) => g.charlas.map((c) => c.id)), ['d']);
  assert.equal(nueva(`${'larga '.repeat(30)}`, 'x', AHORA).titulo.length <= 60, true);
});
