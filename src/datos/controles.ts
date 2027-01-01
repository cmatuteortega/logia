// The checks of the food safety plan: what is left to write down, what was not, and what somebody in
// charge has to look at. What is missing is always worked out, never stored: nobody can fill it in
// without it showing when they did.
import { grados, limiteTexto, type Cada, type ControlTienda } from '../../supabase/functions/_shared/reglas';
import { diaMadrid, diaSemana, finDeMes, hoyIso, masDias } from './dias';
import type { Cierre, Registro, Usuario } from './tipos';

export type Anotado = { controles: ControlTienda[]; registros: Registro[]; cierres: Cierre[] };

/** In the order of a round: first what gets measured. */
const enOrden = (a: ControlTienda, b: ControlTienda) => b.tipo.localeCompare(a.tipo) || a.nombre.localeCompare(b.nombre);

/** The ones in force in a store. */
export const controlesDe = (d: Anotado, tienda: string) => d.controles.filter((c) => c.tienda_id === tienda && !c.hasta).sort(enOrden);

export const controlDe = (d: Anotado, r: Registro) => d.controles.find((c) => c.id === r.control_id);

/** Without the ones another one puts right. */
export const valen = (rs: Registro[]) => {
  const corregidos = new Set(rs.flatMap((r) => r.corrige ?? []));
  return rs.filter((r) => !corregidos.has(r.id));
};

/** What this record puts right, the last one first. */
export const anteriores = (rs: Registro[], r: Registro): Registro[] => {
  const a = r.corrige && rs.find((x) => x.id === r.corrige);
  return a ? [a, ...anteriores(rs, a)] : [];
};

/** A failure is not over when somebody writes it down, nor by correcting the figure. */
export const sinMirar = (rs: Registro[], r: Registro) => !r.revisado_at && (!r.bien || anteriores(rs, r).some((x) => !x.bien));
export const porMirar = (d: Anotado) => valen(d.registros).filter((r) => sinMirar(d.registros, r)).sort((a, b) => b.ocurrido_at.localeCompare(a.ocurrido_at));

/** The database checks both again. */
export const puedeMirar = (u: Usuario, r: Registro) => u.oficina || (!!u.encargado && r.tienda_id === u.tienda_id && r.creado_por !== u.id);
export const puedeCorregir = (u: Usuario, r: Registro) => r.creado_por === u.id || u.oficina || (!!u.encargado && r.tienda_id === u.tienda_id);

export const valorTexto = (c: Pick<ControlTienda, 'tipo'>, r: Pick<Registro, 'valor' | 'bien'>) => (c.tipo === 'temperatura' ? grados(r.valor ?? 0) : r.bien ? 'Hecho' : 'Sin hacer');

const DIAS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
export const cadaTexto = (c: Pick<ControlTienda, 'cada' | 'veces' | 'dias'>) => {
  if (c.cada !== 'dia') return { semana: 'una vez por semana', mes: 'una vez al mes', entrega: 'en cada entrega' }[c.cada];
  const veces = c.veces === 1 ? 'una vez al día' : `${c.veces} veces al día`;
  return c.dias.length === 7 ? veces : `${veces} (${c.dias.map((n) => DIAS[n - 1]).join(', ')})`;
};
/** "Entre 0 °C y 4 °C · 2 veces al día" */
export const reglaTexto = (c: ControlTienda) => {
  const t = [limiteTexto(c), cadaTexto(c)].filter(Boolean).join(' · ');
  return t[0].toUpperCase() + t.slice(1);
};

// ---------------------------------------------------------------------------
// What is missing
// ---------------------------------------------------------------------------

type Tramo = { desde: string; hasta: string };
const periodoDe = (cada: Exclude<Cada, 'entrega'>, dia: string): Tramo => {
  if (cada === 'dia') return { desde: dia, hasta: dia };
  if (cada === 'mes') return { desde: `${dia.slice(0, 8)}01`, hasta: finDeMes(dia.slice(0, 7)) };
  const lunes = masDias(dia, 1 - diaSemana(dia));
  return { desde: lunes, hasta: masDias(lunes, 6) };
};

