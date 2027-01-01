import { useRef, useState } from 'react';
import { ACCIONES_CONTROL, dentroDeLimite, limiteTexto, temperaturaPosible, type AccionControl, type ControlTienda } from '../../supabase/functions/_shared/reglas';
import { valorTexto } from '../datos/controles';
import { ErrorLectura, useFuente } from '../datos/fuente';
import { diaTexto, hora } from '../datos/logica';
import type { Entrega, FotoRef, Registro } from '../datos/tipos';
import Camera from './Camera';
import Header from '../components/Header';
import { IconFoto } from '../components/icons';
import { aNumero } from '../components/Stepper';
import { Aviso, Body, Button, CampoLargo, Desplegable, Footer, Foto, Nota, PedirFoto, RADIUS, SectionTitle, Segmented } from '../components/ui';

const MAX = 600;
const MAX_FOTOS = 4;

const enTexto = (v: number) => String(Math.abs(v)).replace('.', ',');

export type Anotacion = { valor: number | null; bien: boolean; accion: AccionControl | null; nota: string; fotos: FotoRef[] };

type Props = {
  control: ControlTienda;
  /** The last thing written down about it. */
  ultimo?: Registro;
  /** What just arrived, when it is about a delivery. */
  entrega?: Entrega;
  /** What Alba understood that it says. */
  inicial?: number | null;
  /** The record this one puts right. */
  corrige?: Registro;
  onBack: () => void;
  onSave: (a: Anotacion) => void;
};

