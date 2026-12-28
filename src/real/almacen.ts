import type { Charla } from '../datos/charlas';
import type { Base, Entrega, Operacion } from '../datos/tipos';

// What the phone keeps until the server has it. IndexedDB and not localStorage because
// photos are large, and because it survives Android killing the app mid-delivery.

export type EntregaLocal = Entrega & { usuario: string; revSubida: number };

/** `subida`: the server has it, but its answer is not in the copy below yet. */
export type OperacionLocal = Operacion & { id: string; usuario: string; subida: boolean; error: string | null };

/** Last copy of what the server knows, so everything can be consulted without coverage. */
export type Copia = { id: string; usuario: string; base: Base; cursores: Record<string, string>; at: number };

export type FotoLocal = { id: string; usuario: string; ruta: string; blob: Blob; subida: boolean; error: string | null };

type Tablas = { entregas: EntregaLocal; operaciones: OperacionLocal; fotos: FotoLocal; copia: Copia; charlas: Charla & { usuario: string } };

let abierta: Promise<IDBDatabase> | null = null;

const abrir = () =>
  (abierta ??= new Promise((ok, ko) => {
    const r = indexedDB.open('logia', 3);
    r.onupgradeneeded = () => {
      for (const t of ['entregas', 'operaciones', 'fotos', 'copia', 'charlas'])
        if (!r.result.objectStoreNames.contains(t)) r.result.createObjectStore(t, { keyPath: 'id' });
    };
    r.onsuccess = () => {
      // Another window with a newer version must not wait for this one to be closed.
      r.result.onversionchange = () => r.result.close();
      ok(r.result);
    };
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
  // Conversations change nothing of what the rest of the app shows.
  if (tabla !== 'charlas') avisar();
}

export async function borrar(tabla: keyof Tablas, id: string) {
  await tx(tabla, 'readwrite', (s) => void s.delete(id));
  if (tabla !== 'charlas') avisar();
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

/** The delivery an operation has to wait for: the server does not have it as it is here, so it
 *  would refuse whatever is said about it. */
export const esperaA = (o: OperacionLocal, entregas: EntregaLocal[]) =>
  entregas.find((e) => e.rev > e.revSubida && (e.id === o.args.p?.entrega_id
    || e.lineas.some((l) => l.id === o.args.linea || l.id === o.args.p?.linea_id || l.lotes?.some((x) => x.id === o.args.p?.lote_id))));

/** An edit made by a person: bumps the revision so it gets uploaded. */
export const editar = (id: string, fn: (e: Entrega) => Partial<Entrega>) =>
  cambiar('entregas', id, (e) => (e.estado === 'cerrada' || e.estado === 'descartada' ? e : { ...e, ...fn(e), rev: e.rev + 1, error: null }));
