// What the database answers in `historico` and `datos_historico`, worked out over the sample data.
import { CASOS_ABIERTOS } from '../datos/logica';
import type { Busqueda, Datos, DatosHistorico, Entrega, FilaHistorico, Linea, Tramo } from '../datos/tipos';
import { EUROS_ANTIGUOS } from './ejemplo';

const dia = (iso: string) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });
const plano = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const letras = (t: string) => t.toLowerCase().replace(/[ \-./_:#]/g, '');
const suma = <T,>(xs: T[], de: (x: T) => number) => Math.round(xs.reduce((t, x) => t + de(x), 0) * 100) / 100;

const llegaron = (l: Linea) => l.revisado ?? l.contado;
const mal = (l: Linea) => l.danado_revisado ?? l.danado;
const falla = (l: Linea) => l.contado !== null && (llegaron(l) !== l.esperado || mal(l) > 0);
const cuando = (e: Entrega) => e.cerrada_at ?? e.iniciada_at;

const enTramo = (es: Entrega[], t: Tramo) =>
  es.filter((e) => e.estado === 'cerrada' && dia(cuando(e)) >= t.desde && dia(cuando(e)) <= t.hasta && (!t.tienda_id || e.tienda_id === t.tienda_id));

export function buscarHistorico(es: Entrega[], b: Busqueda): { filas: FilaHistorico[]; total: number } {
  const [q, n] = [plano(b.texto.trim()), letras(b.texto)];
  const filas = enTramo(es, b).flatMap((e): FilaHistorico[] => {
    const directa = !q || plano(e.proveedor).includes(q) || (!!n && letras(e.numero).includes(n));
    const l = directa ? undefined : e.lineas.find((x) => plano(x.nombre).includes(q) || x.ean === q || (!!n && letras(x.lote).includes(n)));
    const incidencias = e.lineas.filter(falla).length;
    if ((!directa && !l) || (b.incidencias && !incidencias)) return [];
    return [{
      id: e.id, tienda_id: e.tienda_id, proveedor: e.proveedor, numero: e.numero, recibida_at: cuando(e), lineas: e.lineas.length, incidencias,
      importe: e.lineas.every((x) => x.importe !== null) ? suma(e.lineas, (x) => x.importe!) : null,
      coincide: l ? [l.nombre, l.lote && `lote ${l.lote}`].filter(Boolean).join(' · ') : null,
    }];
  });
  return { filas: filas.sort((x, y) => y.recibida_at.localeCompare(x.recibida_at)).slice(0, b.cuantas), total: filas.length };
}

export function sumarHistorico(es: Entrega[], d: Datos, t: Tramo): DatosHistorico {
  const suyas = enTramo(es, t);
  const casos = d.casos.filter((c) => c.enviada_at || c.estado === 'cobrada');
  const pedido = (e: Entrega) => casos.filter((c) => c.entrega_id === e.id && (c.estado === 'cobrada' || CASOS_ABIERTOS.includes(c.estado))).reduce((n, c) => n + (c.reclamado ?? c.importe), 0);
  const vuelto = (e: Entrega) => casos.filter((c) => c.entrega_id === e.id && c.estado === 'cobrada').reduce((n, c) => n + c.importe, 0);
  const euros = EUROS_ANTIGUOS.filter((x) => dia(x.at) >= t.desde && dia(x.at) <= t.hasta);
  const recibido = (xs: Entrega[]) => ({ entregas: xs.length, incidencias: xs.filter((e) => e.lineas.some(falla)).length, comprado: suma(xs, (e) => suma(e.lineas, (l) => l.importe ?? 0)) });
  const por = <T,>(xs: T[], clave: (x: T) => string) => {
    const m = new Map<string, T[]>();
    for (const x of xs) m.set(clave(x), [...(m.get(clave(x)) ?? []), x]);
    return [...m];
  };
  const mes = (iso: string) => dia(iso).slice(0, 7);
  return {
    ...recibido(suyas),
    sin_importe: suyas.filter((e) => e.lineas.some((l) => l.importe === null)).length,
    reclamado: suma(suyas, pedido),
    cobrado: suma(suyas, vuelto),
    tirado: suma(euros, (x) => x.tirado), donado: suma(euros, (x) => x.donado), salvado: suma(euros, (x) => x.salvado), roto: suma(euros, (x) => x.roto),
    sin_precio: 0,
    meses: [...new Set([...suyas.map((e) => mes(cuando(e))), ...euros.map((x) => mes(x.at))])].sort().reverse().map((m) => {
      const suyos = euros.filter((x) => mes(x.at) === m);
      return { mes: m, ...recibido(suyas.filter((e) => mes(cuando(e)) === m)), tirado: suma(suyos, (x) => x.tirado), salvado: suma(suyos, (x) => x.salvado) };
    }),
    proveedores: por(suyas, (e) => e.proveedor)
      .map(([proveedor, xs]) => ({ proveedor, ...recibido(xs), reclamado: suma(xs, pedido), cobrado: suma(xs, vuelto) }))
      .sort((a, b) => b.reclamado - a.reclamado || b.comprado - a.comprado),
    productos: por(suyas.flatMap((e) => e.lineas).filter((l) => falla(l) && (llegaron(l)! < l.esperado || mal(l) > 0)), (l) => l.nombre)
      .map(([nombre, ls]) => ({ nombre, veces: ls.length, cajas: suma(ls, (l) => Math.max(0, l.esperado - llegaron(l)!) + mal(l)) }))
      .sort((a, b) => b.veces - a.veces || b.cajas - a.cajas)
      .slice(0, 10),
  };
}
