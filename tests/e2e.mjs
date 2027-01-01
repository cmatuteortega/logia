// The whole path on the local stack, with the real screens: badge → photo without coverage →
// what the agent asks for → closed with the server down → difference confirmed → claim sent.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { admin, cliente } from './local.mjs';
import { EAN, falso, peticiones } from './gemini-falso.mjs';
import { abrir, hasta, nav, navegador, paso, recorrido } from './navegador.mjs';
import { video } from './video-falso.mjs';

const gemini = falso().listen(9099, '0.0.0.0');
const tmp = await mkdtemp(join(tmpdir(), 'logia-'));
const c = await cliente('e2e');
const deCentro = async (tabla, sel = '*') => (await admin.from(tabla).select(sel).eq('tienda_id', c.centro)).data;

// Two weeks of history: this supplier comes on this weekday and last time two boxes were missing.
const PREVIAS = [];
for (const [dias, contado] of [[14, 10], [7, 8]]) {
  const id = crypto.randomUUID();
  const at = new Date(Date.now() - dias * 86_400_000).toISOString();
  const linea = { id: crypto.randomUUID(), nombre: 'Aguacate Hass', esperado: 10, contado, danado: 0, modo: 'manual', confianza: 1 };
  const { error } = await c.marta.rpc('guardar_entrega', { p: { id, rev: 1, estado: 'cerrada', proveedor: 'Huertas del Tajo', numero: `HT-${dias}`, iniciada_at: at, cerrada_at: at, lineas: [linea] } });
  assert.equal(error, null);
  if (contado < 10) assert.equal((await c.marta.rpc('revisar_linea', { linea: linea.id, resultado: 'reclamada' })).error, null);
  PREVIAS.push(id);
}

