import { createClient, FunctionsHttpError } from '@supabase/supabase-js';
import { ErrorLectura, type EtiquetaLeida, type RoturaLeida } from '../datos/fuente';
import { PREFIJO_QR } from '../datos/tarjeta';
import type { AlbaranLeido, Turno, Usuario } from '../datos/tipos';

// Both values are public by design: the database decides what each session may see.
const URL = import.meta.env.VITE_SUPABASE_URL;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

/** Without a project behind it, the app only offers the demo. */
export const CONFIGURADA = !!URL && !!KEY;

export const db = createClient(URL || 'http://sin-configurar.invalid', KEY || 'sin-configurar');

const PERFIL_KEY = 'logia.usuario';

/** Kept on the phone so the app opens without coverage. It grants nothing by itself. */
export function usuarioGuardado(): Usuario | null {
  try {
    return JSON.parse(localStorage.getItem(PERFIL_KEY) ?? 'null') as Usuario | null;
  } catch {
    return null;
  }
}

async function abrirPerfil(id: string): Promise<Usuario> {
  const u = await leerPerfil(id);
  if (u) return u;
  await db.auth.signOut({ scope: 'local' });
  throw new Error('Tu usuario todavía no tiene tienda asignada.');
}

/** Null without coverage too: whoever is already in stays in. */
export async function leerPerfil(id: string): Promise<Usuario | null> {
  const { data } = await db
    .from('perfiles')
    .select('id, cadena_id, tienda_id, nombre, rol, tiendas(nombre), cadenas(nombre)')
    .eq('id', id)
    .maybeSingle();
  if (!data) return null;
  const p = data as unknown as {
    id: string; cadena_id: string; tienda_id: string | null; nombre: string; rol: string;
    tiendas: { nombre: string } | null; cadenas: { nombre: string };
  };
  const oficina = p.rol === 'oficina';
  const encargado = p.rol === 'encargado';
  const usuario: Usuario = {
    id: p.id,
    nombre: p.nombre,
    oficina,
    encargado,
    cargo: encargado ? 'Encargado' : !oficina ? 'Operario' : p.tienda_id ? 'Responsable' : 'Oficina',
    cadena_id: p.cadena_id,
    cadena: p.cadenas.nombre,
    tienda_id: p.tienda_id,
    tienda: p.tiendas?.nombre ?? 'Todas las tiendas',
  };
  localStorage.setItem(PERFIL_KEY, JSON.stringify(usuario));
  return usuario;
}

const SIN_RED = 'No se ha podido entrar. Comprueba la conexión.';

export async function entrarConClave(email: string, password: string): Promise<Usuario> {
  const { data, error } = await db.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw new Error(error.status === 400 ? 'Correo o contraseña incorrectos.' : SIN_RED);
  return abrirPerfil(data.user.id);
}

/** Text of a scanned badge → session, or null when the code is not one of ours. */
export async function entrarConTarjeta(texto: string): Promise<Usuario | null> {
  const t = texto.trim();
  if (!t.startsWith(PREFIJO_QR)) return null;
  const { data, error } = await db.functions.invoke('tarjeta', { body: { codigo: t.slice(PREFIJO_QR.length) } });
  if (error) {
    if (error instanceof FunctionsHttpError && (error.context as Response).status === 401) throw new Error('Esta tarjeta ya no sirve. Pide otra.');
    throw new Error(SIN_RED);
  }
  const { data: s, error: e } = await db.auth.verifyOtp({ token_hash: (data as { token_hash: string }).token_hash, type: 'magiclink' });
  if (e || !s.user) throw new Error(SIN_RED);
  return abrirPerfil(s.user.id);
}

export async function salir() {
  localStorage.removeItem(PERFIL_KEY);
  await db.auth.signOut({ scope: 'local' });
}

type Lecturas = {
  albaran: AlbaranLeido;
  etiqueta: EtiquetaLeida;
  numero: { proveedor: string; numero: string };
  rotura: RoturaLeida;
  conteo: { contado: number; danado: number };
  dictado: { texto: string };
  termometro: { valor: number };
};

const base64 = (b: Blob) =>
  new Promise<string>((ok, ko) => {
    const r = new FileReader();
    r.onload = () => ok((r.result as string).split(',')[1]);
    r.onerror = () => ko(r.error);
    r.readAsDataURL(b);
  });

const fallo = (error: unknown) =>
  new ErrorLectura(
    error instanceof FunctionsHttpError && [400, 413, 502].includes((error.context as Response).status) ? 'ilegible' : 'sin_conexion',
  );

export async function leer<T extends keyof Lecturas>(
  tipo: T,
  entrada: { imagen?: Blob; imagenes?: Blob[]; audio?: Blob; producto?: string },
): Promise<Lecturas[T]> {
  const { data, error } = await db.functions.invoke('leer', {
    body: {
      ...entrada,
      tipo,
      imagen: entrada.imagen && (await base64(entrada.imagen)),
      imagenes: entrada.imagenes && (await Promise.all(entrada.imagenes.map(base64))),
      audio: entrada.audio && (await base64(entrada.audio)),
    },
  });
  if (error) throw fallo(error);
  return data as Lecturas[T];
}

const paraAlba = (ts: Turno[]) => ts.map(({ role, text, visto, at }) => ({ role, text: [text, visto && `[Manda una foto: ${visto}]`].filter(Boolean).join('\n'), at }));

export async function preguntarAlba(pregunta: string, antes: Turno[], resumen: string, foto?: Blob): Promise<Turno> {
  const { data, error } = await db.functions.invoke('alba', { body: { pregunta, antes: paraAlba(antes), resumen, imagen: foto && (await base64(foto)), controles: true } });
  if (error) throw fallo(error);
  const r = data as { texto: string } & Pick<Turno, 'fichas' | 'acciones' | 'sugerencias' | 'visto'>;
  return { role: 'ai', text: r.texto, visto: r.visto, fichas: r.fichas, acciones: r.acciones, sugerencias: r.sugerencias };
}

export async function resumirAlba(turnos: Turno[], resumen: string): Promise<string> {
  const { data, error } = await db.functions.invoke('alba', { body: { resumir: paraAlba(turnos), resumen } });
  if (error) throw fallo(error);
  return (data as { resumen: string }).resumen;
}
