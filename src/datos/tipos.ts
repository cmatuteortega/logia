import type { Accion, AccionControl, Ajustes, AlbaranLeido, Control, ControlTienda, Impuesto, LineaCaso, LineaLeida, Medida, Paquete, Peticion } from '../../supabase/functions/_shared/reglas';

export type { Accion, AccionControl, Ajustes, AlbaranLeido, Control, ControlTienda, Impuesto, Medida, Paquete, Peticion };

export type Tono = 'activo' | 'alerta' | 'neutro' | 'apagado';

export type Usuario = {
  id: string;
  nombre: string;
  /** The office approves breakages and claims, and sees every store. */
  oficina: boolean;
  /** Runs one store: decides on its differences and breakages. Missing in sessions from before. */
  encargado?: boolean;
  cargo: string;
  cadena_id: string;
  cadena: string;
  /** Null for whoever only works in the office: they cannot receive. */
  tienda_id: string | null;
  tienda: string;
};

export type FotoRef = {
  id: string;
  tipo: 'albaran' | 'incidencia' | 'etiqueta' | 'rotura' | 'ficha' | 'respuesta' | 'control';
  ruta: string;
  linea_id: string | null;
  /** Only pages of a note, and only on the phone that took them: null once a newer photo replaces it. */
  lectura?: 'pendiente' | 'leida' | 'ilegible' | null;
};

/** How a difference was settled. A difference without it is still to review. */
export type Resultado = 'reclamada' | 'aceptada' | 'corregida' | 'rotura';

/** Another date that came in the same line. */
export type LoteLinea = { id: string; lote: string; caducidad: string | null; cajas: number | null };

export type Linea = LineaLeida & {
  id: string;
  /** Beyond the first, which is in the line itself. */
  lotes?: LoteLinea[];
  producto_id: string | null;
  /** Null until someone checks the line. */
  contado: number | null;
  danado: number;
  modo: 'ciegas' | 'bloque' | 'manual' | null;
  corregida: boolean;
  /** What the agent asks for on this line; null for the ones a tap is enough for. */
  peticion: Peticion | null;
  revision: Resultado | null;
  revisado: number | null;
  danado_revisado: number | null;
};

export type Entrega = {
  id: string;
  tienda_id: string;
  proveedor: string;
  numero: string;
  fecha: string;
  palets: number | null;
  marcada: boolean;
  /** Missing in deliveries kept on the phone from before. */
  impuestos?: Impuesto[];
  total?: number | null;
  estado: 'por_leer' | 'en_curso' | 'cerrada' | 'descartada';
  iniciada_at: string;
  cerrada_at: string | null;
  creada_por: string;
  lineas: Linea[];
  fotos: FotoRef[];
  rev: number;
  /** It can be continued on this phone. */
  aqui: boolean;
  /** The photo reached the AI and nothing usable came back. */
  ilegible: boolean;
  /** The server refused it. Kept on the phone and shown, never dropped. */
  error: string | null;
};

export type ProductoBase = { id: string; nombre: string; formato: string; eans: string[]; foto: FotoRef | null };

export type Producto = ProductoBase & {
  /** Last figure anyone saw, not a stock: sales are not known. */
  visto: { cuantas: number; en: Medida; at: string; recontado: boolean } | null;
  lote: string;
  cad: string | null;
};

export type OrigenRotura = 'balda' | 'conductor' | 'descarga';

export type Rotura = {
  id: string;
  tienda_id: string;
  origen: OrigenRotura;
  producto_id: string | null;
  entrega_id: string | null;
  linea_id: string | null;
  nombre: string;
  motivo: string;
  cajas: number;
  observaciones: string;
  estado: 'pendiente' | 'aprobada' | 'rechazada';
  creada_por: string;
  ocurrida_at: string;
  fotos: FotoRef[];
};

export type Recuento = { id: string; tienda_id: string; producto_id: string; /** Or units: see `en`. */ cajas: number; en: Medida; ocurrido_at: string };

/** A date read on a shelf, of something already in the store. */
export type Lote = {
  id: string;
  tienda_id: string;
  producto_id: string | null;
  nombre: string;
  lote: string;
  caducidad: string;
  uds_caja: number | null;
  cuantas: number;
  en: Medida;
  ocurrido_at: string;
};

/** What one shift tells the next. */
export type Relevo = { id: string; tienda_id: string; texto: string; creado_por: string; ocurrido_at: string; visto_por: string | null };

export type Tarea = {
  id: string;
  tienda_id: string;
  /** One of the two. */
  linea_id: string | null;
  lote_id: string | null;
  producto_id: string | null;
  producto: string;
  motivo: string;
  caducidad: string;
  dia: string;
  estado: 'pendiente' | 'hecha' | 'saltada';
  quedan: number | null;
  en: Medida;
  uds_caja: number | null;
  accion: string | null;
  descuento: number | null;
  /** Who it was given to. Missing in copies from before. */
  entidad?: string;
  hecha_at: string | null;
};

