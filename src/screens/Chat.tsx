import { useEffect, useRef } from 'react';
import UI from '../ds';
import AIInputBar from '../components/AIInputBar';
import Header from '../components/Header';
import { Button, RADIUS } from '../components/ui';
import { textoAccion } from '../../supabase/functions/_shared/reglas';
import { useFuente } from '../datos/fuente';
import type { Accion, Turno, Usuario } from '../datos/tipos';

const greeting = (u: Usuario): Turno => ({
  role: 'ai',
  text: `Hola ${u.nombre.split(' ')[0]}. Pregúntame qué toca hoy, por un producto, una entrega${u.oficina ? ', una reclamación' : ''} o una caducidad de ${u.tienda_id ? u.tienda : 'cualquier tienda'}.${u.tienda_id ? ' Y si se ha roto algo, cuéntamelo y te preparo el registro.' : ''}`,
});

type Props = {
  usuario: Usuario;
  messages: Turno[];
  thinking: boolean;
  draft: string;
  onDraft: (v: string) => void;
  onSend: () => void;
  onBack: () => void;
  onFicha: (f: NonNullable<Turno['fichas']>[number]) => void;
  onAccion: (a: Accion) => void;
};

export default function Chat({ usuario, messages, thinking, draft, onDraft, onSend, onBack, onFicha, onAccion }: Props) {
  const { demo } = useFuente();
  const list = messages.length ? messages : [greeting(usuario)];
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [messages.length, thinking]);

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', boxSizing: 'border-box' }}>
      <Header onBack={onBack} title="Asistente Alba" sub={demo ? 'Demostración con datos de ejemplo' : 'Responde con lo registrado en la app'} />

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
        {list.map((m, i) => {
          const mine = m.role === 'user';
          return (
            <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: mine ? 'flex-end' : 'flex-start', gap: 8 }}>
              <div
                style={{
                  maxWidth: '85%',
                  padding: '11px 13px',
                  borderRadius: RADIUS,
                  background: mine ? 'var(--primary)' : 'var(--card)',
                  color: mine ? 'var(--primary-foreground)' : 'var(--foreground)',
                  border: `1px solid ${mine ? 'var(--primary)' : 'var(--border)'}`,
                  font: '400 15px/1.45 var(--font-sans)',
                  textWrap: 'pretty',
                  whiteSpace: 'pre-wrap',
                }}
              >
                {m.sample && (
                  <div style={{ font: '600 13px/1.3 var(--font-sans)', color: 'var(--destructive)', marginBottom: 6 }}>
                    Demostración · respuesta de ejemplo
                  </div>
                )}
                {m.text}
              </div>
              {m.acciones?.map((a, n) => (
                <Button key={n} onClick={() => onAccion(a)} style={{ minHeight: 44, height: 'auto', padding: '10px 14px', fontSize: 14, maxWidth: '85%' }}>
                  {textoAccion(a)}
                </Button>
              ))}
              {m.fichas?.map((f) => (
                <Button key={f.tipo + f.id} onClick={() => onFicha(f)} variant="secondary" style={{ height: 44, padding: '0 14px', fontSize: 14, maxWidth: '85%' }}>
                  {f.titulo}
                </Button>
              ))}
            </div>
          );
        })}
        {thinking && (
          <div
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
        <AIInputBar value={draft} onChange={onDraft} onSend={onSend} placeholder="Pregunta o cuéntame qué pasa" />
      </div>
    </div>
  );
}
