// Local copy of what the server knows. Deliveries, products, breakages and counts are brought
// by their last change, so a refresh costs little; the rest is short and comes whole.
import { AJUSTES } from '../../supabase/functions/_shared/reglas';
import type { Ajustes, Base, Caso, Cierre, ControlTienda, Entrega, Esperada, FilaPanel, FotoRef, Linea, Lote, ProductoBase, Recuento, Registro, Relevo, RespuestaCaso, Rotura, Subida, Tarea, Usuario } from '../datos/tipos';
import { guardar, una } from './almacen';
import { db } from './supabase';

const GUARDA_DIAS = 35;
/** A date read on a shelf can be months away, and so can what was said about it. */
const FECHAS_DIAS = 180;
const PAGINA = 500;
/** `now()` is when a transaction starts, so one that ends late can carry an older date. */
const SOLAPE_MS = 120_000;

const hace = (dias: number) => new Date(Date.now() - dias * 86_400_000).toISOString();

export const VACIA: Base = {
  entregas: [], productos: [], roturas: [], recuentos: [], lotes: [], tareas: [], relevos: [], controles: [], registros: [], cierres: [], esperadas: [], casos: [], subidas: [], panel: [], ajustes: AJUSTES, tiendas: {}, personas: {},
};

const FOTOS = 'fotos(id, tipo, ruta, linea_id)';

type Delta = 'entregas' | 'productos' | 'roturas' | 'recuentos' | 'lotes' | 'tareas' | 'relevos' | 'controles' | 'registros' | 'cierres';
const SELECT: Record<Delta, string> = {
  entregas: `id, tienda_id, proveedor, numero, fecha, palets, marcada, impuestos, total, estado, rev, iniciada_at, cerrada_at, creada_por, cambiada_at,
    lineas(id, orden, producto_id, nombre, ean, lote, caducidad, unidad, uds_caja, fresco, esperado, kilos, precio, importe, confianza,
      contado, danado, modo, corregida, peticion, revision, revisado, danado_revisado, lotes(id, lote, caducidad, cajas:cuantas)), ${FOTOS}`,
  productos: `id, nombre, formato, cambiada_at, producto_eans(ean), ${FOTOS}`,
  roturas: `id, tienda_id, origen, producto_id, entrega_id, linea_id, nombre, motivo, cajas, observaciones, estado, creada_por, ocurrida_at, cambiada_at, ${FOTOS}`,
  recuentos: 'id, tienda_id, producto_id, cajas, en, ocurrido_at, cambiada_at',
  lotes: 'id, tienda_id, producto_id, nombre, lote, caducidad, uds_caja, cuantas, en, ocurrido_at, cambiada_at',
  tareas: 'id, tienda_id, linea_id, lote_id, producto_id, producto, motivo, caducidad, dia, estado, quedan, en, uds_caja, accion, descuento, entidad, hecha_at, cambiada_at',
  relevos: 'id, tienda_id, texto, creado_por, ocurrido_at, visto_por, cambiada_at',
  controles: 'id, tienda_id, serie, tipo, nombre, instrucciones, minimo, maximo, cada, veces, dias, desde, hasta, cambiada_at',
  registros: `id, tienda_id, control_id, entrega_id, valor, bien, accion, nota, corrige, creado_por, ocurrido_at, recibido_at, revisado_por, revisado_at, revision, cambiada_at, ${FOTOS}`,
  cierres: 'id, tienda_id, dia, cerrada, creado_por, cambiada_at',
};
/** What a day was judged by can be as old as the chain, and there is little of it. */
const ENTERAS: Delta[] = ['productos', 'controles'];

type Fila = { id: string; cambiada_at: string };

async function cambios(tabla: Delta, desde: string | undefined): Promise<Fila[]> {
  const filas: Fila[] = [];
  const inicio = desde ? new Date(Date.parse(desde) - SOLAPE_MS).toISOString() : ENTERAS.includes(tabla) ? '1970-01-01' : hace(tabla === 'lotes' || tabla === 'tareas' ? FECHAS_DIAS : GUARDA_DIAS);
  for (;;) {
    const q = db.from(tabla).select(SELECT[tabla]);
    // The ones of a delivery come inside it.
    const { data, error } = await (tabla === 'lotes' ? q.is('linea_id', null) : q)
      .gte('cambiada_at', inicio)
      .order('cambiada_at')
      .order('id')
      .range(filas.length, filas.length + PAGINA - 1);
    if (error) throw error;
    filas.push(...(data as unknown as Fila[]));
    if (data.length < PAGINA) return filas;
  }
}