/** One check. The limit is never a surprise: it is on screen before writing anything. */
export default function RegistroForm({ control: c, ultimo, entrega, inicial = null, corrige, onBack, onSave }: Props) {
  const fuente = useFuente();
  const mide = c.tipo === 'temperatura';
  // The number pad of many phones has no minus sign.
  const [bajo, setBajo] = useState((inicial ?? corrige?.valor ?? c.maximo ?? 0) < 0);
  const [texto, setTexto] = useState(inicial === null ? '' : enTexto(inicial));
  const [hecho, setHecho] = useState<'si' | 'no' | ''>('');
  const [accion, setAccion] = useState<AccionControl | null>(null);
  const [nota, setNota] = useState('');
  const [fotos, setFotos] = useState<FotoRef[]>([]);
  const [camara, setCamara] = useState<'control' | 'termometro' | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [leido, setLeido] = useState<{ titulo: string; texto: string } | null>(null);
  /** What somebody writes while the photo is being read is worth more than the reading. */
  const escrito = useRef(false);
  const n = aNumero(texto);
  const valor = mide && n !== null ? (bajo ? -n : n) : null;
  const bien = mide ? valor !== null && dentroDeLimite(c, valor) : hecho === 'si';
  const dicho = mide ? valor !== null : hecho !== '';
  const mal = dicho && !bien;
  const falta = !dicho || (valor !== null && !temperaturaPosible(valor)) || (mal && (mide ? !accion || (accion === 'otra' && !nota.trim()) : !nota.trim())) || (!!corrige && !nota.trim());

  const poner = (v: number) => {
    setBajo(v < 0);
    setTexto(enTexto(v));
  };
  const conFoto = async (foto: Blob | null) => {
    const lee = camara === 'termometro';
    setCamara(null);
    if (foto) void fuente.guardarFoto(foto, 'control').then((f) => setFotos((fs) => [...fs, f]));
    if (!lee) return;
    escrito.current = false;
    setLeyendo(true);
    setLeido(null);
    try {
      const v = await fuente.leerTermometro(foto, ultimo?.valor ?? undefined);
      if (!escrito.current) {
        poner(v);
        setLeido({ titulo: 'Leído de la foto', texto: 'Compara el número y el signo con el termómetro antes de guardar.' });
      }
    } catch (e) {
      setLeido({ titulo: e instanceof ErrorLectura && e.fallo === 'sin_conexion' ? 'Sin conexión no se puede leer' : 'No se ha podido leer el termómetro', texto: 'Escribe tú lo que marca. La foto se queda con el registro.' });
    }
    setLeyendo(false);
  };

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title={corrige ? `Corregir ${c.nombre}` : c.nombre} sub={entrega ? [entrega.proveedor, entrega.numero].filter(Boolean).join(' · ') : limiteTexto(c) && `Límite: ${limiteTexto(c)}`} />
      <Body>
        {corrige && (
          <Aviso titulo={`Ponía ${valorTexto(c, corrige)}, el ${diaTexto(corrige.ocurrido_at)} a las ${hora(corrige.ocurrido_at)}`}>No se borra: queda al lado de lo que pongas ahora, con tu nombre.</Aviso>
        )}
        {mide ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <SectionTitle>¿Cuánto marca?</SectionTitle>
            <Segmented label="Signo" value={bajo ? 'bajo' : 'sobre'} onChange={(v) => {
                escrito.current = true;
                setBajo(v === 'bajo');
              }} options={[{ value: 'sobre', label: 'Sobre cero' }, { value: 'bajo', label: 'Bajo cero' }]} />
            <label
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, height: 84, borderRadius: RADIUS, border: `1px solid ${mal ? 'var(--destructive)' : bien ? 'var(--primary)' : 'var(--border)'}`, background: 'var(--card)', font: '600 34px/1 var(--font-mono)', color: mal ? 'var(--destructive)' : 'var(--foreground)' }}
            >
              <span style={{ width: 44, textAlign: 'right' }}>{bajo && '−'}</span>
              <input
                aria-label="Temperatura"
                inputMode="decimal"
                placeholder="–"
                autoFocus
                value={texto}
                onChange={(e) => {
                  escrito.current = true;
                  setLeido(null);
                  // Whoever can type the sign may do so.
                  if (/[-−]/.test(e.target.value)) setBajo(true);
                  setTexto(e.target.value.replace(/[^\d.,]/g, '').slice(0, 5));
                }}
                style={{ width: 110, border: 0, outline: 0, padding: 0, background: 'transparent', textAlign: 'center', font: 'inherit', color: 'inherit' }}
              />
              <span style={{ width: 44 }}>°C</span>
            </label>
            {fuente.usuario.tienda_id === c.tienda_id && fotos.length < MAX_FOTOS && (
              <Button onClick={() => setCamara('termometro')} disabled={leyendo} variant="secondary" icon={<IconFoto size={22} />}>
                {leyendo ? 'Leyendo el termómetro…' : 'Leer el termómetro con una foto'}
              </Button>
            )}
            {leido && <Aviso titulo={leido.titulo}>{leido.texto}</Aviso>}
            {bien && <Nota>Dentro del límite: {limiteTexto(c)}.</Nota>}
            {!dicho && ultimo && <Nota>La última vez, {valorTexto(c, ultimo)} ({diaTexto(ultimo.ocurrido_at)} a las {hora(ultimo.ocurrido_at)}).</Nota>}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <SectionTitle>¿Está hecho y bien?</SectionTitle>
            <Segmented label="Cómo ha ido" value={hecho} onChange={setHecho} options={[{ value: 'si', label: 'Sí, hecho' }, { value: 'no', label: 'No, hay algo' }]} />
          </div>
        )}
        {mal && (
          <>
            <Aviso tono="alerta" titulo={mide ? `Fuera de límite: ${limiteTexto(c)}` : 'Cuenta qué ha pasado'}>{c.instrucciones}</Aviso>
            {mide && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <SectionTitle>¿Qué has hecho?</SectionTitle>
                <Desplegable label="Qué has hecho" value={accion} onChange={setAccion} options={(Object.keys(ACCIONES_CONTROL) as AccionControl[]).map((value) => ({ value, label: ACCIONES_CONTROL[value] }))} />
              </div>
            )}
          </>
        )}
        {!mal && c.instrucciones && !dicho && <Nota>{c.instrucciones}</Nota>}
        {(dicho || corrige) && (
          <CampoLargo
            label={corrige ? '¿Por qué se corrige?' : mal ? (mide ? (accion === 'otra' ? '¿Qué has hecho?' : 'Algo más (opcional)') : '¿Qué ha pasado y qué has hecho?') : 'Nota (opcional)'}
            value={nota}
            onChange={(t) => setNota(t.slice(0, MAX))}
          />
        )}
        {/* A photo goes up as the store's own: whoever corrects from the office does not add any. */}
        {fuente.usuario.tienda_id === c.tienda_id && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <SectionTitle>Foto (opcional)</SectionTitle>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              {fotos.map((f) => (
                <Foto key={f.id} foto={f} alt="Foto del control" size={78} />
              ))}
              {fotos.length < MAX_FOTOS && <PedirFoto onClick={() => setCamara('control')} label="Fotografiar el control" />}
            </div>
          </div>
        )}
      </Body>
      <Footer>
        <Button onClick={() => onSave({ valor, bien, accion: mal ? accion : null, nota: nota.trim(), fotos })} disabled={falta || leyendo} style={{ flex: 1 }}>
          {corrige ? 'Guardar la corrección' : 'Guardar'}
        </Button>
      </Footer>
      {camara && (
        <Camera
          mode={camara}
          title={c.nombre}
          subtitle="Control"
          onBack={() => setCamara(null)}
          onShoot={(foto) => void conFoto(foto)}
        />
      )}
    </div>
  );
}
