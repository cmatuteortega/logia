// Everything the screens derive from the data. The demo and the real app share it, so both
// tell the same story from the same rules.
import { cantidad, dentroDeLimite, euros, limiteTexto, medida } from '../../supabase/functions/_shared/reglas';
import { controlDe, faltan, huecosDe, porMirar, puedeMirar, rondaDe, valorTexto } from './controles';
import { diaMadrid, hoyIso, masDias } from './dias';
import type { EstadoCola } from './fuente';
import type { Ajustes, Base, Caso, Datos, Entrega, Linea, Medida, Operacion, Producto, ProductoBase, Relevo, Resultado, Rotura, Tarea, Tono, Usuario } from './tipos';

// ---------------------------------------------------------------------------
// Words
// ---------------------------------------------------------------------------

export const cajasN = (n: number) => (n === 1 ? '1 caja' : `${cantidad(n)} cajas`);
export const cosasN = (n: number) => (n === 1 ? '1 cosa' : `${n} cosas`);
export const lineasN = (n: number) => (n === 1 ? '1 línea' : `${n} líneas`);
export const hora = (iso: string) => new Date(iso).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
export const esHoy = (iso: string) => new Date(iso).toDateString() === new Date().toDateString();
export const diaTexto = (iso: string) => (esHoy(iso) ? 'hoy' : new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }));
/** With its year: the history goes back further than one. */
export const diaLargo = (iso: string) => new Date(iso).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'short', year: 'numeric' });
/** "Diciembre de 2026", from "2026-12". */
export const mesTexto = (mes: string) => {
  const t = new Date(`${mes}-15`).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
  return t[0].toUpperCase() + t.slice(1);
};
/** "2026-08-05" as printed on a label. */
export const cadTexto = (iso: string | null) => (iso ? iso.split('-').reverse().join('/').replace(/\/20(\d\d)$/, '/$1') : '');
export { hoyIso };
const diasHasta = (iso: string) => Math.round((Date.parse(iso) - Date.parse(hoyIso())) / 86_400_000);

/** "Falta 1", "Sobran 3"… */
export const textoDiferencia = (esperado: number, real: number) => {
  const n = Math.abs(real - esperado);
  if (n === 0) return 'Correcta';
  return `${real < esperado ? 'Falta' : 'Sobra'}${n === 1 ? '' : 'n'} ${cantidad(n)}`;
};

export const signo = (n: number) => (n > 0 ? `+${cantidad(n)}` : n < 0 ? `−${cantidad(-n)}` : '0');

export const IMPUTA: Record<Rotura['origen'], string> = { conductor: 'transportista', balda: 'almacén', descarga: 'proveedor' };

/** How a breakage starts. The office may have chosen not to look at the small ones. */
export const estadoRotura = (cajas: number, a: Ajustes): Rotura['estado'] => (cajas <= a.rotura_sola ? 'aprobada' : 'pendiente');

/** The database checks it again. */
export const puedeRevisar = (u: Usuario, a: Ajustes) => u.oficina || !!u.encargado || a.revisa === 'todos';
export const puedeAprobar = (u: Usuario, r: Rotura) => u.oficina || (!!u.encargado && r.tienda_id === u.tienda_id && r.creada_por !== u.id);

export type EstadoTexto = { texto: string; tono: Tono };

// ---------------------------------------------------------------------------
// Lines and deliveries
// ---------------------------------------------------------------------------

export const contadoDe = (l: Linea) => l.revisado ?? l.contado;
export const danadoDe = (l: Linea) => l.danado_revisado ?? l.danado;
export const porRevisar = (e: Entrega, l: Linea) => e.estado === 'cerrada' && l.contado !== null && l.contado !== l.esperado && !l.revision;
/** Something is off with a line, reviewed or not. */
export const conIncidencia = (l: Linea) => l.contado !== null && (l.contado !== l.esperado || l.danado > 0);

const RESULTADO: Record<Resultado, string> = { aceptada: 'Aceptada', reclamada: 'Reclamada', corregida: 'Corregida', rotura: 'Rotura' };

export const estadoLinea = (l: Linea): EstadoTexto => {
  if (l.contado === null) return { texto: l.danado ? `${cantidad(l.danado)} mal` : 'Sin comprobar', tono: l.danado ? 'alerta' : 'apagado' };
  if (l.revision) return { texto: RESULTADO[l.revision], tono: 'apagado' };
  if (!conIncidencia(l)) return { texto: 'Correcta', tono: 'activo' };
  const partes = [l.contado !== l.esperado && textoDiferencia(l.esperado, l.contado), l.danado > 0 && `${cantidad(l.danado)} mal`];
  return { texto: partes.filter(Boolean).join(' · '), tono: 'alerta' };
};

