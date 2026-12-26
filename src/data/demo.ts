// Demo warehouse: products, receptions and breakages that reference each other, so
// every screen tells the same story. It lives in memory (see useDemo) and is what a
// real store has to replace.

import { HOY, LINEAS, type Tono } from './fixtures';

export type Producto = {
  /** The EAN, or the name when the delivery note carried none. */
  id: string;
  ean: string;
  /** Other barcodes an employee linked to this product. */
  otrosEan?: string[];
  nombre: string;
  formato: string;
  /** Boxes the app believes are in the warehouse. */
  cajas: number;
  recontado?: boolean;
  lote: string;
  cad: string;
  foto?: string | null;
};

export type Resultado = 'aceptada' | 'reclamada' | 'corregida' | 'rotura';

export type LineaRecibida = {
  producto: string;
  esperado: number;
  real: number;
  sinEscanear?: boolean;
  /** How a difference was settled. A difference without it is still to review. */
  revision?: Resultado;
};

export type RecepcionCerrada = {
  albaran: string;
  proveedor: string;
  dia: string;
  hora: string;
  palets: number;
  recibidoPor: string;
  foto?: string | null;
  lineas: LineaRecibida[];
};

export type RoturaDemo = {
  id: number;
  producto?: string;
  albaran?: string;
  cajas: number;
  motivo: string;
  imputa: string;
  dia: string;
  estado: 'Pendiente' | 'Aprobada';
};

export type Datos = { productos: Producto[]; recepciones: RecepcionCerrada[]; roturas: RoturaDemo[] };

const CAJAS = [18, 41, 46, 12, 5];

const PRODUCTOS: Producto[] = [
  ...LINEAS.map((l, i) => ({
    id: l.ean,
    ean: l.ean,
    nombre: l.name,
    formato: `${l.unidad[0].toUpperCase()}${l.unidad.slice(1)} · ${l.udsCaja} ${l.udsCaja === 1 ? 'ud' : 'uds'} por caja`,
    cajas: CAJAS[i],
    lote: l.lote,
    cad: l.cad,
  })),
  { id: '8412345675555', ean: '8412345675555', nombre: 'Tomate pera 6 kg', formato: 'Cajas 6 kg · 6 uds por caja', cajas: 20, lote: 'L-2249', cad: '07/08/26' },
  { id: '8412345676666', ean: '8412345676666', nombre: 'Pimiento rojo cat. I', formato: 'Cajas 5 kg · 5 uds por caja', cajas: 14, lote: 'L-2247', cad: '08/08/26' },
  { id: '8412345677777', ean: '8412345677777', nombre: 'Calabacín verde 5 kg', formato: 'Cajas 5 kg · 5 uds por caja', cajas: 9, lote: 'L-2244', cad: '06/08/26' },
  { id: '8412345678881', ean: '8412345678881', nombre: 'Yogur natural 4×125 g', formato: 'Cajas · 12 uds por caja', cajas: 30, lote: 'LC-118', cad: '21/08/26' },
  { id: '8412345678898', ean: '8412345678898', nombre: 'Leche fresca entera 1 l', formato: 'Cajas · 6 uds por caja', cajas: 40, lote: 'LC-121', cad: '11/08/26' },
  { id: '8412345679994', ean: '8412345679994', nombre: 'Guisantes congelados 1 kg', formato: 'Cajas · 10 uds por caja', cajas: 25, lote: 'CB-044', cad: '15/03/27' },
];

const [PLATANO, NARANJA, AGUACATE, MANGO, LIMA] = LINEAS.map((l) => l.ean);
const [TOMATE, PIMIENTO, CALABACIN, YOGUR, LECHE, GUISANTES] = PRODUCTOS.slice(LINEAS.length).map((p) => p.id);

const ok = (producto: string, cajas: number): LineaRecibida => ({ producto, esperado: cajas, real: cajas });

