// Creates a chain with its stores and people. Run once per customer:
//   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… node scripts/alta-cliente.mjs cliente.json
//
// cliente.json: { "cadena": "…", "tiendas": ["Centro", "Norte"],
//   "personas": [{ "nombre": "Marta", "email": "…", "tienda": "Centro" }, { "nombre": "Ana", "email": "…" }] }
// Without `tienda` the person works in the office. Passwords are generated and printed once.
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { createClient } from '@supabase/supabase-js';

export async function alta(db, { cadena, tiendas, personas }) {
  const ok = ({ data, error }) => {
    if (error) throw error;
    return data;
  };
  for (const p of personas) if (p.tienda && !tiendas.includes(p.tienda)) throw new Error(`No existe la tienda ${p.tienda}`);
  const c = ok(await db.from('cadenas').insert({ nombre: cadena }).select().single());
  const ts = ok(await db.from('tiendas').insert(tiendas.map((nombre) => ({ nombre, cadena_id: c.id }))).select());
  const accesos = [];
  for (const p of personas) {
    const password = p.password ?? randomBytes(9).toString('base64url');
    const { user } = ok(await db.auth.admin.createUser({ email: p.email, password, email_confirm: true }));
    ok(await db.from('perfiles').insert({
      id: user.id, cadena_id: c.id, nombre: p.nombre,
      rol: p.tienda ? 'tienda' : 'oficina', tienda_id: ts.find((t) => t.nombre === p.tienda)?.id ?? null,
    }));
    accesos.push({ email: p.email, password });
  }
  return { cadena: c, tiendas: ts, accesos };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
  const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const { accesos } = await alta(db, JSON.parse(await readFile(process.argv[2], 'utf8')));
  console.table(accesos);
}