export const estadoEntrega = (e: Entrega, d: Pick<Datos, 'roturas'>): EstadoTexto => {
  if (e.error) return { texto: 'No enviada', tono: 'alerta' };
  if (e.estado === 'por_leer') return e.ilegible ? { texto: 'No se lee', tono: 'alerta' } : { texto: 'Leyendo', tono: 'activo' };
  if (e.estado === 'en_curso') return { texto: 'En curso', tono: 'activo' };
  if (e.lineas.some((l) => porRevisar(e, l))) return { texto: 'Discrepancia', tono: 'alerta' };
  if (e.lineas.some((l) => danadoDe(l) > 0) || d.roturas.some((r) => r.entrega_id === e.id)) return { texto: 'Rotura', tono: 'alerta' };
  return { texto: 'Cerrado', tono: 'apagado' };
};

export type Diferencia = { entrega: Entrega; linea: Linea };

/** Quantity differences: every open one, then the ones settled today. */
export const diferencias = (d: Datos): Diferencia[] => {
  const todas = d.entregas
    .filter((e) => e.estado === 'cerrada')
    .flatMap((entrega) => entrega.lineas.filter((l) => l.contado !== null && l.contado !== l.esperado).map((linea) => ({ entrega, linea })));
  return [
    ...todas.filter((x) => porRevisar(x.entrega, x.linea)),
    ...todas.filter((x) => x.linea.revision && esHoy(x.entrega.cerrada_at!)),
  ];
};

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------

const VIRTUAL = 'clave:';
type Seña = { id?: string | null; ean?: string; nombre?: string };

/** Same rules as `resolver_producto` in the database. */
export function buscarProducto<P extends ProductoBase>(ps: P[], s: Seña): P | undefined {
  const porId = s.id && ps.find((p) => p.id === s.id);
  if (porId) return porId;
  // The sheet of a product first seen offline changes its id once the server has it.
  const clave = s.id?.startsWith(VIRTUAL) ? s.id.slice(VIRTUAL.length) : null;
  const ean = s.ean || (clave && /^\d+$/.test(clave) ? clave : '');
  const nombre = (s.nombre ?? clave ?? '').trim().toLowerCase();
  return (
    (ean && ps.find((p) => p.eans.includes(ean))) ||
    (nombre && ps.find((p) => p.nombre.toLowerCase() === nombre && (!ean || !p.eans.length))) ||
    undefined
  );
}

/** What identifies a product for the server; ids made up by this phone are left out. */
export const señaDe = (p: ProductoBase) => ({
  producto_id: p.id.startsWith(VIRTUAL) ? null : p.id,
  ean: p.eans[0] ?? '',
  nombre: p.nombre,
});

/** Units in a box, as some note or some date said. */
export const udsCajaDe = (d: Datos, p: ProductoBase): number | null =>
  entradasDe(d, p).find((x) => x.linea.uds_caja)?.linea.uds_caja ?? d.lotes.find((x) => x.producto_id === p.id && x.uds_caja)?.uds_caja ?? null;

export const entradasDe = (d: Datos, p: ProductoBase): Diferencia[] =>
  d.entregas
    .filter((e) => e.estado === 'cerrada')
    .flatMap((entrega) => entrega.lineas.filter((l) => l.producto_id === p.id).map((linea) => ({ entrega, linea })));

// ---------------------------------------------------------------------------
// The base plus what was done on this phone
// ---------------------------------------------------------------------------

