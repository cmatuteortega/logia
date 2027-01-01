import { createContext, useContext } from 'react';
import type { Charla } from './charlas';
import type { Ajustes, Busqueda, Caso, ControlTienda, Datos, DatosHistorico, Descarga, Entrega, FilaHistorico, FotoRef, Operacion, Pedido, Persona, Proveedor, Tramo, Turno, Usuario } from './tipos';

/** Something the server did not accept. It stays on the phone until a person decides. */
export type Rechazado = { id: string; titulo: string; motivo: string; /** It can be given up; a delivery cannot. */ olvidable: boolean };

export type EstadoCola = {
  /** They go up by themselves. */
  pendientes: number;
  /** They wait for a delivery the server refused, so they do not move until that is settled. */
  bloqueados: number;
  errores: number;
  online: boolean;
  /** There is a connection, but nothing has got through for a while. */
  atascada: boolean;
  rechazados: Rechazado[];
};

export type Fallo = 'ilegible' | 'sin_conexion';
export class ErrorLectura extends Error {
  constructor(readonly fallo: Fallo) {
    super(fallo);
  }
}

export type RoturaLeida = { producto: string; cajas: number | null; motivo: string; observaciones: string };
export type EtiquetaLeida = { nombre: string; ean: string; lote: string; caducidad: string | null };

/** `sustituye`: the version it takes the place of. */
export type NuevoControl = Omit<ControlTienda, 'serie' | 'desde' | 'hasta'> & { sustituye: string | null };

/** Everything the screens need from the outside. The real app answers with the phone and the
 *  server; the demo, with sample data that never leaves it. */
export type Fuente = {
  demo: boolean;
  usuario: Usuario;
  datos: Datos;
  cola: EstadoCola;

  /** Starts a delivery with the pages of its note. Without any, to write the lines by hand. */
  empezar(paginas: Blob[]): Promise<string>;
  /** `sumar`: more pages of the same note. Otherwise, again the ones that could not be read. */
  leerPaginas(id: string, paginas: Blob[], sumar: boolean): Promise<void>;
  /** Only for a delivery still open on this phone. */
  editar(id: string, fn: (e: Entrega) => Partial<Entrega>): Promise<void>;

  /** Keeps the photo on the phone before anything else refers to it. */
  guardarFoto(foto: Blob, tipo: FotoRef['tipo'], linea_id?: string): Promise<FotoRef>;
  verFoto(ref: FotoRef): Promise<string | null>;

  /** `leido`: what the live preview already read, when nobody had to take a photo. */
  leerCodigo(foto: Blob | null, leido?: string): Promise<string>;
  /** `nombre`: the product it should be, for the demo. */
  leerEtiqueta(foto: Blob | null, nombre?: string): Promise<EtiquetaLeida>;
  leerNumero(foto: Blob | null): Promise<{ proveedor: string; numero: string }>;
  /** Degrees. `antes`: what it said the last time, for the demo. */
  leerTermometro(foto: Blob | null, antes?: number): Promise<number>;
  leerConteo(audio: Blob, producto: string): Promise<{ contado: number; danado: number }>;
  leerRotura(audio: Blob): Promise<RoturaLeida>;
  /** Null in the demo, which only pretends to listen. */
  transcribir: ((audio: Blob) => Promise<string>) | null;

  hacer(rpc: Operacion['rpc'], args: Operacion['args']): Promise<void>;
  /** Claims are office work and need the server: they fail instead of waiting. */
  moverCaso(c: Caso, a: Caso['estado'], extra?: { texto_asunto?: string; texto_cuerpo?: string; ref_abono?: string }): Promise<void>;
  guardarProveedor(p: Pick<Proveedor, 'id'> & Partial<Pick<Proveedor, 'correo' | 'nif' | 'direccion'>>): Promise<void>;

  /** New checks, or a version that takes the place of another. Repeatable with the same ids. */
  guardarControles(cs: NuevoControl[]): Promise<void>;
  quitarControl(id: string): Promise<void>;
  /** What one of the files is made of. It needs the server. */
  traerDescarga(p: Pedido): Promise<Descarga>;
  /** The photo behind a path, as it was taken. Null if it cannot be had. */
  bajarFoto(ruta: string): Promise<Blob | null>;

  /** Everything received, however long ago. Only for the office, and it needs the server. */
  verHistorico(b: Busqueda): Promise<{ filas: FilaHistorico[]; total: number }>;
  verDatos(t: Tramo): Promise<DatosHistorico>;
  /** A delivery this phone no longer keeps. Null when there is none for this person. */
  verEntrega(id: string): Promise<Entrega | null>;

  /** What the office changes about its chain. It needs the server too. */
  guardarAjustes(cambios: Partial<Ajustes>): Promise<void>;
  verProveedores(): Promise<Proveedor[]>;
  verEquipo(): Promise<Persona[]>;
  /** `codigo`: what the badge says. It is not kept anywhere: see `crearCodigo`. Both can be
   *  repeated with the same values when the answer gets lost. */
  darAlta(p: { id: string; nombre: string; tienda_id: string; encargado: boolean; codigo: string }): Promise<void>;
  cambiarRol(persona: string, encargado: boolean): Promise<void>;
  nuevaTarjeta(persona: string, codigo: string): Promise<void>;
  darBaja(persona: string): Promise<void>;

  /** A new link for the supplier to answer this claim. */
  enlaceRespuesta(c: Caso): Promise<string>;
  /** Takes what the supplier offers, or asks them to look at it again. */
  resolverRespuesta(c: Caso, aceptar: boolean): Promise<void>;
  /** The links sent so far stop working. */
  anularEnlaces(c: Caso): Promise<void>;
  /** `resumen`: what is left of the turns that no longer fit in `antes`. */
  preguntar(pregunta: string, antes: Turno[], resumen: string, foto?: Blob): Promise<Turno>;
  /** Adds these turns to the summary. Empty when there is nothing to sum up with. */
  resumir(turnos: Turno[], resumen: string): Promise<string>;
  /** Conversations with Alba. They never leave the phone. */
  charlas: { todas(): Promise<Charla[]>; guardar(c: Charla): Promise<void>; borrar(id: string): Promise<void> };
  /** What the phone itself says while the app is closed. Null where it cannot. */
  recordatorios: {
    /** Null when they are off. */
    hora: number | null;
    /** False when the phone does not allow them. */
    poner(hora: number | null): Promise<boolean>;
    /** Where the one the person has just tapped leads, until it is attended to. */
    tocado: 'inicio' | 'semana' | null;
    atender(): void;
  } | null;
  reintentar(): Promise<void>;
  olvidar(id: string): Promise<void>;
};

export const ContextoFuente = createContext<Fuente | null>(null);

export function useFuente(): Fuente {
  const f = useContext(ContextoFuente);
  if (!f) throw new Error('useFuente outside its provider');
  return f;
}

