import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { useFuente } from '../datos/fuente';
import type { FotoRef, Tono } from '../datos/tipos';
import { useAtras } from '../hooks/useAtras';
import { useGrabacion } from '../hooks/useGrabacion';
import { IconCheck, IconChevronDown, IconChevronRight, IconFoto, IconMic } from './icons';

// Shared pieces of the dock screens. One corner radius, one button height and one
// row layout, so a change here reaches every screen.

export const RADIUS = 12;

export const TONO: Record<Tono, string> = {
  activo: 'var(--primary)',
  alerta: 'var(--destructive)',
  neutro: 'var(--foreground)',
  apagado: 'var(--muted-foreground)',
};

const RESET: CSSProperties = {
  appearance: 'none',
  margin: 0,
  padding: 0,
  border: 0,
  background: 'transparent',
  color: 'inherit',
  textAlign: 'left',
  boxSizing: 'border-box',
  cursor: 'pointer',
};

type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'dangerOutline' | 'onDark';

const BUTTON: Record<ButtonVariant, CSSProperties> = {
  primary: { background: 'var(--primary)', color: 'var(--primary-foreground)' },
  secondary: { background: 'var(--secondary)', color: 'var(--secondary-foreground)' },
  danger: { background: 'var(--destructive)', color: '#fff' },
  dangerOutline: { background: 'var(--card)', color: 'var(--destructive)', border: '1px solid var(--border)' },
  onDark: { background: 'rgba(255,255,255,.12)', color: '#fff' },
};

export function Button({
  onClick,
  variant = 'primary',
  type = 'button',
  disabled,
  icon,
  style,
  children,
}: {
  onClick?: () => void;
  variant?: ButtonVariant;
  type?: 'button' | 'submit';
  disabled?: boolean;
  icon?: ReactNode;
  style?: CSSProperties;
  children: ReactNode;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className="press"
      style={{
        ...RESET,
        height: 56,
        padding: '0 18px',
        borderRadius: RADIUS,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 9,
        font: '600 15px/1.2 var(--font-sans)',
        textAlign: 'center',
        opacity: disabled ? 0.5 : 1,
        ...BUTTON[variant],
        ...style,
      }}
    >
      {icon}
      {children}
    </button>
  );
}

export function IconButton({
  onClick,
  onPointerDown,
  onPointerUp,
  onPointerLeave,
  label,
  color = 'var(--foreground)',
  pressed,
  className = 'press-ghost',
  style,
  children,
}: {
  onPointerDown?: () => void;
  onPointerUp?: () => void;
  onPointerLeave?: () => void;
  onClick: () => void;
  label: string;
  color?: string;
  pressed?: boolean;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerLeave={onPointerLeave}
      aria-label={label}
      aria-pressed={pressed}
      className={className}
      style={{
        ...RESET,
        position: 'relative',
        width: 48,
        height: 48,
        borderRadius: RADIUS,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        color,
        ...style,
      }}
    >
      {children}
    </button>
  );
}

export function LinkButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        ...RESET,
        height: 44,
        display: 'flex',
        alignItems: 'center',
        font: '600 14px/1 var(--font-sans)',
        color: 'var(--primary)',
      }}
    >
      {children}
    </button>
  );
}