function aplicar(d: Base, op: Operacion, u: Usuario): Base {
  const a = op.args;
  switch (op.rpc) {
    case 'revisar_linea':
      return {
        ...d,
        entregas: d.entregas.map((e) =>
          e.lineas.some((l) => l.id === a.linea)
            ? { ...e, lineas: e.lineas.map((l) => (l.id === a.linea && !l.revision && l.contado !== null ? revisada(l, a) : l)) }
            : e,
        ),
      };
    case 'guardar_rotura': {
      if (d.roturas.some((r) => r.id === a.p.id)) return d;
      const [base, producto_id] = a.p.es_producto === false ? [d, null] : conProducto(d, a.p);
      return { ...base, roturas: [{ ...a.p, producto_id, tienda_id: u.tienda_id, creada_por: u.id, estado: a.p.estado ?? estadoRotura(a.p.cajas, d.ajustes) }, ...d.roturas] };
    }
    case 'decidir_rotura':
      return {
        ...d,
        roturas: d.roturas.map((r) => (r.id === a.rotura && r.estado === 'pendiente' ? { ...r, estado: a.aprobar ? 'aprobada' : 'rechazada' } : r)),
      };
    case 'guardar_recuento': {
      if (d.recuentos.some((r) => r.id === a.p.id)) return d;
      const [base, producto_id] = conProducto(d, a.p);
      return { ...base, recuentos: [...d.recuentos, { en: 'cajas', ...a.p, producto_id, tienda_id: u.tienda_id }] };
    }
    case 'guardar_lote': {
      if (d.lotes.some((x) => x.id === a.p.id)) return d;
      const [base, producto_id] = conProducto(d, a.p);
      return { ...base, lotes: [...d.lotes, { ...a.p, producto_id, tienda_id: u.tienda_id }] };
    }
    case 'guardar_relevo':
      return d.relevos.some((r) => r.id === a.p.id) ? d : { ...d, relevos: [{ ...a.p, tienda_id: u.tienda_id, creado_por: u.id, visto_por: null }, ...d.relevos] };
    case 'ver_relevo':
      return { ...d, relevos: d.relevos.map((r) => (r.id === a.relevo ? { ...r, visto_por: r.visto_por ?? u.id } : r)) };
    case 'guardar_registro': {
      const { at, ...p } = a.p;
      const c = d.controles.find((x) => x.id === p.control_id);
      if (!c || d.registros.some((r) => r.id === p.id)) return d;
      const bien = c.tipo === 'temperatura' ? dentroDeLimite(c, p.valor) : p.bien;
      const corregido = d.registros.find((r) => r.id === p.corrige);
      return {
        ...d,
        registros: [...d.registros, {
          ...p, tienda_id: c.tienda_id, bien, accion: bien ? null : p.accion, entrega_id: corregido?.entrega_id ?? p.entrega_id, creado_por: u.id, ocurrido_at: corregido?.ocurrido_at ?? at,
          recibido_at: null, revisado_por: null, revisado_at: null, revision: '',
        }],
      };
    }
    case 'revisar_registro':
      return { ...d, registros: d.registros.map((r) => (r.id === a.registro && !r.revisado_at ? { ...r, revisado_por: u.id, revisado_at: op.creada_at, revision: a.nota } : r)) };
    case 'marcar_cierre':
      return { ...d, cierres: [...d.cierres.filter((c) => c.tienda_id !== a.p.tienda_id || c.dia !== a.p.dia), { ...a.p, creado_por: u.id }] };
    case 'responder_lote':
      return respondido(d, a.p, u);
    case 'guardar_producto': {
      const [base, id] = conProducto(d, a.p);
      const { nuevo_ean, fotos } = a.p;
      return {
        ...base,
        productos: base.productos.map((p) =>
          p.id === id
            ? { ...p, eans: nuevo_ean && !p.eans.includes(nuevo_ean) ? [...p.eans, nuevo_ean] : p.eans, foto: p.foto ?? fotos?.[0] ?? null }
            : p,
        ),
      };
    }
    case 'responder_tarea':
      return {
        ...d,
        tareas: d.tareas.map((t) =>
          t.id === a.tarea && t.estado === 'pendiente'
            ? { ...t, estado: a.cuantas === null ? 'saltada' : 'hecha', quedan: a.cuantas, accion: a.que, hecha_at: op.creada_at }
            : t,
        ),
      };
  }
}

/** Same rules as `responder_lote` in the database. */
function respondido(d: Base, p: Operacion['args'], u: Usuario): Base {
  const dia = diaMadrid(p.at);
  const t = d.tareas.find((x) => x.id === p.tarea_id) ?? d.tareas.find((x) => claveDe(x) === (p.lote_id ?? p.linea_id) && x.estado === 'pendiente' && x.dia === dia);
  if (d.tareas.some((x) => x.id === p.id) || (t && t.estado !== 'pendiente') || (!t && p.cuantas === null)) return d;
  const dicho = {
    estado: p.cuantas === null ? ('saltada' as const) : ('hecha' as const),
    quedan: p.cuantas, en: p.en, accion: p.cuantas ? p.que : 'nada', descuento: p.que === 'rebajar' ? p.descuento : null, entidad: p.que === 'donar' ? p.entidad ?? '' : '', hecha_at: p.at,
  };
  if (t) return { ...d, tareas: d.tareas.map((x) => (x === t ? { ...x, ...dicho } : x)) };
  const v = lotesDe({ ...d, tareas: [] }).find((x) => x.clave === (p.lote_id ?? p.linea_id));
  if (!v) return d;
  const { linea_id, lote_id, producto_id, caducidad, uds_caja } = v;
  return {
    ...d,
    tareas: [...d.tareas, { id: p.id, tienda_id: v.tienda_id || u.tienda_id!, linea_id, lote_id, producto_id, producto: v.nombre, motivo: 'Anotado en la tienda', caducidad, dia, uds_caja, ...dicho }],
  };
}

/** Same arithmetic as `revisar_linea` in the database. */
function revisada(l: Linea, a: Operacion['args']): Linea {
  const contado = l.contado!;
  const revisado = a.resultado === 'corregida' ? a.hay : a.resultado === 'rotura' ? Math.min(l.esperado, contado + a.rotas) : contado;
  return {
    ...l,
    revision: a.resultado,
    revisado,
    danado_revisado: a.resultado === 'rotura' ? l.danado + (revisado - contado) : Math.min(l.danado, revisado),
  };
}

function conProducto(d: Base, s: { producto_id?: string | null; ean?: string; nombre?: string; formato?: string }): [Base, string] {
  const ya = buscarProducto(d.productos, { id: s.producto_id, ean: s.ean, nombre: s.nombre });
  if (ya) return s.ean && !ya.eans.includes(s.ean) && !ya.eans.length ? [{ ...d, productos: d.productos.map((p) => (p === ya ? { ...p, eans: [s.ean!] } : p)) }, ya.id] : [d, ya.id];
  const id = VIRTUAL + (s.ean || (s.nombre ?? '').trim().toLowerCase());
  return [{ ...d, productos: [...d.productos, { id, nombre: s.nombre || s.ean || '', formato: s.formato ?? '', eans: s.ean ? [s.ean] : [], foto: null }] }, id];
}

