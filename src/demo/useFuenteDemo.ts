import { useMemo, useRef, useState } from 'react';
import { accionesValidas, cantidad, costeCaja, importeAceptado, medida, euros, redactarReclamacion, type AccionPedida } from '../../supabase/functions/_shared/reglas';
import { ErrorLectura, type Fuente } from '../datos/fuente';
import { caducidades, CASOS_ABIERTOS, contadoDe, danadoDe, derivar, diasTexto, diferencias, estadoRotura, IMPUTA, porRevisar, signo } from '../datos/logica';
import { controlDe, faltan, porMirar, rondaDe } from '../datos/controles';
import { hoyIso } from '../datos/dias';
import type { Charla } from '../datos/charlas';
import type { Ajustes, Caso, Control, Datos, Entrega, Operacion, Turno, Usuario } from '../datos/tipos';
import { conLectura, conPaginas } from '../datos/lectura';
import { ANTIGUAS, ALBARAN, BASE, CASOS_INICIALES, CORREOS, EAN_LEIDO, EQUIPO, etiquetaDe, FICHAS, TIENDA } from './ejemplo';
import { descargar } from './descarga';
import { buscarHistorico, sumarHistorico } from './historico';

export type CasoGuardado = Partial<Pick<Caso, 'estado' | 'asunto' | 'cuerpo' | 'abono' | 'importe' | 'enviada_at' | 'insistida_at' | 'reclamado'>> & {
  /** Without the amount, which comes from the lines. */
  respuesta?: Omit<NonNullable<Caso['respuesta']>, 'importe'> | null;
  /** Boxes accepted and why not the rest, by line. */
  dicho?: Record<string, { aceptada: number; motivo: string }>;
};

const mas = (iso: string, dias: number) => new Date(Date.parse(iso) + dias * 86_400_000).toISOString().slice(0, 10);
const pausa = () => new Promise((r) => setTimeout(r, 900));

/** The claims the database would have opened for these deliveries. */
function casosDe(d: Datos, guardados: Record<string, CasoGuardado>, correos: Record<string, string>, u: Usuario): Caso[] {
  return d.entregas
    .filter((e) => e.estado === 'cerrada')
    .flatMap((e): Caso[] => {
      const { dicho, respuesta, ...guardado } = guardados[e.id] ?? {};
      const lineas = e.lineas
        .map((l) => ({ linea_id: l.id, nombre: l.nombre, unidad: l.unidad, esperado: l.esperado, contado: contadoDe(l) ?? l.esperado, danado: danadoDe(l), coste: costeCaja(l) }))
        .filter((l) => l.contado < l.esperado || l.danado > 0)
        .map(({ coste, ...l }) => ({ ...l, importe: coste === null ? null : Math.round((Math.max(0, l.esperado - l.contado) + l.danado) * coste * 100) / 100, ...dicho?.[l.linea_id] }));
      if (!lineas.length) return [];
      const importe = lineas.reduce((t, l) => t + (l.importe ?? 0), 0);
      const texto = redactarReclamacion({ proveedor: e.proveedor, numero: e.numero, fecha: e.fecha, tienda: u.tienda, cadena: u.cadena, importe, lineas });
      return [{
        id: e.id, entrega_id: e.id, estado: 'por_aprobar', importe, sin_precio: lineas.filter((l) => l.importe === null).length,
        plazo: mas(e.cerrada_at!, d.ajustes.reclamar_dias), ...texto, abono: '', proveedor: e.proveedor, numero: e.numero, tienda: u.tienda, proveedor_id: e.proveedor,
        correo: correos[e.proveedor] ?? '', lineas, fotos: e.fotos.filter((f) => f.tipo !== 'etiqueta'), enviada_at: null, insistida_at: null, reclamado: null,
        respuesta: respuesta ? { ...respuesta, importe: lineas.reduce((t, l) => t + (importeAceptado(l, dicho?.[l.linea_id]?.aceptada ?? 0) ?? 0), 0) } : null,
        ...guardado,
      }];
    });
}

const plano = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const DICHOS = ['', 'una', 'dos', 'tres', 'cuatro', 'cinco', 'seis'];

