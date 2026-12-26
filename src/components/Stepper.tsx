import { IconMas, IconMenos } from './icons';
import { IconButton, RADIUS } from './ui';

const BTN = { width: 52, height: 52, background: 'var(--secondary)' };

type RowProps = {
  label: string;
  hint: string;
  value: number;
  onDec: () => void;
  onInc: () => void;
  alert?: boolean;
};

export function StepperRow({ label, hint, value, onDec, onInc, alert }: RowProps) {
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
        <div style={{ font: '400 13px/1.25 var(--font-sans)', color: 'var(--muted-foreground)' }}>{hint}</div>
      </div>
      <IconButton onClick={onDec} label={`Quitar · ${label}`} className="press" style={BTN}>
        <IconMenos />
      </IconButton>
      <div
        aria-live="polite"
        style={{ minWidth: 48, textAlign: 'center', font: '600 24px/1 var(--font-mono)', color: 'var(--foreground)' }}
      >
        {value}
      </div>
      <IconButton onClick={onInc} label={`Añadir · ${label}`} className="press" style={BTN}>
        <IconMas />
      </IconButton>
    </div>
  );
}