export type Esperada = { proveedor: string; veces: number; semanas: number; hora: string; lineas: number };

export type EstadoCaso = 'por_redactar' | 'por_aprobar' | 'enviada' | 'prometida' | 'rechazada' | 'cobrada' | 'descartada';

export type Caso = {
  id: string;
  entrega_id: string;
  estado: EstadoCaso;
  importe: number;
  sin_precio: number;
  plazo: string;
  asunto: string;
  cuerpo: string;
  abono: string;
  proveedor: string;
  numero: string;
  tienda: string;
  proveedor_id: string | null;
  correo: string;
  /** `aceptada`: boxes the supplier accepts. Null until they answer. */
  lineas: (LineaCaso & { linea_id: string; aceptada?: number | null; motivo?: string })[];
  fotos: FotoRef[];
  enviada_at: string | null;
  /** What the supplier said from the link. It decides nothing until the office takes it. */
  respuesta: RespuestaCaso | null;
  /** The office asked them to look at it again and they have not answered yet. */
  insistida_at: string | null;
  /** What was asked for at first, when the office took less. */
  reclamado: number | null;
};

export type RespuestaCaso = {
  /** Null once the office has turned it down. */
  at: string | null;
  de: string;
  como: 'rectificativa' | 'factura' | null;
  ref: string;
  importe: number;
  /** The supplier's own. */
  fotos: FotoRef[];
};

/** Somebody who can sign in. Only store staff carry a badge. */
export type Persona = { id: string; nombre: string; oficina: boolean; encargado: boolean; tienda_id: string | null; tarjeta_desde: string | null };

/** `nif` and `direccion` are only for the papers: the accountant asks for one and an inspection for the other. */
export type Proveedor = { id: string; nombre: string; correo: string; nif: string; direccion: string };

/** What somebody saw when doing a check. It is never edited: another one puts it right. */
export type Registro = {
  id: string;
  tienda_id: string;
  control_id: string;
  entrega_id: string | null;
  /** Null when there is nothing to measure. */
  valor: number | null;
  bien: boolean;
  /** What was done about it when it was not fine. */
  accion: AccionControl | null;
  nota: string;
  /** The record it puts right. */
  corrige: string | null;
  creado_por: string;
  ocurrido_at: string;
  /** When the server got it. Null while it is only on this phone. */
  recibido_at: string | null;
  revisado_por: string | null;
  revisado_at: string | null;
  revision: string;
  fotos: FotoRef[];
};
/** Whether a store opened some day: nothing is missing from one it did not. */
export type Cierre = { tienda_id: string; dia: string; cerrada: boolean; creado_por: string };

type Recibida = { at: string; entrega: string; proveedor: string; nif: string; direccion: string; numero: string; fecha: string; por: string | null; nombre: string; ean: string; lote: string; caducidad: string | null; cuantas: number; uds_caja: number | null; unidad: string; comprobada: boolean };
type Salida = { at: string; nombre: string; lote: string; caducidad: string | null; que: 'rebajar' | 'donar' | 'tirar' | 'rotura'; cuantas: number; en: Medida; /** Who it was given to, or why it broke. */ detalle: string };
type RegistroDescarga = Omit<Registro, 'fotos'> & { fotos: number; proveedor: string | null; numero: string | null };
type EntregaDescarga = { id: string; tienda: string; proveedor: string; nif: string; numero: string; fecha: string; recibida_at: string; sumado: number; /** Every line came with its amount. */ completo: boolean; impuestos: Impuesto[]; total: number | null; reclamado: number | null; abonado: number | null; abono: string; /** Where the pages of the note are. */ fotos: string[] };
type MovimientoDescarga = { tienda: string; at: string; que: 'tirado' | 'donado' | 'rebajado' | 'salvado' | 'roto'; euros: number | null; nombre: string; lote: string; caducidad: string | null; cuantas: number; en: Medida; kilos: number | null; descuento: number | null; detalle: string };

/** What to download. `texto`: only what has to do with that supplier, note, product or lot. */
export type Pedido = { paquete: Paquete; desde: string; hasta: string; tienda_id: string | null; texto: string };
type Cabecera = { cadena: string; tienda: string; por: string; hecha_at: string };
export type Descarga = Cabecera &
  (
    | { paquete: 'inspeccion'; recibido: Recibida[]; salidas: Salida[]; controles: ControlTienda[]; registros: RegistroDescarga[]; cierres: Cierre[]; personas: Record<string, string> }
    | { paquete: 'gestoria'; entregas: EntregaDescarga[] }
    | { paquete: 'desperdicio'; movimientos: MovimientoDescarga[] }
  );
