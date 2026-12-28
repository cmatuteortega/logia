import { Fragment, useEffect, useRef, useState } from 'react';
import UI from '../ds';
import AIInputBar from '../components/AIInputBar';
import Header from '../components/Header';
import { TarjetaAccion, TarjetaFichas } from '../components/TarjetasAlba';
import { IconCamara, IconConversaciones, IconMenos, IconNuevaConversacion } from '../components/icons';
import { IconButton, LinkButton, RADIUS } from '../components/ui';
import Camera from './Camera';
import type { Charla } from '../datos/charlas';
import { useFuente } from '../datos/fuente';
import { diaTexto, hora, resumenDe } from '../datos/logica';
import type { Accion, Turno, Usuario } from '../datos/tipos';

/** She speaks first, with what the phone already knows. */
const saludo = (u: Usuario, resumen: string) =>
  `Hola ${u.nombre.split(' ')[0]}. ${resumen}\n\n${u.tienda_id ? 'Cuéntame qué ha pasado, enséñame una foto o pregúntame lo que quieras.' : 'Pregúntame por lo registrado en cualquier tienda.'}`;

const inicio = (u: Usuario) => [
  '¿Qué toca hoy?',
  ...(u.tienda_id ? ['Se ha roto una caja', 'Dejar una nota al siguiente turno'] : ['¿Qué reclamaciones hay por enviar?']),
  '¿Qué caduca pronto?',
  ...(u.oficina ? ['¿Cómo va la semana?'] : ['¿Qué productos tengo?']),
];

/** A pause this long between two messages is worth showing. */
const PAUSA_MS = 3_600_000;

type Props = {
  usuario: Usuario;
  charla: Charla | null;
  thinking: boolean;
  draft: string;
  onDraft: (v: string) => void;
  onSend: (texto: string, foto?: Blob) => void;
  onReintentar: () => void;
  onNueva: () => void;
  onCharlas: () => void;
  onBack: () => void;
  onFicha: (f: NonNullable<Turno['fichas']>[number]) => void;
  onAccion: (a: Accion, turno: number, accion: number) => void;
};

function Rapidas({ opciones, onElegir }: { opciones: string[]; onElegir: (t: string) => void }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
      {opciones.map((s) => (
        <button
          key={s}
          type="button"
          onClick={() => onElegir(s)}
          className="press-ghost"
          style={{
            minHeight: 44,
            padding: '8px 15px',
            borderRadius: 22,
            border: '1px solid var(--border)',
            background: 'var(--card)',
            color: 'var(--foreground)',
            font: '500 14px/1.25 var(--font-sans)',
            textAlign: 'left',
            cursor: 'pointer',
          }}
        >
          {s}
        </button>
      ))}
    </div>
  );
}

function FotoSuelta({ foto, lado }: { foto: Blob; lado: number }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    // The demo sends one without a picture.
    if (!foto.size) return;
    const url = URL.createObjectURL(foto);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [foto]);
  return src ? <img src={src} alt="Foto enviada" style={{ width: lado, height: lado, objectFit: 'cover', borderRadius: 10, display: 'block' }} /> : <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}><IconCamara size={20} /> Foto</span>;
}

const Separador = ({ children }: { children: string }) => (
  <div style={{ textAlign: 'center', font: '400 13px/1.3 var(--font-sans)', color: 'var(--muted-foreground)' }}>{children}</div>
);

