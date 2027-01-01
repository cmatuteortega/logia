// Alba on the local stack with a scripted model: what each tool finds, for whom, and what is let through.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { cliente } from './local.mjs';

const dia = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
let c, modelo, guion, pedidas;

before(async () => {
  modelo = createServer(async (req, res) => {
    let raw = '';
    for await (const x of req) raw += x;
    const cuerpo = JSON.parse(raw);
    pedidas.push(cuerpo);
    const paso = guion[pedidas.length - 1] ?? guion.at(-1);
    const parts = !cuerpo.tools ? [{ text: JSON.stringify(paso) }] : paso.map(([name, args]) => ({ functionCall: { id: randomUUID(), name, args: typeof args === 'function' ? args(leido()) : args }, thoughtSignature: 'firma' }));
    res.end(JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { role: 'model', parts } }] }));
  }).listen(9099, '0.0.0.0');
  c = await cliente('alba');
  const linea = (nombre, contado, x = {}) => ({ id: randomUUID(), nombre, esperado: 10, contado, danado: 0, modo: 'manual', confianza: 1, importe: 120, unidad: 'caja', lote: 'L1', caducidad: dia(5), ...x });
  const guardar = async (quien, x) => {
    const at = new Date().toISOString();
    const { error } = await quien.rpc('guardar_entrega', { p: { id: randomUUID(), rev: 1, estado: 'cerrada', iniciada_at: at, cerrada_at: at, ...x } });
    assert.equal(error, null);
  };
  await guardar(c.marta, { proveedor: 'Lácteos Coval', numero: 'LC-77', lineas: [linea('Leche fresca', 8), linea('Leche sin lactosa', 10), linea('Plátano canario', 10)] });
  await guardar(c.marta, { proveedor: 'Abierta', numero: 'AB-1', estado: 'en_curso', cerrada_at: null, lineas: [linea('Secreto', null, { esperado: 4321 })] });
  await guardar(c.luis, { proveedor: 'Pan del Norte', numero: 'PN-5', lineas: [linea('Pan de molde', 7)] });
  await c.marta.rpc('guardar_rotura', { p: { id: randomUUID(), origen: 'balda', nombre: 'Plátano canario', motivo: 'Merma', cajas: 3, ocurrida_at: new Date().toISOString() } });
});
after(() => modelo.close());

/** Everything the tools have answered so far. */
const leido = () => pedidas.at(-1).contents.flatMap((m) => m.parts).flatMap((p) => p.functionResponse?.response.datos ?? []).join('\n');
const alba = async (quien, pregunta, ...pasos) => {
  const cuerpo = typeof pregunta === 'string' ? { pregunta } : pregunta;
  [guion, pedidas] = [pasos, []];
  const { data } = await quien.auth.getSession();
  const r = await fetch('http://127.0.0.1:9003', { method: 'POST', headers: { authorization: `Bearer ${data.session.access_token}` }, body: JSON.stringify(cuerpo) });
  if (cuerpo.resumir) return { status: r.status, ...(await r.json()) };
  assert.equal(r.status, 200, await r.clone().text());
  return { ...(await r.json()), datos: leido() };
};
const mirar = (quien, name, args = {}) => alba(quien, 'mira', [[name, args]], [['responder', { respuesta: 'Listo' }]]).then((r) => r.datos);
const ofrecidas = () => pedidas[0].tools[0].functionDeclarations.map((f) => f.name);
const tiposDeAccion = () => pedidas[0].tools[0].functionDeclarations.at(-1).parameters.properties.acciones.items.properties.tipo.enum;

test('encuentra productos aunque se escriban de otra forma', async () => {
  const leches = await mirar(c.marta, 'buscar_productos', { texto: 'leches' });
  assert.match(leches, /«leches»: 2\n/);
  assert.match(leches, /Leche fresca \(caja\): 8 cajas en su última entrega/);
  assert.match(await mirar(c.marta, 'buscar_productos', { texto: 'platanos' }), /Plátano canario/);
  assert.match(await mirar(c.marta, 'buscar_productos', { texto: 'panes' }), /Pan de molde \(caja\): nadie ha anotado/, 'the sheet is shared, the figures of another store are not');
  assert.match(await mirar(c.marta, 'buscar_productos', { texto: 'caviar' }), /: 0\n/);
  assert.match(await mirar(c.marta, 'buscar_productos'), /PRODUCTOS CON FICHA: 4\n/);
});