/** The same kind of answers and buttons as the real one, from fixed rules instead of a model. */
function responder(q: string, d: Datos, u: Usuario): Turno {
  const t = plano(q);
  const palabras = t.match(/[a-zñ]{4,}/g) ?? [];
  const nombrados = d.productos.filter((p) => palabras.some((w) => plano(p.nombre).split(' ').includes(w.replace(/s$/, ''))));
  const con = (turno: Turno, pedidas: AccionPedida[]): Turno => ({
    ...turno,
    acciones: accionesValidas(pedidas, { enTienda: !!u.tienda_id, oficina: u.oficina, controles: true }, (id) => {
      const p = d.productos.find((x) => x.id === id);
      return p && { id: p.id, nombre: p.nombre, ean: p.eans[0] ?? '' };
    }, q, (id) => {
      const c = caducidades(d).find((x) => x.lote.clave === id);
      return c && { id, nombre: c.lote.nombre };
    }, (id) => {
      const c = d.controles.find((x) => x.id === id);
      return c && { id, nombre: c.nombre, mide: c.tipo === 'temperatura' };
    }),
  });
  const de = (texto: string, fichas: Turno['fichas'] = []): Turno => ({ role: 'ai', text: texto, sample: true, fichas, sugerencias: ['¿Qué me falta por revisar?', '¿Qué caduca pronto?', '¿Qué productos tengo?'].filter((s) => s !== q) });
  const numeros = [...t.matchAll(/\d+/g)].map((m) => Number(m[0]));
  const dicho = numeros[0] ?? (DICHOS.findIndex((w) => w && t.split(/\W+/).includes(w)) + 1 || 1) - 1;
  if (/temperat|camara|arcon|grados|°|limpi|limpieza|control|appcc/.test(t)) {
    const ronda = rondaDe(d, TIENDA).filter((x) => x.control.cada === 'dia');
    const dichos = ronda.filter((x) => plano(x.control.nombre).split(' ').some((w) => w.length > 5 && (palabras as string[]).includes(w)));
    const grados = t.match(/(-|−|menos )?(\d+(?:[.,]\d+)?)/);
    if (dichos.length && grados)
      return con(de('Te lo dejo puesto. Compruébalo con el termómetro y guarda.'), dichos.map(({ control: c }) => ({
        tipo: 'anotar', control: c.id, valor: Number(grados[2].replace(',', '.')) * (grados[1] || /bajo cero/.test(t) ? -1 : 1),
      })));
    const quedan = ronda.filter(faltan);
    const malos = porMirar(d);
    return con(
      de(`${quedan.length ? `Por anotar hoy: ${quedan.map((x) => x.control.nombre).join(', ')}.` : 'Lo de hoy está anotado.'}${malos.length ? ` Hay ${malos.length === 1 ? 'un control' : `${malos.length} controles`} fuera de límite por mirar.` : ''}`,
        malos.slice(0, 2).map((r) => ({ tipo: 'registro', id: r.id, titulo: controlDe(d, r)?.nombre ?? '' }))),
      [{ tipo: 'controles' }],
    );
  }
  if (/\b(quedan?|rebaj|donar|donal|tirar|tiral|retir)/.test(t)) {
    const suyos = caducidades(d).filter((c) => nombrados.some((p) => p.id === c.lote.producto_id));
    const que = /rebaj/.test(t) ? 'rebajar' : /donar|donal/.test(t) ? 'donar' : /tira|retir/.test(t) ? 'tirar' : undefined;
    if (suyos.length)
      return con(de('Te lo dejo puesto. Repásalo y guarda.'), suyos.map((c) => ({ tipo: 'lote', lote: c.lote.clave, cuantas: dicho > 0 ? dicho : /ningun|no queda/.test(t) ? 0 : undefined, en: /caja/.test(t) ? 'cajas' : 'uds', que, descuento: numeros[1] })));
  }
  if (/\bnota\b|relevo|siguiente turno/.test(t)) return con(de('Te abro la nota. Escríbela o díctala, y la verá quien entre después.'), [{ tipo: 'relevo', texto: q }]);
  if (/semana|tirad|ahorr|salvad/.test(t) && u.oficina) {
    const s = d.panel.find((x) => x.periodo === 'semana')!;
    return de(`Esta semana se han tirado ${euros(s.tirado)} por caducidad y se han salvado ${euros(s.salvado)} rebajando a tiempo. Quedan ${euros(s.por_cobrar)} por cobrar a proveedores.`);
  }
  if (/\b(rot[oa]s?|roto|romp|caid[oa]s?|aplastad)/.test(t)) {
    const numero = Number(t.match(/\d+/)?.[0]) || DICHOS.findIndex((w) => w && t.split(/\W+/).includes(w));
    const cajas = numero > 0 ? numero : undefined;
    return con(
      de(nombrados.length ? 'Te preparo el registro. Repásalo, añade una foto y confírmalo.' : 'Te abro el registro: dime ahí qué producto es y confírmalo.'),
      (nombrados.length ? nombrados : [null]).map((p) => ({ tipo: 'rotura', producto: p?.id, cajas, observaciones: q })),
    );
  }
  if (/(anadir|crear|nuevo|alta).*producto/.test(t)) return con(de('Escanea su código o escríbelo: si no tiene ficha, la creas ahí mismo.'), [{ tipo: 'buscar' }]);
  if (/stock|producto|cuant[oa]s? (hay|queda|tengo)/.test(t) || (nombrados.length > 0 && !/caduc|lote/.test(t))) {
    const vistos = (nombrados.length ? nombrados : d.productos).filter((p) => p.visto).slice(0, 3);
    return de(
      `${nombrados.length ? '' : `Hay ${cantidad(d.productos.length)} productos con ficha. `}Lo último que se vio, que no es un stock: ${vistos.map((p) => `${p.nombre}, ${medida(p.visto!.cuantas, p.visto!.en)}`).join('; ')}.`,
      vistos.map((p) => ({ tipo: 'producto', id: p.id, titulo: p.nombre })),
    );
  }
  if (t.includes('rotura')) {
    const pendientes = d.roturas.filter((r) => r.estado === 'pendiente');
    return de(
      `Hay ${d.roturas.length} roturas esta semana y ${pendientes.length} sin aprobar. La última: ${d.roturas[0].nombre}, imputada a ${IMPUTA[d.roturas[0].origen]}.`,
      d.roturas.slice(0, 2).map((r) => ({ tipo: 'rotura', id: r.id, titulo: r.nombre })),
    );
  }
  if (t.includes('caduc') || t.includes('lote')) {
    const cortas = caducidades(d).slice(0, 3);
    return de(
      `Lo que antes caduca: ${cortas.map((c) => `${c.lote.nombre}, ${diasTexto(c.lote.dias).toLowerCase()}`).join('; ')}.`,
      cortas.map((c) => ({ tipo: 'tarea' as const, id: c.lote.clave, titulo: c.lote.nombre })),
    );
  }
  if (t.includes('reclam') || t.includes('dinero') || t.includes('cobr')) {
    const abiertos = d.casos.filter((c) => c.estado !== 'cobrada' && c.estado !== 'descartada');
    return de(`Hay ${abiertos.length} reclamaciones abiertas. La primera, a ${abiertos[0]?.proveedor ?? 'nadie'}, es de ${euros(abiertos[0]?.importe ?? 0)}.`);
  }
  const abiertas = diferencias(d).filter((x) => porRevisar(x.entrega, x.linea));
  if (!abiertas.length) return con(de('No hay ninguna diferencia sin revisar.'), [{ tipo: 'recepcionar' }]);
  return de(
    `Tienes ${abiertas.length === 1 ? '1 diferencia' : `${abiertas.length} diferencias`} sin revisar: ${abiertas.map((x) => `${signo(x.linea.contado! - x.linea.esperado)} de ${x.linea.nombre}`).join(' y ')}.`,
    abiertas.slice(0, 4).map((x) => ({ tipo: 'diferencia', id: x.linea.id, titulo: `Revisar ${x.linea.nombre}` })),
  );
}