export function derivar(base: Base, locales: Entrega[], ops: Operacion[], u: Usuario): Datos {
  const porId = new Map(base.entregas.map((e) => [e.id, e]));
  for (const e of locales) {
    const server = porId.get(e.id);
    // Once the server has the last revision, its copy also carries the reviews.
    if (!server || e.rev > server.rev || e.error || (e.estado !== 'cerrada' && e.estado !== 'descartada')) porId.set(e.id, e);
  }
  let d: Base = {
    ...base,
    entregas: [...porId.values()].filter((e) => e.estado !== 'descartada').sort((a, b) => b.iniciada_at.localeCompare(a.iniciada_at)),
  };
  // Lines closed on this phone do not know their product yet.
  d.entregas = d.entregas.map((e) => {
    if (e.estado !== 'cerrada' || e.lineas.every((l) => l.producto_id)) return e;
    return {
      ...e,
      lineas: e.lineas.map((l) => {
        if (l.producto_id) return l;
        const [conEl, producto_id] = conProducto({ ...d, entregas: [] }, { ...l, producto_id: null, formato: l.unidad });
        d = { ...d, productos: conEl.productos };
        return { ...l, producto_id };
      }),
    };
  });
  for (const op of ops) d = aplicar(d, op, u);

  const vistas = new Map<string, Producto>(d.productos.map((p) => [p.id, { ...p, visto: null, lote: '', cad: null }]));
  const ver = (id: string | null, cuantas: number, en: Medida, at: string, recontado: boolean) => {
    const p = id && vistas.get(id);
    if (p && (!p.visto || p.visto.at < at)) p.visto = { cuantas, en, at, recontado };
  };
  for (const e of d.entregas) {
    if (e.estado !== 'cerrada') continue;
    for (const l of e.lineas) {
      const c = contadoDe(l);
      if (c !== null) ver(l.producto_id, Math.max(0, c - danadoDe(l)), 'cajas', e.cerrada_at!, false);
    }
  }
  for (const v of lotesDe(d)) {
    const p = v.producto_id && vistas.get(v.producto_id);
    if (p && v.dias >= 0 && (!p.cad || v.caducidad < p.cad)) Object.assign(p, { cad: v.caducidad, lote: v.lote });
  }
  for (const r of d.recuentos) ver(r.producto_id, r.cajas, r.en ?? 'cajas', r.ocurrido_at, true);
  for (const x of d.lotes) ver(x.producto_id, x.cuantas, x.en, x.ocurrido_at, true);
  for (const t of d.tareas) if (t.quedan !== null && t.hecha_at) ver(t.producto_id, t.quedan, t.en ?? 'cajas', t.hecha_at, true);
  return { ...d, productos: [...vistas.values()] };
}

// ---------------------------------------------------------------------------
// What to look at
// ---------------------------------------------------------------------------

const VIGILAR_DIAS = 14;
const CORTA_DIAS = 6;
/** An expired lot nobody has said anything about is given up after this long. */
const OLVIDAR_DIAS = 7;

const claveDe = (t: { lote_id: string | null; linea_id: string | null }) => t.lote_id ?? t.linea_id!;

/** A lot nobody has settled yet, wherever its date came from. */
export type LoteVivo = {
  /** Id of its line or, if it is not the first date of one, of the lot itself. */
  clave: string;
  linea_id: string | null;
  lote_id: string | null;
  tienda_id: string;
  producto_id: string | null;
  nombre: string;
  lote: string;
  caducidad: string;
  /** Negative once it has expired. */
  dias: number;
  uds_caja: number | null;
  /** How many came, or were there when the date was read. */
  cuantas: number;
  en: Medida;
  /** Last thing somebody said about it. */
  ultima: Tarea | null;
  /** The question of today, if nobody has answered it. */
  tarea: Tarea | null;
};