test('cada herramienta contesta y cada uno ve lo suyo', async () => {
  const pendientes = await mirar(c.marta, 'ver_pendientes');
  assert.match(pendientes, /ENTREGAS SIN CERRAR: 1\n/);
  assert.match(pendientes, /DIFERENCIAS SIN REVISAR: 1\n\[d\d+\] Leche fresca: llegaron 8 de 10/);
  assert.match(pendientes, /ROTURAS ESPERANDO APROBACIÓN: 1/);
  assert.ok(!/RECLAMACIONES|Pan/.test(pendientes));
  assert.deepEqual(ofrecidas().filter((x) => /reclama|subidas/.test(x)), []);
  assert.ok(!tiposDeAccion().includes('reclamaciones'));

  assert.match(await mirar(c.marta, 'buscar_diferencias'), /SIN REVISAR: 1/);
  const entregas = await mirar(c.marta, 'buscar_entregas');
  assert.match(entregas, /: 2\n/);
  assert.ok(!entregas.includes('4321') && !entregas.includes('4.321'), 'what is counted blind is not given away');
  const una = await mirar(c.marta, 'buscar_entregas', { proveedor: 'lacteos', numero: 'lc 77', solo_incidencias: true });
  assert.match(una, /: 1\n[\s\S]*Leche fresca: llegaron 8 de 10, diferencia sin revisar/);
  assert.match(await mirar(c.marta, 'buscar_entregas', { desde: '2020-01-01', hasta: '2020-02-01' }), /1 ene 2020 al \S+ 1 feb 2020: 0/);
  assert.match(await mirar(c.marta, 'buscar_roturas', { producto: 'platano' }), /: 1, 3 cajas en total\nPor estado: 1 pendiente\. Por motivo: 1 Merma/);
  assert.match(await mirar(c.marta, 'ver_caducidades'), /14 DÍAS: 3\n/);
  assert.match(await mirar(c.marta, 'ver_caducidades', { dias: 2 }), /2 DÍAS: 0/);
});

test('la oficina ve todas las tiendas, también por separado, y las reclamaciones', async () => {
  const todo = await mirar(c.ana, 'ver_pendientes');
  assert.match(todo, /SIN REVISAR: 2\n/);
  assert.match(todo, /Pan de molde: .*tienda Norte/);
  assert.match(await mirar(c.ana, 'buscar_diferencias', { tienda: 'Norte' }), /SIN REVISAR: 1\n/);
  assert.match(await mirar(c.ana, 'ver_reclamaciones'), /Por enviar: 2 por 60,00\s€/);
  assert.match(await mirar(c.ana, 'ver_reclamaciones', { proveedor: 'lácteos' }), /Por enviar: 1 por 24,00\s€/);
  assert.match(await mirar(c.ana, 'ver_subidas_precio'), /SUBIDAS DE PRECIO: 0/);
  assert.match(await mirar(c.ana, 'buscar_entregas', { tienda: 'Norte' }), /PRODUCTOS DE Pan del Norte PN-5/);
  assert.deepEqual(tiposDeAccion().filter((x) => ['rotura', 'contar', 'recepcionar'].includes(x)), [], 'the office does not receive');
});

test('de «dos leches rotas» sale un registro por leche, con lo que se ha dicho', async () => {
  const claves = (d) => [...d.matchAll(/\[(p\d+)\] Leche/g)].map((m) => m[1]);
  const r = await alba(
    c.marta,
    'hay dos leches rotas',
    [['buscar_productos', { texto: 'leche' }]],
    [['historial_producto', (d) => ({ producto: claves(d)[0] })]],
    [['responder', (d) => ({
      respuesta: '¿Cuál de las dos? Ábrela y confirma.',
      acciones: [
        ...claves(d).map((producto) => ({ tipo: 'rotura', producto, cajas: 2, motivo: 'Producto dañado' })),
        { tipo: 'reclamaciones' }, { tipo: 'borrar' }, { tipo: 'contar', producto: 'p99' },
      ],
      sugerencias: ['La fresca', 'Eran 7'],
    })]],
  );
  assert.deepEqual(r.acciones.map((a) => [a.tipo, a.cajas]), [['rotura', 2], ['rotura', 2]]);
  assert.deepEqual(r.acciones.map((a) => a.nombre).sort(), ['Leche fresca', 'Leche sin lactosa']);
  assert.deepEqual(r.sugerencias, ['La fresca'], 'nor does it put figures in their mouth');
  assert.match(r.datos, /ÚLTIMAS ENTREGAS DE Leche \S+/);
  const vuelta = pedidas[1].contents;
  assert.equal(vuelta.at(-2).parts[0].thoughtSignature, 'firma', 'the message of the model goes back as it came');
  assert.equal(vuelta.at(-1).parts[0].functionResponse.id, vuelta.at(-2).parts[0].functionCall.id);
});

