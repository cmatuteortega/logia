// Conversations with Alba. They live on the phone alone, one list per person.
import type { Turno } from './tipos';

export type Charla = {
  id: string;
  titulo: string;
  creada_at: string;
  tocada_at: string;
  /** Kept until the person deletes it. */
  fijada: boolean;
  turnos: Turno[];
  /** What Alba remembers of the first `resumidos` turns. The person still sees them whole. */
  resumen: string;
  resumidos: number;
};

const MINUTO = 60_000;
const DIA = 24 * 60 * MINUTO;
/** Coming back sooner than this goes on with the same conversation; later, a new one starts. */
const RETOMAR_MS = 30 * MINUTO;
export const GUARDA_DIAS = 30;
const MAX_CHARLAS = 60;
/** Above the first, everything but the last few turns is summed up for Alba. */
const COMPACTAR = 16;
const ENTEROS = 8;

const tocada = (c: Charla) => Date.parse(c.tocada_at);
export const porFecha = (cs: Charla[]) => [...cs].sort((a, b) => tocada(b) - tocada(a));

export const nueva = (pregunta: string, id: string, ahora: number): Charla => {
  const t = pregunta.replace(/\s+/g, ' ').trim();
  const at = new Date(ahora).toISOString();
  return { id, titulo: t.length > 60 ? `${t.slice(0, 59).trimEnd()}…` : t, creada_at: at, tocada_at: at, fijada: false, turnos: [], resumen: '', resumidos: 0 };
};

/** Splits what stays from what nobody has used in a month. */
export function repasar(cs: Charla[], ahora: number): { quedan: Charla[]; sobran: Charla[] } {
  let sueltas = 0;
  const quedan = porFecha(cs).filter((c) => c.fijada || (ahora - tocada(c) < GUARDA_DIAS * DIA && ++sueltas <= MAX_CHARLAS));
  return { quedan, sobran: cs.filter((c) => !quedan.includes(c)) };
}

export const retomable = (c: Charla | undefined, ahora: number) => !!c && ahora - tocada(c) < RETOMAR_MS;

/** What Alba gets of the conversation, besides the summary. */
export const recientes = (c: Charla) => c.turnos.slice(c.resumidos).filter((t) => !t.fallo);

/** The turns to add to the summary, or null while there are few. */
export function porResumir(c: Charla): { turnos: Turno[]; hasta: number } | null {
  if (recientes(c).length <= COMPACTAR) return null;
  const hasta = c.turnos.length - ENTEROS;
  return { turnos: c.turnos.slice(c.resumidos, hasta).filter((t) => !t.fallo), hasta };
}

/** A question the phone never got an answer for, because the app was closed or it failed. */
export function sinContestar(c: Charla, texto: string): Charla {
  const ultima = c.turnos.at(-1);
  if (ultima?.role !== 'user') return c;
  return { ...c, turnos: [...c.turnos.slice(0, -1), { ...ultima, fallo: true }, { role: 'ai', fallo: true, text: texto, at: ultima.at }] };
}

const plano = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function agrupar(cs: Charla[], busca: string, ahora: number): { nombre: string; charlas: Charla[] }[] {
  const q = plano(busca.trim());
  const hoy = new Date(ahora).setHours(0, 0, 0, 0);
  const grupo = (c: Charla) => {
    const t = tocada(c);
    return c.fijada ? 'Fijadas' : t >= hoy ? 'Hoy' : t >= hoy - DIA ? 'Ayer' : t >= hoy - 7 * DIA ? 'Últimos 7 días' : 'Anteriores';
  };
  const visibles = porFecha(cs).filter((c) => !q || plano([c.titulo, ...c.turnos.map((t) => t.text)].join('\n')).includes(q));
  return ['Fijadas', 'Hoy', 'Ayer', 'Últimos 7 días', 'Anteriores']
    .map((nombre) => ({ nombre, charlas: visibles.filter((c) => grupo(c) === nombre) }))
    .filter((g) => g.charlas.length);
}
