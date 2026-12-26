import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { IconBack, IconFoto, IconMas, IconMenos, IconMic, IconTorch } from '../components/icons';
import { Button, IconButton, RADIUS } from '../components/ui';
import { useCamera } from '../hooks/useCamera';
import { una, type FotoRef } from './almacen';
import { useGrabacion } from './audio';
import { db } from './supabase';

export const SUAVE: CSSProperties = { font: '400 13px/1.35 var(--font-sans)', color: 'var(--muted-foreground)' };

const CAMPO: CSSProperties = {
  height: 52,
  width: '100%',
  boxSizing: 'border-box',
  padding: '0 14px',
  borderRadius: RADIUS,
  border: '1px solid var(--border)',
  background: 'var(--card)',
  font: '400 16px/1.2 var(--font-sans)',
  color: 'var(--foreground)',
};

export function Campo({
  label,
  value,
  onChange,
  type = 'text',
  inputMode,
  autoComplete,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  inputMode?: 'decimal' | 'email';
  autoComplete?: string;
}) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 7, font: '600 14px/1.2 var(--font-sans)', color: 'var(--foreground)' }}>
      {label}
      <input
        type={type}
        inputMode={inputMode}
        autoComplete={autoComplete}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={CAMPO}
      />
    </label>
  );
}

export function CampoLargo({ label, value, onChange, readOnly }: { label: string; value: string; onChange?: (v: string) => void; readOnly?: boolean }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 7, font: '600 14px/1.2 var(--font-sans)', color: 'var(--foreground)' }}>
      {label}
      <textarea
        value={value}
        readOnly={readOnly}
        onChange={(e) => onChange?.(e.target.value)}
        rows={Math.min(18, value.split('\n').length + 3)}
        style={{ ...CAMPO, height: 'auto', padding: 14, resize: 'vertical', font: '400 15px/1.45 var(--font-sans)' }}
      />
    </label>
  );
}

const aTexto = (n: number | null) => (n === null ? '' : String(n).replace('.', ','));
export const aNumero = (t: string): number | null => {
  const n = Number(t.trim().replace(',', '.'));
  return t.trim() && Number.isFinite(n) && n >= 0 ? n : null;
};

/** Quantity that starts empty: a count nobody typed must not look like one. */
export function Cantidad({ label, hint, value, onChange }: { label: string; hint?: string; value: number | null; onChange: (n: number | null) => void }) {
  const [texto, setTexto] = useState(aTexto(value));
  useEffect(() => {
    setTexto((t) => (aNumero(t) === value ? t : aTexto(value)));
  }, [value]);
  const paso = (d: number) => onChange(Math.max(0, (value ?? 0) + d));
  const boton = { width: 52, height: 52, background: 'var(--secondary)' };
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '11px 11px 11px 16px',
        border: '1px solid var(--border)',
        borderRadius: RADIUS,
        background: 'var(--card)',
      }}
    >
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
        <div style={{ font: '600 15px/1.2 var(--font-sans)', color: 'var(--foreground)' }}>{label}</div>
        {hint && <div style={SUAVE}>{hint}</div>}
      </div>
      <IconButton onClick={() => paso(-1)} label={`Quitar · ${label}`} className="press" style={boton}>
        <IconMenos />
      </IconButton>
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
        style={{ ...CAMPO, width: 76, padding: 0, textAlign: 'center', font: '600 24px/1 var(--font-mono)' }}
      />
      <IconButton onClick={() => paso(1)} label={`Añadir · ${label}`} className="press" style={boton}>
        <IconMas />
      </IconButton>
    </div>
  );
}

export function Aviso({ tono = 'neutro', titulo, children }: { tono?: 'neutro' | 'alerta'; titulo: string; children?: ReactNode }) {
  const alerta = tono === 'alerta';
  return (
    <div
      role={alerta ? 'alert' : 'status'}
      style={{
        padding: '12px 16px',
        borderRadius: RADIUS,
        background: alerta ? 'var(--destructive-soft)' : 'var(--muted)',
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
        flexShrink: 0,
      }}
    >
      <div style={{ font: '600 15px/1.25 var(--font-sans)', color: alerta ? 'var(--destructive)' : 'var(--foreground)' }}>{titulo}</div>
      {children && <div style={{ font: '400 13px/1.4 var(--font-sans)', color: 'var(--foreground)' }}>{children}</div>}
    </div>
  );
}

