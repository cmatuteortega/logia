import { useEffect, useRef, useState, type FormEvent } from 'react';
import Header from '../components/Header';
import { Button, RADIUS } from '../components/ui';
import { useCamera } from '../hooks/useCamera';
import { useQrScanner } from '../hooks/useQrScanner';
import { DEV_LOGIN, loginAsDev, loginWithPassword, loginWithQr, type Usuario } from '../services/auth';

type Props = { onLogin: (u: Usuario) => void };

const QR_ERROR_MS = 2500;

const corner = (v: 'top' | 'bottom', h: 'left' | 'right') => ({
  position: 'absolute' as const,
  [h]: 0,
  [v]: 0,
  width: 34,
  height: 34,
  [`border${h === 'left' ? 'Left' : 'Right'}`]: '3px solid var(--chart-1)',
  [`border${v === 'top' ? 'Top' : 'Bottom'}`]: '3px solid var(--chart-1)',
  [`border${v === 'top' ? 'Top' : 'Bottom'}${h === 'left' ? 'Left' : 'Right'}Radius`]: 12,
});

const FIELD = {
  height: 56,
  width: '100%',
  boxSizing: 'border-box' as const,
  padding: '0 16px',
  borderRadius: RADIUS,
  border: '1px solid var(--border)',
  background: 'var(--card)',
  outline: 0,
  font: '400 16px/1 var(--font-sans)',
  color: 'var(--foreground)',
};

const LABEL = {
  display: 'flex',
  flexDirection: 'column' as const,
  gap: 7,
  font: '600 14px/1.2 var(--font-sans)',
  color: 'var(--foreground)',
};

function DevButton({ onLogin, color }: Props & { color: string }) {
  if (!DEV_LOGIN) return null;
  return (
    <button
      type="button"
      onClick={() => {
        const u = loginAsDev();
        if (u) onLogin(u);
      }}
      className="press"
      style={{
        height: 48,
        background: 'transparent',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: RADIUS,
        border: '1px dashed currentColor',
        font: '500 13px var(--font-mono)',
        color,
        cursor: 'pointer',
        flexShrink: 0,
      }}
    >
      Acceso dev
    </button>
  );
}

function QrLogin({ onLogin, onPassword }: Props & { onPassword: () => void }) {
  const cam = useCamera(true);
  const [invalid, setInvalid] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  useQrScanner(cam.videoRef, cam.ready, (text) => {
    const u = loginWithQr(text);
    if (u) {
      onLogin(u);
      return;
    }
    window.clearTimeout(timer.current);
    setInvalid(true);
    timer.current = window.setTimeout(() => setInvalid(false), QR_ERROR_MS);
  });

  const hint = cam.failed
    ? 'Sin acceso a la cámara. Entra con usuario y contraseña.'
    : invalid
      ? 'Este QR no es de una tarjeta de empleado'
      : 'Centra el QR de tu tarjeta de empleado';

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', background: '#14100c' }}>
      <div
        style={{
          flex: 1,
          minHeight: 0,
          width: '100%',
          maxWidth: 640,
          margin: '0 auto',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '22px 20px 18px', flexShrink: 0 }}>
          <div style={{ font: '600 24px/1.1 var(--font-heading)', letterSpacing: '-.01em', color: '#fff' }}>
            Identifícate
          </div>
          <div style={{ font: '400 14px/1.35 var(--font-sans)', color: 'rgba(255,255,255,.7)' }}>
            Escanea el QR de tu tarjeta para empezar el turno.
          </div>
        </div>

        <div
          style={{
            flex: 1,
            minHeight: 0,
            position: 'relative',
            margin: '0 12px',
            borderRadius: RADIUS,
            overflow: 'hidden',
            background: '#221c15',
          }}
        >
          <video
            ref={cam.videoRef}
            playsInline
            muted
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              display: cam.ready ? 'block' : 'none',
            }}
          />
          <div
            style={{
              position: 'absolute',
              inset: '0 0 40px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <div
              style={{
                position: 'relative',
                width: '66%',
                maxWidth: 260,
                aspectRatio: '1',
                borderRadius: 12,
                boxShadow: '0 0 0 9999px rgba(0,0,0,.36)',
              }}
            >
              <div style={corner('top', 'left')} />
              <div style={corner('top', 'right')} />
              <div style={corner('bottom', 'left')} />
              <div style={corner('bottom', 'right')} />
            </div>
          </div>
          <div
            style={{ position: 'absolute', left: 16, right: 16, bottom: 14, display: 'flex', justifyContent: 'center' }}
          >
            <div
              role="status"
              style={{
                maxWidth: '100%',
                padding: '9px 14px',
                borderRadius: 12,
                background: invalid ? 'var(--destructive)' : 'rgba(0,0,0,.62)',
                font: '500 13px/1.35 var(--font-sans)',
                color: '#fff',
                textAlign: 'center',
              }}
            >
              {hint}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '14px 16px 18px', flexShrink: 0 }}>
          <Button onClick={onPassword} variant="onDark">
            Entrar con usuario y contraseña
          </Button>
          <DevButton onLogin={onLogin} color="rgba(255,255,255,.7)" />
        </div>
      </div>
    </div>
  );
}

function PasswordLogin({ onLogin, onBack }: Props & { onBack: () => void }) {
  const [usuario, setUsuario] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(false);
  const ready = !!usuario.trim() && !!password;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    const u = loginWithPassword(usuario, password);
    if (u) {
      onLogin(u);
      return;
    }
    setError(true);
    setPassword('');
  };

  return (
    <div style={{ height: '100%', maxWidth: 480, margin: '0 auto', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title="Entrar con usuario" sub="Volver para escanear el QR" />
      <form
        onSubmit={submit}
        className="no-shrink"
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
          padding: '14px 16px 18px',
        }}
      >
        <label style={LABEL}>
          Usuario
          <input
            value={usuario}
            onChange={(e) => {
              setUsuario(e.target.value);
              setError(false);
            }}
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            autoFocus
            style={FIELD}
          />
        </label>
        <label style={LABEL}>
          Contraseña
          <input
            type="password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              setError(false);
            }}
            autoComplete="current-password"
            style={{ ...FIELD, borderColor: error ? 'var(--destructive)' : 'var(--border)' }}
          />
        </label>
        {error && (
          <div role="alert" style={{ font: '500 13px/1.35 var(--font-sans)', color: 'var(--destructive)' }}>
            Usuario o contraseña incorrectos.
          </div>
        )}
        <Button type="submit" disabled={!ready}>
          Entrar
        </Button>
        <DevButton onLogin={onLogin} color="var(--muted-foreground)" />
      </form>
    </div>
  );
}

export default function Login({ onLogin }: Props) {
  const [mode, setMode] = useState<'qr' | 'password'>('qr');
  return mode === 'qr' ? (
    <QrLogin onLogin={onLogin} onPassword={() => setMode('password')} />
  ) : (
    <PasswordLogin onLogin={onLogin} onBack={() => setMode('qr')} />
  );
}
