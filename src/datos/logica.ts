// Everything the screens derive from the data. The demo and the real app share it, so both
// tell the same story from the same rules.
import { cantidad } from '../../supabase/functions/_shared/reglas';
import type { EstadoCola } from './fuente';
import type { Ajustes, Base, Caso, Datos, Entrega, Linea, Operacion, Producto, ProductoBase, Resultado, Rotura, Tono, Usuario } from './tipos';

// ---------------------------------------------------------------------------
// Words
// ---------------------------------------------------------------------------

export const cajasN = (n: number) => (n === 1 ? '1 caja' : `${cantidad(n)} cajas`);
export const cosasN = (n: number) => (n === 1 ? '1 cosa' : `${n} cosas`);
export const lineasN = (n: number) => (n === 1 ? '1 línea' : `${n} líneas`);
export const hora = (iso: string) => new Date(iso).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
export const esHoy = (iso: string) => new Date(iso).toDateString() === new Date().toDateString();
export const diaTexto = (iso: string) => (esHoy(iso) ? 'hoy' : new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }));
/** "2026-08-05" as printed on a label. */
export const cadTexto = (iso: string | null) => (iso ? iso.split('-').reverse().join('/').replace(/\/20(\d\d)$/, '/$1') : '');
export const hoyIso = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });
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
      return { ...base, recuentos: [...d.recuentos, { ...a.p, producto_id, tienda_id: u.tienda_id }] };
    }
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
  const ver = (id: string | null, cajas: number, at: string, recontado: boolean) => {
    const p = id && vistas.get(id);
    if (p && (!p.visto || p.visto.at < at)) p.visto = { cajas, at, recontado };
  };
  const hoy = hoyIso();
  for (const e of d.entregas) {
    if (e.estado !== 'cerrada') continue;
    for (const l of e.lineas) {
      const c = contadoDe(l);
      if (c !== null) ver(l.producto_id, Math.max(0, c - danadoDe(l)), e.cerrada_at!, false);
      const p = l.producto_id && vistas.get(l.producto_id);
      if (p && l.caducidad && l.caducidad >= hoy && (!p.cad || l.caducidad < p.cad)) Object.assign(p, { cad: l.caducidad, lote: l.lote });
    }
  }
  for (const r of d.recuentos) ver(r.producto_id, r.cajas, r.ocurrido_at, true);
  for (const t of d.tareas) if (t.quedan !== null && t.hecha_at) ver(t.producto_id, t.quedan, t.hecha_at, true);
  return { ...d, productos: [...vistas.values()] };
}

// ---------------------------------------------------------------------------
// What to look at
// ---------------------------------------------------------------------------

const VIGILAR_DIAS = 14;
const CORTA_DIAS = 6;

export type Caducidad = {
  id: string;
  dias: number;
  nombre: string;
  detalle: string;
  estado: string;
  tono: Tono;
  producto_id: string | null;
  tarea_id: string | null;
};

/** Lots about to expire. The ones the agent asks about today come first. */
export function caducidades(d: Datos): Caducidad[] {
  const zanjadas = new Set(d.tareas.filter((t) => t.quedan === 0 || t.accion === 'donar' || t.accion === 'tirar').map((t) => t.linea_id));
  const pendientes = new Map(d.tareas.filter((t) => t.estado === 'pendiente' && t.dia === hoyIso()).map((t) => [t.linea_id, t]));
  const lotes = d.entregas
    .filter((e) => e.estado === 'cerrada')
    .flatMap((e) => e.lineas)
    .flatMap((l): Caducidad[] => {
      const entraron = (contadoDe(l) ?? 0) - danadoDe(l);
      if (!l.caducidad || entraron <= 0 || zanjadas.has(l.id)) return [];
      const dias = diasHasta(l.caducidad);
      const tarea = pendientes.get(l.id);
      pendientes.delete(l.id);
      if (dias < 0 || dias > VIGILAR_DIAS) return [];
      const corta = dias <= CORTA_DIAS;
      return [{
        id: l.id,
        dias,
        nombre: l.nombre,
        detalle: [l.lote, `cad. ${cadTexto(l.caducidad)}`, `entraron ${cantidad(entraron)}`].filter(Boolean).join(' · '),
        estado: tarea ? '¿Cuántas quedan?' : corta ? 'Corta' : 'Vigilar',
        tono: tarea || corta ? 'alerta' : 'apagado',
        producto_id: l.producto_id,
        tarea_id: tarea?.id ?? null,
      }];
    });
  // A task whose delivery is no longer on this phone.
  const sueltas = [...pendientes.values()].map((t): Caducidad => ({
    id: t.id, dias: diasHasta(t.caducidad), nombre: t.producto, detalle: t.motivo, estado: '¿Cuántas quedan?', tono: 'alerta', producto_id: t.producto_id, tarea_id: t.id,
  }));
  return [...sueltas, ...lotes].sort((a, b) => Number(!!b.tarea_id) - Number(!!a.tarea_id) || a.dias - b.dias);
}

