import { elegirPeticiones } from '../../supabase/functions/_shared/reglas';
import type { AlbaranLeido, Control, Entrega, FotoRef, Linea } from './tipos';

/** As many as the reading takes at once. */
export const MAX_PAGINAS = 8;

/** Pages waiting to be read. A delivery from before pages existed has one photo that says nothing. */
export const paginasPorLeer = (e: Entrega): FotoRef[] => {
  const albaran = e.fotos.filter((f) => f.tipo === 'albaran');
  if (e.estado === 'por_leer' && !e.ilegible && albaran.every((f) => f.lectura === undefined)) return albaran.slice(0, 1);
  return albaran.filter((f) => f.lectura === 'pendiente');
};

/** The pages just taken: `sumar` puts them after the ones there are; otherwise they take the place
 *  of what has not been read, which stays only as evidence. */
export const conPaginas = (e: Entrega, nuevas: FotoRef[], sumar: boolean): Partial<Entrega> => {
  const ahora = nuevas.map((f) => ({ ...f, lectura: 'pendiente' as const }));
  if (sumar && !e.ilegible) {
    const esperan = new Set(paginasPorLeer(e).map((f) => f.id));
    return { fotos: [...e.fotos.map((f) => (esperan.has(f.id) ? { ...f, lectura: 'pendiente' as const } : f)), ...ahora] };
  }
  return { ilegible: false, fotos: [...ahora, ...e.fotos.map((f) => (f.tipo === 'albaran' && f.lectura !== 'leida' ? { ...f, lectura: null } : f))] };
};

const marcar = (e: Entrega, ids: string[], lectura: 'leida' | 'ilegible') => e.fotos.map((f) => (ids.includes(f.id) ? { ...f, lectura } : f));

export const paginasIlegibles = (e: Entrega, ids: string[]): Partial<Entrega> => ({ ilegible: e.estado === 'por_leer', fotos: marcar(e, ids, 'ilegible') });

const aLineas = (r: AlbaranLeido, control?: Control): Linea[] => {
  const peticiones = elegirPeticiones(r.lineas, r.historial, control);
  return r.lineas.map((l, i) => ({
    ...l,
    id: crypto.randomUUID(),
    producto_id: null,
    contado: null,
    danado: 0,
    modo: null,
    corregida: false,
    peticion: peticiones.get(i) ?? null,
    revision: null,
    revisado: null,
    danado_revisado: null,
    lotes: [],
  }));
};

/** A note just read, ready to check: with what the agent asks for on each line. */
export const conLectura = (r: AlbaranLeido, control?: Control): Partial<Entrega> => ({
  proveedor: r.proveedor,
  numero: r.numero,
  fecha: r.fecha,
  palets: r.palets,
  impuestos: r.impuestos ?? [],
  total: r.total ?? null,
  estado: 'en_curso',
  lineas: aLineas(r, control),
});

/** What to change once these pages are read. A page added later only adds: what somebody already
 *  counted or corrected stays as it is, and the agent asks for little more. */
export const alLeer = (e: Entrega, ids: string[], r: AlbaranLeido, control?: Control): Partial<Entrega> => {
  const fotos = marcar(e, ids, 'leida');
  if (e.estado === 'por_leer') return { ...conLectura(r, control), fotos };
  return {
    fotos,
    proveedor: e.proveedor || r.proveedor,
    numero: e.numero || r.numero,
    fecha: e.fecha || r.fecha,
    palets: e.palets ?? r.palets,
    impuestos: e.impuestos?.length ? e.impuestos : r.impuestos ?? [],
    total: e.total ?? r.total ?? null,
    lineas: [...e.lineas, ...aLineas(r, 'poco')],
  };
};

export const lineaVacia = (): Linea => ({
  id: crypto.randomUUID(),
  producto_id: null,
  nombre: '',
  ean: '',
  lote: '',
  caducidad: null,
  unidad: '',
  uds_caja: null,
  fresco: false,
  esperado: 0,
  kilos: null,
  precio: null,
  importe: null,
  confianza: 1,
  contado: null,
  danado: 0,
  modo: null,
  corregida: false,
  peticion: null,
  revision: null,
  revisado: null,
  danado_revisado: null,
  lotes: [],
});