export default function Chat({ usuario, charla, thinking, draft, onDraft, onSend, onReintentar, onNueva, onCharlas, onBack, onFicha, onAccion }: Props) {
  const { demo, datos, cola } = useFuente();
  const [foto, setFoto] = useState<Blob | null>(null);
  const [camara, setCamara] = useState(false);
  const enviar = () => {
    if (thinking) return;
    onSend(draft, foto ?? undefined);
    setFoto(null);
  };
  const turnos: Turno[] = charla?.turnos.length ? charla.turnos : [{ role: 'ai', text: saludo(usuario, resumenDe(datos, usuario, cola)), sugerencias: inicio(usuario) }];
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [charla?.id, turnos.length, thinking]);

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', boxSizing: 'border-box' }}>
      <Header
        onBack={onBack}
        title="Asistente Alba"
        sub={
          <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {charla?.titulo ?? (demo ? 'Demostración con datos de ejemplo' : 'Conversación nueva')}
          </span>
        }
        right={
          <>
            {charla && (
              <IconButton onClick={onNueva} label="Conversación nueva">
                <IconNuevaConversacion size={22} />
              </IconButton>
            )}
            <IconButton onClick={onCharlas} label="Conversaciones">
              <IconConversaciones size={22} />
            </IconButton>
          </>
        }
      />

      <div
        className="no-shrink"
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          padding: '14px 16px',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        {turnos.map((m, i) => {
          const mine = m.role === 'user';
          const ultimo = i === turnos.length - 1 && !thinking;
          const antes = turnos[i - 1]?.at;
          const pausa = m.at && (!antes || Date.parse(m.at) - Date.parse(antes) > PAUSA_MS);
          return (
            <Fragment key={i}>
              {pausa && <Separador>{`${diaTexto(m.at!)}, ${hora(m.at!)}`}</Separador>}
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: mine ? 'flex-end' : 'flex-start', gap: 8 }}>
                <div
                  style={{
                    maxWidth: '85%',
                    padding: '11px 13px',
                    borderRadius: RADIUS,
                    background: mine ? 'var(--primary)' : 'var(--muted)',
                    color: mine ? 'var(--primary-foreground)' : 'var(--foreground)',
                    font: '400 15px/1.45 var(--font-sans)',
                    textWrap: 'pretty',
                    whiteSpace: 'pre-wrap',
                    overflowWrap: 'anywhere',
                  }}
                >
                  {m.sample && (
                    <div style={{ font: '600 13px/1.3 var(--font-sans)', color: 'var(--destructive)', marginBottom: 6 }}>
                      Demostración · respuesta de ejemplo
                    </div>
                  )}
                  {m.foto && <div style={{ marginBottom: m.text ? 8 : 0 }}><FotoSuelta foto={m.foto} lado={180} /></div>}
                  {m.text}
                </div>
                {!!m.fichas?.length && <TarjetaFichas fichas={m.fichas} datos={datos} onFicha={onFicha} />}
                {m.acciones?.map((a, n) => (
                  <TarjetaAccion key={n} accion={a} hecha={!!m.hechas?.includes(n)} onClick={() => onAccion(a, i, n)} />
                ))}
                {ultimo && m.fallo && !mine && <LinkButton onClick={onReintentar}>Reintentar</LinkButton>}
                {ultimo && !!m.sugerencias?.length && <Rapidas opciones={m.sugerencias} onElegir={(t) => onSend(t)} />}
              </div>
              {!!charla?.resumidos && i === charla.resumidos - 1 && <Separador>De lo anterior, Alba recuerda un resumen</Separador>}
            </Fragment>
          );
        })}
        {thinking && (
          <div
            role="status"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              color: 'var(--muted-foreground)',
              font: '400 13px/1 var(--font-sans)',
            }}
          >
            <UI.Spinner />
            Consultando…
          </div>
        )}
        <div ref={end} />
      </div>

      {foto && (
        <div style={{ padding: '10px 16px 0', display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0, font: '400 14px/1.3 var(--font-sans)', color: 'var(--muted-foreground)' }}>
          <FotoSuelta foto={foto} lado={56} />
          <span style={{ flex: 1 }}>Añade algo si quieres, o envíala así.</span>
          <IconButton onClick={() => setFoto(null)} label="Quitar la foto">
            <IconMenos />
          </IconButton>
        </div>
      )}
      <div
        style={{
          padding: '10px 16px 16px',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          flexShrink: 0,
        }}
      >
        <IconButton onClick={() => setCamara(true)} label="Enseñar una foto" style={{ width: 56, height: 56, border: '1px solid var(--border)', background: 'var(--card)' }}>
          <IconCamara />
        </IconButton>
        <AIInputBar value={draft} onChange={onDraft} onSend={enviar} conFoto={!!foto} placeholder="Pregunta o cuéntame qué pasa" />
      </div>
      {camara && (
        <Camera
          mode="alba"
          title="Enseñar a Alba"
          subtitle="Una etiqueta, un producto…"
          onBack={() => setCamara(false)}
          onShoot={(b) => {
            setCamara(false);
            setFoto(b ?? new Blob());
          }}
        />
      )}
    </div>
  );
}
