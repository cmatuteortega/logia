import { useRef, useState } from 'react';
import { useFuente } from '../datos/fuente';
import { useAtras } from '../hooks/useAtras';
import { reducir, useCamera } from '../hooks/useCamera';
import { useEscaner } from '../hooks/useEscaner';
import { IconBack, IconFoto, IconTorch } from '../components/icons';
import { Button, IconButton, RADIUS } from '../components/ui';

export type CamMode = 'albaran' | 'etiqueta' | 'incidencia' | 'rotura-ean' | 'rotura-albaran' | 'ficha';

const GUIDES: Record<CamMode, string> = {
  albaran: 'Encaja el albarán completo dentro del marco',
  etiqueta: 'Etiqueta del producto: EAN y caducidad legibles',
  incidencia: 'Que se vean el producto y su estado',
  'rotura-ean': 'Centra el código de barras: se lee solo',
  'rotura-albaran': 'Encaja el albarán del conductor en el marco',
  ficha: 'Etiqueta del producto: nombre y EAN legibles',
};

const FRAME: Record<CamMode, { top: string; bottom: string }> = {
  albaran: { top: '14%', bottom: '20%' },
  etiqueta: { top: '26%', bottom: '30%' },
  incidencia: { top: '14%', bottom: '20%' },
  'rotura-ean': { top: '32%', bottom: '36%' },
  'rotura-albaran': { top: '14%', bottom: '20%' },
  ficha: { top: '26%', bottom: '30%' },
};

const ANALYZING: Partial<Record<CamMode, [string, string]>> = {
  albaran: ['Guardando la foto…', 'Después se leen proveedor, número y todas las líneas.'],
  'rotura-ean': ['Buscando el producto…', 'Cruzando el código con las fichas de la tienda.'],
  'rotura-albaran': ['Leyendo el albarán…', 'Identificando la entrega para imputar la rotura.'],
};

type Props = {
  mode: CamMode;
  title: string;
  subtitle: string;
  analyzing?: boolean;
  onBack: () => void;
  /** Null only in the demo, which works without a camera. */
  onShoot: (photo: Blob | null) => void;
  /** The barcode in the preview, read without pressing anything. Only once. */
  onCodigo?: (codigo: string, foto: Promise<Blob | null>) => void;
  /** Goes on without a photo. */
  onManual?: () => void;
};

const corner = (v: 'top' | 'bottom', h: 'left' | 'right', frame: { top: string; bottom: string }) => ({
  position: 'absolute' as const,
  [h]: '8%',
  [v]: v === 'top' ? frame.top : frame.bottom,
  width: 34,
  height: 34,
  [`border${h === 'left' ? 'Left' : 'Right'}`]: '3px solid var(--chart-1)',
  [`border${v === 'top' ? 'Top' : 'Bottom'}`]: '3px solid var(--chart-1)',
  [`border${v === 'top' ? 'Top' : 'Bottom'}${h === 'left' ? 'Left' : 'Right'}Radius`]: 12,
});

