import type { LineaCaso } from '../../supabase/functions/_shared/reglas';

export type Linea = LineaCaso & { linea_id: string; lote: string; aceptada: number | null; motivo: string };
export type Foto = { id: string; tipo: 'albaran' | 'incidencia' | 'respuesta'; linea_id: string | null; url: string };

/** What the `respuesta` function shows of a claim. */
export type Incidencia = {
  cadena: string;
  tienda: string;
  proveedor: string;
  numero: string;
  recibida_at: string;
  lineas_albaran: number;
  estado: 'abierta' | 'respondida' | 'aceptada' | 'rechazada' | 'cobrada' | 'descartada';
  /** They answered and the chain asked them to look at it again. */
  insistida: boolean;
  importe: number;
  /** What the chain settled for. Null while it has not taken the answer. */
  pactado: number | null;
  respuesta: { at: string | null; de: string; como: 'rectificativa' | 'factura' | null; ref: string; importe: number } | null;
  lineas: Linea[];
  fotos: Foto[];
};

export type Respuesta = {
  de: string;
  como: 'rectificativa' | 'factura';
  ref: string;
  lineas: { linea_id: string; aceptada: number; motivo: string }[];
  /** JPEG in base64. */
  fotos: string[];
};

export type Motivo = 'enlace' | 'cerrada' | 'fotos' | 'servidor';
export class Fallo extends Error {
  constructor(readonly motivo: Motivo) {
    super(motivo);
  }
}

/** Without `respuesta`, only looks. Both can be repeated. */
export async function pedir(codigo: string, respuesta?: Respuesta): Promise<Incidencia> {
  let r: Response;
  try {
    r = await fetch('/api/respuesta', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ codigo, respuesta }) });
  } catch {
    throw new Fallo('servidor');
  }
  if (r.ok) return (await r.json()) as Incidencia;
  throw new Fallo(r.status === 404 ? 'enlace' : r.status === 409 ? 'cerrada' : r.status === 413 ? 'fotos' : 'servidor');
}
