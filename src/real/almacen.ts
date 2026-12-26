import type { LineaLeida, MotivoConteo } from '../../supabase/functions/_shared/reglas';

// What the phone keeps until the server has it. IndexedDB and not localStorage because
// photos are large, and because it survives Android killing the app mid-delivery.

export type Linea = LineaLeida & {
  id: string;
  /** Null until someone checks the line. */
  contado: number | null;
  danado: number;
  modo: 'ciegas' | 'bloque' | 'manual' | null;
  corregida: boolean;
  /** Why the app asks to count it; null for the lines accepted together. */
  conteo: MotivoConteo | null;
};

export type FotoRef = {
  id: string;
  tipo: 'albaran' | 'incidencia' | 'etiqueta' | 'apunte';
  ruta: string;
  linea_id: string | null;
};

export type Entrega = {
  id: string;
  usuario: string;
  proveedor: string;
  numero: string;
  fecha: string;
  estado: 'por_leer' | 'en_curso' | 'cerrada';
  /** The photo reached the AI and nothing usable came back. */
  ilegible: boolean;
  rev: number;
  revSubida: number;
  iniciada_at: string;
  cerrada_at: string | null;
  lineas: Linea[];
  fotos: FotoRef[];
  /** The server refused it. Kept on the phone and shown, never dropped. */
  error: string | null;
};

/** Any other write: the name of a database function that is safe to repeat. */
export type Operacion = {
  id: string;
  usuario: string;
  rpc: 'guardar_apunte' | 'responder_tarea';
  args: Record<string, unknown>;
  creada_at: string;
  error: string | null;
};

export type FotoLocal = { id: string; usuario: string; ruta: string; blob: Blob; subida: boolean; error: string | null };

type Tablas = { entregas: Entrega; operaciones: Operacion; fotos: FotoLocal };

let abierta: Promise<IDBDatabase> | null = null;

const abrir = () =>
  (abierta ??= new Promise((ok, ko) => {
    const r = indexedDB.open('logia', 1);
    r.onupgradeneeded = () => {
      for (const t of ['entregas', 'operaciones', 'fotos']) r.result.createObjectStore(t, { keyPath: 'id' });
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => {
      abierta = null;
      ko(r.error);
    };
  }));

async function tx<T extends keyof Tablas, R>(
  tabla: T,
  modo: IDBTransactionMode,
  fn: (s: IDBObjectStore, listo: (r: R) => void) => void,
): Promise<R> {
  const base = await abrir();
  return new Promise<R>((ok, ko) => {
    const t = base.transaction(tabla, modo);
    let res: R;
    // Resolves on commit, so whoever waits knows it is really on the phone.
    t.oncomplete = () => ok(res);
    t.onerror = t.onabort = () => ko(t.error);
    fn(t.objectStore(tabla), (r) => {
      res = r;
    });
  });
}

const oyentes = new Set<() => void>();
export const escuchar = (fn: () => void) => {
  oyentes.add(fn);
  return () => void oyentes.delete(fn);
};
const avisar = () => oyentes.forEach((f) => f());

export const todos = <T extends keyof Tablas>(tabla: T, usuario: string) =>
  tx<T, Tablas[T][]>(tabla, 'readonly', (s, listo) => {
    const r = s.getAll();
    r.onsuccess = () => listo((r.result as Tablas[T][]).filter((x) => x.usuario === usuario));
  });

export const una = <T extends keyof Tablas>(tabla: T, id: string) =>
  tx<T, Tablas[T] | undefined>(tabla, 'readonly', (s, listo) => {
    const r = s.get(id);
    r.onsuccess = () => listo(r.result as Tablas[T] | undefined);
  });

export async function guardar<T extends keyof Tablas>(tabla: T, v: Tablas[T]) {
  await tx<T, void>(tabla, 'readwrite', (s) => void s.put(v));
  avisar();
}

export async function borrar(tabla: keyof Tablas, id: string) {
  await tx(tabla, 'readwrite', (s) => void s.delete(id));
  avisar();
}

/** Reads and writes inside one transaction, so an upload finishing never undoes an edit. */
export async function cambiar<T extends keyof Tablas>(tabla: T, id: string, fn: (v: Tablas[T]) => Tablas[T]) {
  await tx<T, void>(tabla, 'readwrite', (s) => {
    const r = s.get(id);
    r.onsuccess = () => {
      if (r.result) s.put(fn(r.result as Tablas[T]));
    };
  });
  avisar();
}

/** An edit made by a person: bumps the revision so it gets uploaded. */
export const editar = (id: string, fn: (e: Entrega) => Partial<Entrega>) =>
  cambiar('entregas', id, (e) => (e.estado === 'cerrada' ? e : { ...e, ...fn(e), rev: e.rev + 1, error: null }));
