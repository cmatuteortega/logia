import type { Accion, Ajustes, AlbaranLeido, Control, LineaCaso, LineaLeida, Peticion } from '../../supabase/functions/_shared/reglas';

export type { Accion, Ajustes, AlbaranLeido, Control, Peticion };

export type Tono = 'activo' | 'alerta' | 'neutro' | 'apagado';

export type Usuario = {
  id: string;
  nombre: string;
  /** The office approves breakages and claims, and sees every store. */
  oficina: boolean;
  cargo: string;
  cadena_id: string;
  cadena: string;
  /** Null for whoever only works in the office: they cannot receive. */
  tienda_id: string | null;
  tienda: string;
};

export type FotoRef = {
  id: string;
  tipo: 'albaran' | 'incidencia' | 'etiqueta' | 'rotura' | 'ficha';
  ruta: string;
  linea_id: string | null;
};

/** How a difference was settled. A difference without it is still to review. */
export type Resultado = 'reclamada' | 'aceptada' | 'corregida' | 'rotura';

export type Linea = LineaLeida & {
  id: string;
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
  visto: { cajas: number; at: string; recontado: boolean } | null;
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

export type Recuento = { id: string; tienda_id: string; producto_id: string; cajas: number; ocurrido_at: string };

export type Tarea = {
  id: string;
  tienda_id: string;
  linea_id: string;
  producto_id: string | null;
  producto: string;
  motivo: string;
  caducidad: string;
  dia: string;
  estado: 'pendiente' | 'hecha' | 'saltada';
  quedan: number | null;
  accion: string | null;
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
  lineas: (LineaCaso & { linea_id: string })[];
  fotos: FotoRef[];
};

/** Somebody who can sign in. Only store staff carry a badge. */
export type Persona = { id: string; nombre: string; oficina: boolean; tienda_id: string | null; tarjeta_desde: string | null };

export type Proveedor = { id: string; nombre: string; correo: string };

export type Subida = { id: string; nombre: string; proveedor: string; antes: number; ahora: number };

/** What the server knows, as last seen by this phone. */
export type Base = {
  entregas: Entrega[];
  productos: ProductoBase[];
  roturas: Rotura[];
  recuentos: Recuento[];
  tareas: Tarea[];
  esperadas: Esperada[];
  casos: Caso[];
  subidas: Subida[];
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
    | 'responder_tarea';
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
  sample?: boolean;
  /** Alba could not answer: shown, but not part of the conversation. */
  fallo?: boolean;
  /** What the answer talks about, to open it. A difference goes by the id of its line. */
  fichas?: { tipo: 'entrega' | 'rotura' | 'producto' | 'caso' | 'diferencia' | 'tarea'; id: string; titulo: string }[];
  /** Where to do what the person asked for. Nothing is done until they confirm it there. */
  acciones?: Accion[];
  /** Positions of the actions already carried out. */
  hechas?: number[];
  /** What the person may want to say next, in their own words. */
  sugerencias?: string[];
  at?: string;
};