/** Same rules as `lotes_vivos` in the database: a lot is followed until somebody says what became of it. */
export function lotesDe(d: Pick<Base, 'entregas' | 'lotes' | 'tareas'>): LoteVivo[] {
  const hoy = hoyIso();
  const ultimas = new Map<string, Tarea>();
  const pendientes = new Map<string, Tarea>();
  for (const t of d.tareas) {
    const k = claveDe(t);
    if (t.estado === 'pendiente' && t.dia === hoy) pendientes.set(k, t);
    if (t.quedan !== null && t.hecha_at && !((ultimas.get(k)?.hecha_at ?? '') > t.hecha_at)) ultimas.set(k, t);
  }
  const vivo = (x: Omit<LoteVivo, 'dias' | 'ultima' | 'tarea'>): LoteVivo[] => {
    const ultima = ultimas.get(x.clave) ?? null;
    const tarea = pendientes.get(x.clave) ?? null;
    pendientes.delete(x.clave);
    const zanjado = ultima && (ultima.quedan === 0 || ultima.accion === 'donar' || ultima.accion === 'tirar' || (ultima.accion === 'nada' && diaMadrid(ultima.hecha_at!) > x.caducidad));
    return zanjado || x.cuantas <= 0 ? [] : [{ ...x, dias: diasHasta(x.caducidad), ultima, tarea }];
  };
  const vivos = d.entregas.filter((e) => e.estado === 'cerrada').flatMap((e) =>
    e.lineas.flatMap((l) => {
      const comun = { tienda_id: e.tienda_id, producto_id: l.producto_id, nombre: l.nombre, uds_caja: l.uds_caja, en: 'cajas' as const };
      const otros = (l.lotes ?? []).filter((x) => x.caducidad && x.cajas);
      return [
        // A line nobody checked came as the note says.
        ...(l.caducidad ? vivo({ ...comun, clave: l.id, linea_id: l.id, lote_id: null, lote: l.lote, caducidad: l.caducidad, cuantas: (contadoDe(l) ?? l.esperado) - danadoDe(l) - otros.reduce((t, x) => t + x.cajas!, 0) }) : []),
        ...otros.flatMap((x) => vivo({ ...comun, clave: x.id, linea_id: null, lote_id: x.id, lote: x.lote, caducidad: x.caducidad!, cuantas: x.cajas! })),
      ];
    }));
  for (const x of d.lotes) vivos.push(...vivo({ ...x, clave: x.id, linea_id: null, lote_id: x.id }));
  // A question whose delivery is no longer on this phone.
  for (const t of pendientes.values())
    vivos.push({
      clave: claveDe(t), linea_id: t.linea_id, lote_id: t.lote_id, tienda_id: t.tienda_id, producto_id: t.producto_id, nombre: t.producto, lote: '', caducidad: t.caducidad,
      dias: diasHasta(t.caducidad), uds_caja: t.uds_caja, cuantas: 0, en: 'cajas', ultima: ultimas.get(claveDe(t)) ?? null, tarea: t,
    });
  return vivos;
}

export const diasTexto = (dias: number) =>
  dias < -1 ? `Caducó hace ${-dias} días` : ({ '-1': 'Caducó ayer', 0: 'Caduca hoy', 1: 'Caduca mañana' } as Record<string, string>)[dias] ?? `Caduca en ${dias} días`;

/** "quedaban 12 uds al −30 %" */
export const ultimaTexto = ({ ultima: t }: LoteVivo) =>
  t ? `quedaban ${medida(t.quedan!, t.en ?? 'cajas')}${t.accion === 'rebajar' ? (t.descuento ? ` al −${t.descuento} %` : ' rebajadas') : ''}` : '';

export type Caducidad = { lote: LoteVivo; detalle: string; estado: string; tono: Tono };

/** Lots to keep an eye on: the expired ones first, then what the agent asks about today. */
export function caducidades(d: Datos): Caducidad[] {
  const vivos = lotesDe(d);
  // Whoever works in one store only sees theirs: its name would say nothing.
  const varias = new Set(vivos.map((v) => v.tienda_id)).size > 1;
  return vivos
    .filter((v) => v.dias <= VIGILAR_DIAS && (v.dias >= -OLVIDAR_DIAS || !!v.ultima))
    .sort((a, b) => Number(b.dias < 0) - Number(a.dias < 0) || Number(!!b.tarea) - Number(!!a.tarea) || a.dias - b.dias)
    .map((v) => ({
      lote: v,
      detalle: [v.lote, `cad. ${cadTexto(v.caducidad)}`, ultimaTexto(v) || (v.cuantas > 0 && `${v.linea_id ? 'entraron' : 'había'} ${medida(v.cuantas, v.en)}`), varias && d.tiendas[v.tienda_id]].filter(Boolean).join(' · '),
      estado: v.dias < 0 ? 'Retirar' : v.tarea ? '¿Cuántas quedan?' : v.dias <= CORTA_DIAS ? 'Corta' : 'Vigilar',
      tono: v.dias <= CORTA_DIAS || v.tarea ? 'alerta' : 'apagado',
    }));
}

/** Differences of a claim nobody has confirmed yet: it cannot be sent with them. */
export const sinConfirmar = (d: Datos, c: Caso) =>
  c.lineas.filter((x) => {
    const e = d.entregas.find((y) => y.id === c.entrega_id);
    const l = e?.lineas.find((y) => y.id === x.linea_id);
    return e && l && porRevisar(e, l);
  });

export const CASOS_ABIERTOS: Caso['estado'][] = ['por_redactar', 'por_aprobar', 'enviada', 'prometida', 'rechazada'];

/** The supplier has answered and the office has not said anything yet. */
export const haRespondido = (c: Caso) => c.estado === 'enviada' && !!c.respuesta?.at;
/** "aceptan 61,00 € de 77,00 €" */
export const ofrecenTexto = (c: Caso) =>
  c.lineas.every((l) => !l.aceptada) ? 'no aceptan nada' : c.importe ? `aceptan ${euros(c.respuesta!.importe)} de ${euros(c.importe)}` : 'aceptan, sin importe en el albarán';
