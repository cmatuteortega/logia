import { Fragment, useEffect, useRef } from 'react';
import UI from '../ds';
import AIInputBar from '../components/AIInputBar';
import Header from '../components/Header';
import { TarjetaAccion, TarjetaFichas } from '../components/TarjetasAlba';
import { IconConversaciones, IconNuevaConversacion } from '../components/icons';
import { IconButton, LinkButton, RADIUS } from '../components/ui';
import type { Charla } from '../datos/charlas';
import { useFuente } from '../datos/fuente';
import { diaTexto, hora } from '../datos/logica';
import type { Accion, Turno, Usuario } from '../datos/tipos';

const saludo = (u: Usuario) =>
  `Hola ${u.nombre.split(' ')[0]}. Pregúntame por lo registrado en ${u.tienda_id ? u.tienda : 'cualquier tienda'}${u.tienda_id ? ' o cuéntame qué ha pasado y te preparo el registro' : ''}.`;

const inicio = (u: Usuario) => [
  '¿Qué toca hoy?',
  ...(u.tienda_id ? ['Se ha roto una caja'] : ['¿Qué reclamaciones hay por enviar?']),
  '¿Qué caduca pronto?',
  '¿Qué productos tengo?',
];

/** A pause this long between two messages is worth showing. */
const PAUSA_MS = 3_600_000;

type Props = {
  usuario: Usuario;
  charla: Charla | null;
  thinking: boolean;
  draft: string;
  onDraft: (v: string) => void;
  onSend: (texto: string) => void;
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

const Separador = ({ children }: { children: string }) => (
  <div style={{ textAlign: 'center', font: '400 13px/1.3 var(--font-sans)', color: 'var(--muted-foreground)' }}>{children}</div>
);

export default function Chat({ usuario, charla, thinking, draft, onDraft, onSend, onReintentar, onNueva, onCharlas, onBack, onFicha, onAccion }: Props) {
  const { demo, datos } = useFuente();
  const turnos: Turno[] = charla?.turnos.length ? charla.turnos : [{ role: 'ai', text: saludo(usuario), sugerencias: inicio(usuario) }];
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
                  {m.text}
                </div>
                {!!m.fichas?.length && <TarjetaFichas fichas={m.fichas} datos={datos} onFicha={onFicha} />}
                {m.acciones?.map((a, n) => (
                  <TarjetaAccion key={n} accion={a} hecha={!!m.hechas?.includes(n)} onClick={() => onAccion(a, i, n)} />
                ))}
                {ultimo && m.fallo && !mine && <LinkButton onClick={onReintentar}>Reintentar</LinkButton>}
                {ultimo && !!m.sugerencias?.length && <Rapidas opciones={m.sugerencias} onElegir={onSend} />}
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

      <div
        style={{
          padding: '10px 16px 16px',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          flexShrink: 0,
        }}
      >
        <AIInputBar value={draft} onChange={onDraft} onSend={() => onSend(draft)} placeholder="Pregunta o cuéntame qué pasa" />
      </div>
    </div>
  );
}
