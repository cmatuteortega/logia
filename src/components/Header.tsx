import type { ReactNode } from 'react';
import { IconBack } from './icons';
import { IconButton } from './ui';
import { useAtras } from '../hooks/useAtras';

type Props = {
  /** Omit when the screen has nowhere to go back to. */
  onBack?: () => void;
  title: ReactNode;
  sub?: ReactNode;
  right?: ReactNode;
};

export default function Header({ onBack, title, sub, right }: Props) {
  useAtras(onBack);
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        minHeight: 56,
        padding: onBack ? '6px 4px' : '6px 4px 6px 16px',
        flexShrink: 0,
      }}
    >
      {onBack && (
        <IconButton onClick={onBack} label="Volver">
          <IconBack />
        </IconButton>
      )}
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
        <h1 style={{ margin: 0, font: '400 20px/1.15 var(--font-heading)', color: 'var(--foreground)' }}>{title}</h1>
        {sub && <div style={{ font: '400 13px/1.25 var(--font-sans)', color: 'var(--muted-foreground)' }}>{sub}</div>}
      </div>
      {right}
    </div>
  );
}
