// Connection to the local stack (`npx supabase start`). Tests never touch a real project.
import { createClient } from '@supabase/supabase-js';
import { alta } from '../scripts/alta-cliente.mjs';

export const URL = 'http://127.0.0.1:54321';
export const ANON = process.env.SB_ANON;
export const SERVICE = process.env.SB_SERVICE;
const opts = { auth: { persistSession: false } };
export const admin = createClient(URL, SERVICE, opts);

export async function cliente(nombre) {
  const t = `${nombre}-${Date.now()}`;
  const personas = [
    { nombre: 'Marta', email: `marta@${t}.test`, tienda: 'Centro', password: 'prueba-123' },
    { nombre: 'Luis', email: `luis@${t}.test`, tienda: 'Norte', password: 'prueba-123' },
    { nombre: 'Ana', email: `ana@${t}.test`, password: 'prueba-123' },
  ];
  const r = await alta(admin, { cadena: t, tiendas: ['Centro', 'Norte'], personas });
  const sesion = async (p) => {
    const c = createClient(URL, ANON, opts);
    const { error } = await c.auth.signInWithPassword(p);
    if (error) throw error;
    return c;
  };
  const [marta, luis, ana] = await Promise.all(personas.map(({ email, password }) => sesion({ email, password })));
  const tienda = (n) => r.tiendas.find((x) => x.nombre === n).id;
  return { ...r, personas, marta, luis, ana, centro: tienda('Centro'), norte: tienda('Norte') };
}