/** Days the supplier has gone without answering, or null when it is not their turn. */
export const diasEsperando = (c: Caso): number | null => {
  const desde = c.insistida_at ?? c.enviada_at;
  return c.estado === 'enviada' && !haRespondido(c) && desde ? Math.floor((Date.now() - Date.parse(desde)) / 86_400_000) : null;
};
export const RECORDAR_DIAS = 3;

export type Destino =
  | { s: 'cola' | 'revisar' | 'relevo' | 'semana' }
  | { s: 'controles'; tienda: string }
  | { s: 'recepcion' | 'registro' | 'rotura' | 'caso' | 'tarea' | 'producto' | 'lineas'; id: string }
  | { s: 'diferencia'; id: string; linea: string };

/** `porHacer`: somebody has to do something about it, so it is also on the first screen. */
export type Aviso = { id: string; titulo: string; texto: string; hora: string; tono: Tono; ir: Destino; porHacer: boolean };

/** Everything that is still only on this phone. */
export const sinEnviar = (c: EstadoCola) => c.pendientes + c.bloqueados + c.errores;

/** Notes the person has not said they have seen. Their own do not count. */
export const relevosNuevos = (d: Datos, u: Usuario): Relevo[] =>
  d.relevos.filter((r) => !r.visto_por && r.creado_por !== u.id && r.tienda_id === u.tienda_id).sort((a, b) => b.ocurrido_at.localeCompare(a.ocurrido_at));

/** What there is to know, in the order it should be dealt with: what is stuck, what the last shift
 *  left, what is half done, what must leave the shelf, what was out of its limits, and then the decisions. */
