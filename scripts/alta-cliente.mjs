// Creates a chain with its stores and people. Run once per customer:
//   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… node scripts/alta-cliente.mjs cliente.json
//
// cliente.json: { "cadena": "…", "tiendas": ["Centro", "Norte"], "personas": [
//   { "nombre": "Marta", "email": "…", "tienda": "Centro" },
//   { "nombre": "Javi", "email": "…", "tienda": "Centro", "encargado": true },
//   { "nombre": "Lucía", "email": "…", "tienda": "Centro", "responsable": true },
//   { "nombre": "Ana", "email": "…" }] }
// Without `tienda` the person works in the office. An `encargado` runs one store: also decides on its
// differences and breakages. A `responsable` receives in a store and
// also approves breakages and claims. Passwords are generated and printed once.
//
// Store staff also get a badge: `tarjetas.html`, one QR per person, ready to print. Whoever
// has the card can sign in, so print it and delete the file. Lost cards and new store staff are
// handled from the app, in Ajustes → Equipo y tarjetas.
import { createHash, randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const { BarcodeFormat, QRCodeWriter } = createRequire(import.meta.url)('@zxing/library');
export const PREFIJO_QR = 'logia:emp:';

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
    const rol = !p.tienda || p.responsable ? 'oficina' : p.encargado ? 'encargado' : 'tienda';
    ok(await db.from('perfiles').insert({
      id: user.id, cadena_id: c.id, nombre: p.nombre, rol, tienda_id: ts.find((t) => t.nombre === p.tienda)?.id ?? null,
    }));
    const acceso = { id: user.id, nombre: p.nombre, tienda: p.tienda ?? 'Oficina', email: p.email, password };
    if (rol !== 'oficina') {
      acceso.tarjeta = randomBytes(32).toString('base64url');
      ok(await db.from('tarjetas').insert({ huella: createHash('sha256').update(acceso.tarjeta).digest('hex'), perfil_id: user.id }));
    }
    accesos.push(acceso);
  }
  return { cadena: c, tiendas: ts, accesos };
}

/** The QR as an SVG, drawn here so the code never goes through a web service. */
export function qrSvg(codigo, lado = 220) {
  const m = new QRCodeWriter().encode(PREFIJO_QR + codigo, BarcodeFormat.QR_CODE, 0, 0, null);
  let d = '';
  for (let y = 0; y < m.getHeight(); y++) for (let x = 0; x < m.getWidth(); x++) if (m.get(x, y)) d += `M${x} ${y}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${lado}" height="${lado}" viewBox="0 0 ${m.getWidth()} ${m.getHeight()}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${m.getWidth()}v${m.getHeight()}H0z"/><path d="${d}"/></svg>`;
}

const limpio = (t) => t.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
  const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const { cadena, accesos } = await alta(db, JSON.parse(await readFile(process.argv[2], 'utf8')));
  console.table(accesos.map(({ nombre, tienda, email, password }) => ({ nombre, tienda, email, password })));
  const tarjetas = accesos.filter((a) => a.tarjeta).map((a) =>
    `<div style="border:1px solid #999;border-radius:12px;padding:16px;text-align:center">${qrSvg(a.tarjeta)}<h2 style="margin:8px 0 2px">${limpio(a.nombre)}</h2>${limpio(a.tienda)} · ${limpio(cadena.nombre)}</div>`);
  await writeFile('tarjetas.html', `<!doctype html><meta charset="utf-8"><body style="font-family:sans-serif;display:flex;flex-wrap:wrap;gap:16px">${tarjetas.join('')}`, { mode: 0o600 });
  console.log(`${tarjetas.length} tarjetas en tarjetas.html. Imprímelas y borra el archivo.`);
}