test('una cifra inventada se corrige o no se enseña', async () => {
  const mal = [['responder', { respuesta: 'Tienes 58 roturas' }]];
  assert.equal((await alba(c.marta, 'roturas', mal, [['responder', { respuesta: 'No lo sé' }]])).texto, 'No lo sé');
  const r = await alba(c.marta, 'roturas', [['buscar_roturas', {}]], mal);
  assert.match(r.texto, /^No quiero darte una cifra equivocada/);
  assert.deepEqual(pedidas.at(-1).toolConfig.functionCallingConfig.allowedFunctionNames, ['responder']);
});

test('sigue la conversación, pero una cifra de ayer hay que volver a mirarla', async () => {
  const antes = (at) => [{ role: 'ai', text: 'Hola' }, { role: 'user', text: 'roturas', at }, { role: 'ai', text: 'Tienes 58 roturas', at }];
  const repite = [['responder', { respuesta: 'Eran 58' }]];
  const ahora = await alba(c.marta, { pregunta: '¿cuántas eran?', antes: antes(new Date().toISOString()), resumen: 'Hablaron de leche' }, repite);
  assert.equal(ahora.texto, 'Eran 58');
  assert.deepEqual(pedidas[0].contents.map((m) => m.role), ['user', 'model', 'user']);
  assert.match(pedidas[0].systemInstruction.parts[0].text, /Hablaron de leche/);
  const ayer = await alba(c.marta, { pregunta: '¿cuántas eran?', antes: antes(new Date(Date.now() - 86_400_000).toISOString()) }, repite);
  assert.match(ayer.texto, /^No quiero darte una cifra equivocada/);
});

test('el resumen de una conversación larga no trae cifras que nadie dijo', async () => {
  const resumir = [{ role: 'user', text: 'hay dos leches rotas' }, { role: 'ai', text: 'Ábrela y confirma' }];
  const bien = await alba(c.marta, { resumir, resumen: 'Buscaba pan' }, { resumen: 'Quería registrar leche rota.' });
  assert.deepEqual([bien.status, bien.resumen], [200, 'Quería registrar leche rota.']);
  assert.match(pedidas[0].contents[0].parts[0].text, /Antes: Buscaba pan\nEmpleado: hay dos leches rotas\nAlba: Ábrela/);
  assert.equal((await alba(c.marta, { resumir }, { resumen: 'Había 58 leches' })).status, 502);
});

test('lo que se cuenta de un lote, una fecha o el relevo abre su pantalla con lo dicho', async () => {
  const lote = (d) => d.match(/\[(t\d+)\] \[p\d+\] Leche fresca/)[1];
  const r = await alba(
    c.marta,
    'de la leche fresca quedan 6 cajas y las rebajo al 40',
    [['ver_caducidades', {}]],
    [['responder', (d) => ({
      respuesta: 'Te lo dejo puesto.',
      acciones: [
        { tipo: 'lote', lote: lote(d), cuantas: 6, en: 'cajas', que: 'rebajar', descuento: 40 },
        { tipo: 'lote', lote: 't99', cuantas: 6 },
        { tipo: 'relevo', texto: 'Quedan 58 leches' },
      ],
    })]],
  );
  const { data: linea } = await c.marta.from('lineas').select('id').eq('nombre', 'Leche fresca').single();
  assert.deepEqual(r.acciones, [{ tipo: 'lote', lote: linea.id, nombre: 'Leche fresca', cuantas: 6, en: 'cajas', que: 'rebajar', descuento: 40 }]);

  const nota = await alba(c.marta, 'dile al turno de tarde que la cámara pita', [['responder', { respuesta: 'Ábrela.', acciones: [{ tipo: 'relevo', texto: 'La cámara pita' }] }]]);
  assert.deepEqual(nota.acciones, [{ tipo: 'relevo', texto: 'La cámara pita' }]);
});

