import { useEffect, useRef } from 'react';
import UI from '../ds';
import AIInputBar from '../components/AIInputBar';
import Header from '../components/Header';
import { RADIUS } from '../components/ui';
import type { Usuario } from '../services/auth';
import type { AssistantTurn } from '../services/reception';

const greeting = (u: Usuario): AssistantTurn => ({
  role: 'ai',
  text: `Hola ${u.nombre.split(' ')[0]}. Puedo consultar albaranes, discrepancias, caducidades y roturas del ${u.muelle}.`,
});

type Props = {
  usuario: Usuario;
  messages: AssistantTurn[];
  thinking: boolean;
  draft: string;
  onDraft: (v: string) => void;
  onSend: () => void;
  onBack: () => void;
};

export default function Chat({ usuario, messages, thinking, draft, onDraft, onSend, onBack }: Props) {
  const list = messages.length ? messages : [greeting(usuario)];
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [messages.length, thinking]);

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', boxSizing: 'border-box' }}>
      <Header onBack={onBack} title="Asistente Alba" sub="Ve tu albarán en curso; el resto son datos de ejemplo" />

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
            <div key={i} style={{ display: 'flex', justifyContent: mine ? 'flex-end' : 'flex-start' }}>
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
                }}
              >
                {m.sample && (
                  <div style={{ font: '600 13px/1.3 var(--font-sans)', color: 'var(--destructive)', marginBottom: 6 }}>
                    Sin conexión con la IA · respuesta de ejemplo
                  </div>
                )}
                {m.text}
              </div>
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
            Consultando recepciones…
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
        <AIInputBar value={draft} onChange={onDraft} onSend={onSend} placeholder="Escribe tu pregunta" />
      </div>
    </div>
  );
}
