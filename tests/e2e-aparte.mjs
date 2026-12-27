// Two paths that do not need the AI: a delivery written by hand without coverage from beginning
// to end, and the demo, which must never touch the server.
import assert from 'node:assert/strict';
import { admin, cliente } from './local.mjs';
import { abrir, hasta, paso, recorrido } from './navegador.mjs';

const c = await cliente('aparte');
const deCentro = async (tabla, sel = '*') => (await admin.from(tabla).select(sel).eq('tienda_id', c.centro)).data;

await recorrido(async () => {
  // ---- By hand and offline from beginning to end ---------------------------
  const m = await abrir({ persona: c.personas[0] });
  await m.cortar();
  await m.boton(/^Recepcionar/);
  await m.boton('Manual');
  await m.boton('Añadir una línea');
  await m.page.getByLabel('Producto', { exact: true }).fill('Pan de molde');
  await m.page.getByLabel('Cajas en el albarán', { exact: true }).fill('6');
  await m.page.getByLabel('Importe de la línea (€)').fill('30');
  await m.page.getByLabel('Cajas', { exact: true }).fill('5');
  await m.boton('Guardar con incidencia');
  await m.ver('Falta 1');
  await m.boton('Rotura', { exact: true });
  await m.boton('Producto', { exact: true });
  await m.boton('Pan de molde');
  await m.boton('Fotografiar la rotura');
  await m.foto();
  await m.page.getByAltText('Foto de la rotura').waitFor();
  await m.boton('Registrar rotura', { exact: true });
  await m.ver('Falta 1 · 1 mal');
  await m.boton('Cerrar recepción');
  await m.ver('Datos del albarán');
  await m.page.getByLabel('Proveedor').fill('Panadería Sol');
  await m.boton('Guardar', { exact: true });
  await m.boton('Cerrar recepción');
  await m.ver('Panadería Sol');
  await m.boton(/^Revisar/);
  await m.page.getByText('Pan de molde').click();
  await m.page.getByText('Llegaron dañadas').click();
  await m.boton('Seguir con la rotura');
  await m.boton('Registrar rotura', { exact: true });
  await m.ver('Revisada');
  await m.page.getByRole('button', { name: 'Volver' }).click();
  await m.ver(/sin cobertura|por enviar|Panadería Sol/);
  await m.volver();
  const pan = async () => (await admin.from('casos').select('importe, caso_lineas(esperado, contado, danado), entregas!inner(proveedor, fotos(tipo))').eq('tienda_id', c.centro).eq('entregas.proveedor', 'Panadería Sol')).data[0];
  // One damaged while unloading and the missing one that did come, also damaged: two at 5 €.
  await hasta(async () => (await pan())?.importe === 10, 'la reclamación del pan');
  const p = await pan();
  assert.deepEqual(p.caso_lineas, [{ esperado: 6, contado: 6, danado: 2 }]);
  assert.deepEqual(p.entregas.fotos, [{ tipo: 'incidencia' }]);
  await hasta(async () => (await deCentro('roturas')).filter((r) => r.nombre === 'Pan de molde').length === 2, 'las roturas del pan');
  await m.boton('Tu cuenta');
  await m.boton(/^Cola de sincronización/);
  await m.ver('Todo está enviado');
  paso('recepción a mano, rotura en la descarga y revisión, todo sin cobertura');

  // ---- The demo stays apart ------------------------------------------------
  assert.ok(!m.pedidas.some((u) => /ejemplo|Demo/.test(u)), 'the real app does not load the sample data');
  const d = await abrir({});
  await d.captura('00-entrar');
  await d.boton('Ver la demostración');
  await d.ver('Demostración con datos de ejemplo');
  await d.ver('Muelle 3');
  await d.captura('20-demo-inicio');
  await d.boton(/^Recepcionar/);
  await d.foto();
  await d.ver('Alba te pide');
  await d.captura('21-demo-lineas');
  await d.boton(/^Aceptar las/);
  await d.atras();
  await d.boton(/^Revisar/);
  await d.boton(/^Reclamaciones/);
  await d.ver('Por cobrar');
  await d.captura('22-demo-reclamaciones');
  await d.atras();
  await d.page.getByLabel('Pregunta al asistente').fill('roturas');
  await d.boton('Enviar');
  await d.ver('Demostración · respuesta de ejemplo');
  await d.page.getByLabel('Pregunta al asistente').fill('hay dos leches rotas');
  await d.boton('Enviar');
  await d.page.getByRole('button', { name: /^Registrar rotura Leche fresca entera 1 l · 2 cajas/ }).waitFor();
  await d.captura('23-demo-alba');
  await d.boton(/^Registrar rotura Leche fresca entera 1 l · 2 cajas/);
  assert.equal(await d.page.getByLabel('Cajas roturadas', { exact: true }).inputValue(), '2');
  await d.boton('Registrar rotura', { exact: true });
  await d.ver('Hecho');
  assert.ok(await d.page.getByRole('button', { name: /^Registrar rotura Leche/ }).isDisabled(), 'the same breakage is not registered twice');
  await d.captura('24-demo-alba-hecho');
  assert.ok(!d.pedidas.some((u) => u.includes('54321')), 'the demo never talks to the server');
  paso('la demostración funciona aparte, sin tocar el servidor');
});
