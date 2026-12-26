import { useEffect, useState, type ReactNode } from 'react';

const WIDE = '(min-width: 900px)';

/** True when there is room for the menu and a screen side by side. */
export function useWide(): boolean {
  const [wide, setWide] = useState(() => window.matchMedia(WIDE).matches);
  useEffect(() => {
    const mq = window.matchMedia(WIDE);
    const update = () => setWide(mq.matches);
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);
  return wide;
}

/** Fills the window and keeps clear of the system bars. */
export default function Shell({ franja, children }: { /** Strip above every screen. */ franja?: ReactNode; children: ReactNode }) {
  return (
    <div
      style={{
        height: '100dvh',
        boxSizing: 'border-box',
        paddingTop: 'env(safe-area-inset-top)',
        paddingBottom: 'env(safe-area-inset-bottom)',
        background: 'var(--background)',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {franja}
      <div
        style={{
          position: 'relative',
          flex: 1,
          minHeight: 0,
          background: 'var(--background)',
          fontFamily: 'var(--font-sans)',
          overflow: 'hidden',
        }}
      >
        {children}
      </div>
    </div>
  );
}

/** Centred column, so lists and forms keep a readable width on tablets and desktops. */
export function Column({ full, children }: { full?: boolean; children: ReactNode }) {
  return <div style={{ height: '100%', maxWidth: full ? undefined : 720, margin: '0 auto' }}>{children}</div>;
}
