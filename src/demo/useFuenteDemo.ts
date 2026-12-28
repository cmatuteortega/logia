import { useMemo, useRef, useState } from 'react';
import { accionesValidas, cantidad, costeCaja, euros, redactarReclamacion, type AccionPedida } from '../../supabase/functions/_shared/reglas';
import { ErrorLectura, type Fuente } from '../datos/fuente';
import { cajasN, caducidades, contadoDe, danadoDe, derivar, diferencias, estadoRotura, IMPUTA, porRevisar, signo } from '../datos/logica';
import type { Charla } from '../datos/charlas';
import type { Ajustes, Caso, Control, Datos, Entrega, Operacion, Turno, Usuario } from '../datos/tipos';
import { conLectura } from '../datos/lectura';
import { ALBARAN, BASE, CASOS_INICIALES, CORREOS, EAN_LEIDO, EQUIPO, etiquetaDe, TIENDA } from './ejemplo';

type CasoGuardado = Partial<Pick<Caso, 'estado' | 'asunto' | 'cuerpo' | 'abono'>>;

const mas = (iso: string, dias: number) => new Date(Date.parse(iso) + dias * 86_400_000).toISOString().slice(0, 10);
const pausa = () => new Promise((r) => setTimeout(r, 900));

/** The claims the database would have opened for these deliveries. */
function casosDe(d: Datos, guardados: Record<string, CasoGuardado>, correos: Record<string, string>, u: Usuario): Caso[] {
  return d.entregas
    .filter((e) => e.estado === 'cerrada')
    .flatMap((e): Caso[] => {
      const lineas = e.lineas
        .map((l) => ({ linea_id: l.id, nombre: l.nombre, unidad: l.unidad, esperado: l.esperado, contado: contadoDe(l) ?? l.esperado, danado: danadoDe(l), coste: costeCaja(l) }))
        .filter((l) => l.contado < l.esperado || l.danado > 0)
        .map(({ coste, ...l }) => ({ ...l, importe: coste === null ? null : Math.round((Math.max(0, l.esperado - l.contado) + l.danado) * coste * 100) / 100 }));
      if (!lineas.length) return [];
      const importe = lineas.reduce((t, l) => t + (l.importe ?? 0), 0);
      const texto = redactarReclamacion({ proveedor: e.proveedor, numero: e.numero, fecha: e.fecha, tienda: u.tienda, cadena: u.cadena, importe, lineas });
      return [{
        id: e.id, entrega_id: e.id, estado: 'por_aprobar', importe, sin_precio: lineas.filter((l) => l.importe === null).length,
        plazo: mas(e.cerrada_at!, d.ajustes.reclamar_dias), ...texto, abono: '', proveedor: e.proveedor, numero: e.numero, tienda: u.tienda, proveedor_id: e.proveedor,
        correo: correos[e.proveedor] ?? '', lineas, fotos: e.fotos.filter((f) => f.tipo !== 'etiqueta'), ...guardados[e.id],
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
    acciones: accionesValidas(pedidas, { enTienda: !!u.tienda_id, oficina: u.oficina }, (id) => {
      const p = d.productos.find((x) => x.id === id);
      return p && { id: p.id, nombre: p.nombre, ean: p.eans[0] ?? '' };
    }, q),
  });
  const de = (texto: string, fichas: Turno['fichas'] = []): Turno => ({ role: 'ai', text: texto, sample: true, fichas, sugerencias: ['¿Qué me falta por revisar?', '¿Qué caduca pronto?', '¿Qué productos tengo?'].filter((s) => s !== q) });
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
      `${nombrados.length ? '' : `Hay ${cantidad(d.productos.length)} productos con ficha. `}Lo último que se vio, que no es un stock: ${vistos.map((p) => `${p.nombre}, ${cajasN(p.visto!.cajas)}`).join('; ')}.`,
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
      `Lo que antes caduca: ${cortas.map((c) => `${c.nombre} en ${c.dias === 1 ? '1 día' : `${c.dias} días`}`).join(', ')}.`,
      cortas.flatMap((c) => (c.producto_id ? [{ tipo: 'producto' as const, id: c.producto_id, titulo: c.nombre }] : [])),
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
  const [ajustes, setAjustes] = useState<Ajustes>(BASE.ajustes);
  const [equipo, setEquipo] = useState(EQUIPO);
  const charlas = useRef(new Map<string, Charla>());

  const datos = useMemo(() => {
    const d = derivar({ ...BASE, ajustes }, entregas, ops, usuario);
    return { ...d, casos: usuario.oficina ? casosDe(d, casos, correos, usuario) : [], subidas: usuario.oficina ? d.subidas : [] };
  }, [entregas, ops, casos, correos, ajustes, usuario]);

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
    async empezar(foto) {
      const e = nueva(usuario, ajustes.control);
      if (foto) e.fotos = [await guardarFoto(foto, 'albaran')];
      await pausa();
      // The sample note is always the same one: a new reading replaces it.
      setEntregas((es) => [e, ...es.filter((x) => x.estado === 'cerrada' && x.numero !== e.numero)]);
      return e.id;
    },
    async repetirFoto(id, foto) {
      const ref = await guardarFoto(foto, 'albaran');
      await editar(id, () => ({ fotos: [ref] }));
    },
    editar,
    guardarFoto,
    verFoto: async (ref) => ref.ruta,
    leerCodigo: async (_foto, leido) => (leido || (await pausa()), EAN_LEIDO),
    leerEtiqueta: async (_foto, nombre) => (await pausa(), nombre ? etiquetaDe(nombre) : { nombre: 'Granada Mollar 5 kg', ean: '', lote: '', caducidad: null }),
    leerNumero: async () => (await pausa(), { proveedor: 'Frutas Beltrán', numero: 'ALB-2026-12402' }),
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
        [c.id]: { estado: a, asunto: x.texto_asunto ?? c.asunto, cuerpo: x.texto_cuerpo ?? c.cuerpo, abono: x.ref_abono ?? c.abono },
      })),
    guardarCorreo: async (proveedor, correo) => setCorreos((m) => ({ ...m, [proveedor]: correo })),
    guardarAjustes: async (c) => setAjustes((a) => ({ ...a, ...c })),
    verProveedores: async () =>
      [...new Set(datos.entregas.map((e) => e.proveedor))].filter(Boolean).sort().map((nombre) => ({ id: nombre, nombre, correo: correos[nombre] ?? '' })),
    verEquipo: async () => equipo,
    darAlta: async ({ id, nombre, tienda_id }) => setEquipo((es) => [...es, { id, nombre, tienda_id, oficina: false, tarjeta_desde: new Date().toISOString() }]),
    nuevaTarjeta: async (id) => setEquipo((es) => es.map((e) => (e.id === id ? { ...e, tarjeta_desde: new Date().toISOString() } : e))),
    darBaja: async (id) => setEquipo((es) => es.filter((e) => e.id !== id)),
    enlaces: async () => [],
    preguntar: async (q) => (await pausa(), responder(q, datos, usuario)),
    resumir: async () => '',
    charlas: {
      todas: async () => [...charlas.current.values()],
      guardar: async (c) => void charlas.current.set(c.id, c),
      borrar: async (id) => void charlas.current.delete(id),
    },
    reintentar: async () => {},
    olvidar: async () => {},
  };
}
