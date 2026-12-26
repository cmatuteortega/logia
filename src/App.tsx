import { useCallback, useEffect, useRef, useState } from 'react';
import Shell, { Column, useWide } from './components/Shell';
import { MENU_WIDTH, MenuSheet, NotifSheet, Toast } from './components/overlays';
import Login from './screens/Login';
import Landing, { type Seccion } from './screens/Landing';
import Chat from './screens/Chat';
import Camera, { type CamMode } from './screens/Camera';
import Lineas from './screens/Lineas';
import LineaForm from './screens/LineaForm';
import RoturaOrigen from './screens/RoturaOrigen';
import RoturaForm, { IMPUTA, type RoturaOrigenTipo } from './screens/RoturaForm';
import Revisar, { type RevKind } from './screens/Revisar';
import Recepciones, { type FilaRecepcion, type RecepcionesTab } from './screens/Recepciones';
import Buscar from './screens/Buscar';
import Producto from './screens/Producto';
import Recepcion from './screens/Recepcion';
import Diferencia from './screens/Diferencia';
import Recuento from './screens/Recuento';
import SinFicha from './screens/SinFicha';
import { ALBARAN, HOY, LINEAS, MOTIVOS, cajasN, type LineaEstado } from './data/fixtures';
import {
  buscarEan,
  diferencias,
  estadoRecepcion,
  nombreProducto,
  porRevisar,
  RECIENTES,
  type Diferencia as TDiferencia,
} from './data/demo';
import { useDemo } from './hooks/useDemo';
import { useRutas } from './hooks/useRutas';
import { logout, restoreSession, type Usuario } from './services/auth';
import {
  askAssistant,
  closeAlbaran as closeAlbaranSvc,
  pendingCount,
  saveLinea as saveLineaSvc,
  saveRotura as saveRoturaSvc,
  scanAlbaran,
  scanEan,
  scanEtiqueta,
  type Albaran,
  type AssistantTurn,
} from './services/reception';

const NOTIF_COUNT = 3;
const SHOW_SYNC = true;
const QUEUED_BASE = 3;
const MIN_ANALYZING_MS = 900;

const freshLineas = (): LineaEstado[] => LINEAS.map((l) => ({ ...l, done: false, real: l.esperado }));

/** Session gate. Logging out unmounts the dock, so nothing on screen (chat, lines,
 *  photos) carries over to the next employee; the upload queue does survive. */
export default function App() {
  const [usuario, setUsuario] = useState<Usuario | null>(restoreSession);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => setNotice(null), 2800);
    return () => window.clearTimeout(id);
  }, [notice]);

  if (usuario) {
    return (
      <Dock
        usuario={usuario}
        onLogout={() => {
          logout();
          setUsuario(null);
          setNotice(`Sesión cerrada · ${QUEUED_BASE + pendingCount()} recepciones siguen en cola`);
        }}
      />
    );
  }
  return (
    <Shell>
      <Login
        onLogin={(u) => {
          setNotice(null);
          setUsuario(u);
        }}
      />
      {notice && <Toast message={notice} />}
    </Shell>
  );
}

type Rotura = {
  origen: RoturaOrigenTipo;
  /** Product id, when the breakage is about one. */
  producto?: string;
  albaran?: string;
  titulo: string;
  sub: string;
  foto: string | null;
  motivo: string;
  cajas: number;
  observaciones: string;
  /** Set when it settles a difference: those boxes never entered the count. */
  diferencia?: TDiferencia;
};