await recorrido(async () => {
  // ---- Badge ---------------------------------------------------------------
  const codigo = c.accesos.find((a) => a.nombre === 'Marta').tarjeta;
  const q = await abrir({ en: await navegador(await video(nav, 'qr', codigo, join(tmp, 'qr.mjpeg'))) });
  await q.ver('Hoy en el muelle');
  await q.ver('Centro');
  assert.equal(c.accesos.find((a) => a.nombre === 'Ana').tarjeta, undefined, 'the office has no badge');
  paso('entrar con el QR de la tarjeta');

  // ---- Reception -----------------------------------------------------------
  const t = await abrir({ persona: c.personas[0] });
  await t.ver('Todavía no ha entrado nada hoy');
  await t.boton('Ver todas');
  await t.boton(/^Esperadas/);
  await t.ver('Huertas del Tajo');
  await t.captura('02-esperadas');
  await t.atras();

  await t.cortar();
  await t.boton(/^Recepcionar/);
  await t.foto();
  await t.ver('La foto ya está guardada');
  assert.equal(await t.page.getByText('Aguacate').count(), 0, 'nothing invented while it cannot be read');
  await t.volver();
  await t.ver('Alba te pide');
  paso('foto sin cobertura, leída al volver la conexión');

  await t.ver('La última vez faltaron 2');
  await t.ver('Es fresco y el albarán no trae la fecha');
  await t.ver('No se lee bien en el albarán');
  const lista = await t.texto();
  assert.ok(!/\b(10|17) cajas/.test(lista), 'expected figures of what has to be counted are hidden');
  assert.ok(/41 cajas/.test(lista));
  await t.captura('03-lineas');
  await t.boton('Aceptar Berenjena');
  await t.ver('1 de 6 líneas');
  await t.boton('Aceptar las 2');
  await t.ver('3 de 6 líneas');
  paso('aceptar una línea o todas las normales; el agente pide tres y dice por qué');

  await t.page.getByText('Aguacate Hass').click();
  await t.ver('Tras contar');
  assert.ok(!/\b10\b/.test(await t.texto()), 'nor inside the form');
  await t.captura('04-contar');
  await t.boton('Decirlo');
  await t.page.waitForTimeout(700);
  await t.boton('Terminar');
  await t.page.waitForFunction(() => document.querySelector('[aria-label="Cajas"]').value === '8');
  const audio = peticiones.at(-1);
  assert.equal(audio.mime, 'audio/wav');
  assert.ok(audio.bytes > 5000, 'the recording has sound in it');
  await t.boton('Comprobar');
  await t.ver(/Faltan 2 cajas frente al albarán · 2 cajas con rotura/);
  await t.ver(/Son 48,00/);
  await t.boton('Fotografiar el producto');
  await t.foto();
  await t.page.getByAltText('Foto del producto').waitFor();
  assert.equal(await t.page.getByLabel('Cajas', { exact: true }).inputValue(), '8', 'the camera does not lose the count');
  await t.captura('05-incidencia');
  await t.boton('Guardar con incidencia');

  await t.page.getByText('Mango Kent').click();
  await t.boton('Hacer foto', { exact: true });
  await t.foto();
  await t.ver('Leído de la etiqueta');
  assert.notEqual(await t.page.getByLabel('Caducidad').inputValue(), '');
  await t.captura('06-caducidad');
  await t.boton('Guardar línea');
  await t.page.getByText('Pimiento rojo').click();
  await t.page.getByLabel('Cajas', { exact: true }).fill('17');
  await t.boton('Comprobar');
  await t.ver('6 de 6 líneas');
  await t.captura('07-lista-hecha');
  paso('recuento a ciegas por voz y a mano, foto de una línea y caducidad de la etiqueta');

  await t.cortar();
  await t.boton('Cerrar recepción');
  await t.ver('Recepción cerrada');
  await t.page.reload();
  await t.ver('Huertas del Tajo');
  await t.ver('Discrepancia');
  const cerradas = async () => (await deCentro('entregas', 'id, estado')).filter((e) => e.estado === 'cerrada' && !PREVIAS.includes(e.id));
  assert.equal((await cerradas()).length, 0);
  await t.volver();
  await hasta(async () => (await cerradas()).length === 1, 'la recepción');
  await t.captura('01-inicio');
  const [{ id: entrega }] = await cerradas();
  const { data: e } = await admin.from('entregas').select('*, lineas(*), fotos(*)').eq('id', entrega).single();
  assert.equal(e.palets, 2);
  assert.equal(e.fotos.length, 3);
  assert.deepEqual(e.lineas.sort((a, b) => a.orden - b.orden).map((l) => l.modo), ['ciegas', 'manual', 'ciegas', 'bloque', 'bloque', 'bloque']);
  for (const f of e.fotos) assert.equal((await admin.storage.from('fotos').download(f.ruta)).error, null);
  paso('cerrada sin servidor, app recargada y enviada después una sola vez');

  // ---- Alba ----------------------------------------------------------------
  const mic = t.page.getByRole('button', { name: 'Dictar, mantén pulsado' });
  await mic.dispatchEvent('pointerdown');
  await t.page.getByPlaceholder('Te escucho…').waitFor();
  await t.page.waitForTimeout(600);
  await mic.dispatchEvent('pointerup');
  await t.page.waitForFunction(() => document.querySelector('[aria-label="Pregunta al asistente"]').value.includes('revisar'));
  await t.boton('Enviar');
  await t.ver(/Diferencias sin revisar: 1\. Aguacate Hass: llegaron 8 de 10/);
  await t.captura('08-alba');
  await t.boton(/^Aguacate Hass −2 · 8 de 10/);
  await t.ver('¿Qué ha pasado?');
  await t.captura('09-diferencia-desde-alba');
  await t.atras();
  await t.page.getByLabel('Pregunta al asistente').fill('hay dos cajas de aguacate rotas');
  await t.boton('Enviar');
  await t.ver('Repásalo y confírmalo.');
  await t.captura('09-alba-rotura');
  await t.boton(/^Registrar rotura Aguacate Hass · 2 cajas/);
  await t.ver('Caja aplastada');
  assert.equal(await t.page.getByLabel('Cajas roturadas', { exact: true }).inputValue(), '2');
  assert.equal((await deCentro('roturas')).length, 0, 'nothing is saved until the person says so');
  await t.captura('09-rotura-desde-alba');
  await t.boton('Cancelar');
  await t.ver('Repásalo y confírmalo.');
  // ---- Conversations -------------------------------------------------------
  await t.boton('Conversación nueva');
  await t.ver('¿Qué toca hoy?');
  await t.captura('09-alba-nueva');
  await t.cortar();
  await t.boton('¿Qué toca hoy?');
  await t.ver('Ahora no tengo conexión');
  await t.volver();
  await t.boton('Reintentar');
  await t.ver(/Diferencias sin revisar: 1\./);
  assert.equal(await t.page.getByText('Ahora no tengo conexión').count(), 0);
  await t.page.reload();
  await t.page.getByLabel('Pregunta al asistente').waitFor();
  await t.page.getByLabel('Pregunta al asistente').fill('¿y ahora?');
  await t.boton('Enviar');
  await t.page.getByText(/Diferencias sin revisar: 1\./).nth(1).waitFor();
  await t.boton('Conversaciones', { exact: true });
  await t.ver('Hoy');
  await t.captura('09-conversaciones');
  await t.boton(/^¿Qué me falta por revisar\?/);
  await t.ver('Repásalo y confírmalo.');
  await t.boton('Conversaciones', { exact: true });
  await t.boton(/^Borrar «¿Qué toca hoy/);
  await t.boton('¿Borrar?');
  assert.equal(await t.page.getByText('¿Qué toca hoy?').count(), 0);
  paso('conversaciones guardadas en el móvil: seguir, reintentar, volver a una y borrar');
  await t.atras();
  await t.atras();
  await t.boton(/^Huertas del Tajo/);
  await t.ver('Por revisar');
  await t.captura('09-recepcion');
  paso('Alba contesta con los datos de la tienda, lleva a la ficha y prepara una rotura sin guardarla');

  // ---- Claim ---------------------------------------------------------------
  const o = await abrir({ persona: c.personas[2], viewport: { width: 1200, height: 860 } });
  assert.equal(await o.page.getByRole('button', { name: /^Recepcionar/ }).count(), 0, 'the office does not receive');
  const reclamacion = async () => {
    await o.boton(/^Revisar/);
    await o.boton(/^Reclamaciones/);
    await o.page.getByText('Centro · HT-88213').click();
  };
  await reclamacion();
  await o.ver('Falta confirmar una diferencia');
  assert.ok(await o.page.getByRole('button', { name: 'Aprobar y abrir correo' }).isDisabled());
  await o.captura('10-sin-confirmar');

  await t.boton('Revisar', { exact: true });
  await t.ver('¿Qué ha pasado?');
  await t.captura('11-diferencia');
  await t.boton('Guardar revisión');
  await t.ver('se reclama al proveedor');
  await hasta(async () => (await admin.from('lineas').select('revision').eq('entrega_id', entrega).eq('nombre', 'Aguacate Hass').single()).data.revision === 'reclamada', 'la revisión');
  await hasta(async () => (await admin.from('casos').select('estado').eq('entrega_id', entrega).single()).data.estado === 'por_aprobar', 'el borrador');
  await o.page.reload();
  await reclamacion();
  await o.page.getByLabel('Mensaje').waitFor();
  const cuerpo = await o.page.getByLabel('Mensaje').inputValue();
  assert.match(cuerpo, /llegó con faltas y con producto dañado/);
  assert.match(cuerpo, /Aguacate Hass: faltan 2 de 10 y 2 dañadas \(48,00\s€\)/);
  await o.page.getByLabel('Correo del proveedor').fill('proveedor@example.com');
  await o.captura('12-reclamacion');
  // What the mail app would get.
  const correos = [];
  const cdp = await o.page.context().newCDPSession(o.page);
  await cdp.send('Page.enable');
  cdp.on('Page.frameRequestedNavigation', (e) => e.url.startsWith('mailto:') && correos.push(decodeURIComponent(e.url)));
  await o.boton('Aprobar y abrir correo');
  await hasta(() => correos.length, 'el correo');
  const enlace = correos[0].match(/https?:\S+\/responder#[\w-]{43}/)[0];
  await o.boton('Ya la he enviado');
  await o.ver('Reclamación enviada');
  assert.ok(!(await o.page.getByLabel('Mensaje').inputValue()).includes('/responder#'), 'the link opens the claim: it is not kept');
  await o.ver('Esperando su respuesta');

  // ---- The supplier, from the link -----------------------------------------
  const p = await abrir({ url: enlace });
  await p.ver('ha encontrado diferencias en vuestra entrega');
  await p.ver('Faltan 2 de 10 y 2 dañadas');
  const cargadas = () => p.page.evaluate(() => [...document.querySelectorAll('a > img')].map((i) => i.complete && i.naturalWidth > 0));
  await hasta(async () => (await cargadas()).join() === 'true,true', 'el albarán y el daño, sin la etiqueta');
  await p.captura('13-proveedor');
  await p.boton('Línea a línea');
  assert.ok(await p.page.getByRole('button', { name: 'Falta una línea' }).isDisabled());
  await p.page.getByRole('button', { name: 'Una parte' }).or(p.page.getByRole('radio', { name: 'Una parte' })).first().click();
  await p.page.getByLabel(/^Cajas que aceptáis/).first().fill('3');
  await p.boton(/^Motivo sobre/);
  await p.page.getByText('No se aprecia el daño en la foto').last().click();
  await p.page.locator('input[type=file]').setInputFiles({ name: 'muelle.png', mimeType: 'image/png', buffer: await p.page.screenshot() });
  await p.page.getByAltText('Foto para enviar').waitFor();
  await p.captura('14-proveedor-lineas');
  await p.boton('Continuar');
  await p.ver('Aceptáis 3 cajas de 4');
  assert.ok(await p.page.getByRole('button', { name: 'Enviar respuesta' }).isDisabled(), 'somebody has to sign it');
  await p.page.getByLabel('Número de factura, si ya lo tenéis').fill('R-77');
  await p.page.getByLabel('Quién responde').fill('Administración');
  await p.captura('15-proveedor-enviar');
  await p.boton('Enviar respuesta');
  await p.ver('Respuesta enviada');
  await p.captura('16-proveedor-enviada');
  await p.page.reload();
  await p.ver('Ya habéis respondido');

  await o.page.reload();
  await o.ver('Ha respondido Huertas del Tajo');
  await reclamacion();
  await o.ver('«No se aprecia el daño en la foto»');
  await o.page.getByAltText('Foto del proveedor').waitFor();
  await o.captura('17-respuesta');
  await o.boton(/^Aceptar 36,00/);
  await o.ver('aún no cuenta como cobrado');
  await o.ver('Se reclamaron 48,00');
  assert.equal(await o.page.getByLabel('Factura donde aparece el abono').inputValue(), 'R-77');
  await p.page.reload();
  await p.ver('ha aceptado vuestra respuesta');
  assert.equal(await p.page.getByRole('button', { name: /respuesta|Responder/ }).count(), 0, 'settled: nothing left to change');
  await p.page.goto(enlace.replace(/#.*/, `#${'x'.repeat(43)}`));
  await p.ver('Este enlace ya no sirve');
  await o.page.getByLabel('Factura donde aparece el abono').fill('F-2026/118');
  await o.boton('Abono visto');
  await o.ver('Abonado en F-2026/118');
  paso('no se reclama hasta confirmar la diferencia; el proveedor responde desde el enlace; la oficina acepta y cobra');

  // ---- Breakages -----------------------------------------------------------
  await t.page.reload();
  await t.cortar();
  await t.boton(/^Roturar/);
  await t.boton(/^Producto en balda/);
  await t.boton('Manual');
  await t.volver();
  await t.boton('Contarlo');
  await t.page.waitForTimeout(600);
  await t.boton('Terminar');
  await t.page.waitForFunction(() => document.querySelector('[aria-label="Cajas roturadas"]').value === '4');
  assert.equal(await t.page.getByLabel('Producto', { exact: true }).inputValue(), 'Yogur natural');
  await t.ver('Merma');
  await t.boton('Fotografiar la rotura');
  await t.foto();
  await t.page.getByAltText('Foto de la rotura').waitFor();
  await t.captura('13-rotura');
  await t.boton('Registrar rotura', { exact: true });
  await t.ver('Rotura registrada');

  await t.boton(/^Roturar/);
  await t.boton(/^Del conductor/);
  await t.foto();
  await t.ver('Todo el albarán');
  await t.ver('Imputa: transportista');
  await t.boton('Producto', { exact: true });
  await t.boton('Calabacín');
  await t.boton('Registrar rotura', { exact: true });
  await t.ver('Rotura registrada');
  await hasta(async () => (await deCentro('roturas')).length === 2, 'las roturas');
  const rs = await deCentro('roturas', 'nombre, motivo, cajas, origen, estado, entrega_id, producto_id, fotos(ruta)');
  const merma = rs.find((r) => r.origen === 'balda');
  assert.deepEqual([merma.nombre, merma.motivo, merma.cajas, merma.fotos.length], ['Yogur natural', 'Merma', 4, 1]);
  const conductor = rs.find((r) => r.origen === 'conductor');
  assert.equal(conductor.entrega_id, entrega);
  assert.ok(conductor.producto_id);
  await o.page.reload();
  await o.boton(/^Roturas/);
  await o.boton(/^Yogur natural Merma/);
  await o.captura('14-aprobar-rotura');
  await o.boton('Aprobar', { exact: true });
  await hasta(async () => (await deCentro('roturas')).some((r) => r.estado === 'aprobada'), 'la aprobación');
  paso('rotura contada por voz con foto, rotura del conductor por su albarán y aprobación');

  // ---- Expiry task ---------------------------------------------------------
  await t.page.reload();
  await t.boton(/^Notificaciones/);
  await t.captura('15-notificaciones');
  await t.page.getByText('¿Cuántas quedan de Mango Kent?').last().click();
  await t.page.getByLabel('¿Cuántas quedan?', { exact: true }).fill('3');
  await t.boton('−50 %');
  await t.captura('16-tarea');
  await t.boton('Guardar', { exact: true });
  await hasta(async () => (await deCentro('tareas', 'quedan, accion, descuento')).some((x) => x.quedan === 3 && x.accion === 'rebajar' && x.descuento === 50), 'la tarea');
  paso('aviso de caducidad respondido');

  // ---- A note of several pages, and a line with two dates ------------------
  await t.boton(/^Recepcionar/);
  await t.boton('Tiene varias páginas');
  await t.foto();
  await t.ver('Página 2');
  await t.captura('40-camara-paginas');
  await t.foto();
  await t.boton('Leer las 2 páginas');
  await t.ver(/Las líneas suman 100,00\s€ y el albarán dice 150,00/);
  await t.captura('41-falta-pagina');
  await t.boton('Añadir una página');
  await t.foto();
  await t.ver('Nata');
  await t.ver('0 de 3 líneas');
  assert.equal(await t.page.getByText('¿Falta una página?').count(), 0);
  await t.page.getByText('Queso fresco').click();
  await t.page.getByLabel('Cajas', { exact: true }).fill('10');
  await t.boton('Comprobar');
  await t.ver('1 de 3 líneas');
  await t.page.getByText('Queso fresco').click();
  await t.boton('Hay cajas con otra fecha');
  await t.page.getByLabel('Su caducidad').fill(new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10));
  await t.page.getByLabel('Cajas con esa fecha', { exact: true }).fill('4');
  await t.ver(/quedan 6 cajas con/);
  await t.captura('42-dos-fechas');
  await t.boton('Guardar línea');
  await t.boton('Aceptar Mantequilla');
  await t.ver('1 producto de origen animal sin lote');
  await t.captura('42-sin-lote');
  await t.boton('Ponerlo');
  await t.page.getByLabel('Lote (opcional)').fill('N-3');
  await t.page.getByLabel('Cajas', { exact: true }).fill('4');
  await t.boton('Comprobar');
  await t.ver('3 de 3 líneas');
  assert.equal(await t.page.getByText('origen animal sin lote').count(), 0);
  await t.boton('Corregir el albarán');
  await t.captura('43-datos-iva');
  await t.atras();
  await t.boton('Cerrar recepción');
  await hasta(async () => (await deCentro('entregas', 'proveedor, estado, total')).some((e) => e.proveedor === 'Lácteos Duero' && e.estado === 'cerrada' && e.total === 156), 'el albarán de tres páginas');
  assert.deepEqual((await deCentro('lotes', 'nombre, cuantas, en')), [{ nombre: 'Queso fresco', cuantas: 4, en: 'cajas' }]);
  paso('albarán de varias páginas, la que faltaba después, y una línea con dos fechas');

  // ---- Shelf dates and the note for the next shift -------------------------
  await t.boton(/^Revisar/);
  await t.boton(/^Caducidades/);
  await t.captura('44-caducidades');
  await t.boton('Apuntar una fecha de la balda');
  await t.page.getByLabel('Buscar', { exact: true }).fill('nata');
  await t.page.getByText('Nata').click();
  await t.boton('Leer la fecha con una foto');
  await t.foto();
  await t.page.waitForFunction(() => document.querySelector('input[type=date]')?.value);
  await t.boton('Unidades');
  await t.page.getByLabel('¿Cuántas hay?', { exact: true }).fill('9');
  await t.captura('45-fecha-balda');
  await t.boton('Guardar la fecha');
  await hasta(async () => (await deCentro('lotes', 'nombre, cuantas, en, lote')).some((x) => x.nombre === 'Nata' && x.cuantas === 9 && x.en === 'uds' && x.lote === 'PR-7731'), 'la fecha de la balda');
  await t.ver(/había 9 uds/);

  const { data: luis } = await admin.from('perfiles').select('id').eq('cadena_id', c.cadena.id).eq('nombre', 'Luis').single();
  await admin.from('relevos').insert({ id: crypto.randomUUID(), cadena_id: c.cadena.id, tienda_id: c.centro, texto: 'La cámara de lácteos pita', creado_por: luis.id, ocurrido_at: new Date().toISOString() });
  await t.page.reload();
  await t.boton(/^Nota de Luis/);
  await t.boton('Enterado');
  await t.cortar();
  await t.page.getByLabel('Para el siguiente turno').fill('He pedido más bolsas');
  await t.captura('46-relevo');
  await t.boton('Dejar la nota');
  await t.ver('¿Qué hago ahora?');
  assert.equal(await t.page.getByText('Nota de Luis').count(), 0);
  await t.volver();
  await hasta(async () => (await deCentro('relevos', 'texto, visto_por')).filter((r) => (r.texto.startsWith('He pedido') ? !r.visto_por : r.visto_por)).length === 2, 'el relevo');
  paso('fecha leída en la balda, y la nota de un turno a otro sin cobertura');

  await o.page.reload();
  await o.boton('Resumen de la semana');
  await o.ver('Tienda a tienda');
  await o.captura('47-resumen');
  await o.atras();
  paso('la oficina ve lo que suma cada tienda');

  // From long before what a phone keeps, with its photo on the server.
  const at = new Date(Date.now() - 200 * 86_400_000).toISOString();
  const ruta = `${c.cadena.id}/${c.centro}/${crypto.randomUUID()}.jpg`;
  const papel = await t.page.screenshot({ type: 'jpeg' });
  assert.equal((await c.marta.storage.from('fotos').upload(ruta, papel, { contentType: 'image/jpeg' })).error, null);
  const vieja = { id: crypto.randomUUID(), rev: 1, estado: 'cerrada', proveedor: 'Bodegas Antiguas', numero: 'BA-7', iniciada_at: at, cerrada_at: at,
    lineas: [{ id: crypto.randomUUID(), nombre: 'Vino joven', lote: 'VJ-19', esperado: 10, contado: 10, danado: 0, importe: 200, modo: 'manual', confianza: 1 }],
    fotos: [{ id: crypto.randomUUID(), tipo: 'albaran', ruta }] };
  assert.equal((await c.marta.rpc('guardar_entrega', { p: vieja })).error, null);
  assert.equal(await t.page.getByRole('button', { name: /^Histórico y datos/ }).count(), 0, 'store staff have no history');
  await o.boton(/^Histórico y datos/);
  await o.boton('12 meses');
  await o.page.getByLabel('Buscar en el histórico').fill('vj19');
  await o.ver('Vino joven · lote VJ-19');
  await o.captura('48-historico');
  await o.boton(/^Bodegas Antiguas/);
  await o.ver('10 de 10 cajas · lote VJ-19');
  await o.boton(/Albarán original/);
  await o.page.waitForFunction(() => document.querySelector('[role=dialog] img')?.naturalWidth > 0);
  await o.captura('49-foto-antigua');
  await o.boton('Cerrar la foto');
  await o.atras();
  await o.ver('Vino joven · lote VJ-19');
  await o.boton('Datos', { exact: true });
  await o.ver('Mes a mes');
  await o.captura('50-datos');
  await o.cortar();
  await o.boton('3 meses');
  await o.ver('No se ha podido traer');
  await o.volver();
  await o.boton('Reintentar');
  await o.ver('Tirado por caducidad');
  await o.atras();
  paso('la oficina encuentra por el lote una entrega de hace meses, con su foto');

  // ---- Product sheets ------------------------------------------------------
  await t.boton('Buscar o escanear un producto');
  await t.page.getByLabel('Buscar', { exact: true }).fill('mango');
  await t.page.getByText('Mango Kent').click();
  await t.ver('3 cajas · hoy');
  await t.captura('17-producto');
  await t.boton('Contar', { exact: true });
  await t.page.getByLabel('Cajas', { exact: true }).fill('2');
  await t.boton('Guardar recuento');
  await t.ver('2 cajas · hoy');
  await hasta(async () => (await deCentro('recuentos')).length === 1, 'el recuento');

  const barras = await abrir({ persona: c.personas[0], en: await navegador(await video(nav, 'ean', EAN, join(tmp, 'ean.mjpeg'))) });
  await barras.ver('Huertas del Tajo');
  const antes = peticiones.length;
  await barras.boton('Buscar o escanear un producto');
  await barras.ver('Última cantidad vista');
  await barras.ver('Mango Kent');
  // The barcode is still in front of the camera.
  await barras.atras();
  await barras.page.waitForFunction(() => document.querySelector('video')?.videoWidth > 0);
  await barras.captura('18-buscar');
  await barras.page.waitForTimeout(2_000);
  assert.ok(await barras.page.getByLabel('Buscar', { exact: true }).isVisible(), 'going back does not open the same product again');
  await barras.atras();
  await barras.boton(/^Roturar/);
  await barras.boton(/^Producto en balda/);
  await barras.page.getByAltText('Foto de la rotura').waitFor();
  await barras.ver('Mango Kent');
  assert.equal(peticiones.length, antes, 'the barcode is read on the phone');
  paso('ficha de producto, recuento y código de barras leído solo, sin pulsar nada');
}).finally(async () => {
  gemini.close();
  await rm(tmp, { recursive: true, force: true });
});
