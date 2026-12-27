import { useEffect, useRef, type RefObject } from 'react';
import { leerCodigos, preparar, type Que } from '../lector/lector';

const MAX_EDGE = 1280;
/** How far around the guide it also looks, for a code held too close to fit in it. */
const MARGEN = 0.5;

type Zona = { x: number; y: number; w: number; h: number };

/** The part of the video behind the guide. The preview fills its box, so its edges are cut off. */
function zonaDe(video: HTMLVideoElement, guia: HTMLElement | null | undefined): Zona {
  const { videoWidth, videoHeight } = video;
  if (!guia) return { x: 0, y: 0, w: videoWidth, h: videoHeight };
  const v = video.getBoundingClientRect();
  const g = guia.getBoundingClientRect();
  const k = Math.max(v.width / videoWidth, v.height / videoHeight);
  return {
    x: videoWidth / 2 + (g.left - v.left - v.width / 2) / k,
    y: videoHeight / 2 + (g.top - v.top - v.height / 2) / k,
    w: g.width / k,
    h: g.height / k,
  };
}

async function mirar(video: HTMLVideoElement, que: Que, guia: HTMLElement | null | undefined): Promise<string | undefined> {
  const z = zonaDe(video, guia);
  const x = Math.max(0, Math.floor(z.x - z.w * MARGEN));
  const y = Math.max(0, Math.floor(z.y - z.h * MARGEN));
  const w = Math.min(video.videoWidth, Math.ceil(z.x + z.w * (1 + MARGEN))) - x;
  const h = Math.min(video.videoHeight, Math.ceil(z.y + z.h * (1 + MARGEN))) - y;
  const k = Math.min(1, MAX_EDGE / Math.max(w, h));
  const imagen = await createImageBitmap(video, x, y, w, h, { resizeWidth: Math.round(w * k), resizeHeight: Math.round(h * k) });
  // On a shelf the neighbours' codes also show: only what is aimed at counts.
  const lejos = (c: { x: number; y: number }) => Math.max(Math.abs((x + c.x / k - z.x) / z.w - 0.5), Math.abs((y + c.y / k - z.y) / z.h - 0.5));
  return (await leerCodigos(imagen, que))
    .filter((c) => lejos(c) <= 0.5)
    .sort((a, b) => lejos(a) - lejos(b))[0]?.texto;
}

/** Reads codes from a live preview, frame after frame, without anybody pressing anything. It
 *  calls again for as long as the code is in view. With `guia`, only codes centred inside it. */
export function useEscaner(
  videoRef: RefObject<HTMLVideoElement>,
  activo: boolean,
  que: Que,
  onCodigo: (texto: string) => void,
  guia?: RefObject<HTMLElement>,
) {
  const handler = useRef(onCodigo);
  handler.current = onCodigo;

  useEffect(() => {
    preparar();
    if (!activo) return;
    let parado = false;
    let previo = '';
    const siguiente = () => {
      const video = videoRef.current;
      if (video && 'requestVideoFrameCallback' in video) video.requestVideoFrameCallback(() => void vuelta());
      else requestAnimationFrame(() => void vuelta());
    };
    const vuelta = async () => {
      const video = videoRef.current;
      if (parado) return;
      const texto = video?.videoWidth ? await mirar(video, que, guia?.current).catch(() => undefined) : undefined;
      if (parado) return;
      if (texto) {
        // One misread barcode in ten passes the check digit, and here it is tried many times a
        // second: two readings have to agree. A QR corrects its own errors.
        if (que === 'qr' || texto === previo) handler.current(texto);
        previo = texto;
      }
      siguiente();
    };
    siguiente();
    return () => {
      parado = true;
    };
  }, [activo, que, videoRef, guia]);
}