/** Main menu entry. All of them share one size; `primary` stands out by colour only. */
export function ActionRow({
  onClick,
  icon,
  title,
  desc,
  count,
  countTono = 'neutro',
  primary,
  current,
}: {
  onClick: () => void;
  icon: ReactNode;
  title: string;
  desc: string;
  count?: number;
  countTono?: Tono;
  primary?: boolean;
  current?: boolean;
}) {
  const soft = primary ? 'var(--primary-foreground)' : 'var(--muted-foreground)';
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={current ? 'page' : undefined}
      className={primary ? 'press' : 'press-ghost'}
      style={{
        ...RESET,
        width: '100%',
        height: 80,
        padding: '0 14px 0 20px',
        borderRadius: RADIUS,
        border: `1px solid ${current ? 'var(--foreground)' : primary ? 'var(--primary)' : 'var(--border)'}`,
        background: primary ? 'var(--primary)' : 'var(--card)',
        color: primary ? 'var(--primary-foreground)' : 'var(--foreground)',
        display: 'flex',
        alignItems: 'center',
        gap: 18,
        flexShrink: 0,
      }}
    >
      {icon}
      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
        <span style={{ font: '400 21px/1.1 var(--font-heading)' }}>{title}</span>
        <span style={{ font: '400 14px/1.25 var(--font-sans)', color: soft }}>{desc}</span>
      </span>
      {!!count && (
        <span
          style={{
            minWidth: 28,
            height: 28,
            boxSizing: 'border-box',
            padding: '0 8px',
            borderRadius: 8,
            background: countTono === 'alerta' ? 'var(--destructive-soft)' : 'var(--muted)',
            color: TONO[countTono],
            font: '600 15px/28px var(--font-mono)',
            textAlign: 'center',
            flexShrink: 0,
          }}
        >
          {count}
        </span>
      )}
      <span style={{ color: soft, display: 'flex' }}>
        <IconChevronRight size={20} />
      </span>
    </button>
  );
}

/** Line of any list. Becomes a button only when it leads somewhere. */
export function ListRow({
  lead,
  title,
  sub,
  right,
  onClick,
  last,
  chevron = true,
  action,
}: {
  lead?: ReactNode;
  title: string;
  sub?: ReactNode;
  right?: ReactNode;
  onClick?: () => void;
  last?: boolean;
  /** Off when `right` already says what a tap does. */
  chevron?: boolean;
  /** A second button at the end of the row, next to the one that opens it. */
  action?: ReactNode;
}) {
  const style: CSSProperties = {
    width: '100%',
    minHeight: 64,
    boxSizing: 'border-box',
    padding: '11px 0',
    borderBottom: last ? 0 : '1px solid var(--border)',
    display: 'flex',
    alignItems: 'center',
    gap: 12,
    flexShrink: 0,
  };
  const body = (
    <>
      {lead}
      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
        <span style={{ font: '600 15px/1.2 var(--font-sans)', color: 'var(--foreground)' }}>{title}</span>
        {sub && <span style={{ font: '400 13px/1.3 var(--font-sans)', color: 'var(--muted-foreground)' }}>{sub}</span>}
      </span>
      {right}
    </>
  );
  if (!onClick) return <div style={style}>{body}</div>;
  const fila = (
    <button
      type="button"
      onClick={onClick}
      className="press-ghost"
      style={{ ...RESET, ...style, ...(action ? { borderBottom: 0, flexShrink: 1, minWidth: 0 } : { borderBottom: style.borderBottom }), padding: style.padding }}
    >
      {body}
      {chevron && (
        <span style={{ color: 'var(--muted-foreground)', display: 'flex' }}>
          <IconChevronRight size={18} />
        </span>
      )}
    </button>
  );
  if (!action) return fila;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, borderBottom: style.borderBottom, flexShrink: 0 }}>
      {fila}
      {action}
    </div>
  );
}

