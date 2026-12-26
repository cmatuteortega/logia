import { createClient, FunctionsHttpError } from '@supabase/supabase-js';
import type { AlbaranLeido } from '../../supabase/functions/_shared/reglas';

// Both values are public by design: the database decides what each session may see.
const URL = import.meta.env.VITE_SUPABASE_URL;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

/** Without a project behind it, the app only offers the demo. */
export const CONFIGURADA = !!URL && !!KEY;

export const db = createClient(URL || 'http://sin-configurar.invalid', KEY || 'sin-configurar');

export type Perfil = {
  id: string;
  cadena_id: string;
  tienda_id: string | null;
  nombre: string;
  rol: 'tienda' | 'oficina';
  tienda: string;
  cadena: string;
};

const PERFIL_KEY = 'logia.perfil';

/** Kept on the phone so the app opens without coverage. It grants nothing by itself. */
export function perfilGuardado(): Perfil | null {
  try {
    return JSON.parse(localStorage.getItem(PERFIL_KEY) ?? 'null') as Perfil | null;
  } catch {
    return null;
  }
}

export async function entrar(email: string, password: string): Promise<Perfil> {
  const { data, error } = await db.auth.signInWithPassword({ email: email.trim(), password });
  if (error) {
    throw new Error(
      error.status === 400 ? 'Correo o contraseña incorrectos.' : 'No se ha podido entrar. Comprueba la conexión.',
    );
  }
  const { data: p } = await db
    .from('perfiles')
    .select('id, cadena_id, tienda_id, nombre, rol, tiendas(nombre), cadenas(nombre)')
    .eq('id', data.user.id)
    .maybeSingle();
  if (!p) {
    await db.auth.signOut({ scope: 'local' });
    throw new Error('Tu usuario todavía no tiene tienda asignada.');
  }
  const { tiendas, cadenas, ...resto } = p as unknown as Omit<Perfil, 'tienda' | 'cadena'> & {
    tiendas: { nombre: string } | null;
    cadenas: { nombre: string };
  };
  const perfil: Perfil = { ...resto, tienda: tiendas?.nombre ?? 'Oficina', cadena: cadenas.nombre };
  localStorage.setItem(PERFIL_KEY, JSON.stringify(perfil));
  return perfil;
}

export async function salir() {
  localStorage.removeItem(PERFIL_KEY);
  await db.auth.signOut({ scope: 'local' });
}

export type Fallo = 'ilegible' | 'sin_conexion';
export class ErrorLectura extends Error {
  constructor(readonly fallo: Fallo) {
    super(fallo);
  }
}

type Lecturas = {
  albaran: AlbaranLeido;
  etiqueta: { ean: string; lote: string; caducidad: string | null };
  apunte: { tipo: 'rotura' | 'merma' | 'aviso'; producto: string; cantidad: number | null; unidad: string; motivo: string };
  conteo: { contado: number; danado: number };
};

const base64 = (b: Blob) =>
  new Promise<string>((ok, ko) => {
    const r = new FileReader();
    r.onload = () => ok((r.result as string).split(',')[1]);
    r.onerror = () => ko(r.error);
    r.readAsDataURL(b);
  });

export async function leer<T extends keyof Lecturas>(
  tipo: T,
  entrada: { imagen?: Blob; audio?: Blob; texto?: string; producto?: string },
): Promise<Lecturas[T]> {
  const { data, error } = await db.functions.invoke('leer', {
    body: {
      ...entrada,
      tipo,
      imagen: entrada.imagen && (await base64(entrada.imagen)),
      audio: entrada.audio && (await base64(entrada.audio)),
    },
  });
  if (error) {
    const ilegible = error instanceof FunctionsHttpError && [400, 413, 502].includes((error.context as Response).status);
    throw new ErrorLectura(ilegible ? 'ilegible' : 'sin_conexion');
  }
  return data as Lecturas[T];
}
