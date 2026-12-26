import { useEffect, useState } from 'react';
import { IconMas, IconMenos } from './icons';
import { IconButton, RADIUS } from './ui';

const BTN = { width: 52, height: 52, background: 'var(--secondary)' };

const aTexto = (n: number | null) => (n === null ? '' : String(n).replace('.', ','));
export const aNumero = (t: string): number | null => {
  const n = Number(t.trim().replace(',', '.'));
  return t.trim() && Number.isFinite(n) && n >= 0 ? n : null;
};

type RowProps = {
  label: string;
  hint?: string;
  /** Null shows an empty figure: a count nobody gave must not look like one. */
  value: number | null;
  onChange: (n: number | null) => void;
  /** Off when the figure only makes sense by steps. */
  escribir?: boolean;
  alert?: boolean;
};

export function StepperRow({ label, hint, value, onChange, escribir = true, alert }: RowProps) {
  const [texto, setTexto] = useState(aTexto(value));
  useEffect(() => {
    setTexto((t) => (aNumero(t) === value ? t : aTexto(value)));
  }, [value]);
  const paso = (d: number) => onChange(Math.max(0, (value ?? 0) + d));

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '11px 11px 11px 16px',
        border: `1px solid ${alert ? 'var(--destructive)' : 'var(--border)'}`,
        borderRadius: RADIUS,
        background: 'var(--card)',
      }}
    >
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
        <div style={{ font: '600 15px/1.2 var(--font-sans)', color: 'var(--foreground)' }}>{label}</div>
        {hint && <div style={{ font: '400 13px/1.25 var(--font-sans)', color: 'var(--muted-foreground)' }}>{hint}</div>}
      </div>
      <IconButton onClick={() => paso(-1)} label={`Quitar · ${label}`} className="press" style={BTN}>
        <IconMenos />
      </IconButton>
      {escribir ? (
        <input
          aria-label={label}
          inputMode="decimal"
          placeholder="–"
          value={texto}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            const t = e.target.value.replace(/[^\d.,]/g, '').slice(0, 7);
            setTexto(t);
            onChange(aNumero(t));
          }}
          style={{
            width: 72,
            height: 52,
            boxSizing: 'border-box',
            padding: 0,
            border: '1px solid var(--border)',
            borderRadius: RADIUS,
            background: 'var(--card)',
            textAlign: 'center',
            font: '600 24px/1 var(--font-mono)',
            color: 'var(--foreground)',
          }}
        />
      ) : (
        <div
          aria-live="polite"
          style={{ minWidth: 48, textAlign: 'center', font: '600 24px/1 var(--font-mono)', color: 'var(--foreground)' }}
        >
          {value ?? '–'}
        </div>
      )}
      <IconButton onClick={() => paso(1)} label={`Añadir · ${label}`} className="press" style={BTN}>
        <IconMas />
      </IconButton>
    </div>
  );
}
