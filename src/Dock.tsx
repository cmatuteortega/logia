import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { medida, MOTIVOS } from '../supabase/functions/_shared/reglas';
import Shell, { Column, useWide } from './components/Shell';
import { MENU_WIDTH, MenuSheet, NotifSheet, Toast } from './components/overlays';
import Ajustes from './screens/Ajustes';
import Buscar from './screens/Buscar';
import Camera from './screens/Camera';
import Charlas from './screens/Charlas';
import Chat from './screens/Chat';
import Cola from './screens/Cola';
import Controles from './screens/Controles';
import ControlesAjustes from './screens/ControlesAjustes';
import DatosAlbaran from './screens/DatosAlbaran';
import Descargar from './screens/Descargar';
import Diferencia from './screens/Diferencia';
import Equipo from './screens/Equipo';
import Fecha from './screens/Fecha';
import Historico, { historicoInicial } from './screens/Historico';
import Landing, { type Seccion } from './screens/Landing';
import LineaForm from './screens/LineaForm';
import Lineas from './screens/Lineas';
import Producto from './screens/Producto';
import Proveedores from './screens/Proveedores';
import Recepcion, { Archivada } from './screens/Recepcion';
import Recepciones, { type FilaRecepcion, type RecepcionesTab } from './screens/Recepciones';
import Reclamacion from './screens/Reclamacion';
import Registro from './screens/Registro';
import RegistroForm from './screens/RegistroForm';
import Relevo from './screens/Relevo';
import Recuento from './screens/Recuento';
import Revisar, { type RevKind } from './screens/Revisar';
import Rotura from './screens/Rotura';
import RoturaForm, { type Borrador } from './screens/RoturaForm';
import RoturaOrigen from './screens/RoturaOrigen';
import Semana, { sumar } from './screens/Semana';
import SinFicha from './screens/SinFicha';
import Tarea, { type Respuesta } from './screens/Tarea';
import { controlesDe, faltan, porMirar, puedeCorregir, puedeMirar, rondaDe, valen } from './datos/controles';
import { ErrorLectura, useFuente } from './datos/fuente';
import { lineaVacia } from './datos/lectura';
import {
  avisos as avisosDe,
  buscarProducto,
  cajasN,
  diaTexto,
  diferencias,
  esHoy,
  estadoEntrega,
  estadoRotura,
  hora,
  hoyIso,
  lineasN,
  lotesDe,
  porRevisar,
  puedeAprobar,
  puedeRevisar,
  señaDe,
  sinEnviar,
  udsCajaDe,
  type Destino,
  type Diferencia as TDiferencia,
  type LoteVivo,
} from './datos/logica';
import type { Accion, Entrega, FotoRef, Linea, OrigenAlba, Turno } from './datos/tipos';
import { useAtras } from './hooks/useAtras';
import { useCharlas } from './hooks/useCharlas';
import { useRutas, type Ruta } from './hooks/useRutas';