test('una foto se lee una vez y lo que se ve cuenta como dicho', async () => {
  const caducidad = dia(3);
  const visto = { que_es: 'una etiqueta', producto: 'Leche fresca', ean: '', lote: 'LF-9', caducidad: caducidad.split('-').reverse().join('/'), detalle: '' };
  const r = await alba(c.marta, { pregunta: '', imagen: 'AAAA' }, visto, [['buscar_productos', { texto: 'leche fresca' }]], [['responder', (d) => ({
    respuesta: '¿Cuántas hay?',
    acciones: [{ tipo: 'fecha', producto: d.match(/\[(p\d+)\] Leche fresca/)[1], caducidad, lote: 'LF-9', cuantas: 12, en: 'uds' }],
  })]]);
  assert.match(r.visto, /Leche fresca/);
  assert.match(pedidas[1].contents.at(-1).parts[0].text, /^\[Manda una foto: /);
  assert.deepEqual(r.acciones.map((a) => [a.tipo, a.caducidad, a.lote, a.cuantas]), [['fecha', caducidad, 'LF-9', null]], 'nobody said how many');
});

test('los números de la cadena son solo para la oficina', async () => {
  assert.match(await mirar(c.ana, 'ver_resumen', { periodo: 'semana' }), /por cobrar ahora 60,00\s€/);
  await mirar(c.marta, 'ver_pendientes');
  assert.ok(!ofrecidas().includes('ver_resumen'));
});

test('los controles: lo que falta, lo que salió mal y el botón para anotar', async () => {
  const at = new Date().toISOString();
  const [frio, suelo, pan] = [randomUUID(), randomUUID(), randomUUID()];
  const comun = { instrucciones: '', minimo: null, maximo: null, cada: 'dia', veces: 1, dias: [1, 2, 3, 4, 5, 6, 7] };
  const { error } = await c.ana.rpc('guardar_controles', { p: [
    { ...comun, id: frio, tienda_id: c.centro, tipo: 'temperatura', nombre: 'Arcón de helados', maximo: -18, veces: 2 },
    { ...comun, id: suelo, tienda_id: c.centro, tipo: 'hecho', nombre: 'Suelos' },
    { ...comun, id: pan, tienda_id: c.norte, tipo: 'hecho', nombre: 'Horno' },
  ] });
  assert.equal(error, null);
  const { error: mal } = await c.marta.rpc('guardar_registro', { p: { id: randomUUID(), control_id: frio, valor: -12.5, accion: 'ajustar', nota: 'Puerta abierta', at } });
  assert.equal(mal, null);

  const con = (x) => ({ pregunta: x, controles: true });
  const mira = [['ver_controles', {}]];
  const listo = [['responder', { respuesta: 'Listo' }]];
  const suyo = (await alba(c.marta, con('¿qué falta por anotar?'), mira, listo)).datos;
  assert.match(suyo, /CONTROLES: 2\. SIN ANOTAR HOY: 2/);
  assert.match(suyo, /Arcón de helados \(Hasta −18 °C · 2 veces al día\): hoy faltan 1 de 2; lo último, −12,5 °C, fuera de límite/);
  assert.match(suyo, /FUERA DE LÍMITE O SIN HACER, DESDE EL .*: 1\n\[r\d+\] Arcón de helados: −12,5 °C, límite hasta −18 °C, .*se hizo: ajustarlo y volver a medir, nota «Puerta abierta», sin revisar/);
  assert.match(suyo, /HASTA AYER: 0/, 'nothing is missing from before there was a check');
  assert.ok(!suyo.includes('Horno'));
  const todas = (await alba(c.ana, con('¿cómo van los controles?'), mira, listo)).datos;
  assert.ok(todas.includes('Horno') && todas.includes('Arcón de helados'));
  assert.ok(!tiposDeAccion().includes('anotar') && tiposDeAccion().includes('controles'), 'the office looks, the store writes down');

  const pendientes = (await alba(c.marta, con('¿qué toca?'), [['ver_pendientes', {}]], listo)).datos;
  assert.match(pendientes, /CONTROLES DE HOY SIN ANOTAR: 2/);
  assert.match(pendientes, /CONTROLES FUERA DE LÍMITE QUE NADIE HA REVISADO: 1/);

  const clave = (d) => d.match(/\[(c\d+)\] Arcón/)[1];
  const r = await alba(c.marta, con('el arcón de helados marca 19 bajo cero'), mira, [['responder', (d) => ({
    respuesta: 'Compruébalo y guarda.', fichas: [clave(d)], acciones: [{ tipo: 'anotar', control: clave(d), valor: -19 }],
  })]]);
  assert.deepEqual(r.acciones, [{ tipo: 'anotar', control: frio, nombre: 'Arcón de helados', valor: -19 }]);
  assert.deepEqual(r.fichas, [{ tipo: 'control', id: frio, titulo: 'Arcón de helados' }]);
  assert.match((await alba(c.marta, con('¿cómo está el arcón?'), mira, [['responder', { respuesta: 'Está a 12,5 °C' }]])).texto, /^No quiero darte una cifra equivocada/, 'without its sign it is another temperature');

  const antes = await alba(c.marta, '¿qué falta?', [['ver_pendientes', {}]], listo);
  assert.ok(!ofrecidas().includes('ver_controles') && !tiposDeAccion().includes('controles') && !/CONTROLES/.test(antes.datos), 'a phone with the app from before does not get what it cannot open');
});