const mezclar = <T extends { id: string }>(antes: T[], nuevas: T[]) => {
  const m = new Map(antes.map((x) => [x.id, x]));
  for (const x of nuevas) m.set(x.id, x);
  return [...m.values()];
};

const aEntrega = (f: unknown): Entrega => {
  const { lineas, cambiada_at: _c, ...e } = f as Omit<Entrega, 'lineas'> & { lineas: (Linea & { orden: number })[]; cambiada_at: string };
  return { ...e, lineas: lineas.sort((a, b) => a.orden - b.orden), aqui: false, ilegible: false, error: null };
};
const aProducto = (f: unknown): ProductoBase => {
  const p = f as { id: string; nombre: string; formato: string; producto_eans: { ean: string }[]; fotos: FotoRef[] };
  return { id: p.id, nombre: p.nombre, formato: p.formato, eans: p.producto_eans.map((x) => x.ean), foto: p.fotos[0] ?? null };
};

type FilaCaso = Omit<Caso, 'proveedor' | 'numero' | 'tienda' | 'proveedor_id' | 'correo' | 'lineas' | 'fotos' | 'respuesta'> & {
  respuesta_at: string | null;
  respuesta_de: string;
  respuesta_como: RespuestaCaso['como'];
  respuesta_ref: string;
  respuesta_importe: number | null;
  fotos: FotoRef[];
  caso_lineas: Caso['lineas'];
  entregas: { proveedor: string; numero: string; fotos: FotoRef[] };
  tiendas: { nombre: string };
  proveedores: { id: string; email: string | null } | null;
};
const aCaso = ({ caso_lineas, entregas, tiendas, proveedores, fotos, respuesta_at, respuesta_de, respuesta_como, respuesta_ref, respuesta_importe, ...c }: FilaCaso): Caso => ({
  ...c,
  proveedor: entregas.proveedor,
  numero: entregas.numero,
  tienda: tiendas.nombre,
  proveedor_id: proveedores?.id ?? null,
  correo: proveedores?.email ?? '',
  lineas: caso_lineas,
  // Only the evidence of what is claimed, plus the note itself.
  fotos: entregas.fotos.filter((f) => f.tipo === 'albaran' || (f.tipo === 'incidencia' && caso_lineas.some((l) => l.linea_id === f.linea_id))),
  respuesta: respuesta_importe === null ? null : { at: respuesta_at, de: respuesta_de, como: respuesta_como, ref: respuesta_ref, importe: respuesta_importe, fotos },
});

/** One that is no longer on this phone. The database decides who can see it. */
export async function traerEntrega(id: string): Promise<Entrega | null> {
  const { data, error } = await db.from('entregas').select(SELECT.entregas).eq('id', id).neq('estado', 'descartada').maybeSingle();
  if (error) throw error;
  return data && aEntrega(data);
}