/** Status word with an optional time or reference under it, for the right of a ListRow. */
export function Estado({ tono, meta, children }: { tono: Tono; meta?: string; children: ReactNode }) {
  return (
    <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4, flexShrink: 0 }}>
      <span style={{ font: '600 13px/1.2 var(--font-sans)', color: TONO[tono] }}>{children}</span>
      {meta && <span style={{ font: '400 13px/1.3 var(--font-mono)', color: 'var(--muted-foreground)' }}>{meta}</span>}
    </span>
  );
}

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string; count?: number; icon?: ReactNode }[];
  onChange: (v: T) => void;
}) {
  // Three words do not fit next to their icons on a phone.
  const apilado = options.length > 2;
  return (
    <div
      role="group"
      aria-label={label}
      style={{ display: 'flex', gap: 4, padding: 4, borderRadius: RADIUS, background: 'var(--muted)', flexShrink: 0 }}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.value)}
            style={{
              ...RESET,
              flex: '1 1 0',
              height: apilado ? 54 : 44,
              padding: apilado ? '0 2px' : '0 10px',
              borderRadius: 9,
              border: `1px solid ${on ? 'var(--border)' : 'transparent'}`,
              background: on ? 'var(--card)' : 'transparent',
              color: on ? 'var(--foreground)' : 'var(--muted-foreground)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexDirection: apilado ? 'column' : 'row',
              gap: apilado ? 5 : 8,
              font: `600 ${apilado ? 13 : 14}px/1 var(--font-sans)`,
              whiteSpace: 'nowrap',
            }}
          >
            {!apilado && o.icon}
            {o.label}
            {((apilado && o.icon) || o.count !== undefined) && (
              <span style={{ display: 'flex', alignItems: 'center', gap: 6, order: apilado ? -1 : 0 }}>
                {apilado && o.icon}
                {o.count !== undefined && <span style={{ font: '500 13px/1 var(--font-mono)' }}>{o.count}</span>}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: right ? 44 : 0 }}>
      <h2 style={{ margin: 0, font: '600 15px/1.2 var(--font-sans)', color: 'var(--foreground)' }}>{children}</h2>
      {right}
    </div>
  );
}

/** Scrolling area between a screen's header and its footer. */
export function Body({ gap = 18, children }: { gap?: number; children: ReactNode }) {
  return (
    <div
      className="no-shrink"
      style={{
        flex: 1,
        minHeight: 0,
        overflowY: 'auto',
        padding: '12px 16px 18px',
        display: 'flex',
        flexDirection: 'column',
        gap,
      }}
    >
      {children}
    </div>
  );
}

export function Footer({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        display: 'flex',
        gap: 10,
        padding: '12px 16px 16px',
        borderTop: '1px solid var(--border)',
        flexShrink: 0,
      }}
    >
      {children}
    </div>
  );
}

/** Where a photo can be seen from: the phone or, once it is no longer there, the server. */
function useFoto(foto: FotoRef | null | undefined) {
  const { verFoto, demo } = useFuente();
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    let url: string | null = null;
    // The demo keeps its photos only behind these addresses.
    const soltar = () => url?.startsWith('blob:') && !demo && URL.revokeObjectURL(url);
    setSrc(null);
    if (foto)
      verFoto(foto).then((s) => {
        url = s;
        if (vivo) setSrc(s);
        else soltar();
      }, () => {});
    return () => {
      vivo = false;
      soltar();
    };
    // The photo behind an id never changes.
  }, [foto?.id]);
  return src;
}

/** Square photo slot. */
export function Foto({ foto, alt, size = 64 }: { foto: FotoRef | null | undefined; alt: string; size?: number }) {
  const src = useFoto(foto);
  return (
    <div
      style={{
        width: size,
        height: size,
        flexShrink: 0,
        borderRadius: RADIUS,
        overflow: 'hidden',
        background: 'var(--muted)',
        color: 'var(--muted-foreground)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {src ? <img src={src} alt={alt} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <SinFoto />}
    </div>
  );
}

/** The whole photo over the screen, to read what it says. A tap brings it closer and back. */
export function FotoGrande({ foto, onCerrar }: { foto: FotoRef; onCerrar: () => void }) {
  const src = useFoto(foto);
  const [cerca, setCerca] = useState(false);
  useAtras(onCerrar);
  return (
    <div role="dialog" aria-label="Foto ampliada" style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'var(--noche)', display: 'flex', flexDirection: 'column' }}>
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', display: 'flex', color: '#fff' }}>
        {src ? (
          <img src={src} alt="Foto ampliada" onClick={() => setCerca(!cerca)} style={{ margin: 'auto', cursor: 'pointer', ...(cerca ? { width: '250%' } : { maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }) }} />
        ) : (
          <span style={{ margin: 'auto', padding: 24, font: '400 15px/1.4 var(--font-sans)' }}>Buscando la foto… Si no está en este móvil, hace falta conexión.</span>
        )}
      </div>
      <div style={{ padding: 16, flexShrink: 0 }}>
        <Button onClick={onCerrar} variant="onDark" style={{ width: '100%' }}>
          Cerrar la foto
        </Button>
      </div>
    </div>
  );
}

