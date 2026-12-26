import { elegirConteo, type AlbaranLeido } from '../../supabase/functions/_shared/reglas';
import { borrar, cambiar, editar, escuchar, todos, una, type Entrega } from './almacen';
import { db, ErrorLectura, leer } from './supabase';

const CADA_MS = 30_000;
const GUARDA_DIAS = 7;

export type EstadoSync = { pendientes: number; errores: number; enviando: boolean };

let usuario: string | null = null;
let enviando = false;
let repetir = false;
let espera: number | undefined;

/** The server got it and said no. Repeating it as it is would not help. A 409 is two
 *  attempts crossing each other, and the next one settles it. */
const rechazo = (e: { code?: string; message: string }, status: number) =>
  status >= 400 && status < 500 && ![401, 408, 409, 429].includes(status) ? e.message || 'rechazada' : null;

class SinConexion extends Error {}

async function subirFotos(u: string) {
  for (const f of await todos('fotos', u)) {
    if (f.subida || f.error) continue;
    const { error } = await db.storage.from('fotos').upload(f.ruta, f.blob, { contentType: 'image/jpeg' });
    const status = Number((error as { statusCode?: string } | null)?.statusCode ?? 0);
    // 409: an earlier attempt did arrive and only its answer was lost.
    if (!error || status === 409) await cambiar('fotos', f.id, (x) => ({ ...x, subida: true }));
    else if (status === 400 || status === 403 || status === 413) await cambiar('fotos', f.id, (x) => ({ ...x, error: error.message }));
    else throw new SinConexion();
  }
}

async function leerPendientes(u: string) {
  for (const e of await todos('entregas', u)) {
    if (e.estado !== 'por_leer' || e.ilegible) continue;
    const ref = e.fotos.find((f) => f.tipo === 'albaran');
    const foto = ref && (await una('fotos', ref.id));
    if (!foto) continue;
    try {
      const r = await leer('albaran', { imagen: foto.blob });
      await editar(e.id, (x) => (x.estado === 'por_leer' ? conLectura(r) : {}));
    } catch (err) {
      if (err instanceof ErrorLectura && err.fallo === 'ilegible') await editar(e.id, () => ({ ilegible: true }));
      else throw new SinConexion();
    }
  }
}

function conLectura(r: AlbaranLeido): Partial<Entrega> {
  const conteo = elegirConteo(r.lineas, r.fallos);
  return {
    proveedor: r.proveedor,
    numero: r.numero,
    fecha: r.fecha,
    estado: 'en_curso',
    lineas: r.lineas.map((l, i) => ({
      ...l,
      id: crypto.randomUUID(),
      contado: null,
      danado: 0,
      modo: null,
      corregida: false,
      conteo: conteo.get(i) ?? null,
    })),
  };
}

async function subirEntregas(u: string) {
  let cerradas = 0;
  for (const e of await todos('entregas', u)) {
    if (e.rev <= e.revSubida || e.error) continue;
    const { usuario: _u, revSubida: _r, ilegible: _i, error: _e, ...p } = e;
    const { error, status } = await db.rpc('guardar_entrega', { p });
    if (!error) {
      await cambiar('entregas', e.id, (x) => ({ ...x, revSubida: Math.max(x.revSubida, e.rev) }));
      if (e.estado === 'cerrada') cerradas += 1;
      continue;
    }
    const motivo = rechazo(error, status);
    if (!motivo) throw new SinConexion();
    await cambiar('entregas', e.id, (x) => ({ ...x, error: motivo }));
  }
  // Only a nudge: if it does not arrive, the agent's own schedule picks the claim up.
  if (cerradas) void db.functions.invoke('agente', { body: {} }).catch(() => {});
}

async function subirOperaciones(u: string) {
  const ops = (await todos('operaciones', u)).sort((a, b) => a.creada_at.localeCompare(b.creada_at));
  for (const o of ops) {
    if (o.error) continue;
    const { error, status } = await db.rpc(o.rpc, o.args);
    if (!error) {
      await borrar('operaciones', o.id);
      continue;
    }
    const motivo = rechazo(error, status);
    if (!motivo) throw new SinConexion();
    await cambiar('operaciones', o.id, (x) => ({ ...x, error: motivo }));
  }
}

async function limpiar(u: string) {
  const limite = new Date(Date.now() - GUARDA_DIAS * 86_400_000).toISOString();
  const viejas = (await todos('entregas', u)).filter((e) => e.cerrada_at && e.cerrada_at < limite && e.rev === e.revSubida);
  for (const e of viejas) {
    const fotos = await Promise.all(e.fotos.map((f) => una('fotos', f.id)));
    if (fotos.some((f) => f && !f.subida)) continue;
    for (const f of e.fotos) await borrar('fotos', f.id);
    await borrar('entregas', e.id);
  }
}

/** One pass at a time. The next one is never far, so an error just ends this one. */
export async function sincronizar(): Promise<void> {
  if (!usuario) return;
  if (enviando) {
    repetir = true;
    return;
  }
  enviando = true;
  const u = usuario;
  try {
    // Someone else's session must not upload this person's work under their name.
    const { data } = await db.auth.getSession();
    if (data.session?.user.id !== u) return;
    // Reading first: the person is waiting for it.
    await leerPendientes(u);
    await subirFotos(u);
    await subirEntregas(u);
    await subirOperaciones(u);
  } catch (e) {
    if (!(e instanceof SinConexion)) console.error('sync', e);
  } finally {
    enviando = false;
    if (repetir) {
      repetir = false;
      void sincronizar();
    }
  }
}

/** Groups the edits of a few seconds in one upload. */
export function pronto(ms = 1500) {
  window.clearTimeout(espera);
  espera = window.setTimeout(() => void sincronizar(), ms);
}

export function arrancar(u: string): () => void {
  usuario = u;
  void navigator.storage?.persist?.().catch(() => false);
  void limpiar(u).catch(() => {});
  void sincronizar();
  const id = window.setInterval(() => void sincronizar(), CADA_MS);
  const ya = () => void sincronizar();
  window.addEventListener('online', ya);
  document.addEventListener('visibilitychange', ya);
  return () => {
    usuario = null;
    window.clearInterval(id);
    window.clearTimeout(espera);
    window.removeEventListener('online', ya);
    document.removeEventListener('visibilitychange', ya);
  };
}

export async function estadoSync(u: string): Promise<EstadoSync> {
  const [entregas, ops, fotos] = await Promise.all([todos('entregas', u), todos('operaciones', u), todos('fotos', u)]);
  const items = [
    ...entregas.filter((e) => e.rev > e.revSubida),
    ...ops,
    ...fotos.filter((f) => !f.subida),
  ];
  const errores = items.filter((i) => i.error).length;
  return { pendientes: items.length - errores, errores, enviando };
}

/** A person asks to try again what the server had refused. */
export async function reintentar(u: string) {
  for (const t of ['entregas', 'operaciones', 'fotos'] as const)
    for (const x of await todos(t, u)) if (x.error) await cambiar(t, x.id, (v) => ({ ...v, error: null }));
  await sincronizar();
}

export { escuchar };
