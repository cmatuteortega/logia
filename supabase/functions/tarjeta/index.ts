// Opens a session from an employee badge. The code printed on it is 32 random bytes and only
// its digest is stored, so it can neither be guessed nor read back from the database.
// Only store staff: whoever approves claims signs in with a password.
import { clienteAgente, json, servir } from '../_shared/servidor.ts';

const CODIGO = /^[\w-]{43}$/;

servir(async (req) => {
  const p = await req.json().catch(() => null);
  const no = () => json(401, { error: 'tarjeta no válida' });
  if (typeof p?.codigo !== 'string' || !CODIGO.test(p.codigo)) return no();
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(p.codigo)));
  const huella = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');

  const db = clienteAgente();
  const { data } = await db.from('tarjetas').select('perfil_id, perfiles!inner(rol)').eq('huella', huella).eq('activa', true).maybeSingle();
  const t = data as unknown as { perfil_id: string; perfiles: { rol: string } } | null;
  if (!t || !['tienda', 'encargado'].includes(t.perfiles.rol)) return no();

  const { data: u } = await db.auth.admin.getUserById(t.perfil_id);
  if (!u.user?.email) return no();
  // Generates the one-time token without sending any mail; the app trades it for a session.
  const { data: enlace, error } = await db.auth.admin.generateLink({ type: 'magiclink', email: u.user.email });
  if (error) throw error;
  return json(200, { token_hash: enlace.properties.hashed_token });
});
