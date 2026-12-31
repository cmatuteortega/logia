// Sample warehouse for the demo: products, deliveries and breakages that refer to each other,
// dated around today. Only the demo may import this file.
import { AJUSTES, type Fallo, type LineaLeida } from '../../supabase/functions/_shared/reglas';
import type { AlbaranLeido, Base, Entrega, FilaPanel, Linea, ProductoBase, Persona, Resultado, Rotura, Usuario } from '../datos/tipos';
import type { CasoGuardado } from './useFuenteDemo';

const cuando = (dias: number, hhmm: string) => {
  const d = new Date();
  d.setDate(d.getDate() + dias);
  const [h, m] = hhmm.split(':').map(Number);
  d.setHours(h, m, 0, 0);
  return d.toISOString();
};
const fecha = (dias: number) => cuando(dias, '12:00').slice(0, 10);
const corta = (dias: number) => new Date(cuando(dias, '12:00')).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' });

export const TIENDA = 't-1';

export type Empleado = Usuario & { usuario: string; password: string; tarjeta: string };

const EMPRESA = { cadena_id: 'c-1', cadena: 'Mercados Ribera', tienda_id: TIENDA, tienda: 'Muelle 3' };

/** Demo employees. They ship in the APK: never put a real password here. */
export const EMPLEADOS: Empleado[] = [
  { ...EMPRESA, id: 'e-001', nombre: 'Javi Moreno', cargo: 'Operario', oficina: false, usuario: 'javi', password: 'muelle3', tarjeta: 'JM-4821' },
  { ...EMPRESA, id: 'e-002', nombre: 'Lucía Ortega', cargo: 'Responsable', oficina: true, usuario: 'lucia', password: 'muelle3', tarjeta: 'LO-7356' },
];

type Articulo = { nombre: string; unidad: string; uds: number; ean: string; lote: string; cad: number; coste: number; fresco: boolean };
const articulo = (nombre: string, unidad: string, uds: number, ean: string, lote: string, cad: number, coste: number, fresco = true): Articulo => ({ nombre, unidad, uds, ean, lote, cad, coste, fresco });

const PLATANO = articulo('Plátano Canario IGP', 'cajas 18 kg', 1, '8412345671111', 'L-2251', 6, 21.6);
const NARANJA = articulo('Naranja Navelina 8 kg', 'cajas 8 kg', 8, '8412345672222', 'L-2254', 19, 9.2);
const AGUACATE = articulo('Aguacate Hass cal. 16', 'cajas 4 kg', 4, '8412345678904', 'L-2260', 13, 14.5);
const MANGO = articulo('Mango Kent', 'cajas 5 kg', 6, '8412345673333', 'L-2258', 4, 16);
const LIMA = articulo('Lima ácida 5 kg', 'cajas 5 kg', 10, '8412345674444', 'L-2259', 23, 11.4);
const TOMATE = articulo('Tomate pera 6 kg', 'cajas 6 kg', 6, '8412345675555', 'L-2249', 8, 8.7);
const PIMIENTO = articulo('Pimiento rojo cat. I', 'cajas 5 kg', 5, '8412345676666', 'L-2247', 9, 10.9);
const CALABACIN = articulo('Calabacín verde 5 kg', 'cajas 5 kg', 5, '8412345677777', 'L-2244', 7, 7.3);
const YOGUR = articulo('Yogur natural 4×125 g', 'cajas', 12, '8412345678881', 'LC-118', 1, 13.2);
const LECHE = articulo('Leche fresca entera 1 l', 'cajas', 6, '8412345678898', 'LC-121', 12, 6.1);
const GUISANTES = articulo('Guisantes congelados 1 kg', 'cajas', 10, '8412345679994', 'CB-044', 220, 17.8, false);
const ARTICULOS = [PLATANO, NARANJA, AGUACATE, MANGO, LIMA, TOMATE, PIMIENTO, CALABACIN, YOGUR, LECHE, GUISANTES];