function Dock({ usuario, onLogout }: { usuario: Usuario; onLogout: () => void }) {
  const wide = useWide();
  const { ruta, ir, volver, inicio, abrir, sustituir, quitar } = useRutas();
  const demo = useDemo();
  const { datos } = demo;
  const [analyzing, setAnalyzing] = useState(false);

  // The reception in hand. It joins the demo data when it is closed.
  const [enCurso, setEnCurso] = useState(true);
  const [albaran, setAlbaran] = useState<Albaran>(ALBARAN);
  const [albaranFoto, setAlbaranFoto] = useState<string | null>(null);
  const [lineas, setLineas] = useState<LineaEstado[]>(freshLineas);
  const [sample, setSample] = useState(true);
  const [labelRead, setLabelRead] = useState<Record<number, boolean>>({});
  const [active, setActive] = useState(0);
  const [palets, setPalets] = useState(1);
  const [labelPhotos, setLabelPhotos] = useState<Record<number, string>>({});
  const [flag, setFlag] = useState(false);

  const [rev, setRev] = useState<RevKind>('cant');
  const [tab, setTab] = useState<RecepcionesTab>('hoy');
  const [rotura, setRotura] = useState<Rotura | null>(null);

  const [draft, setDraft] = useState('');
  const [chat, setChat] = useState<AssistantTurn[]>([]);
  const [thinking, setThinking] = useState(false);

  const [notif, setNotif] = useState(false);
  const [menu, setMenu] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);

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

  const line = lineas[active];
  const done = lineas.filter((l) => l.done).length;
  const pend = lineas.length - done;
  const sinRevisar = diferencias(datos).filter((d) => porRevisar(d.linea));

  // ---- Moving between sheets -------------------------------------------------

  const irProducto = (id: string) => ir({ s: 'producto', id });
  const irRecepcion = (albaranId: string) => ir({ s: 'recepcion', albaran: albaranId });
  const irDiferencia = (d: TDiferencia) =>
    ir({ s: 'diferencia', albaran: d.recepcion.albaran, producto: d.linea.producto });

  /** Where a barcode leads: its product, or the screen that offers to create it. */
  const irEan = (ean: string, sustituye = false) => {
    const p = buscarEan(datos, ean);
    (sustituye ? sustituir : ir)(p ? { s: 'producto', id: p.id } : { s: 'sinFicha', ean });
  };

  // ---- Reception -------------------------------------------------------------

  const camara = (mode: CamMode, ean?: string) => {
    setAnalyzing(false);
    ir({ s: 'camera', mode, ean });
  };

  const startRecepcion = () => camara('albaran');

  /** Reads a barcode and says so when nothing usable came back. */
  const leerEan = async (photo: string | null, fallback: string) => {
    const res = await scanEan(photo, { ean: fallback, nombre: 'Granada Mollar 5 kg' });
    if (res.source === 'fixture') flash('Lectura de ejemplo · no se ha leído ningún código');
    else if (!res.ean) flash('No se ha podido leer el código');
    return res;
  };

  const shoot = async (photo: string | null) => {
    if (ruta.s !== 'camera') return;
    const { mode, ean } = ruta;
    setAnalyzing(true);
    const started = Date.now();
    const settle = async () => {
      const wait = MIN_ANALYZING_MS - (Date.now() - started);
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      setAnalyzing(false);
    };

    if (mode === 'albaran') {
      const res = await scanAlbaran(photo);
      setSample(res.source === 'fixture');
      setAlbaran(res.albaran);
      setAlbaranFoto(photo);
      setPalets(parseInt(res.albaran.palets, 10) || 1);
      setLineas(res.lineas.map((l) => ({ ...l, done: false, real: l.esperado })));
      setLabelPhotos({});
      setLabelRead({});
      setFlag(false);
      setActive(0);
      setEnCurso(true);
      await settle();
      sustituir({ s: 'lineas' });
      return;
    }
    if (mode === 'etiqueta') {
      const res = await scanEtiqueta(photo, line);
      setLineas((ls) =>
        ls.map((l, i) => (i === active ? { ...l, ean: res.ean, lote: res.lote, cad: res.cad } : l)),
      );
      setLabelRead((m) => ({ ...m, [active]: res.source === 'gemini' }));
      if (photo) setLabelPhotos((m) => ({ ...m, [active]: photo }));
      await settle();
      sustituir({ s: 'form' });
      return;
    }
    if (mode === 'ficha' && ean) {
      const res = await leerEan(photo, ean);
      await settle();
      demo.crearProducto(ean, res.nombre || 'Producto sin nombre', photo);
      quitar(['camera', 'sinFicha']);
      irProducto(ean);
      return;
    }
    if (mode === 'rotura-ean') {
      const res = await leerEan(photo, RECIENTES.productos[0]);
      await settle();
      if (!res.ean) return;
      const p = buscarEan(datos, res.ean);
      if (p) {
        prepararRotura({ origen: 'balda', producto: p.id, titulo: p.nombre, sub: `EAN ${p.ean}`, foto: photo });
        sustituir({ s: 'roturaForm' });
      } else irEan(res.ean, true);
      return;
    }
    await settle();
    prepararRotura({
      origen: 'conductor',
      albaran: albaran.numero,
      titulo: `${albaran.numero} · ${albaran.proveedorCorto}`,
      sub: `Transportista ${albaran.transportista ?? 'Logifrío'} · ${lineas.length} líneas`,
      foto: photo,
    });
    sustituir({ s: 'roturaForm' });
  };

  const buscarConCamara = async (photo: string | null) => {
    setAnalyzing(true);
    const res = await leerEan(photo, RECIENTES.productos[0]);
    setAnalyzing(false);
    if (res.ean) irEan(res.ean);
  };

  const stepCajas = (d: number) =>
    setLineas((ls) => ls.map((l, i) => (i === active ? { ...l, real: Math.max(0, l.real + d) } : l)));

  const saveLinea = () => {
    const diff = line.real - line.esperado;
    void saveLineaSvc({
      albaran: albaran.numero,
      linea: line.name,
      esperado: line.esperado,
      real: line.real,
      foto: labelPhotos[active] ?? null,
    });
    setLineas((ls) => ls.map((l, i) => (i === active ? { ...l, done: true } : l)));
    volver();
    flash(diff === 0 ? 'Línea confirmada · en cola de subida' : `Confirmada con incidencia de ${cajasN(Math.abs(diff))}`);
  };

  const cerrar = () => {
    void closeAlbaranSvc({ albaran: albaran.numero, pendientes: pend, palets });
    demo.cerrarRecepcion(albaran, lineas, palets, usuario.nombre, albaranFoto);
    setEnCurso(false);
    inicio();
    flash(
      pend === 0
        ? `Albarán cerrado · ${lineas.length} líneas guardadas`
        : `Albarán guardado con ${pend} líneas sin escanear`,
    );
  };

  const toggleFlag = () => {
    if (!flag) flash('Recepción marcada para el responsable');
    setFlag(!flag);
  };

  // ---- Breakages -------------------------------------------------------------

  const prepararRotura = (r: Pick<Rotura, 'origen' | 'titulo' | 'sub' | 'foto'> & Partial<Rotura>) =>
    setRotura({ motivo: MOTIVOS[1], cajas: 1, observaciones: '', ...r });

  const roturaDescarga = () => {
    prepararRotura({
      origen: 'descarga',
      producto: buscarEan(datos, line.ean)?.id,
      albaran: albaran.numero,
      titulo: line.name,
      sub: [line.ean && `EAN ${line.ean}`, line.lote && `lote ${line.lote}`].filter(Boolean).join(' · '),
      foto: null,
    });
    ir({ s: 'roturaForm' });
  };

  const roturaProducto = (id: string, diferencia?: TDiferencia) => {
    const p = datos.productos.find((x) => x.id === id);
    if (!p) return;
    prepararRotura({
      origen: diferencia ? 'conductor' : 'balda',
      producto: id,
      albaran: diferencia?.recepcion.albaran,
      titulo: p.nombre,
      sub: p.ean ? `EAN ${p.ean}` : 'Sin EAN',
      foto: null,
      cajas: diferencia ? diferencia.linea.esperado - diferencia.linea.real : 1,
      diferencia,
    });
    ir({ s: 'roturaForm' });
  };

  const saveRotura = () => {
    if (!rotura) return;
    void saveRoturaSvc({
      origen: rotura.origen,
      producto: rotura.titulo,
      motivo: rotura.motivo,
      cajas: rotura.cajas,
      observaciones: rotura.observaciones,
      foto: rotura.foto,
    });
    // While unloading, the line's own count already says what came in.
    demo.registrarRotura(
      {
        producto: rotura.producto,
        albaran: rotura.albaran,
        cajas: rotura.cajas,
        motivo: rotura.motivo,
        imputa: IMPUTA[rotura.origen],
      },
      !rotura.diferencia && rotura.origen !== 'descarga',
    );
    if (rotura.diferencia) demo.resolver(rotura.diferencia.recepcion.albaran, rotura.diferencia.linea, 'rotura');
    quitar(['roturaForm', 'roturaOrigen', 'diferencia']);
    flash('Rotura registrada · pendiente de aprobación');
  };

  // ---- Assistant -------------------------------------------------------------

  const send = async (text: string) => {
    const q = text.trim();
    ir({ s: 'chat' });
    if (!q) return;
    const history = chat;
    setChat([...history, { role: 'user', text: q }]);
    setDraft('');
    closeAll();
    setThinking(true);
    const estado = (l: LineaEstado) =>
      l.done ? `recibidas ${l.real} de ${l.esperado}` : `${l.esperado} previstas, sin escanear`;
    const context = [
      enCurso
        ? `Albarán en curso: ${albaran.numero} de ${albaran.proveedor}, ${lineas.length} líneas, ${done} escaneadas, ${pend} pendientes.${sample ? ' Es un albarán de ejemplo.' : ''}`
        : 'No hay ningún albarán en curso.',
      ...(enCurso
        ? [
            `Líneas del albarán en curso: ${lineas.map((l) => `${l.name} (${estado(l)}${l.lote ? `, lote ${l.lote}` : ''}${l.cad ? `, cad. ${l.cad}` : ''})`).join('; ')}.`,
          ]
        : []),
      'Otros datos del muelle (de ejemplo, no del albarán en curso):',
      `Discrepancias sin revisar: ${sinRevisar.length}${sinRevisar.length ? ` (${sinRevisar.map((d) => `${nombreProducto(datos, d.linea.producto)}, ${d.linea.real} de ${d.linea.esperado} en ${d.recepcion.albaran}`).join('; ')})` : ''}.`,
      `Cajas en almacén según la app: ${datos.productos.map((p) => `${p.nombre} ${p.cajas}`).join('; ')}.`,
      `Caducidades cortas: Mango Kent L-2258 en 4 días (12 cajas), Plátano Canario L-2251 en 6 días (18 cajas).`,
      `Roturas: ${datos.roturas.map((r) => `${r.producto ? nombreProducto(datos, r.producto) : r.albaran} ${cajasN(r.cajas)}, imputa ${r.imputa}, ${r.estado.toLowerCase()}`).join('; ')}.`,
      `Cola de subida sin cobertura: ${QUEUED_BASE + pendingCount()} recepciones.`,
    ].join('\n');
    const reply = await askAssistant(usuario, q, context, history);
    setChat((c) => [...c, reply]);
    setThinking(false);
  };

  // ---- Screens ---------------------------------------------------------------

  const hoy: FilaRecepcion[] = [
    ...(enCurso
      ? [
          {
            proveedor: albaran.proveedorCorto,
            albaran: albaran.numero,
            detalle: `${lineas.length} líneas`,
            estado: 'En curso',
            tono: 'activo' as const,
            hora: '12:31',
            onOpen: () => ir({ s: 'lineas' }),
          },
        ]
      : []),
    ...datos.recepciones
      .filter((r) => r.dia === HOY)
      .map((r) => {
        const e = estadoRecepcion(r, datos);
        return {
          proveedor: r.proveedor,
          albaran: r.albaran,
          detalle: r.lineas.length === 1 ? '1 línea' : `${r.lineas.length} líneas`,
          estado: e.texto,
          tono: e.tono,
          hora: r.hora,
          onOpen: () => irRecepcion(r.albaran),
        };
      }),
  ];

  const camMeta: Record<CamMode, { title: string; sub: string }> = {
    albaran: { title: 'Albarán', sub: 'Paso 1 · una sola foto' },
    etiqueta: { title: line.name, sub: `Línea ${active + 1} de ${lineas.length}` },
    'rotura-ean': { title: 'EAN del producto', sub: 'Rotura en balda' },
    'rotura-albaran': { title: 'Albarán del conductor', sub: 'Rotura en entrega' },
    ficha: { title: 'Etiqueta del producto', sub: 'Ficha nueva' },
  };

  const seccion: Seccion =
    ruta.s === 'lineas' || ruta.s === 'form' || (ruta.s === 'camera' && (ruta.mode === 'albaran' || ruta.mode === 'etiqueta'))
      ? 'recepcionar'
      : ruta.s === 'revisar' || ruta.s === 'diferencia'
        ? 'revisar'
        : ruta.s === 'roturaOrigen' ||
            ruta.s === 'roturaForm' ||
            (ruta.s === 'camera' && (ruta.mode === 'rotura-ean' || ruta.mode === 'rotura-albaran'))
          ? 'roturar'
          : null;

  const landing = (
    <Landing
      usuario={usuario}
      hoy={hoy}
      notifCount={NOTIF_COUNT + (SHOW_SYNC ? 1 : 0)}
      revisarCount={sinRevisar.length}
      roturaCount={datos.roturas.filter((r) => r.estado === 'Pendiente').length}
      menu={wide}
      seccion={wide ? seccion : null}
      showAsk={ruta.s !== 'chat'}
      draft={draft}
      onDraft={setDraft}
      onSend={() => void send(draft)}
      onMenu={() => setMenu(true)}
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
      onBuscar={() => {
        setAnalyzing(false);
        abrir({ s: 'buscar' });
      }}
    />
  );

  const pantalla = () => {
    switch (ruta.s) {
      case 'landing':
        return wide ? <Recepciones wide hoy={hoy} tab={tab} onTab={setTab} onScan={startRecepcion} /> : landing;

      case 'hist':
        return <Recepciones wide={wide} hoy={hoy} tab={tab} onTab={setTab} onBack={volver} onScan={startRecepcion} />;

      case 'chat':
        return (
          <Chat
            usuario={usuario}
            messages={chat}
            thinking={thinking}
            draft={draft}
            onDraft={setDraft}
            onSend={() => void send(draft)}
            onBack={volver}
          />
        );

      case 'camera':
        return (
          <Camera
            key={ruta.mode}
            mode={ruta.mode}
            title={camMeta[ruta.mode].title}
            subtitle={camMeta[ruta.mode].sub}
            analyzing={analyzing}
            onBack={volver}
            onHistory={() => ir({ s: 'hist' })}
            onShoot={(photo) => void shoot(photo)}
          />
        );

      case 'lineas':
        return (
          <Lineas
            albaran={albaran}
            lineas={lineas}
            sample={sample}
            onRetry={startRecepcion}
            flagged={flag}
            onBack={volver}
            onToggleFlag={toggleFlag}
            onScan={(i) => {
              setActive(i);
              camara('etiqueta');
            }}
            onRotura={roturaDescarga}
            onClose={cerrar}
          />
        );

      case 'form':
        return (
          <LineaForm
            albaran={albaran}
            linea={line}
            index={active}
            total={lineas.length}
            palets={palets}
            flagged={flag}
            labelRead={labelRead[active] ?? false}
            labelPhoto={labelPhotos[active] ?? null}
            onBack={volver}
            onToggleFlag={toggleFlag}
            onCajas={stepCajas}
            onPalets={(d) => setPalets((v) => Math.max(0, v + d))}
            onRotura={roturaDescarga}
            onSave={saveLinea}
          />
        );

      case 'revisar':
        return (
          <Revisar
            datos={datos}
            kind={rev}
            onKind={setRev}
            onBack={volver}
            onDiferencia={irDiferencia}
            onRecepcion={irRecepcion}
            onProducto={irProducto}
          />
        );

      case 'buscar': {
        const { unir } = ruta;
        return (
          <Buscar
            key={unir ?? ''}
            datos={datos}
            unir={unir}
            leyendo={analyzing}
            onBack={volver}
            onLeer={(photo) => void buscarConCamara(photo)}
            onProducto={(id) => {
              if (unir) {
                demo.unirEan(id, unir);
                // Back to the search the barcode came from, not to its "no sheet" screen.
                quitar(['buscar']);
                quitar(['sinFicha']);
                flash(`EAN unido a ${nombreProducto(datos, id)}`);
              }
              irProducto(id);
            }}
            onRecepcion={irRecepcion}
            onSinFicha={(ean) => ir({ s: 'sinFicha', ean })}
          />
        );
      }

      case 'sinFicha': {
        const { ean } = ruta;
        return (
          <SinFicha
            ean={ean}
            onBack={volver}
            onEtiqueta={() => camara('ficha', ean)}
            onUnir={() => ir({ s: 'buscar', unir: ean })}
            onRepetir={() => {
              setAnalyzing(false);
              sustituir({ s: 'buscar' });
            }}
          />
        );
      }

      case 'producto': {
        const p = datos.productos.find((x) => x.id === ruta.id);
        return (
          p && (
            <Producto
              key={p.id}
              datos={datos}
              producto={p}
              onBack={volver}
              onRecepcion={irRecepcion}
              onDiferencia={irDiferencia}
              onRecuento={() => ir({ s: 'recuento', producto: p.id })}
              onRotura={() => roturaProducto(p.id)}
            />
          )
        );
      }

      case 'recepcion': {
        const r = datos.recepciones.find((x) => x.albaran === ruta.albaran);
        return (
          r && (
            <Recepcion
              datos={datos}
              recepcion={r}
              onBack={volver}
              onProducto={irProducto}
              onDiferencia={irDiferencia}
              onRotura={() => {
                prepararRotura({
                  origen: 'conductor',
                  albaran: r.albaran,
                  titulo: `${r.albaran} · ${r.proveedor}`,
                  sub: r.lineas.length === 1 ? '1 línea' : `${r.lineas.length} líneas`,
                  foto: r.foto ?? null,
                });
                ir({ s: 'roturaForm' });
              }}
            />
          )
        );
      }

      case 'diferencia': {
        const recepcion = datos.recepciones.find((x) => x.albaran === ruta.albaran);
        const linea = recepcion?.lineas.find((l) => l.producto === ruta.producto);
        const p = datos.productos.find((x) => x.id === ruta.producto);
        if (!recepcion || !linea || !p) return null;
        return (
          <Diferencia
            diferencia={{ recepcion, linea }}
            producto={p}
            onBack={volver}
            onProducto={() => irProducto(p.id)}
            onRotura={() => roturaProducto(p.id, { recepcion, linea })}
            onSave={(resultado, real) => {
              demo.resolver(recepcion.albaran, linea, resultado, real);
              volver();
              flash(
                resultado === 'reclamada'
                  ? 'Revisada · se reclama al proveedor'
                  : resultado === 'corregida'
                    ? `Cantidad corregida a ${cajasN(real)}`
                    : 'Revisada · se avisa al proveedor',
              );
            }}
          />
        );
      }

      case 'recuento': {
        const p = datos.productos.find((x) => x.id === ruta.producto);
        return (
          p && (
            <Recuento
              producto={p}
              onBack={volver}
              onSave={(cajas) => {
                demo.recontar(p.id, cajas);
                volver();
                flash(cajas === p.cajas ? 'Cantidad confirmada' : `Cantidad corregida de ${p.cajas} a ${cajas}`);
              }}
            />
          )
        );
      }

      case 'roturaOrigen':
        return (
          <RoturaOrigen
            onBack={volver}
            onEan={() => camara('rotura-ean')}
            onAlbaran={() => camara('rotura-albaran')}
          />
        );

      case 'roturaForm': {
        if (!rotura) return null;
        const cambiar = (c: Partial<Rotura>) => setRotura((r) => r && { ...r, ...c });
        const { producto } = rotura;
        return (
          <RoturaForm
            origen={rotura.origen}
            onOrigen={producto && rotura.origen !== 'descarga' ? (origen) => cambiar({ origen }) : undefined}
            producto={rotura.titulo}
            productoSub={rotura.sub}
            onProducto={producto && rotura.origen !== 'descarga' ? () => irProducto(producto) : undefined}
            photo={rotura.foto}
            motivo={rotura.motivo}
            onMotivo={(motivo) => cambiar({ motivo })}
            cajas={rotura.cajas}
            onCajas={(d) => cambiar({ cajas: Math.max(0, rotura.cajas + d) })}
            observaciones={rotura.observaciones}
            onObservaciones={(observaciones) => cambiar({ observaciones })}
            onBack={volver}
            onSave={saveRotura}
          />
        );
      }
    }
  };

  const pane = (
    <Column full={ruta.s === 'camera' || (wide && (ruta.s === 'landing' || ruta.s === 'hist'))}>{pantalla()}</Column>
  );

  return (
    <Shell>
      {wide ? (
        <div style={{ height: '100%', display: 'flex' }}>
          <div
            style={{ width: MENU_WIDTH, flexShrink: 0, boxSizing: 'border-box', borderRight: '1px solid var(--border)' }}
          >
            {landing}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>{pane}</div>
        </div>
      ) : (
        pane
      )}

      {notif && <NotifSheet wide={wide} showSync={SHOW_SYNC} onClose={closeAll} />}
      {menu && (
        <MenuSheet
          wide={wide}
          usuario={usuario}
          pending={QUEUED_BASE + pendingCount()}
          onClose={closeAll}
          onLogout={onLogout}
        />
      )}
      {toast && <Toast message={toast} />}
    </Shell>
  );
}