const SinFoto = () => <span style={{ font: '400 12px/1.2 var(--font-sans)', textAlign: 'center' }}>Sin foto</span>;

/** Label over a value, for the facts at the top of a sheet. */
export function Dato({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
      <div style={{ font: '400 13px/1.25 var(--font-sans)', color: 'var(--muted-foreground)' }}>{label}</div>
      <div style={{ font: '600 15px/1.25 var(--font-sans)', color: 'var(--foreground)' }}>{children}</div>
    </div>
  );
}

/** Large figures side by side: what the note says, what was counted, what is off. */
export function Cifras({ items }: { items: { label: string; value: string; alert?: boolean }[] }) {
  return (
    <div style={{ display: 'flex', gap: 12 }}>
      {items.map((i) => (
        <div key={i.label} style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ font: '400 13px/1.25 var(--font-sans)', color: 'var(--muted-foreground)' }}>{i.label}</div>
          <div
            style={{
              font: '600 28px/1.1 var(--font-mono)',
              color: i.alert ? 'var(--destructive)' : 'var(--foreground)',
            }}
          >
            {i.value}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Icon column shared by lists that mix products and delivery notes. */
export const Marca = ({ color = 'var(--foreground)', children }: { color?: string; children: ReactNode }) => (
  <span style={{ width: 28, flexShrink: 0, display: 'flex', justifyContent: 'center', color }}>{children}</span>
);

/** Dashed square that asks for a photo. */
export function PedirFoto({ onClick, label, size = 78 }: { onClick: () => void; label: string; size?: number }) {
  return (
    <IconButton
      onClick={onClick}
      label={label}
      color="var(--muted-foreground)"
      style={{ width: size, height: size, border: '1px dashed var(--muted-foreground)' }}
    >
      <IconFoto size={22} />
    </IconButton>
  );
}

const CAMPO: CSSProperties = {
  height: 56,
  width: '100%',
  boxSizing: 'border-box',
  padding: '0 16px',
  borderRadius: RADIUS,
  border: '1px solid var(--border)',
  background: 'var(--card)',
  font: '400 16px/1.2 var(--font-sans)',
  color: 'var(--foreground)',
};
const ETIQUETA: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 7, font: '600 14px/1.2 var(--font-sans)', color: 'var(--foreground)' };

export function Campo({
  label,
  value,
  onChange,
  type = 'text',
  inputMode,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  inputMode?: 'decimal' | 'email';
}) {
  return (
    <label style={ETIQUETA}>
      {label}
      <input type={type} inputMode={inputMode} value={value} onChange={(e) => onChange(e.target.value)} autoComplete="off" style={CAMPO} />
    </label>
  );
}

export function CampoLargo({ label, value, onChange }: { label: string; value: string; onChange?: (v: string) => void }) {
  return (
    <label style={ETIQUETA}>
      {label}
      <textarea
        value={value}
        readOnly={!onChange}
        onChange={(e) => onChange?.(e.target.value)}
        rows={Math.min(18, value.split('\n').length + 3)}
        style={{ ...CAMPO, height: 'auto', padding: 14, resize: 'vertical', font: '400 15px/1.45 var(--font-sans)' }}
      />
    </label>
  );
}

/** A tick next to what it turns on. */
export const Casilla = ({ marcada, onCambiar, children }: { marcada: boolean; onCambiar: (v: boolean) => void; children: ReactNode }) => (
  <label style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 44, font: '400 15px/1.3 var(--font-sans)', color: 'var(--foreground)', cursor: 'pointer' }}>
    <input type="checkbox" checked={marcada} onChange={(e) => onCambiar(e.target.checked)} style={{ width: 20, height: 20, margin: 0, flexShrink: 0, accentColor: 'var(--primary)' }} />
    <span style={{ flex: 1, minWidth: 0 }}>{children}</span>
  </label>
);

