import { ErrorLectura } from '../datos/fuente';
import { alLeer, paginasIlegibles, paginasPorLeer } from '../datos/lectura';
import type { Entrega, FotoRef, Usuario } from '../datos/tipos';
import { borrar, cambiar, editar, esperaA, todos, una } from './almacen';
import { refrescar } from './copia';
import { db, leer } from './supabase';

const CADA_MS = 30_000;
const COPIA_CADA_MS = 60_000;
const GUARDA_DIAS = 7;
const ATASCO_MS = 10 * 60_000;

let usuario: Usuario | null = null;
let enviando = false;
let repetir = false;
let traerDespues = false;
let espera: number | undefined;
let alAtascarse: (si: boolean) => void = () => {};
/** First of the failed passes in a row, all of them with a connection. */
let fallaDesde: number | null = null;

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
    if (e.estado !== 'por_leer' && e.estado !== 'en_curso') continue;
    const paginas = paginasPorLeer(e);
    const fotos = (await Promise.all(paginas.map((f) => una('fotos', f.id)))).flatMap((f) => f ?? []);
    if (!fotos.length) continue;
    const ids = paginas.map((f) => f.id);
    /** Taken again meanwhile: this reading is of the old ones. */
    const valen = (x: Entrega) => paginasPorLeer(x).some((f) => ids.includes(f.id));
    // The copy on this phone may be from before there were any rules.
    const control = (await una('copia', u))?.base.ajustes?.control;
    try {
      const r = await leer('albaran', { imagenes: fotos.map((f) => f.blob) });
      await editar(e.id, (x) => (valen(x) ? alLeer(x, ids, r, control) : {}));
    } catch (err) {
      if (err instanceof ErrorLectura && err.fallo === 'ilegible') await editar(e.id, (x) => (valen(x) ? paginasIlegibles(x, ids) : {}));
      else throw new SinConexion();
    }
  }
}

async function subirEntregas(u: string): Promise<boolean> {
  let algo = false;
  let cerradas = 0;
  for (const e of await todos('entregas', u)) {
    if (e.rev <= e.revSubida || e.error) continue;
    const { usuario: _u, revSubida: _r, ilegible: _i, error: _e, aqui: _a, ...p } = e;
    const { error, status } = await db.rpc('guardar_entrega', { p });
    if (!error) {
      await cambiar('entregas', e.id, (x) => ({ ...x, revSubida: Math.max(x.revSubida, e.rev) }));
      algo = true;
      if (e.estado === 'cerrada') cerradas += 1;
      continue;
    }
    const motivo = rechazo(error, status);
    if (!motivo) throw new SinConexion();
    await cambiar('entregas', e.id, (x) => ({ ...x, error: motivo }));
  }
  // Only a nudge: if it does not arrive, the agent's own schedule picks the claim up.
  if (cerradas) avisarAgente();
  return algo;
}

export const avisarAgente = () => void db.functions.invoke('agente', { body: {} }).catch(() => {});

async function subirOperaciones(u: string): Promise<boolean> {
  let algo = false;
  let revisadas = false;
  const ops = (await todos('operaciones', u)).sort((a, b) => a.creada_at.localeCompare(b.creada_at));
  for (const o of ops) {
    if (o.error || o.subida) continue;
    const antes = esperaA(o, await todos('entregas', u));
    if (antes) {
      repetir ||= !antes.error;
      continue;
    }
    const { error, status } = await db.rpc(o.rpc, o.args);
    if (!error) {
      algo = true;
      revisadas ||= o.rpc === 'revisar_linea';
      // Kept until the local copy shows its effect, or the screen would jump back.
      await cambiar('operaciones', o.id, (x) => ({ ...x, subida: true }));
      continue;
    }
    const motivo = rechazo(error, status);
    if (!motivo) throw new SinConexion();
    await cambiar('operaciones', o.id, (x) => ({ ...x, error: motivo }));
  }
  // A review may have changed the figures of a claim: its text has to follow.
  if (revisadas) avisarAgente();
  return algo;
}