const LEIDOS_KEY = 'logia.leidos';
const leerLeidos = (): Set<string> => {
  try {
    return new Set(JSON.parse(localStorage.getItem(LEIDOS_KEY) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
};

/** Delivery numbers get read with and without spaces, dashes or zeros in front. */
const planoNumero = (t: string) => t.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/^0+/, '');

/** All the screens. Where the data comes from is somebody else's business. */
export default function Dock({ onLogout, franja }: { onLogout: (sinEnviar: number) => void; franja?: ReactNode }) {
  const fuente = useFuente();
  const { datos, usuario, cola, demo } = fuente;
  const enTienda = !!usuario.tienda_id;
  const wide = useWide();
  const { ruta, ir, volver, inicio, abrir, sustituir, quitar } = useRutas();
  const [analyzing, setAnalyzing] = useState(false);
  const [rev, setRev] = useState<RevKind>('cant');
  const [tab, setTab] = useState<RecepcionesTab>('hoy');
  const [historico, setHistorico] = useState(historicoInicial);
  const [rotura, setRotura] = useState<Borrador | null>(null);

  const [draft, setDraft] = useState('');
  const alba = useCharlas();

  const [notif, setNotif] = useState(false);
  const [menu, setMenu] = useState(false);
  const [leidos, setLeidos] = useState<Set<string>>(() => (demo ? new Set() : leerLeidos()));
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  /** Counts what the camera opened, so a late answer does not land on another screen. */
  const intento = useRef(0);
  /** The last barcode the search read by itself: going back must not open it again. */
  const yaLeido = useRef('');

  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  const flash = useCallback((msg: string) => {
    window.clearTimeout(toastTimer.current);
    setToast(msg);
    toastTimer.current = window.setTimeout(() => setToast(null), 2800);
  }, []);

  const closeAll = () => {
    setNotif(false);
    setMenu(false);
  };

  const avisos = useMemo(() => avisosDe(datos, usuario, cola), [datos, usuario, cola]);
  const leer = (ids: string[]) => {
    // Marks of notices that no longer exist are dropped on the way.
    const nuevos = new Set(avisos.map((a) => a.id).filter((id) => leidos.has(id) || ids.includes(id)));
    setLeidos(nuevos);
    if (!demo) localStorage.setItem(LEIDOS_KEY, JSON.stringify([...nuevos]));
  };

  const sinRevisar = diferencias(datos).filter((d) => porRevisar(d.entrega, d.linea));
  const entregaDe = (id: string) => datos.entregas.find((e) => e.id === id);
  const abierta = (e: Entrega) => e.aqui && e.estado !== 'cerrada';

  // ---- Moving between sheets -------------------------------------------------

  const irProducto = (id: string) => ir({ s: 'producto', id });
  const irEntrega = (id: string) => {
    const e = entregaDe(id);
    // Older than what the phone keeps: its sheet asks the server for it.
    ir({ s: e && abierta(e) ? 'lineas' : 'recepcion', id });
  };
  const decide = puedeRevisar(usuario, datos.ajustes);
  const irDiferencia = (d: TDiferencia) => {
    if (decide) return ir({ s: 'diferencia', id: d.entrega.id, linea: d.linea.id });
    flash('Las diferencias las decide el encargado');
    irEntrega(d.entrega.id);
  };

  /** Where a barcode leads: its product, or the screen that offers to create it. */
  const irEan = (ean: string) => {
    const p = buscarProducto(datos.productos, { ean });
    const fecha = ruta.s === 'buscar' && ruta.fecha;
    ir(p ? { s: fecha ? 'fecha' : 'producto', id: p.id } : { s: 'sinFicha', ean, ...(fecha && { fecha }) });
  };

  const irDestino = (d: Destino) => {
    closeAll();
    if (d.s === 'recepcion' || (d.s === 'diferencia' && !decide)) irEntrega(d.id);
    else ir(d);
  };

  // A reminder of the phone brought the person here.
  const { recordatorios } = fuente;
  const tocado = recordatorios?.tocado;
  useEffect(() => {
    if (!tocado) return;
    if (tocado === 'semana' && usuario.oficina) abrir({ s: 'semana', anterior: true });
    recordatorios!.atender();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tocado]);

  const camara = (mode: Extract<Ruta, { s: 'camera' }>['mode']) => {
    intento.current += 1;
    setAnalyzing(false);
    ir({ s: 'camera', mode });
  };

  /** The search, with the camera ready to read anything. */
  const listoParaLeer = () => {
    setAnalyzing(false);
    yaLeido.current = '';
  };

  // ---- Reception -------------------------------------------------------------

  const empezar = async (paginas: Blob[]) => {
    setAnalyzing(true);
    try {
      sustituir({ s: 'lineas', id: await fuente.empezar(paginas) });
    } catch {
      flash('No se ha podido guardar la foto. ¿Queda espacio en el móvil?');
    }
    setAnalyzing(false);
  };

  /** `leido`: the barcode the camera read by itself. The photo is then only evidence. */
  const shoot = async (tomada: Blob | null | Promise<Blob | null>, leido = '') => {
    if (ruta.s !== 'camera') return;
    if (ruta.mode === 'albaran') return empezar([await tomada].flatMap((f) => f ?? []));
    const n = ++intento.current;
    if (!leido) setAnalyzing(true);
    const photo = await tomada;
    const fotos: FotoRef[] = [];
    try {
      if (photo) fotos.push(await fuente.guardarFoto(photo, 'rotura'));
    } catch (e) {
      if (!leido) throw e;
    }
    const listo = (b: Partial<Borrador> & Pick<Borrador, 'origen'>) => {
      if (n !== intento.current) return;
      prepararRotura({ fotos, ...b });
      sustituir({ s: 'roturaForm' });
    };
    try {
      if (ruta.mode === 'rotura-ean') {
        const ean = await fuente.leerCodigo(photo, leido);
        const p = ean && buscarProducto(datos.productos, { ean });
        if (p) listo({ origen: 'balda', producto_id: p.id, nombre: p.nombre, ean, sub: `EAN ${ean}` });
        else if (ean) listo({ origen: 'balda', ean, sub: `EAN ${ean}`, porNombrar: true });
        else if (n === intento.current) flash('No se ha podido leer el código');
      } else {
        const r = await fuente.leerNumero(photo);
        const numero = planoNumero(r.numero);
        const entrega = (numero && datos.entregas.find((e) => planoNumero(e.numero) === numero)) || null;
        listo({
          origen: 'conductor',
          entrega,
          porNombrar: !entrega,
          sub: entrega ? `${lineasN(entrega.lineas.length)} · ${diaTexto(entrega.iniciada_at)}` : [r.numero, r.proveedor].filter(Boolean).join(' · '),
        });
      }
    } catch (e) {
      const sinRed = e instanceof ErrorLectura && e.fallo === 'sin_conexion';
      if (n === intento.current) flash(sinRed ? 'Sin conexión para leerlo · la foto está guardada' : 'No se ha podido leer · la foto está guardada');
      listo({ origen: ruta.mode === 'rotura-ean' ? 'balda' : 'conductor', porNombrar: true });
    }
    if (n === intento.current) setAnalyzing(false);
  };

  const buscarConCamara = async (photo: Blob | null, leido = '') => {
    if (!leido) setAnalyzing(true);
    try {
      if (!photo && !leido && !demo) throw new ErrorLectura('ilegible');
      const ean = await fuente.leerCodigo(photo, leido);
      yaLeido.current = leido || ean;
      if (ean) irEan(ean);
      else flash('No se ha podido leer el código');
    } catch {
      flash('No se ha podido leer el código. Escríbelo debajo.');
    }
    setAnalyzing(false);
  };

  const guardarLineas = (id: string, fn: (l: Linea) => Linea) => fuente.editar(id, (e) => ({ lineas: e.lineas.map(fn) }));

  const aceptar = async (id: string, ids: string[]) => {
    await guardarLineas(id, (l) => (ids.includes(l.id) && l.contado === null ? { ...l, contado: l.esperado, modo: 'bloque' } : l));
    if (ids.length > 1) flash(`${lineasN(ids.length)} aceptadas`);
  };

  const cerrar = async (e: Entrega) => {
    if (!e.proveedor.trim()) {
      flash('Falta el proveedor');
      ir({ s: 'datos', id: e.id });
      return;
    }
    const pend = e.lineas.filter((l) => l.contado === null).length;
    await fuente.editar(e.id, () => ({ estado: 'cerrada', cerrada_at: new Date().toISOString() }));
    inicio();
    flash(pend === 0 ? `Recepción cerrada · ${lineasN(e.lineas.length)}` : `Recepción cerrada con ${pend} sin comprobar`);
  };

  const toggleFlag = (e: Entrega) => {
    if (!e.marcada) flash('Recepción marcada para el responsable');
    void fuente.editar(e.id, () => ({ marcada: !e.marcada }));
  };

  // ---- Breakages -------------------------------------------------------------

  const prepararRotura = (b: Partial<Borrador> & Pick<Borrador, 'origen'>) =>
    setRotura({
      producto_id: null, ean: '', nombre: '', porNombrar: false, entrega: null, linea_id: null, sub: '',
      motivo: MOTIVOS[1], cajas: 1, observaciones: '', fotos: [], ...b,
    });

  const roturaDescarga = (e: Entrega, l?: Linea) => {
    prepararRotura({ origen: 'descarga', entrega: e, linea_id: l?.id ?? null, nombre: l?.nombre ?? '', ean: l?.ean ?? '', sub: l?.lote ? `Lote ${l.lote}` : '' });
    ir({ s: 'roturaForm' });
  };

  const roturaDiferencia = (d: TDiferencia) => {
    prepararRotura({
      origen: 'conductor',
      entrega: d.entrega,
      linea_id: d.linea.id,
      producto_id: d.linea.producto_id,
      nombre: d.linea.nombre,
      ean: d.linea.ean,
      sub: d.entrega.numero,
      cajas: d.linea.esperado - d.linea.contado!,
      diferencia: d,
    });
    ir({ s: 'roturaForm' });
  };

  const saveRotura = async () => {
    if (!rotura?.cajas) return;
    const { entrega, linea_id, cajas, diferencia } = rotura;
    if (rotura.alba) alba.hecha(rotura.alba);
    const p = rotura.producto_id ? buscarProducto(datos.productos, { id: rotura.producto_id }) : undefined;
    const nombre = rotura.nombre.trim();
    await fuente.hacer('guardar_rotura', {
      p: {
        id: crypto.randomUUID(),
        origen: rotura.origen,
        ...(p ? señaDe(p) : { producto_id: null, ean: rotura.ean, nombre }),
        nombre: nombre || [entrega!.numero, entrega!.proveedor].filter(Boolean).join(' · '),
        es_producto: !!nombre,
        entrega_id: entrega?.id ?? null,
        linea_id,
        motivo: rotura.motivo,
        cajas,
        observaciones: rotura.observaciones.trim(),
        ocurrida_at: new Date().toISOString(),
        fotos: rotura.fotos,
      },
    });
    // While unloading, the damaged boxes are also part of the line, and of the claim.
    if (rotura.origen === 'descarga' && entrega && linea_id)
      await fuente.editar(entrega.id, (e) => ({
        lineas: e.lineas.map((l) => (l.id === linea_id ? { ...l, danado: l.danado + cajas } : l)),
        fotos: [...e.fotos, ...rotura.fotos.map((f) => ({ ...f, id: crypto.randomUUID(), tipo: 'incidencia' as const, linea_id }))],
      }));
    if (diferencia) await fuente.hacer('revisar_linea', { linea: diferencia.linea.id, resultado: 'rotura', hay: null, rotas: cajas });
    quitar(['roturaForm', 'roturaOrigen', 'diferencia']);
    flash(estadoRotura(cajas, datos.ajustes) === 'aprobada' ? 'Rotura registrada' : 'Rotura registrada · pendiente de aprobación');
  };

  // ---- Assistant -------------------------------------------------------------

  // ---- Dates -----------------------------------------------------------------

  const responder = (v: LoteVivo, r: Respuesta) =>
    fuente.hacer('responder_lote', {
      p: { id: crypto.randomUUID(), tarea_id: v.tarea?.id ?? null, linea_id: v.linea_id, lote_id: v.lote_id, nombre: v.nombre, ...r, at: new Date().toISOString() },
    });
  const loteDe = (id: string) => lotesDe(datos).find((v) => v.clave === id || v.tarea?.id === id);

  const send = (texto: string, foto?: Blob) => {
    if (!alba.enviar(texto, foto)) return;
    // A quick reply does not throw away what was being written.
    if (texto === draft) setDraft('');
    closeAll();
  };

  /** The store whose checks this person opens first. */
  const tiendaControles = usuario.tienda_id ?? Object.keys(datos.tiendas).find((t) => controlesDe(datos, t).length > 0) ?? Object.keys(datos.tiendas)[0];

  const irFicha = (f: NonNullable<Turno['fichas']>[number]) => {
    if (f.tipo === 'entrega') irEntrega(f.id);
    else if (f.tipo === 'diferencia') {
      const d = diferencias(datos).find((x) => x.linea.id === f.id);
      if (!d) flash('Esa diferencia ya no está en este móvil');
      else if (porRevisar(d.entrega, d.linea)) irDiferencia(d);
      else irEntrega(d.entrega.id);
    } else if (f.tipo === 'tarea') {
      if (loteDe(f.id)) ir({ s: 'tarea', id: f.id });
      else flash('Eso ya está resuelto');
    } else if (f.tipo === 'control') {
      const c = datos.controles.find((x) => x.id === f.id);
      if (!c) flash('Ese control todavía no está en este móvil');
      else ir({ s: 'controles', tienda: c.tienda_id });
    } else {
      const estan = { rotura: datos.roturas, producto: datos.productos, caso: datos.casos, registro: datos.registros }[f.tipo];
      if (estan.some((x) => x.id === f.id)) ir({ s: f.tipo, id: f.id });
      else flash('Eso ya no está en este móvil');
    }
  };

  /** Opens where it is done, with what Alba understood filled in. Saving is up to the person. */
  const irAccion = (a: Accion, origen: OrigenAlba) => {
    switch (a.tipo) {
      case 'rotura': {
        if (!enTienda) return;
        const p = buscarProducto(datos.productos, { id: a.producto_id, ean: a.ean, nombre: a.nombre });
        const ean = p?.eans[0] ?? a.ean;
        prepararRotura({
          origen: 'balda',
          producto_id: p?.id ?? null,
          ean,
          nombre: p?.nombre ?? a.nombre,
          porNombrar: !p,
          sub: ean ? `EAN ${ean}` : 'Sin EAN',
          // What was not said is left blank instead of taking one box for granted.
          cajas: a.cajas,
          observaciones: a.observaciones,
          alba: origen,
          ...(a.motivo && { motivo: a.motivo }),
        });
        return ir({ s: 'roturaForm' });
      }
      case 'contar': {
        const p = buscarProducto(datos.productos, { id: a.producto_id, nombre: a.nombre });
        return p ? ir({ s: 'recuento', id: p.id, alba: origen }) : flash('Ese producto todavía no está en este móvil');
      }
      case 'fecha': {
        const { tipo: _t, nombre, ...inicial } = a;
        const p = buscarProducto(datos.productos, { id: a.producto_id, nombre });
        if (!enTienda) return;
        return p ? ir({ s: 'fecha', id: p.id, inicial, alba: origen }) : flash('Ese producto todavía no está en este móvil');
      }
      case 'lote': {
        const { tipo: _t, nombre: _n, ...inicial } = a;
        return loteDe(a.lote) ? ir({ s: 'tarea', id: a.lote, inicial, alba: origen }) : flash('Eso ya está resuelto');
      }
      case 'relevo':
        return enTienda ? ir({ s: 'relevo', texto: a.texto, alba: origen }) : undefined;
      case 'anotar': {
        // The office may have changed it since Alba looked.
        const serie = datos.controles.find((x) => x.id === a.control)?.serie;
        const c = enTienda && controlesDe(datos, usuario.tienda_id!).find((x) => x.serie === serie);
        return c ? ir({ s: 'registroForm', control: c.id, valor: a.valor, alba: origen }) : flash('Ese control no está en este móvil');
      }
      case 'controles':
        return tiendaControles ? ir({ s: 'controles', tienda: tiendaControles }) : undefined;
      case 'recepcionar':
        return enTienda ? camara('albaran') : undefined;
      case 'buscar':
        listoParaLeer();
        return ir({ s: 'buscar' });
      case 'entregas':
        return ir({ s: 'hist' });
      default:
        setRev(({ cantidades: 'cant', caducidades: 'cad', reclamaciones: 'recl' } as const)[a.tipo]);
        return ir({ s: 'revisar' });
    }
  };

  // ---- Lists -----------------------------------------------------------------

  const fila = (e: Entrega): FilaRecepcion => {
    const st = estadoEntrega(e, datos);
    const cuando = e.cerrada_at ?? e.iniciada_at;
    return {
      id: e.id,
      proveedor: e.proveedor || (e.estado === 'por_leer' ? 'Recepción nueva' : 'Proveedor sin nombre'),
      albaran: e.numero,
      detalle: [!enTienda && datos.tiendas[e.tienda_id], e.lineas.length > 0 && lineasN(e.lineas.length)].filter(Boolean).join(' · '),
      estado: st.texto,
      tono: st.tono,
      hora: esHoy(cuando) ? hora(cuando) : diaTexto(cuando),
      onOpen: () => irEntrega(e.id),
    };
  };
  // Whatever is still open is today's work, whenever it was started.
  const deHoy = (e: Entrega) => abierta(e) || esHoy(e.cerrada_at ?? e.iniciada_at);
  const hoy = datos.entregas.filter(deHoy).map(fila);
  const anteriores = datos.entregas.filter((e) => !deHoy(e)).slice(0, 60).map(fila);
  // The forecast may be from before today's deliveries came in.
  const llegados = new Set(datos.entregas.filter((e) => esHoy(e.iniciada_at)).map((e) => e.proveedor.toLowerCase()));
  const esperadas = datos.esperadas.filter((e) => !llegados.has(e.proveedor.toLowerCase()));

  const SECCIONES: Partial<Record<Ruta['s'], Seccion>> = {
    lineas: 'recepcionar', form: 'recepcionar', datos: 'recepcionar',
    revisar: 'revisar', diferencia: 'revisar', tarea: 'revisar', fecha: 'revisar', caso: 'revisar',
    controles: 'controles', registro: 'controles', registroForm: 'controles',
    historico: 'historico',
    roturaOrigen: 'roturar', roturaForm: 'roturar', rotura: 'roturar',
  };
  const seccion: Seccion = ruta.s === 'camera' ? (ruta.mode === 'albaran' ? 'recepcionar' : 'roturar') : SECCIONES[ruta.s] ?? null;

  const mandaEn = (tienda: string) => usuario.oficina || (!!usuario.encargado && usuario.tienda_id === tienda);
  const controlesCount = (usuario.tienda_id ? rondaDe(datos, usuario.tienda_id).filter((t) => t.control.cada === 'dia' && faltan(t)).length : 0) || porMirar(datos).filter((r) => puedeMirar(usuario, r)).length;

  const porEnviar = sinEnviar(cola);
  const envio = cola.errores
    ? { texto: 'hay algo sin enviar', alerta: true }
    : !cola.online
      ? { texto: porEnviar ? `sin cobertura, ${porEnviar} por enviar` : 'sin cobertura', alerta: false }
      : cola.atascada && porEnviar
        ? { texto: `el servidor no responde, ${porEnviar} por enviar`, alerta: false }
        : null;

  // ---- Screens ---------------------------------------------------------------

  const landing = (
    <Landing
      usuario={usuario}
      envio={envio}
      hoy={hoy}
      ahora={avisos.filter((a) => a.porHacer)}
      onAhora={(a) => {
        leer([a.id]);
        irDestino(a.ir);
      }}
      cifras={usuario.oficina && datos.panel.length ? sumar(datos.panel.filter((f) => f.periodo === 'semana')) : undefined}
      onResumen={() => abrir({ s: 'semana' })}
      onRelevo={() => abrir({ s: 'relevo' })}
      notifCount={avisos.filter((a) => !leidos.has(a.id)).length}
      revisarCount={sinRevisar.length}
      roturaCount={datos.roturas.filter((r) => r.estado === 'pendiente').length}
      menu={wide}
      seccion={wide ? seccion : null}
      showAsk={ruta.s !== 'chat' && ruta.s !== 'charlas'}
      draft={draft}
      onDraft={setDraft}
      onSend={() => {
        alba.entrar();
        ir({ s: 'chat' });
        send(draft);
      }}
      onMenu={() => setMenu(true)}
      onAjustes={usuario.oficina ? () => abrir({ s: 'ajustes' }) : undefined}
      onNotif={() => setNotif(true)}
      onRecepcionar={() => {
        // The side menu stays on screen: a second tap must not restart the scan in hand.
        if (seccion === 'recepcionar') return;
        setAnalyzing(false);
        abrir({ s: 'camera', mode: 'albaran' });
      }}
      onRevisar={() => abrir({ s: 'revisar' })}
      onRoturar={() => abrir({ s: 'roturaOrigen' })}
      onRecepciones={() => abrir({ s: 'hist' })}
      onControles={tiendaControles && (usuario.oficina || controlesDe(datos, tiendaControles).length > 0) ? () => abrir({ s: 'controles', tienda: tiendaControles }) : undefined}
      controlesCount={controlesCount}
      onHistorico={
        usuario.oficina
          ? () => {
              setHistorico(historicoInicial());
              abrir({ s: 'historico' });
            }
          : undefined
      }
      onBuscar={() => {
        listoParaLeer();
        abrir({ s: 'buscar' });
      }}
    />
  );
  const recepciones = (onBack?: () => void) => (
    <Recepciones
      wide={wide}
      hoy={hoy}
      anteriores={anteriores}
      esperadas={esperadas}
      tab={tab}
      onTab={setTab}
      onBack={onBack}
      onScan={enTienda ? () => camara('albaran') : undefined}
    />
  );

  /** Null when what the screen was about is gone. */
  const pantalla = (): ReactNode => {
    switch (ruta.s) {
      case 'landing':
        return wide ? recepciones() : landing;

      case 'hist':
        return recepciones(volver);

      case 'ajustes':
        return (
          usuario.oficina && (
            <Ajustes onBack={volver} onEquipo={() => ir({ s: 'equipo' })} onProveedores={() => ir({ s: 'proveedores' })} onControles={() => ir({ s: 'controlesAjustes', tienda: tiendaControles })} onHecho={flash} />
          )
        );

      case 'historico':
        return usuario.oficina && <Historico filtro={historico} onFiltro={setHistorico} onBack={volver} onRecepcion={irEntrega} onDescargar={() => ir({ s: 'descargar', tienda: historico.tienda_id })} />;

      case 'descargar':
        return (usuario.oficina || (!!ruta.tienda && mandaEn(ruta.tienda))) && <Descargar paquete={ruta.paquete} tienda={ruta.tienda} onBack={volver} onHecho={flash} />;

      case 'controles': {
        const { tienda } = ruta;
        return (
          <Controles
            key={tienda}
            tienda={tienda}
            onTienda={(t) => sustituir({ s: 'controles', tienda: t })}
            onBack={volver}
            onAnotar={tienda === usuario.tienda_id ? (control) => ir({ s: 'registroForm', control }) : undefined}
            onRegistro={(id) => ir({ s: 'registro', id })}
            onCerrada={
              mandaEn(tienda)
                ? (dia) => {
                    void fuente.hacer('marcar_cierre', { p: { tienda_id: tienda, dia, cerrada: true } });
                    flash('Anotado: ese día no abrió la tienda');
                  }
                : undefined
            }
            onDescargar={mandaEn(tienda) ? () => ir({ s: 'descargar', paquete: 'inspeccion', tienda }) : undefined}
            onPreparar={usuario.oficina ? () => ir({ s: 'controlesAjustes', tienda }) : undefined}
          />
        );
      }

      case 'controlesAjustes':
        return usuario.oficina && <ControlesAjustes key={ruta.tienda} tienda={ruta.tienda} onTienda={(tienda) => sustituir({ s: 'controlesAjustes', tienda })} onBack={volver} onHecho={flash} />;

      case 'registroForm': {
        const c = datos.controles.find((x) => x.id === ruta.control);
        const corrige = datos.registros.find((r) => r.id === ruta.corrige);
        if (!c || (ruta.corrige && !corrige)) return null;
        const misma = new Set(datos.controles.filter((x) => x.serie === c.serie).map((x) => x.id));
        return (
          <RegistroForm
            key={`${c.id} ${ruta.corrige ?? ''}`}
            control={c}
            entrega={ruta.entrega ? entregaDe(ruta.entrega) : undefined}
            inicial={ruta.valor}
            corrige={corrige}
            ultimo={valen(datos.registros.filter((r) => misma.has(r.control_id))).sort((a, b) => a.ocurrido_at.localeCompare(b.ocurrido_at)).at(-1)}
            onBack={volver}
            onSave={(a) => {
              if (ruta.alba) alba.hecha(ruta.alba);
              const id = crypto.randomUUID();
              void fuente.hacer('guardar_registro', { p: { id, control_id: c.id, entrega_id: ruta.entrega ?? null, corrige: ruta.corrige ?? null, ...a, at: new Date().toISOString() } });
              if (corrige) {
                // The one it puts right is now part of this one's history.
                quitar(['registroForm', 'registro']);
                ir({ s: 'registro', id });
              } else volver();
              flash(corrige ? 'Corregido: se conservan los dos' : a.bien ? 'Anotado' : 'Anotado: lo revisará el encargado o la oficina');
            }}
          />
        );
      }

      case 'registro': {
        const r = datos.registros.find((x) => x.id === ruta.id);
        if (!r) return null;
        const serie = datos.controles.find((c) => c.id === r.control_id)?.serie;
        const vigente = controlesDe(datos, r.tienda_id).find((c) => c.serie === serie);
        const corregido = datos.registros.some((x) => x.corrige === r.id);
        return (
          <Registro
            key={r.id}
            registro={r}
            onBack={volver}
            onCorregir={!corregido && puedeCorregir(usuario, r) ? () => ir({ s: 'registroForm', control: r.control_id, corrige: r.id }) : undefined}
            onRepetir={vigente && r.tienda_id === usuario.tienda_id ? () => ir({ s: 'registroForm', control: vigente.id, ...(r.entrega_id && { entrega: r.entrega_id }) }) : undefined}
            onMirado={
              puedeMirar(usuario, r)
                ? (nota) => {
                    void fuente.hacer('revisar_registro', { registro: r.id, nota });
                    volver();
                    flash('Revisado');
                  }
                : undefined
            }
            onRecepcion={irEntrega}
          />
        );
      }

      case 'equipo':
        return usuario.oficina && <Equipo onBack={volver} onHecho={flash} />;

      case 'proveedores':
        return usuario.oficina && <Proveedores onBack={volver} onHecho={flash} />;

      case 'cola':
        return <Cola onBack={volver} />;

      case 'chat':
        return (
          <Chat
            usuario={usuario}
            charla={alba.activa}
            thinking={!!alba.activa && alba.pensando.has(alba.activa.id)}
            draft={draft}
            onDraft={setDraft}
            onSend={send}
            onReintentar={alba.reintentar}
            onNueva={() => alba.elegir(null)}
            onCharlas={() => ir({ s: 'charlas' })}
            onBack={volver}
            onFicha={irFicha}
            onAccion={(a, turno, accion) => alba.activa && irAccion(a, { charla: alba.activa.id, turno, accion })}
          />
        );

      case 'charlas': {
        const abrirCharla = (id: string | null) => {
          alba.elegir(id);
          ir({ s: 'chat' });
        };
        return (
          <Charlas
            charlas={alba.charlas}
            onAbrir={abrirCharla}
            onNueva={() => abrirCharla(null)}
            onFijar={alba.fijar}
            onBorrar={alba.borrar}
            onBack={volver}
          />
        );
      }

      case 'camera': {
        const { mode } = ruta;
        const meta = {
          albaran: ['Albarán', 'Una foto por página'],
          'rotura-ean': ['EAN del producto', 'Rotura en balda'],
          'rotura-albaran': ['Albarán del conductor', 'Rotura en entrega'],
        }[mode];
        return (
          <Camera
            key={mode}
            mode={mode}
            title={meta[0]}
            subtitle={meta[1]}
            analyzing={analyzing}
            onBack={() => {
              intento.current += 1;
              volver();
            }}
            onShoot={(photo) => void shoot(photo)}
            onPaginas={mode === 'albaran' ? (fotos) => void empezar(fotos) : undefined}
            onCodigo={mode === 'rotura-ean' ? (codigo, foto) => void shoot(foto, codigo) : undefined}
            onManual={() => {
              if (mode === 'albaran') void empezar([]);
              else {
                prepararRotura({ origen: mode === 'rotura-ean' ? 'balda' : 'conductor', porNombrar: true });
                sustituir({ s: 'roturaForm' });
              }
            }}
          />
        );
      }

      case 'lineas': {
        const e = entregaDe(ruta.id);
        if (!e || !abierta(e)) return null;
        return (
          <Lineas
            entrega={e}
            onBack={volver}
            onToggleFlag={() => toggleFlag(e)}
            onLinea={(linea) => ir({ s: 'form', id: e.id, linea })}
            onNueva={() => ir({ s: 'form', id: e.id, linea: crypto.randomUUID() })}
            onDatos={() => ir({ s: 'datos', id: e.id })}
            onAceptar={(ids) => void aceptar(e.id, ids)}
            onRotura={() => roturaDescarga(e)}
            onControl={(control) => ir({ s: 'registroForm', control, entrega: e.id })}
            onRegistro={(id) => ir({ s: 'registro', id })}
            onDescartar={() => {
              void fuente.editar(e.id, () => ({ estado: 'descartada' }));
              inicio();
              flash('Recepción descartada');
            }}
            onClose={() => void cerrar(e)}
          />
        );
      }

      case 'datos': {
        const e = entregaDe(ruta.id);
        if (!e || !abierta(e)) return null;
        return (
          <DatosAlbaran
            entrega={e}
            onBack={volver}
            onSave={(d) => {
              void fuente.editar(e.id, () => d);
              volver();
            }}
          />
        );
      }

      case 'form': {
        const e = entregaDe(ruta.id);
        if (!e || !abierta(e)) return null;
        const linea = e.lineas.find((l) => l.id === ruta.linea);
        return (
          <LineaForm
            key={ruta.linea}
            entrega={e}
            linea={linea ?? { ...lineaVacia(), id: ruta.linea }}
            nueva={!linea}
            onBack={volver}
            onToggleFlag={() => toggleFlag(e)}
            onRotura={(l) => {
              void guardarLineas(e.id, (x) => (x.id === l.id ? { ...l, danado: x.danado } : x));
              roturaDescarga(e, l);
            }}
            onSave={(l) => {
              // Writing lines by hand means not waiting for the photo to be read.
              void fuente.editar(e.id, (x) => ({
                estado: 'en_curso',
                lineas: x.lineas.some((y) => y.id === l.id) ? x.lineas.map((y) => (y.id === l.id ? l : y)) : [...x.lineas, l],
              }));
              volver();
              const diff = l.contado! - l.esperado;
              flash(diff === 0 ? 'Línea guardada' : `Guardada con incidencia de ${cajasN(Math.abs(diff))}`);
            }}
          />
        );
      }

      case 'revisar':
        return (
          <Revisar
            datos={datos}
            oficina={usuario.oficina}
            kind={rev}
            onKind={setRev}
            onBack={volver}
            onDiferencia={irDiferencia}
            onRecepcion={irEntrega}
            onLote={(id) => ir({ s: 'tarea', id })}
            onNinguna={(vs) => {
              for (const v of vs) void responder(v, { cuantas: 0, en: 'cajas', que: 'nada', descuento: null, entidad: '' });
              flash('Anotado: no queda ninguna');
            }}
            onFecha={
              enTienda
                ? () => {
                    listoParaLeer();
                    ir({ s: 'buscar', fecha: true });
                  }
                : undefined
            }
            onCaso={(id) => ir({ s: 'caso', id })}
          />
        );

      case 'tarea': {
        const v = loteDe(ruta.id);
        const { alba: origen, inicial } = ruta;
        return (
          v && (
            <Tarea
              key={v.clave}
              lote={v}
              descuento={datos.ajustes.descuento}
              entidad={datos.tareas.filter((t) => t.accion === 'donar' && t.entidad).sort((a, b) => a.hecha_at!.localeCompare(b.hecha_at!)).at(-1)?.entidad ?? ''}
              inicial={inicial && { cuantas: inicial.cuantas, en: inicial.en ?? undefined, que: inicial.que ?? undefined, descuento: inicial.descuento }}
              onBack={volver}
              onProducto={v.producto_id ? () => irProducto(v.producto_id!) : undefined}
              onSave={(r) => {
                if (origen && r.cuantas !== null) alba.hecha(origen);
                void responder(v, r);
                volver();
                flash(
                  r.cuantas === null
                    ? 'Lo dejamos para otro momento'
                    : r.cuantas && r.que === 'rebajar'
                      ? `Anotado: ponle el −${r.descuento} %. Mañana te preguntamos cuántas quedan`
                      : 'Anotado',
                );
              }}
            />
          )
        );
      }

      case 'fecha': {
        const p = buscarProducto(datos.productos, { id: ruta.id });
        const { alba: origen, inicial } = ruta;
        return (
          p &&
          enTienda && (
            <Fecha
              producto={p}
              uds_caja={udsCajaDe(datos, p)}
              inicial={inicial}
              onBack={volver}
              onSave={(f) => {
                if (origen) alba.hecha(origen);
                const id = crypto.randomUUID();
                void fuente.hacer('guardar_lote', { p: { id, ...señaDe(p), ...f, ocurrido_at: new Date().toISOString() } });
                quitar(['fecha', 'sinFicha', 'buscar']);
                // Already past its date: what is done with it cannot wait.
                if (f.caducidad < hoyIso()) ir({ s: 'tarea', id });
                flash(`Apuntado · ${medida(f.cuantas, f.en)}`);
              }}
            />
          )
        );
      }

      case 'relevo': {
        const { alba: origen, texto } = ruta;
        return (
          enTienda && (
            <Relevo
              inicial={texto}
              onBack={volver}
              onVisto={(ids) => {
                for (const relevo of ids) void fuente.hacer('ver_relevo', { relevo });
                flash('Marcada como vista');
              }}
              onSave={(nota) => {
                if (origen) alba.hecha(origen);
                void fuente.hacer('guardar_relevo', { p: { id: crypto.randomUUID(), texto: nota, ocurrido_at: new Date().toISOString() } });
                volver();
                flash('Nota dejada para el siguiente turno');
              }}
            />
          )
        );
      }

      case 'semana':
        return (
          usuario.oficina && (
            <Semana
              datos={datos}
              inicial={ruta.anterior ? 'anterior' : 'semana'}
              onBack={volver}
              onReclamaciones={() => {
                setRev('recl');
                ir({ s: 'revisar' });
              }}
            />
          )
        );

      case 'caso': {
        const c = datos.casos.find((x) => x.id === ruta.id);
        return (
          c && (
            <Reclamacion
              // New figures bring a new text: the old one must not be sent.
              key={c.id + c.estado + c.importe + c.asunto + (c.respuesta?.at ?? '')}
              caso={c}
              onBack={volver}
              onHecho={flash}
              onConfirmar={(linea) => ir({ s: 'diferencia', id: c.entrega_id, linea })}
              onRecepcion={() => irEntrega(c.entrega_id)}
            />
          )
        );
      }

      case 'buscar': {
        const { unir, fecha } = ruta;
        return (
          <Buscar
            key={unir ?? ''}
            para={fecha ? 'Apuntar una caducidad' : undefined}
            datos={datos}
            unir={unir}
            leyendo={analyzing}
            onBack={volver}
            yaLeido={yaLeido.current}
            onLeer={(photo, leido) => void buscarConCamara(photo, leido)}
            onProducto={(id) => {
              const p = buscarProducto(datos.productos, { id });
              if (unir && p) {
                void fuente.hacer('guardar_producto', { p: { ...señaDe(p), nuevo_ean: unir, fotos: [] } });
                // Back to the search the barcode came from, not to its "no sheet" screen.
                quitar(['buscar']);
                quitar(['sinFicha']);
                flash(`EAN unido a ${p.nombre}`);
              }
              ir({ s: fecha ? 'fecha' : 'producto', id });
            }}
            onRecepcion={irEntrega}
            onSinFicha={(ean) => ir({ s: 'sinFicha', ean, ...(fecha && { fecha }) })}
          />
        );
      }

      case 'sinFicha': {
        const { ean, fecha } = ruta;
        return (
          <SinFicha
            ean={ean}
            onBack={volver}
            onCrear={(nombre, foto) => {
              void fuente.hacer('guardar_producto', { p: { producto_id: null, ean, nombre, formato: '', nuevo_ean: null, fotos: foto ? [foto] : [] } });
              quitar(['sinFicha']);
              ir({ s: fecha ? 'fecha' : 'producto', id: `clave:${ean}` });
              flash('Ficha creada');
            }}
            onUnir={() => ir({ s: 'buscar', unir: ean })}
            onRepetir={() => {
              listoParaLeer();
              sustituir({ s: 'buscar' });
            }}
          />
        );
      }

      case 'producto': {
        const p = buscarProducto(datos.productos, { id: ruta.id });
        return (
          p && (
            <Producto
              key={p.id}
              datos={datos}
              producto={p}
              onBack={volver}
              onRecepcion={irEntrega}
              onDiferencia={decide ? irDiferencia : undefined}
              onLote={(id) => ir({ s: 'tarea', id })}
              onAbrirRotura={(id) => ir({ s: 'rotura', id })}
              onFecha={enTienda ? () => ir({ s: 'fecha', id: p.id }) : undefined}
              onRecuento={enTienda ? () => ir({ s: 'recuento', id: p.id }) : undefined}
              onRotura={
                enTienda
                  ? () => {
                      prepararRotura({ origen: 'balda', producto_id: p.id, nombre: p.nombre, ean: p.eans[0] ?? '', sub: p.eans[0] ? `EAN ${p.eans[0]}` : 'Sin EAN' });
                      ir({ s: 'roturaForm' });
                    }
                  : undefined
              }
            />
          )
        );
      }

      case 'recepcion': {
        const e = entregaDe(ruta.id);
        if (!e) return <Archivada key={ruta.id} id={ruta.id} datos={datos} onBack={volver} onProducto={irProducto} />;
        return (
          <Recepcion
            datos={datos}
            entrega={e}
            onBack={volver}
            onProducto={irProducto}
            onDiferencia={decide ? irDiferencia : undefined}
            onRegistro={(id) => ir({ s: 'registro', id })}
            onRotura={
              e.tienda_id === usuario.tienda_id && e.estado === 'cerrada'
                ? () => {
                    prepararRotura({ origen: 'conductor', entrega: e, sub: lineasN(e.lineas.length) });
                    ir({ s: 'roturaForm' });
                  }
                : undefined
            }
          />
        );
      }

      case 'diferencia': {
        const entrega = entregaDe(ruta.id);
        const linea = entrega?.lineas.find((l) => l.id === ruta.linea);
        if (!decide || !entrega || !linea || !porRevisar(entrega, linea)) return null;
        const d = { entrega, linea };
        const { producto_id } = linea;
        return (
          <Diferencia
            key={linea.id}
            diferencia={d}
            onBack={volver}
            onProducto={producto_id ? () => irProducto(producto_id) : undefined}
            onRotura={entrega.tienda_id === usuario.tienda_id ? () => roturaDiferencia(d) : undefined}
            onSave={(resultado, real) => {
              void fuente.hacer('revisar_linea', { linea: linea.id, resultado, hay: resultado === 'corregida' ? real : null, rotas: 0 });
              volver();
              flash(
                resultado === 'reclamada'
                  ? 'Revisada · se reclama al proveedor'
                  : resultado === 'corregida'
                    ? `Cantidad corregida a ${cajasN(real)}`
                    : 'Revisada · queda anotado',
              );
            }}
          />
        );
      }

      case 'recuento': {
        const p = buscarProducto(datos.productos, { id: ruta.id });
        return (
          p && (
            <Recuento
              producto={p}
              uds_caja={udsCajaDe(datos, p)}
              onBack={volver}
              onSave={(cajas, en) => {
                if (ruta.alba) alba.hecha(ruta.alba);
                void fuente.hacer('guardar_recuento', { p: { id: crypto.randomUUID(), ...señaDe(p), cajas, en, ocurrido_at: new Date().toISOString() } });
                volver();
                flash(`Recuento guardado · ${medida(cajas, en)}`);
              }}
            />
          )
        );
      }

      case 'roturaOrigen':
        return (
          <RoturaOrigen
            roturas={datos.roturas}
            registrar={enTienda}
            onBack={volver}
            onEan={() => camara('rotura-ean')}
            onAlbaran={() => camara('rotura-albaran')}
            onRotura={(id) => ir({ s: 'rotura', id })}
          />
        );

      case 'rotura': {
        const r = datos.roturas.find((x) => x.id === ruta.id);
        return (
          r && (
            <Rotura
              datos={datos}
              rotura={r}
              onBack={volver}
              onProducto={irProducto}
              onRecepcion={irEntrega}
              onDecidir={
                puedeAprobar(usuario, r)
                  ? (aprobar) => {
                      void fuente.hacer('decidir_rotura', { rotura: r.id, aprobar });
                      volver();
                      flash(aprobar ? 'Rotura aprobada' : 'Rotura rechazada');
                    }
                  : undefined
              }
            />
          )
        );
      }

      case 'roturaForm': {
        if (!rotura) return null;
        const { producto_id } = rotura;
        return (
          <RoturaForm
            b={rotura}
            onCambiar={(c) => setRotura((r) => r && { ...r, ...c })}
            onProducto={producto_id ? () => irProducto(producto_id) : undefined}
            onBack={volver}
            onSave={() => void saveRotura()}
          />
        );
      }
    }
  };

  const vista = pantalla();
  const vacia = !vista;
  useAtras(vacia ? volver : undefined);
  useEffect(() => {
    // Closed, settled or no longer kept on this phone while it was on screen.
    if (!vacia) return;
    const id = window.setTimeout(volver, 1500);
    return () => window.clearTimeout(id);
  }, [vacia, ruta, volver]);

  return (
    <Shell franja={franja}>
      {wide ? (
        <div style={{ height: '100%', display: 'flex' }}>
          <div style={{ width: MENU_WIDTH, flexShrink: 0, boxSizing: 'border-box', borderRight: '1px solid var(--border)' }}>{landing}</div>
          {/* The camera covers this pane, not the menu. */}
          <div style={{ flex: 1, minWidth: 0, position: 'relative' }}>
            <Column full={ruta.s === 'landing' || ruta.s === 'hist'}>{vista}</Column>
          </div>
        </div>
      ) : (
        <Column>{vista}</Column>
      )}

      {notif && (
        <NotifSheet
          wide={wide}
          avisos={avisos}
          leidos={leidos}
          onAbrir={(a) => {
            leer([a.id]);
            irDestino(a.ir);
          }}
          onLeer={() => leer(avisos.map((a) => a.id))}
          onClose={closeAll}
        />
      )}
      {menu && (
        <MenuSheet
          wide={wide}
          usuario={usuario}
          pending={porEnviar}
          onCola={() => irDestino({ s: 'cola' })}
          onClose={closeAll}
          onLogout={() => onLogout(porEnviar)}
        />
      )}
      {toast && <Toast message={toast} />}
    </Shell>
  );
}
