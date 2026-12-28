// The office adds and removes store staff. Only what needs the accounts service is here: the
// database decides who may do it. Both can be repeated after a lost answer.
import { clienteAgente, clienteDe, json, servir, usuarioDe } from '../_shared/servidor.ts';

const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
/** For good. The database already refuses them; this ends the sessions they have open. */
const SIEMPRE = '876000h';

servir(async (req) => {
  const suyo = clienteDe(req);
  const { data: oficina } = await suyo.rpc('soy_oficina');
  if (oficina !== true) return json(403, { error: 'solo la oficina' });
  const p = await req.json().catch(() => null);
  if (typeof p?.id !== 'string' || !ID.test(p.id)) return json(400, { error: 'falta la persona' });
  const db = clienteAgente();

  if (p.accion === 'baja') {
    const { error } = await suyo.rpc('dar_de_baja', { persona: p.id });
    if (error) return json(403, { error: error.message });
    const { error: fallo } = await db.auth.admin.updateUserById(p.id, { ban_duration: SIEMPRE });
    if (fallo) throw fallo;
    return json(200, {});
  }

  if (p.accion === 'alta') {
    if (typeof p.tienda_id !== 'string' || !ID.test(p.tienda_id)) return json(400, { error: 'falta la tienda' });
    // They only ever sign in with the badge: the address exists because an account needs one.
    const { error } = await db.auth.admin.createUser({ id: p.id, email: `${p.id}@tarjeta.invalid`, email_confirm: true });
    // An earlier attempt got this far.
    if (error && error.code !== 'email_exists') throw error;
    const { error: fallo } = await db.rpc('alta_persona', {
      quien: usuarioDe(req), persona: p.id, nombre_persona: p.nombre, en_tienda: p.tienda_id, resumen: p.huella,
      con_rol: p.encargado === true ? 'encargado' : 'tienda',
    });
    if (!fallo) return json(200, {});
    // Left without a profile it could do nothing, but it would stay there for good.
    if (!error) await db.auth.admin.deleteUser(p.id);
    return json(400, { error: fallo.message });
  }
  return json(400, { error: 'acción desconocida' });
});
