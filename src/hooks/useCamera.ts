import { useCallback, useEffect, useRef, useState } from 'react';

const MAX_EDGE = 1920;

type TorchConstraint = MediaTrackConstraintSet & { torch?: boolean };

/** Photos leave the phone small enough for a weak signal and still legible. */
export async function reducir(origen: Blob | HTMLVideoElement): Promise<Blob> {
  const img = origen instanceof Blob ? await createImageBitmap(origen) : origen;
  const [w, h] = img instanceof HTMLVideoElement ? [img.videoWidth, img.videoHeight] : [img.width, img.height];
  const k = Math.min(1, MAX_EDGE / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * k);
  c.height = Math.round(h * k);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return new Promise((ok, ko) => c.toBlob((b) => (b ? ok(b) : ko(new Error('foto vacía'))), 'image/jpeg', 0.82));
}

/** Rear-facing preview + still capture. Falls back silently to the placeholder
 *  viewfinder when there is no camera or the user denies permission. */
export function useCamera(active: boolean) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [torch, setTorch] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    setFailed(false);

    // Absent outside a secure context.
    if (!navigator.mediaDevices) {
      setFailed(true);
      return;
    }
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 } }, audio: false })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const track = stream.getVideoTracks()[0];
        setTorchSupported('torch' in (track?.getCapabilities?.() ?? {}));
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
        setReady(true);
      })
      .catch(() => {
        if (cancelled) return;
        setReady(false);
        setFailed(true);
      });

    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      setReady(false);
      setTorch(false);
    };
  }, [active]);

  const toggleTorch = useCallback(() => {
    const next = !torch;
    setTorch(next);
    const track = streamRef.current?.getVideoTracks()[0];
    if (track && torchSupported) {
      void track.applyConstraints({ advanced: [{ torch: next } as TorchConstraint] }).catch(() => {});
    }
  }, [torch, torchSupported]);

  const capture = useCallback(async (): Promise<Blob | null> => {
    const video = videoRef.current;
    return video?.videoWidth ? reducir(video) : null;
  }, []);

  return { videoRef, ready, failed, torch, torchSupported, toggleTorch, capture };
}
