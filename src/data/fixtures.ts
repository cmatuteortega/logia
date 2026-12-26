/** The demo's "today", written the way the delivery notes do. */
export const HOY = '30 jul';

export type Linea = {
  name: string;
  esperado: number;
  udsCaja: number;
  unidad: string;
  ean: string;
  lote: string;
  cad: string;
};

export type LineaEstado = Linea & { done: boolean; real: number };

export const ALBARAN = {
  numero: 'ALB-2026-12480',
  proveedor: 'Frutas Beltrán S.L.',
  proveedorCorto: 'Frutas Beltrán',
  fecha: '30 jul',
  palets: '1 palet',
};

export const LINEAS: Linea[] = [
  { name: 'Plátano Canario IGP', esperado: 18, udsCaja: 1, unidad: 'cajas 18 kg', ean: '8412345671111', lote: 'L-2251', cad: '05/08/26' },
  { name: 'Naranja Navelina 8 kg', esperado: 30, udsCaja: 8, unidad: 'cajas 8 kg', ean: '8412345672222', lote: 'L-2254', cad: '18/08/26' },
  { name: 'Aguacate Hass cal. 16', esperado: 24, udsCaja: 4, unidad: 'cajas 4 kg', ean: '8412345678904', lote: 'L-2260', cad: '12/08/26' },
  { name: 'Mango Kent', esperado: 12, udsCaja: 6, unidad: 'cajas 5 kg', ean: '8412345673333', lote: 'L-2258', cad: '03/08/26' },
  { name: 'Lima ácida 5 kg', esperado: 6, udsCaja: 10, unidad: 'cajas 5 kg', ean: '8412345674444', lote: 'L-2259', cad: '22/08/26' },
];

export type Empleado = {
  id: string;
  nombre: string;
  rol: string;
  muelle: string;
  usuario: string;
  password: string;
  /** Code printed in the badge QR, after the `ailelog:emp:` prefix. */
  tarjeta: string;
};

/** Demo employees. They ship in the APK: never put a real password here. */
export const EMPLEADOS: Empleado[] = [
  { id: 'e-001', nombre: 'Javi Moreno', rol: 'Operario', muelle: 'Muelle 3', usuario: 'javi', password: 'muelle3', tarjeta: 'JM-4821' },
  { id: 'e-002', nombre: 'Lucía Ortega', rol: 'Responsable', muelle: 'Muelle 3', usuario: 'lucia', password: 'muelle3', tarjeta: 'LO-7356' },
];

export const MOTIVOS = ['Caja aplastada', 'Producto dañado', 'Cadena de frío', 'Falta mercancía'];

export const CHIPS = ['¿Qué me falta por revisar?', 'Roturas de esta semana', 'Caducidades cortas'];

export const cajasN = (n: number) => (n === 1 ? '1 caja' : `${n} cajas`);

export const NOTIFS_SYNC = {
  title: '3 recepciones en cola',
  body: 'Sin cobertura · se suben solas al recuperar señal',
  time: 'ahora',
  dot: 'var(--muted-foreground)',
};

export const NOTIFS = [
  { title: 'Discrepancia sin revisar', body: 'ALB-2026-12471 · Hortalizas del Sur: −2 cajas de aguacate', time: '12:04', dot: 'var(--destructive)' },
  { title: 'Camión en muelle 3', body: 'Hortalizas del Sur · 5 albaranes asignados a ti', time: '11:20', dot: 'var(--chart-2)' },
  { title: 'Rotura pendiente de aprobación', body: 'ALB-2026-12441 · esperando al responsable', time: '09:58', dot: 'var(--muted-foreground)' },
];

export type Tono = 'activo' | 'alerta' | 'neutro' | 'apagado';

export type Esperada = { proveedor: string; detalle: string; estado: string; tono: Tono; hora: string };

export const RECEPCIONES_ESPERADAS: Esperada[] = [
  { proveedor: 'Verduras Gandía', detalle: 'Lunes y jueves · 8 líneas habituales', estado: 'Esperada', tono: 'neutro', hora: '~14:00' },
  { proveedor: 'Panadería Alba', detalle: 'Diario · 3 líneas habituales', estado: 'Esperada', tono: 'neutro', hora: '~15:30' },
  { proveedor: 'Frutas Beltrán', detalle: '2º reparto · 6 de las últimas 8 semanas', estado: 'Probable', tono: 'apagado', hora: '~17:00' },
  { proveedor: 'Lácteos Coval', detalle: 'Viernes · 4 líneas habituales', estado: 'Probable', tono: 'apagado', hora: '~18:15' },
];

/** Short-dated lots. `producto` is the id in demo.ts. */
export const REV_CADUCIDADES: { marca: string; producto: string; detalle: string; estado: string; tono: Tono }[] = [
  { marca: '4d', producto: '8412345673333', detalle: 'L-2258 · cad. 03/08/26 · 12 cajas', estado: 'Corta', tono: 'alerta' },
  { marca: '6d', producto: '8412345671111', detalle: 'L-2251 · cad. 05/08/26 · 18 cajas', estado: 'Corta', tono: 'alerta' },
  { marca: '13d', producto: '8412345678904', detalle: 'L-2260 · cad. 12/08/26 · 24 cajas', estado: 'Vigilar', tono: 'apagado' },
];
