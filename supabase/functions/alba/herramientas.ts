// What Alba can look up. Every query runs as the person who asks, so nobody hears about something
// they could not open themselves. Each tool answers in plain lines, one fact per line, with the
// totals already worked out: the model never has to add anything up.
import { controlDe, controlesDe, faltan, huecosDe, porMirar, reglaTexto, rondaDe, valen, valorTexto, type Anotado, type Visto } from '../_shared/controles.ts';
import { ACCIONES_CONTROL, accionesPara, cantidad, euros, fechaIso, limiteTexto, medida, MOTIVOS, QUE, type AccionControl, type ControlVisto, type LoteVisto, type Medida, type ProductoVisto } from '../_shared/reglas.ts';
import type { clienteDe } from '../_shared/servidor.ts';

export type Perfil = { nombre: string; oficina: boolean; tienda_id: string | null; /** Their app has the screens for the checks. */ controles: boolean };
export type Ficha = { tipo: 'entrega' | 'rotura' | 'producto' | 'caso' | 'diferencia' | 'tarea' | 'control' | 'registro'; id: string; titulo: string };
type Args = Record<string, unknown>;
type Db = ReturnType<typeof clienteDe>;

const MAX_FILAS = 200;
const EN_TEXTO = 15;
const DIA = 86_400_000;
const ZONA = { timeZone: 'Europe/Madrid' };

export const hoy = () => new Date().toLocaleDateString('sv-SE', ZONA);
const mas = (dia: string, n: number) => new Date(Date.parse(dia) + n * DIA).toISOString().slice(0, 10);
export const fecha = (iso: string) => new Date(iso).toLocaleDateString('es-ES', { ...ZONA, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
/** Midnight in Madrid of that day, whatever the season. */
const medianoche = (dia: string) => {
  const utc = Date.parse(`${dia}T00:00:00Z`);
  const alli = Date.parse(`${new Date(utc).toLocaleString('sv-SE', ZONA).replace(' ', 'T')}Z`);
  return new Date(utc - (alli - utc)).toISOString();
};

const texto = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 100) : '');
const plano = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const contiene = (donde: string, que: string) => !que || plano(donde).includes(plano(que));
const soloLetras = (t: string) => plano(t).replace(/[^a-z0-9]/g, '');

const T = (description: string) => ({ type: 'STRING', description });
const FECHAS = { desde: T('Primer día, AAAA-MM-DD'), hasta: T('Último día incluido, AAAA-MM-DD') };

type Linea = { id: string; nombre: string; esperado: number; contado: number | null; danado: number; revisado: number | null; danado_revisado: number | null; revision: string | null; producto_id: string | null };
type Entrega = { id: string; tienda_id: string; proveedor: string; numero: string; estado: string; iniciada_at: string; lineas: Linea[] };
type Rotura = { id: string; tienda_id: string; producto_id: string | null; nombre: string; motivo: string; cajas: number; origen: string; estado: string; ocurrida_at: string };
type Caso = { id: string; tienda_id: string; estado: string; importe: number; plazo: string; abono: string; respuesta_at: string | null; respuesta_importe: number | null; entregas: { proveedor: string; numero: string } };
type Abierta = { linea_id: string; entrega_id: string; tienda_id: string; proveedor: string; numero: string; iniciada_at: string; nombre: string; esperado: number; contado: number; danado: number; total: number };
type Lote = {
  tienda_id: string; linea_id: string | null; lote_id: string | null; producto_id: string | null; nombre: string; lote: string; caducidad: string;
  cuantas: number; en: Medida; quedan: number | null; quedan_en: Medida | null; accion: string | null; descuento: number | null; hecha_at: string | null;
};
type Panel = Record<'por_cobrar' | 'cobrado' | 'tirado' | 'donado' | 'salvado' | 'roto' | 'entregas' | 'incidencias' | 'sin_precio', number> & { periodo: string; tienda_id: string };
type Hallado = { id: string; nombre: string; formato: string; ean: string | null; visto: number | null; visto_en: Medida | null; visto_at: string | null; recontado: boolean | null; tienda_id: string | null; caducidad: string | null; lote: string | null; total: number };

const LINEAS = 'lineas(id, nombre, esperado, contado, danado, revisado, danado_revisado, revision, producto_id)';
type Anotada = Visto & { accion: AccionControl | null; nota: string };

const IMPUTA: Record<string, string> = { conductor: 'transportista', balda: 'almacén', descarga: 'proveedor' };
const ABIERTOS = ['por_redactar', 'por_aprobar', 'enviada', 'prometida', 'rechazada'];
const SIN_CERRAR = 'en curso, todavía sin cerrar';

const difiere = (l: Linea) => l.contado !== null && l.contado !== l.esperado;
const conIncidencia = (l: Linea) => l.contado !== null && ((l.revisado ?? l.contado) !== l.esperado || (l.danado_revisado ?? l.danado) > 0);
const llegaron = (l: Linea) => {
  if (l.contado === null) return `sin comprobar, el albarán dice ${cantidad(l.esperado)}`;
  const mal = l.danado_revisado ?? l.danado;
  return `llegaron ${cantidad(l.revisado ?? l.contado)} de ${cantidad(l.esperado)}${mal ? `, ${cantidad(mal)} dañadas` : ''}${difiere(l) && !l.revision ? ', diferencia sin revisar' : ''}`;
};
const porGrupo = (rs: Rotura[], de: (r: Rotura) => string) => {
  const m = new Map<string, number>();
  for (const r of rs) m.set(de(r), (m.get(de(r)) ?? 0) + 1);
  return [...m].map(([k, n]) => `${n} ${k}`).join(', ');
};

