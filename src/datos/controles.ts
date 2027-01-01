import type { TurnoDe } from '../../supabase/functions/_shared/controles';
import type { Registro, Usuario } from './tipos';

export * from '../../supabase/functions/_shared/controles';
export type Turno = TurnoDe<Registro>;

/** The database checks both again. */
export const puedeMirar = (u: Usuario, r: Registro) => u.oficina || (!!u.encargado && r.tienda_id === u.tienda_id && r.creado_por !== u.id);
export const puedeCorregir = (u: Usuario, r: Registro) => r.creado_por === u.id || u.oficina || (!!u.encargado && r.tienda_id === u.tienda_id);
