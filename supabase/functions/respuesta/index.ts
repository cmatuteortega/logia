// A supplier opens a claim from the link in the email and answers it. The link carries 32 random
// bytes and the database only knows their digest, so there is nothing to guess and nobody to sign in.
// It gives back what the claim says and nothing else of the chain.
import { clienteAgente, json, servir } from '../_shared/servidor.ts';

const CODIGO = /^[\w-]{43}$/;
const UNA_HORA = 3600;
const MAX_FOTOS = 3;
const MAX_BYTES = 1_500_000;

type Foto = { id: string; tipo: string; linea_id: string | null; ruta: string };
type Caso = { caso: string; cadena_id: string; tienda_id: string; estado: string; fotos: Foto[] } & Record<string, unknown>;

const hex = async (datos: Uint8Array) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', datos))].map((b) => b.toString(16).padStart(2, '0')).join('');
const texto = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** The bytes of a JPEG, or null. The page always sends JPEG. */
function jpeg(b64: unknown): Uint8Array | null {
  if (typeof b64 !== 'string' || b64.length > MAX_BYTES * 1.4) return null;
  try {
    const b = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    return b.length <= MAX_BYTES && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? b : null;
  } catch {
    return null;
  }
}

servir(async (req) => {
  const p = await req.json().catch(() => null);
  const no = () => json(404, { error: 'enlace' });
  if (typeof p?.codigo !== 'string' || !CODIGO.test(p.codigo)) return no();
  const resumen = await hex(new TextEncoder().encode(p.codigo));
  const db = clienteAgente();
  const ver = async () => {
    const { data, error } = await db.rpc('ver_enlace', { resumen });
    if (error) throw error;
    return data as Caso | null;
  };
  const c = await ver();
  if (!c) return no();

  if (p.respuesta) {
    const r = p.respuesta;
    const lineas = Array.isArray(r.lineas) ? r.lineas.slice(0, 500) : [];
    const pedidas = Array.isArray(r.fotos) ? r.fotos : [];
    const bytes = pedidas.map(jpeg);
    if (pedidas.length > MAX_FOTOS || bytes.includes(null)) return json(400, { error: 'fotos' });
    // Named after what they are, so sending them twice does not keep them twice.
    const fotos = await Promise.all(
      (bytes as Uint8Array[]).map(async (b) => {
        const h = await hex(new Uint8Array([...new TextEncoder().encode(c.caso), ...b]));
        const id = `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
        return { id, ruta: `${c.cadena_id}/${c.tienda_id}/${id}.jpg`, b };
      }),
    );
    const { error } = await db.rpc('responder_enlace', {
      resumen,
      p: {
        de: texto(r.de, 80),
        como: r.como === 'factura' ? 'factura' : 'rectificativa',
        ref: texto(r.ref, 60),
        lineas: lineas.map((l: Record<string, unknown>) => ({
          linea_id: l?.linea_id,
          aceptada: typeof l?.aceptada === 'number' && Number.isFinite(l.aceptada) ? l.aceptada : null,
          motivo: texto(l?.motivo, 200),
        })),
        fotos: fotos.map(({ id, ruta }) => ({ id, ruta })),
      },
    });
    if (error?.code === '42501') return no();
    if (error?.message.includes('no admite')) return json(409, { error: 'cerrada' });
    // Data the page would never send.
    if (error && /^(22|23)/.test(error.code)) return json(400, { error: error.message });
    if (error) throw error;
    // After the database has counted them, so nobody can fill the storage. If one does not get
    // there the page is told, and sending the same again finishes the job.
    for (const f of fotos) {
      const { error: fallo } = await db.storage.from('fotos').upload(f.ruta, f.b, { contentType: 'image/jpeg' });
      if (fallo && !/exists/i.test(fallo.message)) throw fallo;
    }
  }

  const { caso: _caso, cadena_id: _cadena, tienda_id: _tienda, fotos, ...visto } = p.respuesta ? (await ver())! : c;
  const { data: urls, error } = fotos.length ? await db.storage.from('fotos').createSignedUrls(fotos.map((f) => f.ruta), UNA_HORA) : { data: [], error: null };
  if (error) throw error;
  return json(200, {
    ...visto,
    // One still on its way from the store's phone has no address yet.
    fotos: fotos.flatMap((f, i) => (urls![i]?.signedUrl ? [{ id: f.id, tipo: f.tipo, linea_id: f.linea_id, url: urls![i].signedUrl }] : [])),
  });
});
