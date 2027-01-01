// Days as "2026-12-31", in the time of the stores.

export const diaMadrid = (iso: string) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });
export const hoyIso = () => diaMadrid(new Date().toISOString());
export const masDias = (dia: string, n: number) => new Date(Date.parse(dia) + n * 86_400_000).toISOString().slice(0, 10);
/** 1 is Monday. */
export const diaSemana = (dia: string) => new Date(dia).getUTCDay() || 7;
export const finDeMes = (mes: string) => {
  const [a, m] = mes.split('-').map(Number);
  return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
};
/** "lunes, 28 dic" */
export const diaSemanaTexto = (dia: string) => new Date(dia).toLocaleDateString('es-ES', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'short' });
/** The same day some months before, or the last one of that month if it does not have it. */
export const mesesAntes = (dia: string, n: number) => {
  const [a, m, d] = dia.split('-').map(Number);
  const ultimo = new Date(Date.UTC(a, m - n, 0)).getUTCDate();
  return new Date(Date.UTC(a, m - 1 - n, Math.min(d, ultimo))).toISOString().slice(0, 10);
};
