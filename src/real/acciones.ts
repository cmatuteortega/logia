import { editar, guardar, type Entrega, type FotoRef, type Linea, type Operacion } from './almacen';
import { pronto, sincronizar } from './sync';
import type { Perfil } from './supabase';

/** Puts the photo on the phone first; whoever refers to it does so afterwards. */
export async function nuevaFoto(p: Perfil, blob: Blob, tipo: FotoRef['tipo'], linea_id: string | null = null): Promise<FotoRef> {
  const id = crypto.randomUUID();
  const ruta = `${p.cadena_id}/${p.tienda_id}/${id}.jpg`;
  await guardar('fotos', { id, usuario: p.id, ruta, blob, subida: false, error: null });
  return { id, tipo, ruta, linea_id };
}

export async function empezarEntrega(p: Perfil, foto: Blob): Promise<string> {
  const ref = await nuevaFoto(p, foto, 'albaran');
  const e: Entrega = {
    id: crypto.randomUUID(),
    usuario: p.id,
    proveedor: '',
    numero: '',
    fecha: '',
    estado: 'por_leer',
    ilegible: false,
    rev: 1,
    revSubida: 0,
    iniciada_at: new Date().toISOString(),
    cerrada_at: null,
    lineas: [],
    fotos: [ref],
    error: null,
  };
  await guardar('entregas', e);
  void sincronizar();
  return e.id;
}

export async function repetirFoto(p: Perfil, id: string, foto: Blob) {
  const ref = await nuevaFoto(p, foto, 'albaran');
  await editar(id, (e) => ({ ilegible: false, fotos: [ref, ...e.fotos] }));
  void sincronizar();
}

export const lineaVacia = (): Linea => ({
  id: crypto.randomUUID(),
  nombre: '',
  ean: '',
  lote: '',
  caducidad: null,
  unidad: '',
  esperado: 0,
  kilos: null,
  precio: null,
  importe: null,
  confianza: 1,
  contado: null,
  danado: 0,
  modo: null,
  corregida: false,
  conteo: null,
});

export async function guardarLinea(id: string, linea: Linea) {
  await editar(id, (e) => ({
    estado: 'en_curso',
    lineas: e.lineas.some((l) => l.id === linea.id) ? e.lineas.map((l) => (l.id === linea.id ? linea : l)) : [...e.lineas, linea],
  }));
  pronto();
}

export async function aceptarResto(id: string) {
  await editar(id, (e) => ({
    lineas: e.lineas.map((l) => (l.contado === null && !l.conteo ? { ...l, contado: l.esperado, modo: 'bloque' } : l)),
  }));
  pronto();
}

export async function cerrarEntrega(id: string) {
  await editar(id, () => ({ estado: 'cerrada', cerrada_at: new Date().toISOString() }));
  void sincronizar();
}

export async function encolar(p: Perfil, rpc: Operacion['rpc'], args: Record<string, unknown>) {
  await guardar('operaciones', { id: crypto.randomUUID(), usuario: p.id, rpc, args, creada_at: new Date().toISOString(), error: null });
  void sincronizar();
}