/** Brings the server's view, and only then forgets what was sent. */
async function ponerAlDia(u: Usuario, yaMismo: boolean) {
  const enviadas = (await todos('operaciones', u.id)).filter((o) => o.subida);
  const copia = await una('copia', u.id);
  if (!yaMismo && !enviadas.length && copia && Date.now() - copia.at < COPIA_CADA_MS) return;
  try {
    await refrescar(u);
  } catch {
    throw new SinConexion();
  }
  for (const o of enviadas) {
    await borrar('operaciones', o.id);
    // From here on its photos come from the server.
    for (const f of (o.args.p?.fotos ?? []) as FotoRef[]) if ((await una('fotos', f.id))?.subida) await borrar('fotos', f.id);
  }
}

async function limpiar(u: string) {
  const limite = new Date(Date.now() - GUARDA_DIAS * 86_400_000).toISOString();
  const viejas = (await todos('entregas', u)).filter((e) => {
    const fin = e.estado === 'descartada' ? e.iniciada_at : e.cerrada_at;
    return fin && fin < limite && e.rev === e.revSubida;
  });
  for (const e of viejas) {
    const fotos = await Promise.all(e.fotos.map((f) => una('fotos', f.id)));
    if (fotos.some((f) => f && !f.subida)) continue;
    for (const f of e.fotos) await borrar('fotos', f.id);
    await borrar('entregas', e.id);
  }
}

/** Being stuck is having a connection and not one whole pass in a while. The copy carries the
 *  time of the last one, so it still counts after Android kills the app. The failures have to
 *  last too: the first pass after a night in a pocket often finds the network half up. */
async function anotarFallo(u: string) {
  if (!navigator.onLine) {
    fallaDesde = null;
    if (usuario?.id === u) alAtascarse(false);
    return;
  }
  const ahora = Date.now();
  fallaDesde ??= ahora;
  const ultima = (await una('copia', u).catch(() => undefined))?.at ?? fallaDesde;
  if (usuario?.id === u && ahora - fallaDesde >= CADA_MS && ahora - ultima >= ATASCO_MS) alAtascarse(true);
}

/** One pass at a time. The next one is never far, so an error just ends this one. */
export async function sincronizar(traer = false): Promise<void> {
  if (!usuario) return;
  if (enviando) {
    repetir = true;
    traerDespues ||= traer;
    return;
  }
  enviando = true;
  const u = usuario;
  try {
    // Someone else's session must not upload this person's work under their name.
    const { data } = await db.auth.getSession();
    if (data.session && data.session.user.id !== u.id) return;
    // Expired, and it could not be renewed: nothing would be accepted.
    if (!data.session) throw new SinConexion();
    // Reading first: the person is waiting for it.
    await leerPendientes(u.id);
    await subirFotos(u.id);
    const entregas = await subirEntregas(u.id);
    const operaciones = await subirOperaciones(u.id);
    await ponerAlDia(u, traer || entregas || operaciones);
    fallaDesde = null;
    if (usuario?.id === u.id) alAtascarse(false);
  } catch (e) {
    if (!(e instanceof SinConexion)) console.error('sync', e);
    await anotarFallo(u.id);
  } finally {
    enviando = false;
    if (repetir) {
      const t = traerDespues;
      repetir = traerDespues = false;
      void sincronizar(t);
    }
  }
}

/** Groups the edits of a few seconds in one upload. */
export function pronto(ms = 1500) {
  window.clearTimeout(espera);
  espera = window.setTimeout(() => void sincronizar(), ms);
}

export function arrancar(u: Usuario, atascada: (si: boolean) => void): () => void {
  usuario = u;
  alAtascarse = atascada;
  fallaDesde = null;
  void navigator.storage?.persist?.().catch(() => false);
  void limpiar(u.id).catch(() => {});
  void sincronizar(true);
  const id = window.setInterval(() => void sincronizar(), CADA_MS);
  // Someone is looking again: what others have done meanwhile matters now.
  const ya = () => void (document.visibilityState === 'visible' && sincronizar(true));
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

/** A person asks to try again what the server had refused. */
export async function reintentar(u: string) {
  for (const t of ['entregas', 'operaciones', 'fotos'] as const)
    for (const x of await todos(t, u)) if (x.error) await cambiar(t, x.id, (v) => ({ ...v, error: null }));
  await sincronizar(true);
}