const nueva = (u: Usuario, control?: Control): Entrega => ({
  id: crypto.randomUUID(), tienda_id: TIENDA, creada_por: u.id, proveedor: '', numero: '', fecha: '', palets: null, marcada: false, estado: 'en_curso',
  iniciada_at: new Date().toISOString(), cerrada_at: null, lineas: [], fotos: [], rev: 1, aqui: true, ilegible: false, error: null, ...conLectura(ALBARAN(), control),
});

/** Same rules as the real app over sample data, in memory: closing the app starts it over. */
export function useFuenteDemo(usuario: Usuario): Fuente {
  const [entregas, setEntregas] = useState<Entrega[]>(() => [nueva(usuario)]);
  const [ops, setOps] = useState<Operacion[]>([]);
  const [casos, setCasos] = useState<Record<string, CasoGuardado>>(CASOS_INICIALES);
  const [correos, setCorreos] = useState(CORREOS);
  const [fichas, setFichas] = useState(FICHAS);
  const [controles, setControles] = useState(BASE.controles);
  const [ajustes, setAjustes] = useState<Ajustes>(BASE.ajustes);
  const [equipo, setEquipo] = useState(EQUIPO);
  const charlas = useRef(new Map<string, Charla>());

  const datos = useMemo(() => {
    const d = derivar({ ...BASE, ajustes, controles }, entregas, ops, usuario);
    const suyos = usuario.oficina ? casosDe(d, casos, correos, usuario) : [];
    const por_cobrar = suyos.filter((c) => CASOS_ABIERTOS.includes(c.estado)).reduce((t, c) => t + c.importe, 0);
    return { ...d, casos: suyos, subidas: usuario.oficina ? d.subidas : [], panel: usuario.oficina ? d.panel.map((f) => ({ ...f, por_cobrar })) : [] };
  }, [entregas, ops, casos, correos, ajustes, controles, usuario]);

  const guardarFoto: Fuente['guardarFoto'] = async (blob, tipo, linea_id) => {
    return { id: crypto.randomUUID(), tipo, ruta: URL.createObjectURL(blob), linea_id: linea_id ?? null };
  };
  const editar: Fuente['editar'] = async (id, fn) =>
    setEntregas((es) => es.map((e) => (e.id === id && e.estado !== 'cerrada' ? { ...e, ...fn(e), rev: e.rev + 1 } : e)));

  return {
    demo: true,
    usuario,
    datos,
    cola: { pendientes: 0, bloqueados: 0, errores: 0, online: true, atascada: false, rechazados: [] },
    async empezar(paginas) {
      const e = nueva(usuario, ajustes.control);
      e.fotos = await Promise.all(paginas.filter((p) => p.size).map((p) => guardarFoto(p, 'albaran')));
      await pausa();
      // The sample note is always the same one: a new reading replaces it.
      setEntregas((es) => [e, ...es.filter((x) => x.estado === 'cerrada' && x.numero !== e.numero)]);
      return e.id;
    },
    async leerPaginas(id, paginas, sumar) {
      const refs = await Promise.all(paginas.filter((p) => p.size).map((p) => guardarFoto(p, 'albaran')));
      // Nothing reads them here: they are kept as the evidence they also are.
      await editar(id, (e) => ({ fotos: conPaginas(e, refs, sumar).fotos!.map((f) => ({ ...f, lectura: f.lectura && ('leida' as const) })) }));
    },
    editar,
    guardarFoto,
    verFoto: async (ref) => ref.ruta,
    leerCodigo: async (_foto, leido) => (leido || (await pausa()), EAN_LEIDO),
    leerEtiqueta: async (_foto, nombre) => (await pausa(), nombre ? etiquetaDe(nombre) : { nombre: 'Granada Mollar 5 kg', ean: '', lote: '', caducidad: null }),
    leerNumero: async () => (await pausa(), { proveedor: 'Frutas Beltrán', numero: 'ALB-2026-12402' }),
    leerTermometro: async (_foto, antes = 4) => (await pausa(), antes),
    leerConteo: async () => Promise.reject(new ErrorLectura('ilegible')),
    leerRotura: async () => (await pausa(), { producto: 'Tomate pera 6 kg', cajas: 2, motivo: 'Caja aplastada', observaciones: 'Venían debajo del palet' }),
    transcribir: null,
    hacer: async (rpc, a) => {
      // Decided once: changing the rule later does not touch the ones already registered.
      const args = rpc === 'guardar_rotura' ? { p: { ...a.p, estado: estadoRotura(a.p.cajas, ajustes) } } : a;
      setOps((o) => [...o, { rpc, args, creada_at: new Date().toISOString() }]);
    },
    moverCaso: async (c, a, x = {}) =>
      setCasos((g) => ({
        ...g,
        [c.id]: { ...g[c.id], estado: a, enviada_at: a === 'enviada' ? new Date().toISOString() : c.enviada_at, asunto: x.texto_asunto ?? c.asunto, cuerpo: x.texto_cuerpo ?? c.cuerpo, abono: x.ref_abono ?? c.abono,
          ...(a === 'por_aprobar' && { respuesta: null, dicho: undefined, insistida_at: null, reclamado: null, importe: c.reclamado ?? c.importe }) },
      })),
    enlaceRespuesta: async () => 'https://example.com/responder',
    resolverRespuesta: async (c, aceptar) =>
      setCasos((g) => ({
        ...g,
        [c.id]: aceptar
          ? { ...g[c.id], estado: 'prometida', reclamado: c.importe, importe: c.respuesta!.importe }
          : { ...g[c.id], respuesta: g[c.id].respuesta && { ...g[c.id].respuesta!, at: null }, insistida_at: new Date().toISOString() },
      })),
    anularEnlaces: async () => {},
    verHistorico: async (b) => (await pausa(), buscarHistorico([...datos.entregas, ...ANTIGUAS], b)),
    verDatos: async (t) => (await pausa(), sumarHistorico([...datos.entregas, ...ANTIGUAS], datos, t)),
    verEntrega: async (id) => ANTIGUAS.find((e) => e.id === id) ?? null,
    guardarProveedor: async ({ id, correo, ...x }) => {
      if (correo !== undefined) setCorreos((m) => ({ ...m, [id]: correo }));
      setFichas((m) => ({ ...m, [id]: { ...(m[id] ?? { nif: '', direccion: '' }), ...x } }));
    },
    guardarControles: async (cs) =>
      setControles((antes) =>
        cs.reduce((t, { sustituye, ...c }) => {
          const v = t.find((x) => x.id === sustituye);
          return [...t.map((x) => (x === v ? { ...x, hasta: hoyIso() } : x)), { ...c, serie: v?.serie ?? c.id, desde: hoyIso(), hasta: null }];
        }, antes),
      ),
    quitarControl: async (id) => setControles((cs) => cs.map((c) => (c.id === id ? { ...c, hasta: hoyIso() } : c))),
    traerDescarga: async (p) => (await pausa(), descargar([...datos.entregas, ...ANTIGUAS], datos, p, usuario, fichas)),
    bajarFoto: async () => null,
    guardarAjustes: async (c) => setAjustes((a) => ({ ...a, ...c })),
    verProveedores: async () =>
      [...new Set(datos.entregas.map((e) => e.proveedor))].filter(Boolean).sort().map((nombre) => ({ id: nombre, nombre, correo: correos[nombre] ?? '', ...(fichas[nombre] ?? { nif: '', direccion: '' }) })),
    verEquipo: async () => equipo,
    darAlta: async ({ id, nombre, tienda_id, encargado }) => setEquipo((es) => [...es, { id, nombre, tienda_id, encargado, oficina: false, tarjeta_desde: new Date().toISOString() }]),
    nuevaTarjeta: async (id) => setEquipo((es) => es.map((e) => (e.id === id ? { ...e, tarjeta_desde: new Date().toISOString() } : e))),
    cambiarRol: async (id, encargado) => setEquipo((es) => es.map((e) => (e.id === id ? { ...e, encargado } : e))),
    darBaja: async (id) => setEquipo((es) => es.filter((e) => e.id !== id)),
    preguntar: async (q, _antes, _resumen, foto) => {
      await pausa();
      if (!foto) return responder(q, datos, usuario);
      const visto = etiquetaDe('Yogur natural 4×125 g');
      const p = datos.productos.find((x) => x.eans.includes(visto.ean))!;
      return {
        role: 'ai', sample: true, visto: `${visto.nombre}, lote ${visto.lote}`, text: `Veo la etiqueta de ${visto.nombre}. Te dejo la fecha puesta: di cuántas hay y guarda.`,
        acciones: usuario.tienda_id ? [{ tipo: 'fecha', producto_id: p.id, nombre: p.nombre, caducidad: visto.caducidad, lote: visto.lote, cuantas: null, en: 'uds' }] : [],
      };
    },
    resumir: async () => '',
    charlas: {
      todas: async () => [...charlas.current.values()],
      guardar: async (c) => void charlas.current.set(c.id, c),
      borrar: async (id) => void charlas.current.delete(id),
    },
    recordatorios: null,
    reintentar: async () => {},
    olvidar: async () => {},
  };
}
