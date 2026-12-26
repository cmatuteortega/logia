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
import RoturaForm, { type RoturaOrigenTipo } from './screens/RoturaForm';
import Revisar, { type RevKind } from './screens/Revisar';
import Recepciones, { type RecepcionesTab } from './screens/Recepciones';
import { ALBARAN, LINEAS, MOTIVOS, SIN_REVISAR, cajasN, type LineaEstado } from './data/fixtures';
import { logout, restoreSession, type Usuario } from './services/auth';
import {
  askAssistant,
  closeAlbaran as closeAlbaranSvc,
  pendingCount,
  saveLinea as saveLineaSvc,
  saveRotura as saveRoturaSvc,
  scanAlbaran,
  scanEtiqueta,
  type Albaran,
  type AssistantTurn,
} from './services/reception';

type Screen = 'landing' | 'chat' | 'camera' | 'lineas' | 'form' | 'roturaOrigen' | 'roturaForm' | 'revisar' | 'hist';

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

function Dock({ usuario, onLogout }: { usuario: Usuario; onLogout: () => void }) {
  const wide = useWide();
  const [screen, setScreen] = useState<Screen>('landing');
  const [histFrom, setHistFrom] = useState<Screen>('landing');
  const [camMode, setCamMode] = useState<CamMode>('albaran');
  const [analyzing, setAnalyzing] = useState(false);

  const [albaran, setAlbaran] = useState<Albaran>(ALBARAN);
  const [lineas, setLineas] = useState<LineaEstado[]>(freshLineas);
  const [sample, setSample] = useState(true);
  const [labelRead, setLabelRead] = useState<Record<number, boolean>>({});
  const [active, setActive] = useState(0);
  const [palets, setPalets] = useState(1);
  const [labelPhotos, setLabelPhotos] = useState<Record<number, string>>({});

  const [rev, setRev] = useState<RevKind>('cant');
  const [tab, setTab] = useState<RecepcionesTab>('hoy');
  const [flag, setFlag] = useState(false);

  const [roturaFrom, setRoturaFrom] = useState<RoturaOrigenTipo>('balda');
  const [motivo, setMotivo] = useState(MOTIVOS[1]);
  const [rotCajas, setRotCajas] = useState(2);
  const [rotObs, setRotObs] = useState('');
  const [rotPhoto, setRotPhoto] = useState<string | null>(null);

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

  const line = lineas[active];
  const done = lineas.filter((l) => l.done).length;
  const pend = lineas.length - done;

  const openCamera = (mode: CamMode) => {
    setCamMode(mode);
    setAnalyzing(false);
    setScreen('camera');
  };

  const startRecepcion = () => {
    setLineas(freshLineas());
    setAlbaran(ALBARAN);
    setLabelPhotos({});
    setLabelRead({});
    setSample(true);
    setPalets(1);
    setFlag(false);
    openCamera('albaran');
  };

  const shoot = async (photo: string | null) => {
    setAnalyzing(true);
    const started = Date.now();
    const settle = async (next: Screen) => {
      const wait = MIN_ANALYZING_MS - (Date.now() - started);
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      setAnalyzing(false);
      setScreen(next);
    };

    if (camMode === 'albaran') {
      const res = await scanAlbaran(photo);
      setSample(res.source === 'fixture');
      setAlbaran(res.albaran);
      setPalets(parseInt(res.albaran.palets, 10) || 1);
      setLineas(res.lineas.map((l) => ({ ...l, done: false, real: l.esperado })));
      setActive(0);
      await settle('lineas');
      return;
    }
    if (camMode === 'etiqueta') {
      const res = await scanEtiqueta(photo, line);
      setLineas((ls) => ls.map((l, i) => (i === active ? { ...l, ean: res.ean, lote: res.lote, cad: res.cad } : l)));
      setLabelRead((m) => ({ ...m, [active]: res.source === 'gemini' }));
      if (photo) setLabelPhotos((m) => ({ ...m, [active]: photo }));
      await settle('form');
      return;
    }
    setRotPhoto(photo);
    setRoturaFrom(camMode === 'rotura-ean' ? 'balda' : 'conductor');
    await settle('roturaForm');
  };

  const send = async (text: string) => {
    const q = text.trim();
    if (!q) {
      setScreen('chat');
      return;
    }
    const history = chat;
    setChat([...history, { role: 'user', text: q }]);
    setDraft('');
    setScreen('chat');
    setNotif(false);
    setMenu(false);
    setThinking(true);
    const estado = (l: LineaEstado) =>
      l.done ? `recibidas ${l.real} de ${l.esperado}` : `${l.esperado} previstas, sin escanear`;
    const context = [
      `Albarán en curso: ${albaran.numero} de ${albaran.proveedor}, ${lineas.length} líneas, ${done} escaneadas, ${pend} pendientes.${sample ? ' Es un albarán de ejemplo.' : ''}`,
      `Líneas del albarán en curso: ${lineas.map((l) => `${l.name} (${estado(l)}${l.lote ? `, lote ${l.lote}` : ''}${l.cad ? `, cad. ${l.cad}` : ''})`).join('; ')}.`,
      'Otros datos del muelle (de ejemplo, no del albarán en curso):',
      `Discrepancias sin revisar: 2 (Aguacate Hass −2 en ALB-2026-12471, Lima ácida −1 en ALB-2026-12463).`,
      `Caducidades cortas: Mango Kent L-2258 en 4 días (12 cajas), Plátano Canario L-2251 en 6 días (18 cajas).`,
      `Roturas de la semana: 4, 3 imputadas a Logifrío y 1 a almacén; ALB-2026-12441 pendiente de aprobación.`,
      `Cola de subida sin cobertura: ${QUEUED_BASE + pendingCount()} recepciones.`,
    ].join('\n');
    const reply = await askAssistant(usuario, q, context, history);
    setChat((c) => [...c, reply]);
    setThinking(false);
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
    setScreen('lineas');
    flash(
      diff === 0 ? 'Línea confirmada · en cola de subida' : `Confirmada con incidencia de ${cajasN(Math.abs(diff))}`,
    );
  };

  const roturaTarget: Screen = roturaFrom === 'descarga' ? 'lineas' : 'landing';

  const saveRotura = () => {
    void saveRoturaSvc({
      origen: roturaFrom,
      producto: roturaFrom === 'conductor' ? albaran.numero : line.name,
      motivo,
      cajas: rotCajas,
      observaciones: rotObs,
      foto: rotPhoto,
    });
    setRotObs('');
    setScreen(roturaTarget);
    flash('Rotura registrada · pendiente de aprobación');
  };

  const closeAll = () => {
    setNotif(false);
    setMenu(false);
  };

  const camMeta: Record<CamMode, { title: string; sub: string }> = {
    albaran: { title: 'Albarán', sub: 'Paso 1 · una sola foto' },
    etiqueta: { title: line.name, sub: `Línea ${active + 1} de ${lineas.length}` },
    'rotura-ean': { title: 'EAN del producto', sub: 'Rotura en balda' },
    'rotura-albaran': { title: 'Albarán del conductor', sub: 'Rotura en entrega' },
  };

  const openRecepciones = (from: Screen) => {
    closeAll();
    setHistFrom(from);
    setScreen('hist');
  };

  const seccion: Seccion =
    screen === 'lineas' ||
    screen === 'form' ||
    (screen === 'camera' && (camMode === 'albaran' || camMode === 'etiqueta'))
      ? 'recepcionar'
      : screen === 'revisar'
        ? 'revisar'
        : screen === 'roturaOrigen' || screen === 'roturaForm' || screen === 'camera'
          ? 'roturar'
          : null;

  const landing = (
    <Landing
      usuario={usuario}
      notifCount={NOTIF_COUNT + (SHOW_SYNC ? 1 : 0)}
      revisarCount={SIN_REVISAR}
      roturaCount={1}
      menu={wide}
      seccion={wide ? seccion : null}
      showAsk={screen !== 'chat'}
      draft={draft}
      onDraft={setDraft}
      onSend={() => void send(draft)}
      onMenu={() => setMenu(true)}
      onNotif={() => setNotif(true)}
      onRecepcionar={() => {
        // The side menu stays on screen: a second tap must not restart the scan in hand.
        if (seccion !== 'recepcionar') startRecepcion();
      }}
      onRevisar={() => setScreen('revisar')}
      onRoturar={() => setScreen('roturaOrigen')}
      onRecepciones={() => openRecepciones('landing')}
    />
  );

  const pane = (
    <Column full={screen === 'camera' || (wide && (screen === 'landing' || screen === 'hist'))}>
      {screen === 'landing' && (wide ? <Recepciones wide tab={tab} onTab={setTab} onScan={startRecepcion} /> : landing)}

      {screen === 'chat' && (
        <Chat
          usuario={usuario}
          messages={chat}
          thinking={thinking}
          draft={draft}
          onDraft={setDraft}
          onSend={() => void send(draft)}
          onBack={() => setScreen('landing')}
        />
      )}

      {screen === 'camera' && (
        <Camera
          mode={camMode}
          title={camMeta[camMode].title}
          subtitle={camMeta[camMode].sub}
          analyzing={analyzing}
          onBack={() =>
            setScreen(camMode === 'etiqueta' ? 'lineas' : camMode === 'albaran' ? 'landing' : 'roturaOrigen')
          }
          onHistory={() => openRecepciones('camera')}
          onShoot={(photo) => void shoot(photo)}
        />
      )}

      {screen === 'lineas' && (
        <Lineas
          albaran={albaran}
          lineas={lineas}
          sample={sample}
          onRetry={startRecepcion}
          flagged={flag}
          onBack={() => setScreen('landing')}
          onToggleFlag={() => {
            if (!flag) flash('Recepción marcada para el responsable');
            setFlag(!flag);
          }}
          onScan={(i) => {
            setActive(i);
            openCamera('etiqueta');
          }}
          onRotura={() => {
            setRoturaFrom('descarga');
            setRotPhoto(null);
            setScreen('roturaForm');
          }}
          onClose={() => {
            void closeAlbaranSvc({ albaran: albaran.numero, pendientes: pend, palets });
            setScreen('landing');
            flash(
              pend === 0
                ? `Albarán cerrado · ${lineas.length} líneas guardadas`
                : `Albarán guardado con ${pend} líneas sin escanear`,
            );
          }}
        />
      )}

      {screen === 'form' && (
        <LineaForm
          albaran={albaran}
          linea={line}
          index={active}
          total={lineas.length}
          palets={palets}
          flagged={flag}
          labelRead={labelRead[active] ?? false}
          labelPhoto={labelPhotos[active] ?? null}
          onBack={() => setScreen('lineas')}
          onToggleFlag={() => {
            if (!flag) flash('Recepción marcada para el responsable');
            setFlag(!flag);
          }}
          onCajas={stepCajas}
          onPalets={(d) => setPalets((v) => Math.max(0, v + d))}
          onRotura={() => {
            setRoturaFrom('descarga');
            setRotPhoto(null);
            setScreen('roturaForm');
          }}
          onSave={saveLinea}
        />
      )}

      {screen === 'roturaOrigen' && (
        <RoturaOrigen
          onBack={() => setScreen('landing')}
          onEan={() => {
            setRoturaFrom('balda');
            openCamera('rotura-ean');
          }}
          onAlbaran={() => {
            setRoturaFrom('conductor');
            openCamera('rotura-albaran');
          }}
        />
      )}

      {screen === 'roturaForm' && (
        <RoturaForm
          origen={roturaFrom}
          producto={roturaFrom === 'conductor' ? `${albaran.numero} · ${albaran.proveedorCorto}` : line.name}
          productoSub={
            roturaFrom === 'conductor'
              ? `Transportista ${albaran.transportista ?? 'Logifrío'} · ${lineas.length} líneas`
              : `EAN ${line.ean} · lote ${line.lote}`
          }
          photo={rotPhoto}
          motivo={motivo}
          onMotivo={setMotivo}
          cajas={rotCajas}
          onCajas={(d) => setRotCajas((v) => Math.max(0, v + d))}
          observaciones={rotObs}
          onObservaciones={setRotObs}
          onBack={() => setScreen(roturaTarget)}
          onSave={saveRotura}
        />
      )}

      {screen === 'revisar' && <Revisar kind={rev} onKind={setRev} onBack={() => setScreen('landing')} />}

      {screen === 'hist' && (
        <Recepciones wide={wide} tab={tab} onTab={setTab} onBack={() => setScreen(histFrom)} onScan={startRecepcion} />
      )}
    </Column>
  );

  return (
    <Shell>
      {wide ? (
        <div style={{ height: '100%', display: 'flex' }}>
          <div
            style={{
              width: MENU_WIDTH,
              flexShrink: 0,
              boxSizing: 'border-box',
              borderRight: '1px solid var(--border)',
            }}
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
