import { useEffect, useRef, useState, type FormEvent } from 'react';
import Header from '../components/Header';
import { LogoAlba } from '../components/Marca';
import { Button, RADIUS } from '../components/ui';
import { useCamera } from '../hooks/useCamera';
import { useEscaner } from '../hooks/useEscaner';
import type { Usuario } from '../datos/tipos';

/** Who checks the badge and the password: the server, or the sample list in the demo. */
export type Acceso = {
  /** Null when the code is not a badge of ours; it fails when the badge no longer works. */
  qr: (texto: string) => Promise<Usuario | null>;
  clave: (usuario: string, password: string) => Promise<Usuario>;
  campo: 'Correo' | 'Usuario';
};

type Props = { acceso: Acceso; onLogin: (u: Usuario) => void; onDemo: () => void };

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

const DemoButton = ({ onDemo, color }: { onDemo: () => void; color: string }) => (
  <button
    type="button"
    onClick={onDemo}
    className="press"
    style={{ height: 44, border: 0, background: 'transparent', font: '600 14px var(--font-sans)', color, cursor: 'pointer', flexShrink: 0 }}
  >
    Ver la demostración
  </button>
);

function QrLogin({ acceso, onLogin, onDemo, onPassword }: Props & { onPassword: () => void }) {
  const cam = useCamera(true);
  const [invalid, setInvalid] = useState<string | null>(null);
  const [entrando, setEntrando] = useState(false);
  // The camera sees the same badge several times a second.
  const ocupado = useRef(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  useEscaner(cam.videoRef, cam.ready, 'qr', (text) => {
    if (ocupado.current) return;
    ocupado.current = true;
    navigator.vibrate?.(60);
    setEntrando(true);
    const fallar = (motivo: string) => {
      setInvalid(motivo);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        ocupado.current = false;
        setInvalid(null);
      }, QR_ERROR_MS);
    };
    acceso
      .qr(text)
      .then(
        (u) => (u ? onLogin(u) : fallar('Este QR no es de una tarjeta de empleado')),
        (e: Error) => fallar(e.message),
      )
      .finally(() => setEntrando(false));
  });

  const hint = cam.failed
    ? `Sin acceso a la cámara. Entra con ${acceso.campo.toLowerCase()} y contraseña.`
    : invalid ?? (entrando
      ? 'Entrando…'
      : 'Centra el QR de tu tarjeta de empleado');

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', background: 'var(--noche)' }}>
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
          <div style={{ marginBottom: 20 }}>
            <LogoAlba alto={34} noche />
          </div>
          <div style={{ font: '400 28px/1.1 var(--font-heading)', letterSpacing: '-.01em', color: '#fff' }}>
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
            background: 'var(--noche-alta)',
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
            Entrar con {acceso.campo.toLowerCase()} y contraseña
          </Button>
          <DemoButton onDemo={onDemo} color="rgba(255,255,255,.8)" />
        </div>
      </div>
    </div>
  );
}

function PasswordLogin({ acceso, onLogin, onDemo, onBack }: Props & { onBack: () => void }) {
  const [usuario, setUsuario] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [entrando, setEntrando] = useState(false);
  const ready = !!usuario.trim() && !!password && !entrando;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    setEntrando(true);
    try {
      onLogin(await acceso.clave(usuario, password));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se ha podido entrar.');
      setPassword('');
      setEntrando(false);
    }
  };

  return (
    <div style={{ height: '100%', maxWidth: 480, margin: '0 auto', display: 'flex', flexDirection: 'column' }}>
      <Header onBack={onBack} title={`Entrar con ${acceso.campo.toLowerCase()}`} sub="Volver para escanear el QR" />
      <form
        onSubmit={(e) => void submit(e)}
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
          {acceso.campo}
          <input
            value={usuario}
            onChange={(e) => {
              setUsuario(e.target.value);
              setError(null);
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
              setError(null);
            }}
            autoComplete="current-password"
            style={{ ...FIELD, borderColor: error ? 'var(--destructive)' : 'var(--border)' }}
          />
        </label>
        {error && (
          <div role="alert" style={{ font: '500 13px/1.35 var(--font-sans)', color: 'var(--destructive)' }}>
            {error}
          </div>
        )}
        <Button type="submit" disabled={!ready}>
          {entrando ? 'Entrando…' : 'Entrar'}
        </Button>
        <DemoButton onDemo={onDemo} color="var(--primary)" />
      </form>
    </div>
  );
}

export default function Login(p: Props) {
  const [mode, setMode] = useState<'qr' | 'password'>('qr');
  return mode === 'qr' ? <QrLogin {...p} onPassword={() => setMode('password')} /> : <PasswordLogin {...p} onBack={() => setMode('qr')} />;
}