/** A check in one of its days, weeks or months. */
export type Turno = Tramo & { control: ControlTienda; hechas: Registro[]; deben: number };
export const faltan = (t: Turno) => Math.max(0, t.deben - t.hechas.length);

function indice(d: Anotado, tienda: string) {
  const serieDe = new Map(d.controles.map((c) => [c.id, c.serie]));
  const por = new Map<string, Registro[]>();
  for (const r of valen(d.registros.filter((x) => x.tienda_id === tienda))) {
    const k = `${serieDe.get(r.control_id)} ${diaMadrid(r.ocurrido_at)}`;
    por.set(k, [...(por.get(k) ?? []), r]);
  }
  const cerrados = new Set(d.cierres.filter((c) => c.cerrada && c.tienda_id === tienda).map((c) => c.dia));
  const hechas = (serie: string, t: Tramo) => {
    const out: Registro[] = [];
    for (let dia = t.desde; dia <= t.hasta; dia = masDias(dia, 1)) out.push(...(por.get(`${serie} ${dia}`) ?? []));
    return out.sort((a, b) => a.ocurrido_at.localeCompare(b.ocurrido_at));
  };
  const abrio = (t: Tramo) => {
    for (let dia = t.desde; dia <= t.hasta; dia = masDias(dia, 1)) if (!cerrados.has(dia)) return true;
    return false;
  };
  return { hechas, abrio };
}

/** Today's round, with what is already done. The ones of the week and the month come with theirs. */
export function rondaDe(d: Anotado, tienda: string, hoy = hoyIso()): Turno[] {
  const { hechas, abrio } = indice(d, tienda);
  return controlesDe(d, tienda).flatMap((control): Turno[] => {
    if (control.cada === 'entrega' || (control.cada === 'dia' && !control.dias.includes(diaSemana(hoy)))) return [];
    const t = periodoDe(control.cada, hoy);
    return abrio(t) ? [{ ...t, control, hechas: hechas(control.serie, t), deben: control.veces }] : [];
  });
}

/** Every period that ended between two days without what it asked for. A check counts from the first
 *  whole day, week or month after it was set. */
export function huecosDe(d: Anotado, tienda: string, desde: string, hasta: string, hoy = hoyIso()): Turno[] {
  const { hechas, abrio } = indice(d, tienda);
  const suyos = d.controles.filter((c) => c.tienda_id === tienda && c.cada !== 'entrega');
  const nacio = new Map<string, string>();
  for (const c of suyos) if (!nacio.has(c.serie) || c.desde < nacio.get(c.serie)!) nacio.set(c.serie, c.desde);
  const out: Turno[] = [];
  for (let dia = desde; dia <= hasta && dia < hoy; dia = masDias(dia, 1))
    for (const control of suyos) {
      // The version in force the day the period ends is the one that says what was asked for.
      if (control.desde > dia || (control.hasta && control.hasta <= dia)) continue;
      const cada = control.cada as Exclude<Cada, 'entrega'>;
      const t = periodoDe(cada, dia);
      if (t.hasta !== dia || nacio.get(control.serie)! >= t.desde || (cada === 'dia' && !control.dias.includes(diaSemana(dia))) || !abrio(t)) continue;
      const turno = { ...t, control, hechas: hechas(control.serie, t), deben: control.veces };
      if (faltan(turno)) out.push(turno);
    }
  return out.sort((a, b) => b.hasta.localeCompare(a.hasta) || enOrden(a.control, b.control));
}

/** Of what was left without writing down, by day, for whoever looks at the last ones. */
export const huecosPorDia = (hs: Turno[]): [string, Turno[]][] => {
  const m = new Map<string, Turno[]>();
  for (const h of hs) m.set(h.hasta, [...(m.get(h.hasta) ?? []), h]);
  return [...m];
};
