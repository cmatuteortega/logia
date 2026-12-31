import { useEffect, useRef, useState } from 'react';
import { useFuente } from '../datos/fuente';
import { useGrabacion } from '../hooks/useGrabacion';
import { IconArrowUp, IconMic } from './icons';
import { IconAlba } from './Marca';
import { IconButton, RADIUS } from './ui';

const CHIPS = ['¿Qué me falta por revisar?', 'Roturas de esta semana', 'Caducidades cortas'];

type Props = {
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  placeholder?: string;
  leadingIcon?: boolean;
  /** There is a photo waiting: it can be sent without a word. */
  conFoto?: boolean;
};

/**
 * Hold the mic to dictate, release to keep the text and swap to the send arrow —
 * sending is always a separate deliberate tap, so a slip of the thumb never fires
 * a message.
 */
export default function AIInputBar({ value, onChange, onSend, placeholder, leadingIcon, conFoto = false }: Props) {
  const { transcribir } = useFuente();
  const [aviso, setAviso] = useState<string | null>(null);
  const [oyendo, setOyendo] = useState(false);
  const voz = useGrabacion(
    (audio) => {
      setOyendo(true);
      transcribir!(audio).then(
        (t) => (setAviso(t ? null : 'No te he entendido'), onChange(t)),
        () => setAviso('No he podido escucharte. Escríbelo.'),
      ).finally(() => setOyendo(false));
    },
    () => setAviso('Sin acceso al micrófono'),
  );
  const [simulando, setDictating] = useState(false);
  const dictating = simulando || voz.grabando;
  const [phrase, setPhrase] = useState(0);
  const typer = useRef<number | undefined>(undefined);
  const justDictated = useRef(false);

  useEffect(() => {
    if (placeholder) return;
    const id = window.setInterval(() => setPhrase((n) => n + 1), 3200);
    return () => window.clearInterval(id);
  }, [placeholder]);

  useEffect(() => () => window.clearInterval(typer.current), []);

  const startDictation = () => {
    setAviso(null);
    if (transcribir) {
      void voz.empezar();
      return;
    }
    const text = CHIPS[phrase % CHIPS.length];
    setDictating(true);
    onChange('');
    let i = 0;
    window.clearInterval(typer.current);
    typer.current = window.setInterval(() => {
      i += 1;
      onChange(text.slice(0, i));
      if (i >= text.length) window.clearInterval(typer.current);
    }, 55);
  };

  const stopDictation = () => {
    window.clearInterval(typer.current);
    if (transcribir) voz.parar();
    if (dictating) {
      setDictating(false);
      justDictated.current = true;
    }
  };

  const hasDraft = (conFoto || !!value.trim()) && !dictating;
  const active = hasDraft || dictating;

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        height: 56,
        padding: '0 3px 0 16px',
        borderRadius: RADIUS,
        border: '1px solid var(--border)',
        background: 'var(--card)',
        flex: 1,
        minWidth: 0,
        boxSizing: 'border-box',
      }}
    >
      {leadingIcon && (
        <div style={{ color: 'var(--muted-foreground)', flexShrink: 0, display: 'flex' }}>
          <IconAlba />
        </div>
      )}
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') onSend();
        }}
        aria-label="Pregunta al asistente"
        placeholder={voz.grabando ? 'Te escucho…' : oyendo ? 'Entendiendo…' : aviso ?? placeholder ?? CHIPS[phrase % CHIPS.length]}
        style={{
          flex: 1,
          minWidth: 0,
          border: 0,
          outline: 0,
          background: 'transparent',
          font: '400 15px/1.2 var(--font-sans)',
          color: 'var(--foreground)',
        }}
      />
      <IconButton
        onClick={() => {
          if (justDictated.current) {
            justDictated.current = false;
            return;
          }
          onSend();
        }}
        onPointerDown={() => {
          // Releasing outside the button gives no click, and the next tap would be lost.
          justDictated.current = false;
          if (conFoto || value.trim()) return;
          startDictation();
        }}
        onPointerUp={stopDictation}
        onPointerLeave={stopDictation}
        label={hasDraft ? 'Enviar' : 'Dictar, mantén pulsado'}
        className={active ? 'press' : 'press-ghost'}
        color={active ? 'var(--primary-foreground)' : 'var(--primary)'}
        style={{
          borderRadius: 10,
          background: dictating ? 'var(--destructive)' : hasDraft ? 'var(--primary)' : 'transparent',
          touchAction: 'none',
          userSelect: 'none',
        }}
      >
        {hasDraft ? <IconArrowUp /> : <IconMic />}
      </IconButton>
    </div>
  );
}
