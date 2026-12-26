import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import Header from '../components/Header';
import Shell, { Column } from '../components/Shell';
import { Toast } from '../components/overlays';
import { Body, Button, LinkButton } from '../components/ui';
import { empezarEntrega } from './acciones';
import { todos, type Entrega } from './almacen';
import Oficina from './Oficina';
import { Aviso, Campo, Captura, SUAVE } from './piezas';
import Recibir from './Recibir';
import { CONFIGURADA, db, entrar, perfilGuardado, salir, type Perfil } from './supabase';
import { arrancar, escuchar, estadoSync, reintentar, type EstadoSync } from './sync';
import { Apuntar, Hoy, Responder, type Tarea } from './Tienda';

type Ruta = { s: 'hoy' | 'camara' | 'apuntar' | 'cuenta' } | { s: 'entrega'; id: string } | { s: 'tarea'; tarea: Tarea };

export default function AppReal({ onDemo }: { onDemo: () => void }) {
  const [perfil, setPerfil] = useState<Perfil | null>(perfilGuardado);

  useEffect(() => {
    // Only a real sign-out ends the session; being offline with an expired token does not.
    const { data } = db.auth.onAuthStateChange((ev) => {
      if (ev === 'SIGNED_OUT') setPerfil(null);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  return <Shell>{perfil ? <Sesion key={perfil.id} perfil={perfil} onSalir={() => setPerfil(null)} /> : <Entrar onEntrar={setPerfil} onDemo={onDemo} />}</Shell>;
}

function Entrar({ onEntrar, onDemo }: { onEntrar: (p: Perfil) => void; onDemo: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setOcupado(true);
    setError(null);
    try {
      onEntrar(await entrar(email, password));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se ha podido entrar.');
      setOcupado(false);
    }
  };

  return (
    <form onSubmit={(e) => void enviar(e)} style={{ height: '100%', maxWidth: 480, margin: '0 auto', display: 'flex', flexDirection: 'column' }}>
      <Header title="Logia" sub="Recepción y reclamaciones" />
      <Body>
        {CONFIGURADA ? (
          <>
            <Campo label="Correo" type="email" inputMode="email" autoComplete="username" value={email} onChange={setEmail} />
            <Campo label="Contraseña" type="password" autoComplete="current-password" value={password} onChange={setPassword} />
            {error && <Aviso tono="alerta" titulo={error} />}
            <Button type="submit" disabled={ocupado || !email.trim() || !password}>
              {ocupado ? 'Entrando…' : 'Entrar'}
            </Button>
          </>
        ) : (
          <Aviso titulo="Esta versión no está conectada a ningún servidor">Puedes ver la demostración con datos de ejemplo.</Aviso>
        )}
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <LinkButton onClick={onDemo}>Ver la demostración</LinkButton>
        </div>
      </Body>
    </form>
  );
}

const TAREAS_KEY = 'logia.tareas';
const hoyMadrid = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });

function Sesion({ perfil, onSalir }: { perfil: Perfil; onSalir: () => void }) {
  const [ruta, setRuta] = useState<Ruta>({ s: 'hoy' });
  const [entregas, setEntregas] = useState<Entrega[]>([]);
  const [tareas, setTareas] = useState<Tarea[]>([]);
  const [hechas, setHechas] = useState<Set<string>>(new Set());
  const [sync, setSync] = useState<EstadoSync>({ pendientes: 0, errores: 0, enviando: false });
  const [online, setOnline] = useState(navigator.onLine);
  const [toast, setToast] = useState<string | null>(null);
  const reloj = useRef<number | undefined>(undefined);
  const inicio = () => setRuta({ s: 'hoy' });

  const avisar = useCallback((t: string) => {
    window.clearTimeout(reloj.current);
    setToast(t);
    reloj.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  useEffect(() => {
    const cargar = async () => {
      const [es, ops, s] = await Promise.all([todos('entregas', perfil.id), todos('operaciones', perfil.id), estadoSync(perfil.id)]);
      setEntregas(es.sort((a, b) => b.iniciada_at.localeCompare(a.iniciada_at)));
      setHechas((h) => new Set([...h, ...ops.filter((o) => o.rpc === 'responder_tarea').map((o) => String(o.args.tarea))]));
      setSync(s);
    };
    void cargar();
    const parar = escuchar(() => void cargar());
    const apagar = arrancar(perfil.id);
    const red = () => setOnline(navigator.onLine);
    window.addEventListener('online', red);
    window.addEventListener('offline', red);
    return () => {
      parar();
      apagar();
      window.removeEventListener('online', red);
      window.removeEventListener('offline', red);
      window.clearTimeout(reloj.current);
    };
  }, [perfil.id]);

  useEffect(() => {
    if (!perfil.tienda_id) return;
    const hoy = (ts: Tarea[]) => ts.filter((t) => t.dia === hoyMadrid());
    try {
      setTareas(hoy(JSON.parse(localStorage.getItem(TAREAS_KEY) ?? '[]') as Tarea[]));
    } catch {
      // Nothing usable was kept.
    }
    const cargar = async () => {
      const { data } = await db.from('tareas').select('id, producto, motivo, dia').eq('tienda_id', perfil.tienda_id!).eq('dia', hoyMadrid()).eq('estado', 'pendiente').order('caducidad');
      if (!data) return;
      setTareas(data as Tarea[]);
      localStorage.setItem(TAREAS_KEY, JSON.stringify(data));
    };
    void cargar();
    const id = window.setInterval(() => void cargar(), 60_000);
    return () => window.clearInterval(id);
  }, [perfil.tienda_id, online]);

  const pantalla = () => {
    if (ruta.s === 'cuenta') {
      const n = sync.pendientes + sync.errores;
      return (
        <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
          <Header onBack={inicio} title={perfil.nombre} sub={`${perfil.tienda} · ${perfil.cadena}`} />
          <Body>
            {n > 0 ? (
              <Aviso tono={sync.errores ? 'alerta' : 'neutro'} titulo={n === 1 ? '1 cosa sin enviar' : `${n} cosas sin enviar`}>
                {sync.errores ? 'El servidor ha rechazado alguna. Siguen guardadas en este móvil.' : 'Se envían solas al recuperar la conexión. No desinstales la app.'}
              </Aviso>
            ) : (
              <div style={SUAVE}>Todo está enviado.</div>
            )}
            {n > 0 && <Button onClick={() => void reintentar(perfil.id)}>Enviar ahora</Button>}
            <Button
              onClick={() => {
                void salir();
                onSalir();
              }}
              variant="dangerOutline"
            >
              Cerrar sesión
            </Button>
            {n > 0 && <div style={SUAVE}>Si cierras sesión, lo pendiente se enviará cuando vuelvas a entrar tú en este móvil.</div>}
          </Body>
        </div>
      );
    }
    if (perfil.rol === 'oficina') return <Oficina perfil={perfil} onCuenta={() => setRuta({ s: 'cuenta' })} onAviso={avisar} />;
    if (ruta.s === 'camara') {
      return (
        <Captura
          titulo="Albarán"
          guia="Que se vea el albarán entero, sin sombras"
          onBack={inicio}
          onFoto={async (b) => {
            try {
              setRuta({ s: 'entrega', id: await empezarEntrega(perfil, b) });
            } catch {
              inicio();
              avisar('No se ha podido guardar la foto. ¿Queda espacio en el móvil?');
            }
          }}
        />
      );
    }
    if (ruta.s === 'apuntar') {
      return (
        <Apuntar
          perfil={perfil}
          onBack={inicio}
          onListo={() => {
            inicio();
            avisar('Apuntado');
          }}
        />
      );
    }
    if (ruta.s === 'tarea') {
      return (
        <Responder
          perfil={perfil}
          tarea={ruta.tarea}
          onBack={inicio}
          onListo={(t) => {
            inicio();
            avisar(t);
          }}
        />
      );
    }
    if (ruta.s === 'entrega') {
      const e = entregas.find((x) => x.id === ruta.id);
      return e && <Recibir perfil={perfil} entrega={e} onBack={inicio} onAviso={avisar} />;
    }
    const estado = sync.errores
      ? 'hay algo sin enviar'
      : !online
        ? sync.pendientes ? `sin conexión, ${sync.pendientes} por enviar` : 'sin conexión'
        : sync.pendientes ? 'enviando…' : 'todo guardado';
    return (
      <Hoy
        perfil={perfil}
        entregas={entregas}
        tareas={tareas.filter((t) => !hechas.has(t.id))}
        estado={estado}
        onRecibir={() => setRuta({ s: 'camara' })}
        onApuntar={() => setRuta({ s: 'apuntar' })}
        onEntrega={(id) => setRuta({ s: 'entrega', id })}
        onTarea={(tarea) => setRuta({ s: 'tarea', tarea })}
        onCuenta={() => setRuta({ s: 'cuenta' })}
      />
    );
  };

  return (
    <>
      <Column full={ruta.s === 'camara'}>{pantalla()}</Column>
      {toast && <Toast message={toast} />}
    </>
  );
}