const leida = (a: Articulo, esperado: number): LineaLeida => ({
  nombre: a.nombre, ean: a.ean, lote: a.lote, caducidad: fecha(a.cad), unidad: a.unidad, uds_caja: a.uds, fresco: a.fresco,
  esperado, kilos: null, precio: a.coste, importe: Math.round(a.coste * esperado * 100) / 100, confianza: 1,
});

const linea = (id: string, a: Articulo, esperado: number, x: Partial<Linea> = {}): Linea => ({
  ...leida(a, esperado), id, producto_id: a.ean, contado: esperado, danado: 0, modo: 'manual', corregida: false,
  peticion: null, revision: null, revisado: null, danado_revisado: null, ...x,
});
const revisada = (contado: number, revision: Resultado): Partial<Linea> => ({ contado, revision, revisado: contado, danado_revisado: 0 });

const entrega = (id: string, numero: string, proveedor: string, dias: number, hhmm: string, palets: number, por: string, lineas: Linea[]): Entrega => ({
  id, numero, proveedor, palets, lineas, tienda_id: TIENDA, fecha: corta(dias), marcada: false, estado: 'cerrada', iniciada_at: cuando(dias, hhmm), cerrada_at: cuando(dias, hhmm),
  creada_por: por, fotos: [], rev: 1, aqui: false, ilegible: false, error: null,
});

const [JAVI, LUCIA] = EMPLEADOS.map((e) => e.id);

const ENTREGAS: Entrega[] = [
  entrega('r-71', 'ALB-2026-12471', 'Hortalizas del Sur', 0, '11:47', 2, JAVI, [
    linea('l-711', AGUACATE, 24, { contado: 22 }), linea('l-712', TOMATE, 20), linea('l-713', PIMIENTO, 14), linea('l-714', CALABACIN, 9), linea('l-715', MANGO, 12),
  ]),
  entrega('r-68', 'ALB-2026-12468', 'Lácteos Coval', 0, '10:12', 1, LUCIA, [linea('l-681', YOGUR, 30), linea('l-682', LECHE, 40)]),
  entrega('r-63', 'ALB-2026-12463', 'Pescados Nores', 0, '09:40', 1, JAVI, [linea('l-631', LIMA, 6, { contado: 5 })]),
  entrega('r-55', 'ALB-2026-12455', 'Congelados Brea', 0, '08:15', 3, LUCIA, [linea('l-551', NARANJA, 30, revisada(33, 'aceptada')), linea('l-552', GUISANTES, 27)]),
  entrega('r-02', 'ALB-2026-12402', 'Frutas Beltrán', -7, '12:20', 1, JAVI, [linea('l-021', AGUACATE, 24, revisada(22, 'reclamada')), linea('l-022', PLATANO, 18), linea('l-023', MANGO, 10)]),
  entrega('r-37', 'ALB-2026-12337', 'Hortalizas del Sur', -14, '11:05', 2, LUCIA, [linea('l-371', AGUACATE, 18), linea('l-372', TOMATE, 24, revisada(20, 'reclamada')), linea('l-373', CALABACIN, 12)]),
  entrega('r-80', 'ALB-2026-12280', 'Frutas Beltrán', -21, '12:41', 1, JAVI, [linea('l-801', AGUACATE, 24, revisada(25, 'aceptada')), linea('l-802', NARANJA, 30), linea('l-803', LIMA, 6)]),
];

/** From before what a phone keeps: only the history finds them. */
export const ANTIGUAS: Entrega[] = [
  entrega('r-90', 'ALB-2026-11940', 'Lácteos Coval', -48, '10:05', 1, LUCIA, [linea('l-901', { ...YOGUR, lote: 'LC-092' }, 28), linea('l-902', { ...LECHE, lote: 'LC-095' }, 36)]),
  entrega('r-91', 'ALB-2026-11602', 'Hortalizas del Sur', -76, '11:20', 2, JAVI, [linea('l-911', { ...TOMATE, lote: 'L-2107' }, 22, revisada(19, 'reclamada')), linea('l-912', { ...PIMIENTO, lote: 'L-2103' }, 14)]),
  entrega('r-92', 'ALB-2026-10877', 'Frutas Beltrán', -134, '12:35', 1, JAVI, [linea('l-921', { ...AGUACATE, lote: 'L-1893' }, 20, revisada(18, 'aceptada')), linea('l-922', { ...LIMA, lote: 'L-1890' }, 8)]),
  entrega('r-93', 'ALB-2026-09315', 'Congelados Brea', -221, '08:30', 3, LUCIA, [linea('l-931', { ...GUISANTES, lote: 'CB-019' }, 32)]),
];