const RECEPCIONES: RecepcionCerrada[] = [
  {
    albaran: 'ALB-2026-12471', proveedor: 'Hortalizas del Sur', dia: HOY, hora: '11:47', palets: 2, recibidoPor: 'Javi Moreno',
    lineas: [{ producto: AGUACATE, esperado: 24, real: 22 }, ok(TOMATE, 20), ok(PIMIENTO, 14), ok(CALABACIN, 9), ok(MANGO, 12)],
  },
  { albaran: 'ALB-2026-12468', proveedor: 'Lácteos Coval', dia: HOY, hora: '10:12', palets: 1, recibidoPor: 'Lucía Ortega', lineas: [ok(YOGUR, 30), ok(LECHE, 40)] },
  { albaran: 'ALB-2026-12463', proveedor: 'Pescados Nores', dia: HOY, hora: '09:40', palets: 1, recibidoPor: 'Javi Moreno', lineas: [{ producto: LIMA, esperado: 6, real: 5 }] },
  {
    albaran: 'ALB-2026-12455', proveedor: 'Congelados Brea', dia: HOY, hora: '08:15', palets: 3, recibidoPor: 'Lucía Ortega',
    lineas: [{ producto: NARANJA, esperado: 30, real: 33, revision: 'aceptada' }, ok(GUISANTES, 27)],
  },
  { albaran: 'ALB-2026-12402', proveedor: 'Frutas Beltrán', dia: '23 jul', hora: '12:20', palets: 1, recibidoPor: 'Javi Moreno', lineas: [ok(AGUACATE, 24), ok(PLATANO, 18), ok(MANGO, 10)] },
  { albaran: 'ALB-2026-12337', proveedor: 'Hortalizas del Sur', dia: '16 jul', hora: '11:05', palets: 2, recibidoPor: 'Lucía Ortega', lineas: [ok(AGUACATE, 18), ok(TOMATE, 24), ok(CALABACIN, 12)] },
  {
    albaran: 'ALB-2026-12280', proveedor: 'Frutas Beltrán', dia: '9 jul', hora: '12:41', palets: 1, recibidoPor: 'Javi Moreno',
    lineas: [{ producto: AGUACATE, esperado: 24, real: 25, revision: 'aceptada' }, ok(NARANJA, 30), ok(LIMA, 6)],
  },
];

const ROTURAS: RoturaDemo[] = [
  { id: 1, producto: GUISANTES, albaran: 'ALB-2026-12455', cajas: 2, motivo: 'Cadena de frío', imputa: 'transportista', dia: HOY, estado: 'Pendiente' },
  { id: 2, producto: AGUACATE, cajas: 1, motivo: 'Caja aplastada', imputa: 'almacén', dia: '24 jul', estado: 'Aprobada' },
];

export const DATOS: Datos = { productos: PRODUCTOS, recepciones: RECEPCIONES, roturas: ROTURAS };

/** What the search screen lists before anyone types. */
export const RECIENTES = { productos: [AGUACATE, MANGO], albaran: 'ALB-2026-12471', eanSinFicha: '8437001234565' };

// ---------------------------------------------------------------------------
// Reading the data
// ---------------------------------------------------------------------------

export const porRevisar = (l: LineaRecibida) => !l.sinEscanear && !l.revision && l.real !== l.esperado;

export const buscarEan = (d: Datos, ean: string) =>
  d.productos.find((p) => p.ean === ean || p.otrosEan?.includes(ean));

export const nombreProducto = (d: Datos, id: string) => d.productos.find((p) => p.id === id)?.nombre ?? id;

/** "Falta 1", "Sobran 3"… */
export const textoDiferencia = (esperado: number, real: number) => {
  const n = Math.abs(real - esperado);
  if (n === 0) return 'Correcta';
  return `${real < esperado ? 'Falta' : 'Sobra'}${n === 1 ? '' : 'n'} ${n}`;
};

const RESULTADO: Record<Resultado, string> = {
  aceptada: 'Aceptada',
  reclamada: 'Reclamada',
  corregida: 'Corregida',
  rotura: 'Rotura',
};

export type EstadoTexto = { texto: string; tono: Tono };

export const estadoLinea = (l: LineaRecibida): EstadoTexto => {
  if (l.sinEscanear) return { texto: 'Sin escanear', tono: 'apagado' };
  if (l.revision) return { texto: RESULTADO[l.revision], tono: 'apagado' };
  return { texto: textoDiferencia(l.esperado, l.real), tono: l.real === l.esperado ? 'activo' : 'alerta' };
};

export const estadoRecepcion = (r: RecepcionCerrada, d: Datos): EstadoTexto => {
  if (r.lineas.some(porRevisar)) return { texto: 'Discrepancia', tono: 'alerta' };
  if (d.roturas.some((x) => x.albaran === r.albaran)) return { texto: 'Rotura', tono: 'alerta' };
  return { texto: 'Cerrado', tono: 'apagado' };
};

export type Diferencia = { recepcion: RecepcionCerrada; linea: LineaRecibida };

/** Every quantity difference, the open ones first. */
export const diferencias = (d: Datos): Diferencia[] =>
  d.recepciones
    .filter((r) => r.dia === HOY)
    .flatMap((recepcion) =>
      recepcion.lineas
        .filter((l) => porRevisar(l) || l.revision)
        .map((linea) => ({ recepcion, linea })),
    )
    .sort((a, b) => Number(porRevisar(b.linea)) - Number(porRevisar(a.linea)));

export const entradasDe = (d: Datos, producto: string): Diferencia[] =>
  d.recepciones.flatMap((recepcion) =>
    recepcion.lineas.filter((l) => l.producto === producto).map((linea) => ({ recepcion, linea })),
  );

export const diaTexto = (dia: string) => (dia === HOY ? 'hoy' : dia);