export function BotonVoz({ onAudio, onFallo, ocupado, children }: { onAudio: (b: Blob) => void; onFallo: () => void; ocupado: boolean; children: ReactNode }) {
  const { grabando, alternar } = useGrabacion(onAudio, onFallo);
  return (
    <Button
      onClick={() => void alternar()}
      disabled={ocupado}
      variant={grabando ? 'danger' : 'secondary'}
      icon={<IconMic size={22} />}
      style={{ flex: 1 }}
    >
      {grabando ? 'Terminar' : ocupado ? 'Escuchando…' : children}
    </Button>
  );
}

/** Shows a photo from the phone, or from the server once the phone no longer has it. */
export function FotoGuardada({ foto, size = 78 }: { foto: Pick<FotoRef, 'id' | 'ruta' | 'tipo'>; size?: number }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    let local: string | null = null;
    void (async () => {
      const f = await una('fotos', foto.id).catch(() => undefined);
      if (!vivo) return;
      if (f) {
        local = URL.createObjectURL(f.blob);
        setSrc(local);
        return;
      }
      const { data } = await db.storage.from('fotos').createSignedUrl(foto.ruta, 3600);
      if (vivo && data) setSrc(data.signedUrl);
    })();
    return () => {
      vivo = false;
      if (local) URL.revokeObjectURL(local);
    };
  }, [foto.id, foto.ruta]);
  const caja: CSSProperties = {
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
  };
  return (
    <div style={caja}>
      {src ? <img src={src} alt={`Foto de ${foto.tipo}`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <IconFoto size={22} />}
    </div>
  );
}

const MAX_EDGE = 1920;

async function reducir(archivo: Blob): Promise<Blob> {
  const img = await createImageBitmap(archivo);
  const k = Math.min(1, MAX_EDGE / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k);
  c.height = Math.round(img.height * k);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return new Promise((ok, ko) => c.toBlob((b) => (b ? ok(b) : ko(new Error('foto vacía'))), 'image/jpeg', 0.82));
}

/** Full-screen camera. Without one, or without permission, a photo can still be picked. */
export function Captura({ titulo, guia, onFoto, onBack }: { titulo: string; guia: string; onFoto: (b: Blob) => void; onBack: () => void }) {
  const cam = useCamera(true);
  const archivo = useRef<HTMLInputElement>(null);
  const [error, setError] = useState(false);

  const disparar = async () => {
    const url = cam.capture();
    if (url) onFoto(await (await fetch(url)).blob());
  };

  return (
    <div style={{ height: '100%', background: '#14100c' }}>
      <div style={{ height: '100%', maxWidth: 640, margin: '0 auto', display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', alignItems: 'center', padding: 4, flexShrink: 0 }}>
          <IconButton onClick={onBack} label="Volver" color="#fff" className="press">
            <IconBack />
          </IconButton>
          <div style={{ flex: 1, textAlign: 'center', font: '600 18px/1.15 var(--font-heading)', color: '#fff' }}>{titulo}</div>
          <IconButton onClick={cam.toggleTorch} label="Linterna" pressed={cam.torch} color={cam.torch ? 'var(--chart-1)' : '#fff'} className="press">
            <IconTorch size={22} />
          </IconButton>
        </div>
        <div style={{ flex: 1, minHeight: 0, position: 'relative', margin: '8px 12px 0', borderRadius: RADIUS, overflow: 'hidden', background: '#221c15' }}>
          <video
            ref={cam.videoRef}
            playsInline
            muted
            style={{ width: '100%', height: '100%', objectFit: 'contain', display: cam.ready ? 'block' : 'none' }}
          />
          <div style={{ position: 'absolute', left: 16, right: 16, bottom: 14, display: 'flex', justifyContent: 'center' }}>
            <div
              role="status"
              style={{ padding: '9px 14px', borderRadius: 12, background: 'rgba(0,0,0,.62)', font: '500 14px/1.35 var(--font-sans)', color: '#fff', textAlign: 'center' }}
            >
              {error ? 'No se ha podido abrir esa foto' : cam.failed ? 'Sin acceso a la cámara. Elige una foto.' : guia}
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 24, padding: '14px 22px 16px', flexShrink: 0 }}>
          <div style={{ width: 84 }} />
          <IconButton
            onClick={() => void disparar()}
            label="Hacer foto"
            className="press"
            style={{ width: 82, height: 82, borderRadius: 41, border: '4px solid rgba(255,255,255,.85)', opacity: cam.ready ? 1 : 0.4 }}
          >
            <div style={{ width: 64, height: 64, borderRadius: 32, background: '#fff', flexShrink: 0 }} />
          </IconButton>
          <Button onClick={() => archivo.current?.click()} variant="onDark" style={{ width: 84, height: 48, padding: 0, fontSize: 14 }}>
            Galería
          </Button>
          <input
            ref={archivo}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) reducir(f).then(onFoto, () => setError(true));
            }}
          />
        </div>
      </div>
    </div>
  );
}