/** What was thrown away, given, saved and broken, some day of each of the last months. */
export const EUROS_ANTIGUOS = [
  { at: cuando(0, '09:00'), tirado: 18.4, donado: 6.1, salvado: 26.4, roto: 14.5 },
  { at: cuando(-7, '09:00'), tirado: 41.2, donado: 12.2, salvado: 31.7, roto: 29 },
  { at: cuando(-48, '09:00'), tirado: 163.8, donado: 38.5, salvado: 71.2, roto: 52.3 },
  { at: cuando(-76, '09:00'), tirado: 188.1, donado: 29.9, salvado: 44.6, roto: 61 },
  { at: cuando(-134, '09:00'), tirado: 204.7, donado: 22.4, salvado: 18.3, roto: 48.6 },
  { at: cuando(-221, '09:00'), tirado: 231.5, donado: 14.8, salvado: 0, roto: 57.2 },
];

const PRODUCTOS: ProductoBase[] = ARTICULOS.map((a) => ({
  id: a.ean, nombre: a.nombre, eans: [a.ean], foto: null,
  formato: `${a.unidad[0].toUpperCase()}${a.unidad.slice(1)} · ${a.uds} ${a.uds === 1 ? 'ud' : 'uds'} por caja`,
}));

const rotura = (x: Partial<Rotura> & Pick<Rotura, 'id' | 'nombre' | 'producto_id' | 'motivo' | 'origen' | 'cajas' | 'ocurrida_at'>): Rotura => ({
  tienda_id: TIENDA, entrega_id: null, linea_id: null, observaciones: '', estado: 'pendiente', creada_por: JAVI, fotos: [], ...x,
});

const PANEL: FilaPanel[] = [
  { periodo: 'semana', tienda_id: TIENDA, entregas: 9, incidencias: 3, por_cobrar: 0, cobrado: 0, tirado: 18.4, donado: 6.1, salvado: 26.4, roto: 14.5, sin_precio: 0 },
  { periodo: 'anterior', tienda_id: TIENDA, entregas: 14, incidencias: 4, por_cobrar: 0, cobrado: 34.8, tirado: 41.2, donado: 12.2, salvado: 31.7, roto: 29, sin_precio: 1 },
  { periodo: 'mes', tienda_id: TIENDA, entregas: 48, incidencias: 13, por_cobrar: 0, cobrado: 112.6, tirado: 137.5, donado: 40.3, salvado: 96.8, roto: 66.4, sin_precio: 1 },
];