export type DescargaDe<P extends Paquete> = Extract<Descarga, { paquete: P }>;

export type Subida = { id: string; nombre: string; proveedor: string; antes: number; ahora: number };

/** What a store comes to in euros, at cost. There is nothing by person, on purpose. */
export type FilaPanel = {
  periodo: 'semana' | 'anterior' | 'mes';
  tienda_id: string;
  entregas: number;
  incidencias: number;
  /** As of now, whatever the period. */
  por_cobrar: number;
  cobrado: number;
  tirado: number;
  donado: number;
  /** Left the shelf after being marked down. */
  salvado: number;
  roto: number;
  /** Entries left out because their product never came with a price. */
  sin_precio: number;
};

/** What the office asks the whole history for. Days as "2026-12-31", both included. */
export type Tramo = { desde: string; hasta: string; tienda_id: string | null };
export type Busqueda = Tramo & { /** Supplier, number, product, barcode or lot. */ texto: string; incidencias: boolean; cuantas: number };

export type FilaHistorico = {
  id: string;
  tienda_id: string;
  proveedor: string;
  numero: string;
  recibida_at: string;
  lineas: number;
  incidencias: number;
  /** Before taxes. Null when some line came without its amount. */
  importe: number | null;
  /** The line it was found in, when it is not the supplier or the number. */
  coincide: string | null;
};

type Recibido = { entregas: number; incidencias: number; comprado: number };
/** What a period comes to, at cost and before taxes. There is nothing by person, on purpose. */
export type DatosHistorico = Recibido & {
  /** Deliveries with some line without its amount: `comprado` lacks it. */
  sin_importe: number;
  /** Of the claims sent about what came in those days, whenever they were paid. */
  reclamado: number;
  cobrado: number;
  tirado: number;
  donado: number;
  salvado: number;
  roto: number;
  sin_precio: number;
  /** "2026-12", the last one first. */
  meses: (Recibido & { mes: string; tirado: number; salvado: number })[];
  proveedores: (Recibido & { proveedor: string; reclamado: number; cobrado: number })[];
  /** What comes short or damaged most often. `cajas`: missing and damaged. */
  productos: { nombre: string; veces: number; cajas: number }[];
};

/** What the server knows, as last seen by this phone. */
export type Base = {
  entregas: Entrega[];
  productos: ProductoBase[];
  roturas: Rotura[];
  recuentos: Recuento[];
  lotes: Lote[];
  tareas: Tarea[];
  relevos: Relevo[];
  controles: ControlTienda[];
  registros: Registro[];
  cierres: Cierre[];
  esperadas: Esperada[];
  casos: Caso[];
  subidas: Subida[];
  panel: FilaPanel[];
  ajustes: Ajustes;
  tiendas: Record<string, string>;
  personas: Record<string, string>;
};

/** A write waiting to be sent: the name of a database function that is safe to repeat. */
export type Operacion = {
  rpc:
    | 'revisar_linea'
    | 'guardar_rotura'
    | 'decidir_rotura'
    | 'guardar_recuento'
    | 'guardar_producto'
    | 'responder_tarea'
    | 'responder_lote'
    | 'guardar_lote'
    | 'guardar_relevo'
    | 'ver_relevo'
    | 'guardar_registro'
    | 'revisar_registro'
    | 'marcar_cierre';
  args: Record<string, any>;
  creada_at: string;
};

/** What the screens show: the base plus everything done on this phone since. */
export type Datos = Omit<Base, 'productos'> & { productos: Producto[] };

/** The button of a conversation that opened a form, to mark it once the form is saved. */
export type OrigenAlba = { charla: string; turno: number; accion: number };

export type Turno = {
  role: 'user' | 'ai';
  text: string;
  /** Sent with the question. Like the rest of the conversation, it stays on the phone. */
  foto?: Blob;
  /** What Alba saw in it, which is what goes along in the next questions. */
  visto?: string;
  sample?: boolean;
  /** Alba could not answer: shown, but not part of the conversation. */
  fallo?: boolean;
  /** What the answer talks about, to open it. A difference goes by the id of its line. */
  fichas?: { tipo: 'entrega' | 'rotura' | 'producto' | 'caso' | 'diferencia' | 'tarea' | 'control' | 'registro'; id: string; titulo: string }[];
  /** Where to do what the person asked for. Nothing is done until they confirm it there. */
  acciones?: Accion[];
  /** Positions of the actions already carried out. */
  hechas?: number[];
  /** What the person may want to say next, in their own words. */
  sugerencias?: string[];
  at?: string;
};
