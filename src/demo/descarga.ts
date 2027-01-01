// What the database answers in `descarga`, worked out over the sample data.
import { diaMadrid } from '../datos/dias';
import type { Datos, Descarga, Entrega, Pedido, Usuario } from '../datos/tipos';
import { MOVIMIENTOS } from './ejemplo';
import { cuando, enTramo, letras, llegaron, plano } from './historico';

export function descargar(es: Entrega[], d: Datos, p: Pedido, u: Usuario, fichas: Record<string, { nif: string; direccion: string }>): Descarga {
  const dentro = (at: string) => diaMadrid(at) >= p.desde && diaMadrid(at) <= p.hasta;
  const ficha = (proveedor: string) => fichas[proveedor] ?? { nif: '', direccion: '' };
  const cabecera = { cadena: u.cadena, tienda: u.tienda, por: u.nombre, hecha_at: new Date().toISOString() };
  const suyas = enTramo(es, p).sort((a, b) => cuando(a).localeCompare(cuando(b)));

  if (p.paquete === 'desperdicio') return { ...cabecera, paquete: p.paquete, movimientos: MOVIMIENTOS.filter((m) => dentro(m.at)).sort((a, b) => a.at.localeCompare(b.at)) };

  if (p.paquete === 'gestoria')
    return {
      ...cabecera, paquete: p.paquete,
      entregas: suyas.map((e) => {
        const c = d.casos.find((x) => x.entrega_id === e.id && x.estado !== 'descartada');
        const cobrada = c?.estado === 'cobrada';
        return {
          id: e.id, tienda: u.tienda, proveedor: e.proveedor, nif: ficha(e.proveedor).nif, numero: e.numero, fecha: e.fecha, recibida_at: cuando(e),
          sumado: e.lineas.reduce((t, l) => t + (l.importe ?? 0), 0), completo: e.lineas.every((l) => l.importe !== null), impuestos: e.impuestos ?? [], total: e.total ?? null,
          reclamado: c && (c.enviada_at || cobrada) ? c.reclamado ?? c.importe : null, abonado: cobrada ? c.importe : null, abono: cobrada ? c.abono : '', fotos: [],
        };
      }),
    };

  const [q, n] = [plano(p.texto), letras(p.texto)];
  const nombrado = (nombre: string, lote: string) => plano(nombre).includes(q) || (!!n && letras(lote).includes(n));
  const directa = (e: Entrega) => plano(e.proveedor).includes(q) || (!!n && letras(e.numero).includes(n));
  const lotes = new Set(suyas.filter(directa).flatMap((e) => e.lineas.map((l) => `${l.nombre} ${l.lote}`)));
  const salidas = [
    ...d.tareas.flatMap((t) => {
      if (!t.hecha_at || !t.quedan || (t.accion !== 'rebajar' && t.accion !== 'donar' && t.accion !== 'tirar')) return [];
      const lote = d.entregas.flatMap((e) => e.lineas).find((l) => l.id === t.linea_id)?.lote ?? d.lotes.find((l) => l.id === t.lote_id)?.lote ?? '';
      return [{ at: t.hecha_at, nombre: t.producto, lote, caducidad: t.caducidad, que: t.accion as 'rebajar' | 'donar' | 'tirar', cuantas: t.quedan, en: t.en, detalle: t.entidad ?? '' }];
    }),
    ...d.roturas.filter((r) => r.estado !== 'rechazada').map((r) => ({ at: r.ocurrida_at, nombre: r.nombre, lote: '', caducidad: null, que: 'rotura' as const, cuantas: r.cajas, en: 'cajas' as const, detalle: r.motivo })),
  ];
  return {
    ...cabecera, paquete: p.paquete,
    recibido: suyas.flatMap((e) =>
      e.lineas.filter((l) => directa(e) || nombrado(l.nombre, l.lote) || l.ean === p.texto).map((l) => ({
        at: cuando(e), entrega: e.id, proveedor: e.proveedor, ...ficha(e.proveedor), numero: e.numero, fecha: e.fecha, por: d.personas[e.creada_por] ?? null,
        nombre: l.nombre, ean: l.ean, lote: l.lote, caducidad: l.caducidad, cuantas: llegaron(l) ?? l.esperado, uds_caja: l.uds_caja, unidad: l.unidad, comprobada: l.contado !== null,
      })),
    ),
    salidas: salidas.filter((s) => dentro(s.at) && (nombrado(s.nombre, s.lote) || lotes.has(`${s.nombre} ${s.lote}`))).sort((a, b) => a.at.localeCompare(b.at)),
    controles: q ? [] : d.controles.filter((c) => c.tienda_id === p.tienda_id),
    registros: q
      ? []
      : d.registros.filter((r) => r.tienda_id === p.tienda_id && diaMadrid(r.ocurrido_at) <= p.hasta).sort((a, b) => a.ocurrido_at.localeCompare(b.ocurrido_at)).map((r) => {
          const e = es.find((x) => x.id === r.entrega_id);
          return { ...r, fotos: r.fotos.length, proveedor: e?.proveedor ?? null, numero: e?.numero ?? null };
        }),
    cierres: q ? [] : d.cierres.filter((c) => c.cerrada && c.dia >= p.desde && c.dia <= p.hasta),
    personas: d.personas,
  };
}
