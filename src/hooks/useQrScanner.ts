import { useEffect, useRef, type RefObject } from 'react';
import jsQR from 'jsqr';

const SCAN_EVERY_MS = 200;
const MAX_EDGE = 800;

/** Reads QR codes from a live preview. Decodes in JS because Android's WebView has no
 *  BarcodeDetector, and it has to work without coverage. */
export function useQrScanner(videoRef: RefObject<HTMLVideoElement>, active: boolean, onCode: (text: string) => void) {
  const handler = useRef(onCode);
  handler.current = onCode;

  useEffect(() => {
    if (!active) return;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const id = window.setInterval(() => {
      const video = videoRef.current;
      if (!ctx || !video?.videoWidth) return;
      const scale = Math.min(1, MAX_EDGE / Math.max(video.videoWidth, video.videoHeight));
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const text = jsQR(data, width, height, { inversionAttempts: 'dontInvert' })?.data;
      if (text) handler.current(text);
    }, SCAN_EVERY_MS);
    return () => window.clearInterval(id);
  }, [active, videoRef]);
}