/** What goes under a group of fields to explain it. */
export const Nota = ({ children }: { children: ReactNode }) => <div style={{ font: '400 13px/1.4 var(--font-sans)', color: 'var(--muted-foreground)' }}>{children}</div>;

/** Message inside a screen, with an optional button for what it asks. */
export function Aviso({ tono = 'neutro', titulo, accion, children }: { tono?: 'neutro' | 'alerta'; titulo: string; accion?: ReactNode; children?: ReactNode }) {
  const alerta = tono === 'alerta';
  return (
    <div
      role={alerta ? 'alert' : 'status'}
      style={{
        padding: '12px 12px 12px 16px',
        borderRadius: RADIUS,
        background: alerta ? 'var(--destructive-soft)' : 'var(--muted)',
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        flexShrink: 0,
      }}
    >
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
        <div style={{ font: '600 15px/1.25 var(--font-sans)', color: alerta ? 'var(--destructive)' : 'var(--foreground)' }}>{titulo}</div>
        {children && <div style={{ font: '400 13px/1.4 var(--font-sans)', color: 'var(--foreground)' }}>{children}</div>}
      </div>
      {accion}
    </div>
  );
}

/** Where a list would be when there is nothing in it. */
export const Vacio = ({ children }: { children: ReactNode }) => (
  <div style={{ padding: '14px 0', font: '400 15px/1.4 var(--font-sans)', color: 'var(--muted-foreground)' }}>{children}</div>
);

/** Records a short message: tap to talk, tap to finish. */
export function BotonVoz({ onAudio, onFallo, ocupado, style, children }: { onAudio: (b: Blob) => void; onFallo: () => void; ocupado: boolean; style?: CSSProperties; children: ReactNode }) {
  const { grabando, alternar } = useGrabacion(onAudio, onFallo);
  return (
    <Button onClick={alternar} disabled={ocupado} variant={grabando ? 'danger' : 'secondary'} icon={<IconMic size={20} />} style={{ height: 44, padding: '0 14px', fontSize: 14, ...style }}>
      {grabando ? 'Terminar' : ocupado ? 'Escuchando…' : children}
    </Button>
  );
}

/** Picks one of a few, showing the one chosen. */
export function Desplegable<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T | null;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  const [open, setOpen] = useState(false);
  useAtras(open ? () => setOpen(false) : undefined);
  return (
    <div style={{ position: 'relative' }}>
      <button
        type="button"
        aria-label={label}
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        style={{
          ...RESET,
          width: '100%',
          height: 56,
          padding: '0 16px',
          borderRadius: RADIUS,
          border: '1px solid var(--border)',
          background: 'var(--card)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          font: '600 15px var(--font-sans)',
          color: value === null ? 'var(--muted-foreground)' : 'var(--foreground)',
        }}
      >
        {options.find((o) => o.value === value)?.label ?? 'Elegir'}
        <div style={{ color: 'var(--muted-foreground)', flexShrink: 0, display: 'flex' }}>
          <IconChevronDown size={20} />
        </div>
      </button>
      {open && (
        <div
          style={{
            position: 'absolute',
            top: 60,
            left: 0,
            right: 0,
            zIndex: 20,
            maxHeight: 320,
            overflowY: 'auto',
            borderRadius: RADIUS,
            border: '1px solid var(--border)',
            background: 'var(--popover)',
            boxShadow: '0 18px 40px oklch(0 0 0 / .18)',
          }}
        >
          {options.map((o) => {
            const sel = o.value === value;
            return (
              <button
                type="button"
                key={o.value}
                onClick={() => {
                  onChange(o.value);
                  setOpen(false);
                }}
                className="press-ghost"
                style={{
                  ...RESET,
                  width: '100%',
                  minHeight: 52,
                  padding: '6px 16px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  font: `${sel ? 600 : 500} 15px var(--font-sans)`,
                  color: 'var(--popover-foreground)',
                  background: sel ? 'var(--accent)' : 'transparent',
                }}
              >
                {o.label}
                {sel && <IconCheck size={20} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