export function avisos(d: Datos, u: Usuario, cola: EstadoCola): Aviso[] {
  const out: Aviso[] = [];
  const hacer = (a: Omit<Aviso, 'porHacer'>) => out.push({ ...a, porHacer: true });
  const saber = (a: Omit<Aviso, 'porHacer'>) => out.push({ ...a, porHacer: false });
  const n = sinEnviar(cola);
  const enSuTienda = (tienda: string) => (Object.keys(d.tiendas).length > 1 && tienda !== u.tienda_id ? d.tiendas[tienda] : '');
  if (cola.errores)
    hacer({ id: `errores-${cola.errores}`, titulo: 'Hay algo que no se ha podido enviar', texto: 'Sigue guardado en este móvil', hora: 'ahora', tono: 'alerta', ir: { s: 'cola' } });
  else if (n && !cola.online)
    saber({ id: `cola-${n}`, titulo: `${cosasN(n)} por enviar`, texto: 'Sin cobertura · se envía solo al recuperarla', hora: 'ahora', tono: 'apagado', ir: { s: 'cola' } });
  else if (n && cola.atascada)
    saber({ id: `atascada-${n}`, titulo: `${cosasN(n)} sin poder enviarse`, texto: 'El servidor no responde · se sigue intentando solo', hora: 'ahora', tono: 'apagado', ir: { s: 'cola' } });

  for (const r of relevosNuevos(d, u))
    hacer({ id: `relevo-${r.id}`, titulo: `Nota de ${d.personas[r.creado_por] ?? 'el turno anterior'}`, texto: r.texto, hora: `${esHoy(r.ocurrido_at) ? '' : `${diaTexto(r.ocurrido_at)} `}${hora(r.ocurrido_at)}`, tono: 'activo', ir: { s: 'relevo' } });
  for (const e of d.entregas)
    if (e.aqui && e.estado !== 'cerrada') {
      const faltan = e.lineas.filter((l) => l.contado === null).length;
      hacer({
        id: `abierta-${e.id}`, titulo: `Terminar ${e.proveedor ? `la entrega de ${e.proveedor}` : 'la recepción'}`,
        texto: e.estado === 'por_leer' ? (e.ilegible ? 'El albarán no se lee: repite la foto' : 'Leyendo el albarán') : faltan ? `${lineasN(faltan)} por comprobar` : 'Lista para cerrar',
        hora: hora(e.iniciada_at), tono: e.ilegible ? 'alerta' : 'activo', ir: { s: 'lineas', id: e.id },
      });
    }

  // The office does not walk the aisles: it gets the money and the decisions.
  const cads = u.tienda_id ? caducidades(d).filter((c) => c.lote.tienda_id === u.tienda_id) : [];
  for (const { lote: v, detalle } of cads)
    // Whether anything is left of the rest is not known: they wait in Revisar.
    if (v.dias < 0 && (v.tarea || v.ultima)) hacer({ id: `caducado-${v.clave}-${v.tarea?.id ?? ''}`, titulo: `Retirar ${v.nombre}`, texto: `${diasTexto(v.dias)} · ${detalle}`, hora: 'hoy', tono: 'alerta', ir: { s: 'tarea', id: v.clave } });

  // Out of its limits, and nobody in charge has looked at what was done. One line per store.
  const malos = porMirar(d).filter((r) => puedeMirar(u, r));
  for (const tienda of new Set(malos.map((r) => r.tienda_id))) {
    const [r, ...mas] = malos.filter((x) => x.tienda_id === tienda);
    const c = controlDe(d, r);
    if (!c) continue;
    hacer({
      id: `control-${r.id}-${mas.length}`, titulo: mas.length ? `${mas.length + 1} controles fuera de límite` : `${c.nombre}: ${c.tipo === 'temperatura' ? valorTexto(c, r) : r.bien ? 'corregido' : 'sin hacer'}`,
      texto: [mas.length ? `El último, ${c.nombre}` : limiteTexto(c), !mas.length && d.personas[r.creado_por] && `lo anotó ${d.personas[r.creado_por]}`, enSuTienda(tienda)].filter(Boolean).join(' · '),
      hora: esHoy(r.ocurrido_at) ? hora(r.ocurrido_at) : diaTexto(r.ocurrido_at), tono: 'alerta', ir: mas.length ? { s: 'controles', tienda } : { s: 'registro', id: r.id },
    });
  }

  for (const { lote: v, detalle } of cads)
    if (v.tarea && v.dias >= 0) hacer({ id: `tarea-${v.tarea.id}`, titulo: `¿Cuántas quedan de ${v.nombre}?`, texto: `${diasTexto(v.dias)} · ${detalle}`, hora: 'hoy', tono: v.dias <= 1 ? 'alerta' : 'neutro', ir: { s: 'tarea', id: v.clave } });

  if (u.tienda_id) {
    const hoy = hoyIso();
    // The ones of the week and the month, only when there is little left.
    const quedan = rondaDe(d, u.tienda_id, hoy).filter((t) => faltan(t) && t.hasta <= masDias(hoy, t.control.cada === 'mes' ? 4 : 1));
    if (quedan.length)
      hacer({
        id: `ronda-${hoy}-${quedan.length}`, titulo: quedan.length === 1 ? `Anotar ${quedan[0].control.nombre}` : `${quedan.length} controles por anotar`,
        texto: quedan.length === 1 ? 'Control de hoy' : `${lista(quedan.slice(0, 2).map((t) => t.control.nombre))}${quedan.length > 2 ? ` y ${quedan.length - 2} más` : ''}`,
        hora: 'hoy', tono: 'neutro', ir: { s: 'controles', tienda: u.tienda_id },
      });
  }
  if (u.oficina || u.encargado)
    for (const tienda of u.oficina ? Object.keys(d.tiendas) : [u.tienda_id!]) {
      const ayer = masDias(hoyIso(), -1);
      const n = huecosDe(d, tienda, ayer, ayer).length;
      if (n) saber({ id: `hueco-${tienda}-${ayer}`, titulo: n === 1 ? 'Ayer quedó un control sin anotar' : `Ayer quedaron ${n} controles sin anotar`, texto: enSuTienda(tienda) || 'Aparecen como «sin anotar»', hora: 'ayer', tono: 'neutro', ir: { s: 'controles', tienda } });
    }

  for (const e of d.entregas) {
    const [primera, ...mas] = e.lineas.filter((l) => porRevisar(e, l));
    const cuando = hora(e.cerrada_at ?? e.iniciada_at);
    if (primera)
      (puedeRevisar(u, d.ajustes) ? hacer : saber)({
        id: `dif-${e.id}-${mas.length}`,
        titulo: 'Discrepancia sin revisar',
        texto: [`${e.proveedor}: ${signo(primera.contado! - primera.esperado)} de ${primera.nombre}${mas.length ? ` y ${mas.length} más` : ''}`, enSuTienda(e.tienda_id)].filter(Boolean).join(' · '),
        hora: cuando,
        tono: 'alerta',
        ir: mas.length ? { s: 'recepcion', id: e.id } : { s: 'diferencia', id: e.id, linea: primera.id },
      });
    if ((u.oficina || u.encargado) && e.marcada && e.creada_por !== u.id)
      saber({ id: `marcada-${e.id}`, titulo: 'Recepción marcada para ti', texto: `${e.proveedor} · ${d.tiendas[e.tienda_id] ?? ''}`, hora: cuando, tono: 'neutro', ir: { s: 'recepcion', id: e.id } });
  }
  for (const r of d.roturas)
    if (r.estado === 'pendiente' && puedeAprobar(u, r))
      hacer({ id: `rotura-${r.id}`, titulo: 'Rotura pendiente de aprobación', texto: [r.nombre, cajasN(r.cajas), enSuTienda(r.tienda_id)].filter(Boolean).join(' · '), hora: hora(r.ocurrida_at), tono: 'neutro', ir: { s: 'rotura', id: r.id } });
  if (u.oficina)
    for (const c of d.casos)
      if (c.estado === 'por_aprobar')
        hacer({ id: `caso-${c.id}`, titulo: 'Reclamación por enviar', texto: `${c.proveedor}${c.importe ? ` · ${euros(c.importe)}` : ''} · antes del ${diaTexto(c.plazo)}`, hora: 'hoy', tono: 'alerta', ir: { s: 'caso', id: c.id } });
      else if (haRespondido(c))
        hacer({ id: `respuesta-${c.id}`, titulo: `Ha respondido ${c.proveedor}`, texto: `A la reclamación${c.numero ? ` de ${c.numero}` : ''}: ${ofrecenTexto(c)}`, hora: esHoy(c.respuesta!.at!) ? hora(c.respuesta!.at!) : diaTexto(c.respuesta!.at!), tono: 'neutro', ir: { s: 'caso', id: c.id } });
  return out;
}

