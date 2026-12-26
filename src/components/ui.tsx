import type { CSSProperties, ReactNode } from 'react';
import type { Tono } from '../data/fixtures';
import { IconChevronRight } from './icons';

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
        <span style={{ font: '600 19px/1.1 var(--font-heading)' }}>{title}</span>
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
}: {
  lead?: ReactNode;
  title: string;
  sub?: ReactNode;
  right?: ReactNode;
  onClick?: () => void;
  last?: boolean;
  /** Off when `right` already says what a tap does. */
  chevron?: boolean;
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
  return (
    <button
      type="button"
      onClick={onClick}
      className="press-ghost"
      style={{ ...RESET, ...style, borderBottom: style.borderBottom, padding: style.padding }}
    >
      {body}
      {chevron && (
        <span style={{ color: 'var(--muted-foreground)', display: 'flex' }}>
          <IconChevronRight size={18} />
        </span>
      )}
    </button>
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
  options: { value: T; label: string; count?: number; icon: ReactNode }[];
  onChange: (v: T) => void;
}) {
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
              height: 44,
              padding: '0 10px',
              borderRadius: 9,
              border: `1px solid ${on ? 'var(--border)' : 'transparent'}`,
              background: on ? 'var(--card)' : 'transparent',
              color: on ? 'var(--foreground)' : 'var(--muted-foreground)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              font: '600 14px/1 var(--font-sans)',
              whiteSpace: 'nowrap',
            }}
          >
            {o.icon}
            {o.label}
            {o.count !== undefined && <span style={{ font: '500 13px/1 var(--font-mono)' }}>{o.count}</span>}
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

/** Square photo slot shared by the line and breakage forms. */
export function Foto({ src, alt, size = 64 }: { src: string | null; alt: string; size?: number }) {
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