export async function herramientas(db: Db, u: Perfil) {
  const leer = async <F>(q: PromiseLike<{ data: unknown; error: unknown }>): Promise<F> => {
    const { data, error } = await q;
    if (error) throw error;
    return (data ?? []) as F;
  };
  const enTienda = !!u.tienda_id;
  const tiendas = await leer<{ id: string; nombre: string }[]>(db.from('tiendas').select('id, nombre').order('nombre'));
  const varias = u.oficina && tiendas.length > 1;
  const nombreTienda = (id: string | null) => (varias && id ? `, tienda ${tiendas.find((t) => t.id === id)?.nombre ?? '?'}` : '');
  const tiendaDe = (a: Args) => (varias ? tiendas.find((t) => t.nombre === texto(a.tienda))?.id : undefined);

  // Facts carry a short key: the model quotes it and the app gets something it can open.
  const fichas = new Map<string, Ficha>();
  const productos = new Map<string, ProductoVisto>();
  const lotes = new Map<string, LoteVisto>();
  const controles = new Map<string, ControlVisto>();
  const ficha = (tipo: Ficha['tipo'], id: string, titulo: string) => {
    for (const [k, f] of fichas) if (f.tipo === tipo && f.id === id) return k;
    const k = `${tipo[0]}${fichas.size + 1}`;
    fichas.set(k, { tipo, id, titulo });
    return k;
  };
  const fichaProducto = (id: string | null, nombre: string, ean = '') => {
    if (!id) return '';
    const k = ficha('producto', id, nombre);
    productos.set(k, { id, nombre, ean: ean || productos.get(k)?.ean || '' });
    return `[${k}] `;
  };
  /** Goes by the line or the lot it is about, which is what the app opens, asked today or not. */
  const fichaLote = (id: string, nombre: string) => {
    const k = ficha('tarea', id, `¿Cuántas quedan de ${nombre}?`);
    lotes.set(k, { id, nombre });
    return k;
  };
  const fichaControl = (c: { id: string; nombre: string; tipo: string }) => {
    const k = ficha('control', c.id, c.nombre);
    controles.set(k, { id: c.id, nombre: c.nombre, mide: c.tipo === 'temperatura' });
    return `[${k}] `;
  };
  const fichaEntrega = (e: { id: string; proveedor: string; numero: string }) =>
    ficha('entrega', e.id, [e.proveedor || 'Proveedor sin nombre', e.numero].filter(Boolean).join(' · '));

  const lista = <X>(xs: X[], linea: (x: X) => string, tope = EN_TEXTO) => [
    ...xs.slice(0, tope).map(linea),
    ...(xs.length > tope ? [`(hay más: solo se enseñan ${tope})`] : []),
  ];
  const total = (xs: unknown[]) => (xs.length >= MAX_FILAS ? `al menos ${xs.length}` : `${xs.length}`);
  const periodo = (a: Args, dias: number) => {
    const hasta = fechaIso(texto(a.hasta)) ?? hoy();
    const pedida = fechaIso(texto(a.desde)) ?? mas(hasta, -dias);
    const desde = pedida > hasta ? hasta : pedida;
    return { desde: medianoche(desde), hasta: medianoche(mas(hasta, 1)), dice: `del ${fecha(desde)} al ${fecha(hasta)}` };
  };

  const entregasDe = (p: { desde: string; hasta: string }, tienda?: string) => {
    let q = db.from('entregas').select(`id, tienda_id, proveedor, numero, estado, iniciada_at, ${LINEAS}`)
      .neq('estado', 'descartada').gte('iniciada_at', p.desde).lt('iniciada_at', p.hasta);
    if (tienda) q = q.eq('tienda_id', tienda);
    return leer<Entrega[]>(q.order('iniciada_at', { ascending: false }).limit(MAX_FILAS));
  };
  const roturasDe = (tienda?: string) => {
    const q = db.from('roturas').select('id, tienda_id, producto_id, nombre, motivo, cajas, origen, estado, ocurrida_at');
    return tienda ? q.eq('tienda_id', tienda) : q;
  };
  const casosDe = (estados: string[], tienda?: string) => {
    let q = db.from('casos').select('id, tienda_id, estado, importe, plazo, abono, respuesta_at, respuesta_importe, entregas(proveedor, numero)').in('estado', estados);
    if (tienda) q = q.eq('tienda_id', tienda);
    return leer<Caso[]>(q.order('plazo').limit(MAX_FILAS));
  };
  const diferenciasDe = (tienda?: string) => leer<Abierta[]>(db.rpc('diferencias_abiertas', { en_tienda: tienda ?? null }));

  const diceDiferencias = (ds: Abierta[], tope?: number) => [
    `DIFERENCIAS SIN REVISAR: ${ds[0]?.total ?? 0}`,
    ...lista(ds, (d) => `[${ficha('diferencia', d.linea_id, `Revisar ${d.nombre}`)}] ${d.nombre}: llegaron ${cantidad(d.contado)} de ${cantidad(d.esperado)}${d.danado ? `, ${cantidad(d.danado)} dañadas` : ''}, ${d.proveedor} ${d.numero}, ${fecha(d.iniciada_at)}${nombreTienda(d.tienda_id)}`, tope),
  ];
  const diceEntrega = (e: Entrega) =>
    `[${fichaEntrega(e)}] ${fecha(e.iniciada_at)}, ${e.proveedor || 'proveedor sin nombre'} ${e.numero}: ` +
    `${e.estado === 'cerrada' ? `${e.lineas.length} productos, ${e.lineas.filter(conIncidencia).length} con incidencia` : SIN_CERRAR}${nombreTienda(e.tienda_id)}`;
  const diceRotura = (r: Rotura) =>
    `[${ficha('rotura', r.id, `Rotura de ${r.nombre}`)}] ${r.nombre}: ${cantidad(r.cajas)} cajas, ${r.motivo}, imputada a ${IMPUTA[r.origen]}, ${r.estado}, ${fecha(r.ocurrida_at)}${nombreTienda(r.tienda_id)}`;
  const respondida = (c: Caso) => c.estado === 'enviada' && !!c.respuesta_at;
  const diceCaso = (c: Caso) =>
    `[${ficha('caso', c.id, `Reclamación a ${c.entregas.proveedor}`)}] ${c.entregas.proveedor} ${c.entregas.numero}: ${euros(c.importe)}, ${c.estado.replace('_', ' ')}` +
    `${['por_redactar', 'por_aprobar'].includes(c.estado) ? `, enviar antes del ${fecha(c.plazo)}` : ''}${c.abono ? `, abono ${c.abono}` : ''}${respondida(c) ? `, el proveedor ha respondido y acepta ${euros(c.respuesta_importe ?? 0)}: falta decidir si se da por bueno` : ''}${nombreTienda(c.tienda_id)}`;
  const diceRegistro = (d: Anotado<Anotada>, r: Anotada) => {
    const c = controlDe(d, r);
    if (!c) return '';
    return `[${ficha('registro', r.id, c.nombre)}] ${c.nombre}: ${valorTexto(c, r)}${limiteTexto(c) && `, límite ${limiteTexto(c)}`}, ${conHora(r.ocurrido_at)}${r.accion ? `, se hizo: ${ACCIONES_CONTROL[r.accion].toLowerCase()}` : ''}${r.nota ? `, nota «${r.nota.slice(0, 120)}»` : ''}, ${r.revisado_at ? 'revisado' : 'sin revisar'}${nombreTienda(r.tienda_id)}`;
  };
  const diceProducto = (p: Hallado) =>
    `${fichaProducto(p.id, p.nombre, p.ean ?? '')}${p.nombre}${p.formato ? ` (${p.formato})` : ''}: ` +
    `${p.visto_at ? `${medida(p.visto!, p.visto_en ?? 'cajas')} ${p.recontado ? 'según el último recuento' : 'en su última entrega'}, ${fecha(p.visto_at)}${nombreTienda(p.tienda_id)}` : 'nadie ha anotado cuántas hay'}` +
    `${p.caducidad ? `; lo que antes caduca, ${fecha(p.caducidad)}${p.lote ? `, lote ${p.lote}` : ''}` : ''}${p.ean ? `; EAN ${p.ean}` : '; sin EAN'}`;

  const REGISTRO = 'id, tienda_id, control_id, valor, bien, accion, nota, corrige, creado_por, ocurrido_at, revisado_at';
  const controlesEn = (tienda?: string) => {
    const q = db.from('controles').select('id, tienda_id, serie, tipo, nombre, instrucciones, minimo, maximo, cada, veces, dias, desde, hasta');
    return leer<Anotado['controles']>(tienda ? q.eq('tienda_id', tienda) : q);
  };
  /** The checks of a store and all that was written down about them. The gaps of a month need the days before it. */
  const anotadoDe = async (dias: number, tienda: string): Promise<Anotado<Anotada>> => {
    const desde = mas(hoy(), -dias - 35);
    const registrosDe = async () => {
      const out: Anotada[] = [];
      for (;;) {
        // The server hands over a thousand rows at a time.
        const rs = await leer<Anotada[]>(db.from('registros').select(REGISTRO).eq('tienda_id', tienda).gte('ocurrido_at', medianoche(desde)).order('ocurrido_at').order('id').range(out.length, out.length + 999));
        out.push(...rs);
        if (rs.length < 1000) return out;
        // With part of them, what is missing would look like gaps.
        if (out.length >= 20_000) throw new Error('too many records');
      }
    };
    const [cs, registros, cierres] = await Promise.all([
      controlesEn(tienda), registrosDe(),
      leer<Anotado['cierres']>(db.from('cierres').select('tienda_id, dia, cerrada').eq('tienda_id', tienda).gte('dia', desde)),
    ]);
    return { controles: cs, registros, cierres };
  };
  /** What went wrong and nobody in charge has looked at, in every store this person sees. */
  const malosDe = async (tienda?: string) => {
    const q = db.from('registros').select(REGISTRO).or('bien.is.false,corrige.not.is.null').gte('ocurrido_at', medianoche(mas(hoy(), -35)));
    const [cs, registros] = await Promise.all([controlesEn(tienda), leer<Anotada[]>((tienda ? q.eq('tienda_id', tienda) : q).limit(1000))]);
    return { d: { controles: cs, registros, cierres: [] }, malos: porMirar({ registros }) };
  };
  const sinAnotarHoy = (d: Anotado, tienda: string) => rondaDe(d, tienda, hoy()).filter((t) => faltan(t) && (t.control.cada === 'dia' || t.hasta === hoy()));
  const conHora = (iso: string) => `${fecha(iso)} a las ${new Date(iso).toLocaleTimeString('es-ES', { ...ZONA, hour: '2-digit', minute: '2-digit' })}`;

  type Herramienta = { description: string; parameters?: { properties: Record<string, unknown>; required?: string[] }; hacer: (a: Args) => Promise<string[]> };
  const todas: Record<string, Herramienta | false> = {
    ver_pendientes: {
      description: 'Lo que hay por hacer hoy: entregas a medias, diferencias sin revisar, caducidades por mirar, roturas por aprobar, reclamaciones por enviar y proveedores que se esperan. Para "qué toca hoy", "qué me falta" o "cómo vamos".',
      hacer: async (a) => {
        const tienda = tiendaDe(a);
        const abiertasDe = () => {
          const q = db.from('entregas').select('id, tienda_id, proveedor, numero, estado, iniciada_at').in('estado', ['por_leer', 'en_curso']);
          return leer<Entrega[]>((tienda ? q.eq('tienda_id', tienda) : q).order('iniciada_at', { ascending: false }).limit(MAX_FILAS));
        };
        const tareasDe = () => {
          const q = db.from('tareas').select('id, linea_id, lote_id, tienda_id, producto, motivo').eq('dia', hoy()).eq('estado', 'pendiente');
          return leer<{ id: string; linea_id: string | null; lote_id: string | null; tienda_id: string; producto: string; motivo: string }[]>(tienda ? q.eq('tienda_id', tienda) : q);
        };
        const [abiertas, difs, tareas, roturas, casos, enviadas, esperadas, relevos, alguna, anotado, { d, malos }] = await Promise.all([
          abiertasDe(),
          diferenciasDe(tienda),
          tareasDe(),
          leer<Rotura[]>(roturasDe(tienda).eq('estado', 'pendiente').order('ocurrida_at', { ascending: false }).limit(MAX_FILAS)),
          u.oficina ? casosDe(['por_aprobar'], tienda) : [],
          u.oficina ? casosDe(['enviada'], tienda) : [],
          enTienda ? leer<{ proveedor: string; hora: string }[]>(db.rpc('entregas_esperadas')) : [],
          enTienda ? leer<{ texto: string; ocurrido_at: string }[]>(db.from('relevos').select('texto, ocurrido_at').is('visto_por', null).order('ocurrido_at', { ascending: false }).limit(5)) : [],
          leer<unknown[]>(db.from('entregas').select('id').limit(1)),
          u.controles && u.tienda_id ? anotadoDe(0, u.tienda_id) : null,
          u.controles ? malosDe(tienda) : { d: { controles: [], registros: [], cierres: [] }, malos: [] },
        ]);
        const porAnotar = anotado && u.tienda_id ? sinAnotarHoy(anotado, u.tienda_id) : [];
        return [
          ...(relevos.length ? [`NOTAS DEL TURNO ANTERIOR SIN LEER: ${relevos.length}`, ...relevos.map((r) => `${fecha(r.ocurrido_at)}: «${r.texto}»`)] : []),
          `ENTREGAS SIN CERRAR: ${total(abiertas)}`,
          ...lista(abiertas, (e) => `[${fichaEntrega(e)}] ${e.proveedor || 'proveedor sin nombre'} ${e.numero}, empezada ${fecha(e.iniciada_at)}${nombreTienda(e.tienda_id)}`, 5),
          ...diceDiferencias(difs, 8),
          `CADUCIDADES QUE HAY QUE MIRAR HOY: ${tareas.length}`,
          ...lista(tareas, (t) => `[${fichaLote(t.lote_id ?? t.linea_id!, t.producto)}] ${t.producto}: ${t.motivo}${nombreTienda(t.tienda_id)}`, 8),
          ...(porAnotar.length ? [`CONTROLES DE HOY SIN ANOTAR: ${porAnotar.length}`, ...lista(porAnotar, (t) => `${fichaControl(t.control)}${t.control.nombre}`, 8)] : []),
          ...(malos.length ? [`CONTROLES FUERA DE LÍMITE QUE NADIE HA REVISADO: ${malos.length}`, ...lista(malos, (r) => diceRegistro(d, r), 5)] : []),
          `ROTURAS ESPERANDO APROBACIÓN: ${total(roturas)}`,
          ...(u.oficina ? lista(roturas, diceRotura, 5) : []),
          ...(u.oficina ? [`RECLAMACIONES LISTAS PARA ENVIAR: ${total(casos)}`, ...lista(casos, diceCaso, 5)] : []),
          ...(enviadas.some(respondida) ? ['RECLAMACIONES CON RESPUESTA DEL PROVEEDOR POR DECIDIR:', ...lista(enviadas.filter(respondida), diceCaso, 5)] : []),
          ...(enTienda ? [`PROVEEDORES QUE SUELEN VENIR HOY Y NO HAN LLEGADO: ${esperadas.length}`, ...lista(esperadas, (e) => `${e.proveedor}, sobre las ${e.hora}`)] : []),
          ...(alguna.length ? [] : ['TODAVÍA NO SE HA REGISTRADO NINGUNA ENTREGA: se empieza recepcionando la primera.']),
        ];
      },
    },
    buscar_productos: {
      description: 'Productos con ficha: cuántos hay, lo último que se vio de cada uno, su caducidad más próxima y su EAN. Para "qué productos tengo", "qué hay en stock" o para identificar el producto del que habla la persona antes de ofrecer una acción. Sin texto, los últimos vistos.',
      parameters: { properties: { texto: T('Nombre, parte del nombre o EAN. Solo el producto: "leche", no "dos leches rotas"') } },
      hacer: async (a) => {
        const q = texto(a.texto);
        const ps = await leer<Hallado[]>(db.rpc('buscar_productos', { texto: q, en_tienda: tiendaDe(a) ?? null, tope: EN_TEXTO }));
        return [
          `${q ? `PRODUCTOS QUE COINCIDEN CON «${q}»` : 'PRODUCTOS CON FICHA'}: ${ps[0]?.total ?? 0}`,
          ...ps.map(diceProducto),
          ...(ps.length && ps[0].total > ps.length ? [`(hay más: solo se enseñan ${ps.length})`] : []),
          'Es lo último que alguien vio, no un stock: la app no sabe lo que se vende.',
        ];
      },
    },
    historial_producto: {
      description: 'Las últimas entregas y roturas de un producto concreto: cuándo vino, de quién, cuántas y si faltó algo.',
      parameters: { properties: { producto: T('Clave del producto que dio buscar_productos, como "p3"') }, required: ['producto'] },
      hacer: async (a) => {
        const p = productos.get(texto(a.producto).replace(/[[\]]/g, ''));
        if (!p) return ['Esa clave no existe. Usa antes buscar_productos.'];
        const tienda = tiendaDe(a);
        let q = db.from('entregas').select(`id, tienda_id, proveedor, numero, estado, iniciada_at, ${LINEAS.replace('(', '!inner(')}`).eq('estado', 'cerrada').eq('lineas.producto_id', p.id);
        if (tienda) q = q.eq('tienda_id', tienda);
        const [es, rs] = await Promise.all([
          leer<Entrega[]>(q.order('iniciada_at', { ascending: false }).limit(12)),
          leer<Rotura[]>(roturasDe(tienda).eq('producto_id', p.id).order('ocurrida_at', { ascending: false }).limit(8)),
        ]);
        return [
          `ÚLTIMAS ENTREGAS DE ${p.nombre}: ${es.length}`,
          ...es.flatMap((e) => e.lineas.map((l) => `[${fichaEntrega(e)}] ${fecha(e.iniciada_at)}, ${e.proveedor} ${e.numero}: ${llegaron(l)}${nombreTienda(e.tienda_id)}`)),
          `ÚLTIMAS ROTURAS DE ${p.nombre}: ${rs.length}`,
          ...rs.map(diceRotura),
        ];
      },
    },
    buscar_entregas: {
      description: 'Entregas recibidas, por fechas, proveedor o número de albarán. Si salen pocas, trae también sus productos. Sin fechas, los últimos 30 días.',
      parameters: { properties: { proveedor: T('Nombre o parte del nombre'), numero: T('Número de albarán'), ...FECHAS, solo_incidencias: { type: 'BOOLEAN', description: 'Solo las que trajeron faltas, sobras o daños' } } },
      hacer: async (a) => {
        const [proveedor, numero] = [texto(a.proveedor), soloLetras(texto(a.numero))];
        // A note number is looked for in the last year unless the person gives dates.
        const p = periodo(a, numero ? 365 : 30);
        const es = (await entregasDe(p, tiendaDe(a))).filter((e) =>
          contiene(e.proveedor, proveedor) && soloLetras(e.numero).includes(numero) && (a.solo_incidencias !== true || (e.estado === 'cerrada' && e.lineas.some(conIncidencia))));
        return [
          `ENTREGAS${proveedor ? ` DE «${proveedor}»` : ''}${a.solo_incidencias === true ? ' CON INCIDENCIA' : ''} ${p.dice}: ${total(es)}`,
          ...lista(es, diceEntrega),
          // What is still being counted is counted blind: its figures are not given away here.
          ...(es.length <= 3 ? es.filter((e) => e.estado === 'cerrada').flatMap((e) => [`PRODUCTOS DE ${e.proveedor} ${e.numero}:`, ...lista(e.lineas, (l) => `${fichaProducto(l.producto_id, l.nombre)}${l.nombre}: ${llegaron(l)}`, 25)]) : []),
        ];
      },
    },
    buscar_diferencias: {
      description: 'Todas las diferencias entre lo que decía el albarán y lo que llegó que nadie ha revisado todavía.',
      hacer: async (a) => diceDiferencias(await diferenciasDe(tiendaDe(a))),
    },
    buscar_roturas: {
      description: 'Roturas y mermas registradas, con totales por motivo y por a quién se imputan. Sin fechas, los últimos 7 días.',
      parameters: { properties: { producto: T('Nombre o parte del nombre'), estado: { type: 'STRING', enum: ['pendiente', 'aprobada', 'rechazada'] }, ...FECHAS } },
      hacer: async (a) => {
        const p = periodo(a, 7);
        const [producto, estado] = [texto(a.producto), texto(a.estado)];
        const rs = (await leer<Rotura[]>(roturasDe(tiendaDe(a)).gte('ocurrida_at', p.desde).lt('ocurrida_at', p.hasta).order('ocurrida_at', { ascending: false }).limit(MAX_FILAS)))
          .filter((r) => contiene(r.nombre, producto) && (!estado || r.estado === estado));
        return [
          `ROTURAS${producto ? ` DE «${producto}»` : ''} ${p.dice}: ${total(rs)}${rs.length < MAX_FILAS ? `, ${cantidad(rs.reduce((t, r) => t + r.cajas, 0))} cajas en total` : ''}`,
          ...(rs.length ? [`Por estado: ${porGrupo(rs, (r) => r.estado)}. Por motivo: ${porGrupo(rs, (r) => r.motivo)}. Imputadas a: ${porGrupo(rs, (r) => IMPUTA[r.origen])}`] : []),
          ...lista(rs, diceRotura),
        ];
      },
    },
    ver_caducidades: {
      description: 'Lotes ya caducados que nadie ha retirado y lotes que caducan pronto, por orden, con lo último que alguien dijo de cada uno. Hace falta para ofrecer la acción lote.',
      parameters: { properties: { dias: { type: 'INTEGER', description: 'Cuántos días hacia delante; 14 si no se dice' } } },
      hacer: async (a) => {
        const dias = Math.min(Math.max(Math.round(Number(a.dias)) || 14, 0), 90);
        const tienda = tiendaDe(a);
        let q = db.from('lotes_vivos').select().or(`caducidad.gte.${mas(hoy(), -7)},quedan.gt.0`).lte('caducidad', mas(hoy(), dias));
        if (tienda) q = q.eq('tienda_id', tienda);
        const ls = await leer<Lote[]>(q.order('caducidad').limit(MAX_FILAS));
        const pasados = ls.filter((l) => l.caducidad < hoy());
        const dice = (l: Lote) =>
          `[${fichaLote(l.lote_id ?? l.linea_id!, l.nombre)}] ${fichaProducto(l.producto_id, l.nombre)}${l.nombre}: ${l.caducidad < hoy() ? 'caducó' : 'caduca'} ${fecha(l.caducidad)}${l.lote ? `, lote ${l.lote}` : ''}, ` +
          `${l.quedan === null ? `${l.linea_id ? 'entraron' : 'había'} ${medida(l.cuantas, l.en)}` : `quedaban ${medida(l.quedan, l.quedan_en ?? 'cajas')} el ${fecha(l.hecha_at!)}${l.accion === 'rebajar' ? `, rebajadas${l.descuento ? ` un ${l.descuento} %` : ''}` : ''}`}` +
          nombreTienda(l.tienda_id);
        return [
          `LOTES YA CADUCADOS QUE NADIE HA DICHO QUE SE HAYAN RETIRADO: ${total(pasados)}`,
          ...lista(pasados.reverse(), dice, 8),
          `LOTES QUE CADUCAN EN LOS PRÓXIMOS ${dias} DÍAS: ${total(ls.filter((l) => l.caducidad >= hoy()))}`,
          ...lista(ls.filter((l) => l.caducidad >= hoy()), dice),
        ];
      },
    },
    ver_controles: u.controles && {
      description: 'Los controles del plan APPCC: temperaturas de cámaras y arcones, limpieza y demás. Qué falta por anotar hoy, lo último de cada uno, lo que salió fuera de límite y los días que se quedaron sin anotar. Hace falta para ofrecer la acción anotar.',
      parameters: { properties: { dias: { type: 'INTEGER', description: 'Cuántos días atrás se miran los fallos y lo que quedó sin anotar; 7 si no se dice, 31 como mucho' } } },
      hacer: async (a) => {
        const dias = Math.min(Math.max(Math.round(Number(a.dias)) || 7, 1), 31);
        const una = tiendaDe(a) ?? (varias ? null : u.tienda_id);
        const desde = mas(hoy(), -dias);
        const suyas = (await Promise.all(tiendas.filter((t) => !una || t.id === una).map(async (t) => ({ t, d: await anotadoDe(dias, t.id) })))).filter((x) => x.d.controles.length);
        if (!suyas.length) return ['TODAVÍA NO HAY CONTROLES PUESTOS. Los pone la oficina en Ajustes, copiados de su plan APPCC.'];
        return suyas.flatMap(({ t, d }) => {
          const vivos = controlesDe(d, t.id);
          const serieDe = new Map(d.controles.map((c) => [c.id, c.serie]));
          const suyos = valen(d.registros);
          const faltaHoy = sinAnotarHoy(d, t.id);
          const fuera = suyos.filter((r) => !r.bien && r.ocurrido_at >= medianoche(desde)).reverse();
          const huecos = huecosDe(d, t.id, desde, mas(hoy(), -1), hoy());
          const ultimo = (serie: string) => suyos.filter((r) => serieDe.get(r.control_id) === serie).at(-1);
          const de = varias ? ` EN ${t.nombre}` : '';
          return [
            `CONTROLES${de}: ${vivos.length}. SIN ANOTAR HOY: ${faltaHoy.length}`,
            // With many stores, only what is left in each.
            ...lista(suyas.length > 3 ? vivos.filter((c) => faltaHoy.some((x) => x.control.id === c.id)) : vivos, (c) => {
              const r = ultimo(c.serie);
              const falta = faltaHoy.find((x) => x.control.id === c.id);
              return `${fichaControl(c)}${c.nombre} (${reglaTexto(c)}): ${falta ? `hoy ${falta.hechas.length ? `faltan ${faltan(falta)} de ${falta.deben}` : 'sin anotar'}; ` : ''}${r ? `lo último, ${valorTexto(c, r)}${r.bien ? '' : ', fuera de límite'}, ${conHora(r.ocurrido_at)}` : 'nadie lo ha anotado en estas semanas'}`;
            }, 20),
            `FUERA DE LÍMITE O SIN HACER${de}, DESDE EL ${fecha(desde)}: ${fuera.length}`,
            ...lista(fuera, (r) => diceRegistro(d, r), 8),
            `SIN ANOTAR${de}, DESDE EL ${fecha(desde)} HASTA AYER: ${huecos.length}`,
            ...lista(huecos, (h) => `${h.control.nombre}, ${h.control.cada === 'dia' ? fecha(h.hasta) : `la ${h.control.cada === 'mes' ? 'del mes' : 'de la semana'} que acabó el ${fecha(h.hasta)}`}: ${h.hechas.length} de ${h.deben}`, 10),
          ];
        });
      },
    },
    ver_resumen: u.oficina && {
      description: 'Los números de cada tienda: por cobrar, cobrado, tirado por caducidad, donado, salvado al rebajar y roto, en euros a coste. Para "cómo va la semana", "cuánto tiramos" o comparar tiendas. No hay datos por empleado.',
      parameters: { properties: { periodo: { type: 'STRING', enum: ['semana', 'anterior', 'mes'], description: 'Esta semana, la semana pasada o este mes' } }, required: ['periodo'] },
      hacer: async (a) => {
        const periodo = ['semana', 'anterior', 'mes'].find((x) => x === a.periodo) ?? 'semana';
        const tienda = tiendaDe(a);
        const ps = (await leer<Panel[]>(db.rpc('panel'))).filter((x) => x.periodo === periodo && (!tienda || x.tienda_id === tienda));
        const suma = (k: keyof Panel) => ps.reduce((t, x) => t + Number(x[k]), 0);
        const dice = (de: (k: keyof Panel) => number) =>
          `${de('entregas')} entregas, ${de('incidencias')} con reclamación; por cobrar ahora ${euros(de('por_cobrar'))}, cobrado ${euros(de('cobrado'))}, tirado ${euros(de('tirado'))}, donado ${euros(de('donado'))}, salvado al rebajar ${euros(de('salvado'))}, roto en tienda ${euros(de('roto'))}`;
        return [
          `${{ semana: 'ESTA SEMANA', anterior: 'LA SEMANA PASADA', mes: 'ESTE MES' }[periodo]}, EN TOTAL: ${dice(suma)}`,
          ...(ps.length > 1 ? ps.map((x) => `${tiendas.find((t) => t.id === x.tienda_id)?.nombre}: ${dice((k) => Number(x[k]))}`) : []),
          ...(suma('sin_precio') ? [`${suma('sin_precio')} anotaciones no cuentan: su producto nunca vino con precio.`] : []),
        ];
      },
    },
    ver_reclamaciones: u.oficina && {
      description: 'Reclamaciones a proveedores: importes por estado y cada una con su plazo.',
      parameters: { properties: { proveedor: T('Nombre o parte del nombre'), cerradas: { type: 'BOOLEAN', description: 'true para ver también las cobradas y descartadas' } } },
      hacer: async (a) => {
        const proveedor = texto(a.proveedor);
        const tienda = tiendaDe(a);
        const [sumas, casos] = await Promise.all([
          leer<{ estado: string; casos: number; importe: number }[]>(db.rpc('importes_reclamados', { en_tienda: tienda ?? null, de_proveedor: proveedor })),
          casosDe(a.cerradas === true ? [...ABIERTOS, 'cobrada', 'descartada'] : ABIERTOS, tienda),
        ]);
        const de = (nombre: string, ...estados: string[]) => {
          const x = sumas.filter((s) => estados.includes(s.estado));
          return `${nombre}: ${x.reduce((t, s) => t + s.casos, 0)} por ${euros(x.reduce((t, s) => t + s.importe, 0))}`;
        };
        return [
          `RECLAMACIONES${proveedor ? ` A «${proveedor}»` : ''}. ${de('Por enviar', 'por_redactar', 'por_aprobar')}. ${de('Enviadas, sin cobrar', 'enviada', 'prometida')}. ${de('Rechazadas por el proveedor', 'rechazada')}. ${de('Cobradas', 'cobrada')}`,
          ...lista(casos.filter((c) => contiene(c.entregas.proveedor, proveedor)), diceCaso),
        ];
      },
    },
    ver_subidas_precio: u.oficina && {
      description: 'Productos que un proveedor ha cobrado más caros que la vez anterior.',
      hacer: async () => {
        const ss = await leer<{ nombre: string; antes: number; ahora: number; entregas: Entrega }[]>(
          db.from('subidas_precio').select('nombre, antes, ahora, entregas!inner(id, proveedor, numero, iniciada_at, cerrada_at)').order('entregas(cerrada_at)', { ascending: false }).limit(20));
        return [`ÚLTIMAS SUBIDAS DE PRECIO: ${ss.length}`, ...ss.map((s) => `[${fichaEntrega(s.entregas)}] ${s.nombre}, ${s.entregas.proveedor}: la caja, de ${euros(s.antes)} a ${euros(s.ahora)}, ${fecha(s.entregas.iniciada_at)}`)];
      },
    },
  };

  const activas = Object.entries(todas).filter((x): x is [string, Herramienta] => !!x[1]);
  const conTienda = varias && { tienda: { type: 'STRING', enum: tiendas.map((t) => t.nombre), description: 'Solo si pregunta por una tienda concreta' } };
  const responder = {
    name: 'responder',
    description: 'Contesta a la persona. Es siempre el último paso.',
    parameters: {
      type: 'OBJECT',
      properties: {
        respuesta: T('Lo que lee la persona: de una a tres frases, sin claves'),
        fichas: { type: 'ARRAY', items: { type: 'STRING' }, description: 'Claves de lo que has nombrado, para que pueda abrirlo. Como mucho cuatro' },
        acciones: {
          type: 'ARRAY',
          description: 'Botones que abren la pantalla donde hacerlo. Como mucho tres',
          items: {
            type: 'OBJECT',
            properties: {
              tipo: { type: 'STRING', enum: accionesPara({ enTienda, oficina: u.oficina, controles: u.controles }) },
              producto: T('Clave del producto, para rotura, contar y fecha'),
              lote: T('Para lote, la clave del lote que dio ver_caducidades, como "t3". Para fecha, el lote impreso si se ha leído'),
              cuantas: { type: 'NUMBER', description: 'Para lote y fecha, cuántas quedan, solo si la persona lo ha dicho; 0 si ya no hay' },
              en: { type: 'STRING', enum: ['uds', 'cajas'], description: 'Si habla de unidades sueltas o de cajas' },
              que: { type: 'STRING', enum: [...QUE], description: 'Para lote, qué quiere hacer con lo que queda, solo si lo ha dicho' },
              descuento: { type: 'NUMBER', description: 'Para lote con rebajar, el % si lo ha dicho' },
              caducidad: T('Para fecha, AAAA-MM-DD, solo si la persona la ha dicho o se ve en su foto'),
              texto: T('Para relevo, la nota con las palabras de la persona'),
              ...(u.controles && enTienda && {
                control: T('Para anotar, la clave del control que dio ver_controles, como "c4"'),
                valor: { type: 'NUMBER', description: 'Para anotar, la temperatura que ha dicho la persona, negativa si es bajo cero. Vacío si no la ha dicho' },
              }),
              nombre: T('Para una rotura de un producto sin ficha, su nombre'),
              cajas: { type: 'NUMBER', description: 'Para rotura, solo si la persona ha dicho cuántas' },
              motivo: { type: 'STRING', enum: MOTIVOS, description: 'Para rotura. "Merma" es solo lo caducado o pasado' },
              observaciones: T('Para rotura, lo que la persona ha contado, en una frase corta'),
            },
            required: ['tipo'],
          },
        },
        sugerencias: {
          type: 'ARRAY',
          items: { type: 'STRING' },
          description: 'Hasta tres frases de menos de 40 letras que la persona podría decirte ahora, con sus palabras: las respuestas posibles a tu pregunta o la siguiente consulta útil. Nada que ya tenga botón',
        },
      },
      required: ['respuesta'],
    },
  };

  return {
    fichas,
    productos,
    lotes,
    controles,
    declaradas: [
      ...activas.map(([name, h]) => {
        const properties = { ...h.parameters?.properties, ...(conTienda || {}) };
        return { name, description: h.description, ...(Object.keys(properties).length && { parameters: { type: 'OBJECT', properties, required: h.parameters?.required ?? [] } }) };
      }),
      responder,
    ],
    async usar(nombre: string, args: Args): Promise<Record<string, unknown>> {
      const h = activas.find(([n]) => n === nombre)?.[1];
      if (!h) return { error: 'esa herramienta no existe' };
      try {
        return { datos: (await h.hacer(args)).join('\n') };
      } catch (e) {
        console.error('tool failed', nombre, e);
        return { error: 'no se ha podido consultar' };
      }
    },
  };
}