// ---------------------------------------------------------------------------
// The summary Alba opens with, and what the phone says while the app is closed
// ---------------------------------------------------------------------------

const lista = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs.at(-1)}`);
const nombres = (vs: LoteVivo[]) => `${lista(vs.slice(0, 3).map((v) => v.nombre))}${vs.length > 3 ? ` y ${vs.length - 3} más` : ''}`;

export function resumenDe(d: Datos, u: Usuario, cola: EstadoCola): string {
  const cuenta = (pre: string) => avisos(d, u, cola).filter((a) => a.id.startsWith(pre)).length;
  const n = (k: number, una: string, varias: string) => k > 0 && (k === 1 ? `una ${una}` : `${k} ${varias}`);
  const partes = [
    n(cuenta('relevo-'), 'nota del turno anterior', 'notas del turno anterior'),
    n(cuenta('abierta-'), 'entrega a medias', 'entregas a medias'),
    cuenta('caducado-') > 0 && `${cuenta('caducado-') === 1 ? 'un lote caducado' : `${cuenta('caducado-')} lotes caducados`} por retirar`,
    n(porMirar(d).filter((r) => puedeMirar(u, r)).length, 'medida o tarea que salió mal por mirar', 'medidas o tareas que salieron mal por mirar'),
    n(cuenta('tarea-'), 'caducidad que mirar', 'caducidades que mirar'),
    cuenta('ronda-') > 0 && 'controles por anotar',
    puedeRevisar(u, d.ajustes) && n(cuenta('dif-'), 'entrega con diferencias', 'entregas con diferencias'),
    n(cuenta('rotura-'), 'rotura por aprobar', 'roturas por aprobar'),
    n(cuenta('caso-'), 'reclamación por enviar', 'reclamaciones por enviar'),
    n(cuenta('respuesta-'), 'respuesta de un proveedor', 'respuestas de proveedores'),
  ].filter((x): x is string => !!x);
  const llegan = d.esperadas.length ? ` Suelen venir hoy ${lista(d.esperadas.slice(0, 3).map((e) => e.proveedor))}.` : '';
  return `${partes.length ? `Tienes ${lista(partes)}.` : 'No hay nada pendiente.'}${llegan}`;
}

export type Recordatorio = { id: number; at: Date; titulo: string; texto: string; ir: 'inicio' | 'semana' };

/** What to say on the next days at that hour, from what this phone already knows: it needs neither
 *  coverage nor a server, but it cannot tell what others do in the meantime. */
export function recordatoriosDe(d: Datos, u: Usuario, horaDelDia: number, ahora = new Date()): Recordatorio[] {
  const out: Recordatorio[] = [];
  const vivos = u.tienda_id ? lotesDe(d).filter((v) => v.tienda_id === u.tienda_id) : [];
  for (let n = 0; n <= 7; n++) {
    const at = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() + n, horaDelDia);
    if (at <= ahora) continue;
    const de = (min: number, max: number) => vivos.filter((v) => v.dias - n >= min && v.dias - n <= max);
    const [pasados, hoy, mañana] = [de(-Infinity, -1).filter((v) => v.ultima || (v.tarea && v.dias < 0)), de(0, 0), de(1, 1)];
    if (pasados.length || hoy.length || mañana.length)
      out.push({
        id: 100 + n, at, ir: 'inicio', titulo: hoy.length ? `Hoy caduca ${nombres(hoy)}` : pasados.length ? `Por retirar: ${nombres(pasados)}` : `Mañana caduca ${nombres(mañana)}`,
        texto: [hoy.length && pasados.length && `Ya ha caducado ${nombres(pasados)}`, (hoy.length || pasados.length) && mañana.length && `Mañana, ${nombres(mañana)}`].filter(Boolean).join('. ') || 'Mira cuántas quedan y qué se hace con ellas.',
      });
    // What is left of today is known; the next days, only that there is a round to do.
    const ronda = u.tienda_id ? rondaDe(d, u.tienda_id, diaMadrid(at.toISOString())).filter((t) => t.control.cada === 'dia' && (n > 0 || faltan(t))).length : 0;
    if (ronda) out.push({ id: 300 + n, at, ir: 'inicio', titulo: ronda === 1 ? 'Hay un control que anotar' : `Hay ${ronda} controles que anotar`, texto: 'Temperaturas, limpieza y lo demás de hoy.' });
    // Its figures are only final that same day, so they are not given here.
    if (u.oficina && at.getDay() === 1) out.push({ id: 200 + n, at, ir: 'semana', titulo: 'El resumen de la semana', texto: 'Lo cobrado, lo que falta por cobrar y lo que se ha tirado, tienda a tienda.' });
  }
  return out;
}