export const BASE: Base = {
  entregas: ENTREGAS,
  productos: PRODUCTOS,
  roturas: [
    rotura({ id: 'x-1', nombre: GUISANTES.nombre, producto_id: GUISANTES.ean, entrega_id: 'r-55', cajas: 2, motivo: 'Cadena de frío', origen: 'conductor', ocurrida_at: cuando(0, '08:30') }),
    rotura({ id: 'x-2', nombre: AGUACATE.nombre, producto_id: AGUACATE.ean, cajas: 1, motivo: 'Caja aplastada', origen: 'balda', ocurrida_at: cuando(-6, '17:10'), estado: 'aprobada' }),
  ],
  recuentos: [],
  // Marked down yesterday and due today: the question is whether it worked.
  lotes: [{ id: 'lt-1', tienda_id: TIENDA, producto_id: LECHE.ean, nombre: LECHE.nombre, lote: 'LC-109', caducidad: fecha(-1), uds_caja: LECHE.uds, cuantas: 9, en: 'uds', ocurrido_at: cuando(-4, '18:20') }],
  tareas: [
    { id: 'k-1', tienda_id: TIENDA, linea_id: 'l-681', lote_id: null, producto_id: YOGUR.ean, producto: YOGUR.nombre, motivo: `Caduca mañana · lote ${YOGUR.lote}`, caducidad: fecha(1), dia: fecha(0), estado: 'pendiente', quedan: null, en: 'cajas', uds_caja: YOGUR.uds, accion: null, descuento: null, hecha_at: null },
    { id: 'k-0', tienda_id: TIENDA, linea_id: null, lote_id: 'lt-1', producto_id: LECHE.ean, producto: LECHE.nombre, motivo: 'Caduca mañana · lote LC-109', caducidad: fecha(-1), dia: fecha(-2), estado: 'hecha', quedan: 9, en: 'uds', uds_caja: LECHE.uds, accion: 'rebajar', descuento: 30, hecha_at: cuando(-2, '10:05') },
  ],
  relevos: [
    { id: 'n-1', tienda_id: TIENDA, texto: 'La cámara de lácteos pita desde las siete. He avisado al técnico, viene hoy por la mañana.', creado_por: 'e-003', ocurrido_at: cuando(-1, '21:40'), visto_por: null },
  ],
  esperadas: [
    { proveedor: 'Verduras Gandía', veces: 8, semanas: 8, hora: '14:00', lineas: 8 },
    { proveedor: 'Panadería Olmo', veces: 7, semanas: 8, hora: '15:30', lineas: 3 },
    { proveedor: 'Aceites Lucena', veces: 5, semanas: 8, hora: '17:00', lineas: 6 },
    { proveedor: 'Carnes Medina', veces: 4, semanas: 8, hora: '18:15', lineas: 4 },
  ],
  casos: [],
  subidas: [{ id: 's-1', nombre: TOMATE.nombre, proveedor: 'Hortalizas del Sur', antes: 7.9, ahora: 8.7 }],
  panel: PANEL,
  ajustes: AJUSTES,
  tiendas: { [TIENDA]: EMPRESA.tienda },
  personas: { ...Object.fromEntries(EMPLEADOS.map((e) => [e.id, e.nombre])), 'e-003': 'Nerea Gil' },
};

export const EQUIPO: Persona[] = EMPLEADOS.map((e) => ({ id: e.id, nombre: e.nombre, oficina: e.oficina, encargado: false, tienda_id: e.tienda_id, tarjeta_desde: e.oficina ? null : cuando(-90, '09:00') }));

/** Claims already on their way when the demo starts. */
export const CASOS_INICIALES: Record<string, CasoGuardado> = {
  'r-02': {
    estado: 'enviada', enviada_at: cuando(-6, '10:30'),
    respuesta: { at: cuando(-1, '17:05'), de: 'Administración de Frutas Beltrán', como: 'rectificativa', ref: '', fotos: [] },
    dicho: { 'l-021': { aceptada: 1, motivo: 'Salió completo de nuestro almacén' } },
  },
  'r-37': { estado: 'cobrada', abono: 'F-2026/0918' },
};
export const CORREOS: Record<string, string> = { 'Hortalizas del Sur': 'pedidos@example.com', 'Frutas Beltrán': 'ventas@example.com' };

const HISTORIAL: Fallo[] = [{ clave: AGUACATE.ean, faltaron: 2, danadas: 0 }, { clave: MANGO.ean, faltaron: 0, danadas: 3 }];

/** What the demo "reads" from any delivery note. */
export const ALBARAN = (): AlbaranLeido => ({
  proveedor: 'Frutas Beltrán', numero: 'ALB-2026-12480', fecha: corta(0), palets: 1, historial: HISTORIAL,
  impuestos: [{ tipo: 4, base: 1273.2, cuota: 50.93 }], total: 1324.13,
  lineas: [{ ...leida(PLATANO, 18), caducidad: null }, leida(NARANJA, 30), leida(AGUACATE, 24), leida(MANGO, 12), leida(LIMA, 6)],
});

/** What the demo reads from any barcode. */
export const EAN_LEIDO = AGUACATE.ean;
export const etiquetaDe = (nombre: string) => {
  const a = ARTICULOS.find((x) => x.nombre === nombre) ?? AGUACATE;
  return { nombre: a.nombre, ean: a.ean, lote: a.lote, caducidad: fecha(a.cad) };
};