/** Covers whatever screen opens it, so what was being filled in is still there afterwards. */
export default function Camera({ mode, title, subtitle, analyzing = false, onBack, onShoot, onCodigo, onManual }: Props) {
  const { demo } = useFuente();
  useAtras(onBack);
  const cam = useCamera(!analyzing);
  const frame = FRAME[mode];
  const [analyzingTitle, analyzingBody] = ANALYZING[mode] ?? ['Un momento…', ''];
  const archivo = useRef<HTMLInputElement>(null);
  const [mala, setMala] = useState(false);
  const marco = useRef<HTMLDivElement>(null);
  const leido = useRef(false);
  useEscaner(cam.videoRef, cam.ready && !!onCodigo, 'barras', (codigo) => {
    if (leido.current) return;
    leido.current = true;
    navigator.vibrate?.(60);
    onCodigo?.(codigo, cam.capture().catch(() => null));
  }, marco);
  const shoot = async () => {
    const foto = await cam.capture();
    if (foto || demo) onShoot(foto);
  };

  return (
    <div style={{ position: 'absolute', inset: 0, zIndex: 30 }}>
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
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '4px',
              flexShrink: 0,
            }}
          >
            <IconButton onClick={onBack} label="Volver" color="#fff" className="press">
              <IconBack />
            </IconButton>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, minWidth: 0 }}>
              <div style={{ font: '600 18px/1.15 var(--font-heading)', color: '#fff' }}>{title}</div>
              <div style={{ font: '400 13px/1.25 var(--font-sans)', color: 'rgba(255,255,255,.7)' }}>{subtitle}</div>
            </div>
            <div style={{ width: 48 }} />
          </div>

          <div style={{ height: 8, flexShrink: 0 }} />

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
            {!cam.ready && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <div
                  style={{ font: '400 14px/1.5 var(--font-sans)', color: 'rgba(255,255,255,.6)', textAlign: 'center' }}
                >
                  {demo || !cam.failed ? 'Sin imagen de cámara' : 'Sin acceso a la cámara. Elige una foto de la galería.'}
                </div>
              </div>
            )}
            <div
              ref={marco}
              style={{
                position: 'absolute',
                left: '8%',
                right: '8%',
                top: frame.top,
                bottom: frame.bottom,
                borderRadius: 12,
                boxShadow: '0 0 0 9999px rgba(0,0,0,.36)',
              }}
            />
            <div style={corner('top', 'left', frame)} />
            <div style={corner('top', 'right', frame)} />
            <div style={corner('bottom', 'left', frame)} />
            <div style={corner('bottom', 'right', frame)} />
            <div
              style={{
                position: 'absolute',
                left: '8%',
                right: '8%',
                height: 2,
                background: 'linear-gradient(90deg,transparent,var(--chart-1),transparent)',
                animation: 'scanline 2.6s ease-in-out infinite alternate',
              }}
            />
            <IconButton
              onClick={cam.toggleTorch}
              label="Linterna"
              pressed={cam.torch}
              color={cam.torch ? 'var(--chart-1)' : '#fff'}
              className="press"
              style={{ position: 'absolute', top: 10, right: 10, background: 'rgba(0,0,0,.5)' }}
            >
              <IconTorch size={22} />
            </IconButton>
            <div
              style={{
                position: 'absolute',
                left: 16,
                right: 16,
                bottom: 14,
                display: 'flex',
                justifyContent: 'center',
              }}
            >
              <div
                style={{
                  maxWidth: '100%',
                  padding: '9px 14px',
                  borderRadius: 12,
                  background: 'rgba(0,0,0,.62)',
                  font: '500 14px/1.35 var(--font-sans)',
                  color: '#fff',
                  textAlign: 'center',
                }}
              >
                {mala ? 'Esa imagen no se puede abrir. Prueba con otra.' : GUIDES[mode]}
              </div>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 24,
              padding: '14px 22px 16px',
              flexShrink: 0,
            }}
          >
            <div style={{ width: 84, display: 'flex', justifyContent: 'center' }}>
              <IconButton onClick={() => archivo.current?.click()} label="Elegir una foto de la galería" color="#fff" className="press" style={{ background: 'rgba(255,255,255,.12)' }}>
                <IconFoto size={22} />
              </IconButton>
              <input
                ref={archivo}
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) reducir(f).then(onShoot, () => setMala(true));
                }}
              />
            </div>
            <IconButton
              onClick={() => void shoot()}
              label="Hacer foto"
              className="press"
              style={{ width: 82, height: 82, borderRadius: 41, border: '4px solid rgba(255,255,255,.85)' }}
            >
              <div style={{ width: 64, height: 64, borderRadius: 32, background: '#fff', flexShrink: 0 }} />
            </IconButton>
            {onManual ? (
              <Button onClick={onManual} variant="onDark" style={{ width: 84, height: 48, padding: 0, fontSize: 14 }}>
                Manual
              </Button>
            ) : (
              <div style={{ width: 84 }} />
            )}
          </div>
        </div>
      </div>

      {analyzing && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'rgba(20,16,12,.88)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 18,
            padding: '0 20px',
          }}
        >
          <div
            style={{
              width: 52,
              height: 52,
              borderRadius: 26,
              border: '3px solid rgba(255,255,255,.18)',
              borderTopColor: 'var(--chart-1)',
              animation: 'spin .9s linear infinite',
            }}
          />
          <div style={{ font: '600 18px/1.3 var(--font-heading)', color: '#fff', textAlign: 'center' }}>
            {analyzingTitle}
          </div>
          <div
            style={{
              font: '400 14px/1.45 var(--font-sans)',
              color: 'rgba(255,255,255,.75)',
              textAlign: 'center',
              maxWidth: 280,
            }}
          >
            {analyzingBody}
          </div>
        </div>
      )}
    </div>
  );
}