export async function refrescar(u: Usuario): Promise<void> {
  const previa = await una('copia', u.id);
  const base = previa?.base ?? VACIA;
  const cursores = { ...previa?.cursores };
  const todo = async <T,>(q: PromiseLike<{ data: unknown; error: unknown }>): Promise<T> => {
    const { data, error } = await q;
    if (error) throw error;
    return data as T;
  };
  const nada = Promise.resolve([]);

  const [entregas, productos, roturas, recuentos, lotes, tareas, relevos, controles, registros, cierres, esperadas, casos, subidas, panel, ajustes, tiendas, personas] = await Promise.all([
    cambios('entregas', cursores.entregas),
    cambios('productos', cursores.productos),
    cambios('roturas', cursores.roturas),
    cambios('recuentos', cursores.recuentos),
    cambios('lotes', cursores.lotes),
    cambios('tareas', cursores.tareas),
    cambios('relevos', cursores.relevos),
    cambios('controles', cursores.controles),
    cambios('registros', cursores.registros),
    cambios('cierres', cursores.cierres),
    u.tienda_id ? todo<Esperada[]>(db.rpc('entregas_esperadas')) : (nada as Promise<Esperada[]>),
    u.oficina
      ? todo<FilaCaso[]>(db.from('casos').select(`id, entrega_id, estado, importe, sin_precio, plazo, asunto, cuerpo, abono, enviada_at, insistida_at, reclamado,
          respuesta_at, respuesta_de, respuesta_como, respuesta_ref, respuesta_importe, ${FOTOS}, caso_lineas(linea_id, nombre, unidad, esperado, contado, danado, importe, aceptada, motivo),
          entregas(proveedor, numero, ${FOTOS}), tiendas(nombre), proveedores(id, email)`).order('plazo', { ascending: false }).limit(200))
      : (nada as Promise<FilaCaso[]>),
    u.oficina
      ? todo<(Omit<Subida, 'proveedor'> & { entregas: { proveedor: string } })[]>(db.from('subidas_precio')
          .select('id, nombre, antes, ahora, entregas!inner(proveedor, cerrada_at)').order('entregas(cerrada_at)', { ascending: false }).limit(20))
      : (nada as Promise<never[]>),
    u.oficina ? todo<FilaPanel[]>(db.rpc('panel')) : (nada as Promise<FilaPanel[]>),
    todo<Ajustes>(db.from('cadenas').select('control, revisa, rotura_sola, caducidad_dias, caducidad_tareas, descuento, reclamar_dias, subida_pct').eq('id', u.cadena_id).single()),
    todo<{ id: string; nombre: string }[]>(db.from('tiendas').select('id, nombre')),
    todo<{ id: string; nombre: string }[]>(db.from('perfiles').select('id, nombre')),
  ]);

  for (const [t, filas] of Object.entries({ entregas, productos, roturas, recuentos, lotes, tareas, relevos, controles, registros, cierres })) {
    const ultima = filas.at(-1)?.cambiada_at;
    if (ultima) cursores[t] = ultima;
  }
  const limite = hace(GUARDA_DIAS);
  const reciente = (x: { caducidad: string }, at: string) => x.caducidad > limite || at > limite;
  const nombres = (xs: { id: string; nombre: string }[]) => Object.fromEntries(xs.map((x) => [x.id, x.nombre]));
  await guardar('copia', {
    id: u.id,
    usuario: u.id,
    at: Date.now(),
    cursores,
    base: {
      entregas: mezclar(base.entregas, entregas.map(aEntrega)).filter((e) => e.estado !== 'descartada' && (e.cerrada_at ?? e.iniciada_at) > limite),
      productos: mezclar(base.productos, productos.map(aProducto)),
      roturas: mezclar(base.roturas, roturas as unknown as Rotura[]).filter((r) => r.ocurrida_at > limite).sort((a, b) => b.ocurrida_at.localeCompare(a.ocurrida_at)),
      recuentos: mezclar(base.recuentos, recuentos as unknown as Recuento[]).filter((r) => r.ocurrido_at > limite),
      lotes: mezclar(base.lotes ?? [], lotes as unknown as Lote[]).filter((x) => reciente(x, x.ocurrido_at)),
      // A copy from before did not bring them by their last change, so it starts over.
      tareas: mezclar(previa?.cursores.tareas ? base.tareas : [], tareas as unknown as Tarea[]).filter((t) => reciente(t, t.dia)),
      relevos: mezclar(base.relevos ?? [], relevos as unknown as Relevo[]).filter((r) => r.ocurrido_at > limite),
      controles: mezclar(base.controles ?? [], controles as unknown as ControlTienda[]),
      registros: mezclar(base.registros ?? [], registros as unknown as Registro[]).filter((r) => r.ocurrido_at > limite),
      cierres: mezclar((base.cierres ?? []) as (Cierre & { id: string })[], cierres as unknown as (Cierre & { id: string })[]),
      esperadas,
      casos: casos.map(aCaso).reverse(),
      subidas: subidas.map(({ entregas: e, ...s }) => ({ ...s, proveedor: e.proveedor })),
      panel,
      ajustes,
      tiendas: nombres(tiendas),
      personas: nombres(personas),
    },
  });
}