/** Differences of a claim nobody has confirmed yet: it cannot be sent with them. */
export const sinConfirmar = (d: Datos, c: Caso) =>
  c.lineas.filter((x) => {
    const e = d.entregas.find((y) => y.id === c.entrega_id);
    const l = e?.lineas.find((y) => y.id === x.linea_id);
    return e && l && porRevisar(e, l);
  });

export const CASOS_ABIERTOS: Caso['estado'][] = ['por_redactar', 'por_aprobar', 'enviada', 'prometida', 'rechazada'];

export type Destino =
  | { s: 'cola' }
  | { s: 'revisar' }
  | { s: 'recepcion' | 'rotura' | 'caso' | 'tarea' | 'producto' | 'lineas'; id: string }
  | { s: 'diferencia'; id: string; linea: string };

export type Aviso = { id: string; titulo: string; texto: string; hora: string; tono: Tono; ir: Destino };

/** Everything that is still only on this phone. */
export const sinEnviar = (c: EstadoCola) => c.pendientes + c.bloqueados + c.errores;

export function avisos(d: Datos, u: Usuario, cola: EstadoCola): Aviso[] {
  const out: Aviso[] = [];
  const n = sinEnviar(cola);
  if (cola.errores)
    out.push({ id: `errores-${cola.errores}`, titulo: 'Hay algo que no se ha podido enviar', texto: 'Sigue guardado en este móvil', hora: 'ahora', tono: 'alerta', ir: { s: 'cola' } });
  else if (n && !cola.online)
    out.push({ id: `cola-${n}`, titulo: `${cosasN(n)} por enviar`, texto: 'Sin cobertura · se envía solo al recuperarla', hora: 'ahora', tono: 'apagado', ir: { s: 'cola' } });
  else if (n && cola.atascada)
    out.push({ id: `atascada-${n}`, titulo: `${cosasN(n)} sin poder enviarse`, texto: 'El servidor no responde · se sigue intentando solo', hora: 'ahora', tono: 'apagado', ir: { s: 'cola' } });
  for (const e of d.entregas) {
    const [primera, ...mas] = e.lineas.filter((l) => porRevisar(e, l));
    const cuando = hora(e.cerrada_at ?? e.iniciada_at);
    if (primera)
      out.push({
        id: `dif-${e.id}-${mas.length}`,
        titulo: 'Discrepancia sin revisar',
        texto: `${e.proveedor}: ${signo(primera.contado! - primera.esperado)} de ${primera.nombre}${mas.length ? ` y ${mas.length} más` : ''}`,
        hora: cuando,
        tono: 'alerta',
        ir: mas.length ? { s: 'recepcion', id: e.id } : { s: 'diferencia', id: e.id, linea: primera.id },
      });
    if (u.oficina && e.marcada && e.creada_por !== u.id)
      out.push({ id: `marcada-${e.id}`, titulo: 'Recepción marcada para ti', texto: `${e.proveedor} · ${d.tiendas[e.tienda_id] ?? ''}`, hora: cuando, tono: 'neutro', ir: { s: 'recepcion', id: e.id } });
  }
  for (const t of caducidades(d))
    if (t.tarea_id) out.push({ id: `tarea-${t.tarea_id}`, titulo: '¿Cuántas quedan?', texto: `${t.nombre} · ${t.detalle}`, hora: 'hoy', tono: 'neutro', ir: { s: 'tarea', id: t.tarea_id } });
  if (u.oficina) {
    for (const r of d.roturas)
      if (r.estado === 'pendiente') out.push({ id: `rotura-${r.id}`, titulo: 'Rotura pendiente de aprobación', texto: `${r.nombre} · ${cajasN(r.cajas)}`, hora: hora(r.ocurrida_at), tono: 'neutro', ir: { s: 'rotura', id: r.id } });
    for (const c of d.casos)
      if (c.estado === 'por_aprobar') out.push({ id: `caso-${c.id}`, titulo: 'Reclamación por enviar', texto: `${c.proveedor} · antes del ${diaTexto(c.plazo)}`, hora: 'hoy', tono: 'alerta', ir: { s: 'caso', id: c.id } });
  }
  return out;
}
