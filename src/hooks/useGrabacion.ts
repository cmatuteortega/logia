import { useCallback, useEffect, useRef, useState } from 'react';

const HZ = 16_000;
const MAX_MS = 30_000;

/** The recorder's own format changes with each phone; WAV is one the AI always takes. */
async function aWav(grabado: Blob): Promise<Blob> {
  const ctx = new AudioContext();
  const audio = await ctx.decodeAudioData(await grabado.arrayBuffer());
  void ctx.close();
  const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(audio.duration * HZ)), HZ);
  const src = off.createBufferSource();
  src.buffer = audio;
  src.connect(off.destination);
  src.start();
  const m = (await off.startRendering()).getChannelData(0);
  const v = new DataView(new ArrayBuffer(44 + m.length * 2));
  const txt = (i: number, s: string) => [...s].forEach((c, k) => v.setUint8(i + k, c.charCodeAt(0)));
  txt(0, 'RIFF');
  v.setUint32(4, 36 + m.length * 2, true);
  txt(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, HZ, true);
  v.setUint32(28, HZ * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  txt(36, 'data');
  v.setUint32(40, m.length * 2, true);
  m.forEach((x, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x)) * 0x7fff, true));
  return new Blob([v], { type: 'audio/wav' });
}

/** Works both ways: tap to start and tap to finish (`alternar`), or hold (`empezar`, `parar`). */
export function useGrabacion(alTerminar: (wav: Blob) => void, alFallar: () => void) {
  const [grabando, setGrabando] = useState(false);
  const rec = useRef<MediaRecorder | null>(null);
  const cb = useRef({ alTerminar, alFallar });
  cb.current = { alTerminar, alFallar };
  const vivo = useRef(true);
  /** Off when the button is released before the microphone has even opened. */
  const quiere = useRef(false);

  const parar = useCallback(() => {
    quiere.current = false;
    if (rec.current?.state === 'recording') rec.current.stop();
  }, []);

  useEffect(() => {
    vivo.current = true;
    return () => {
      vivo.current = false;
      parar();
    };
  }, [parar]);

  const empezar = useCallback(async () => {
    if (rec.current?.state === 'recording') return;
    quiere.current = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!quiere.current || !vivo.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const r = new MediaRecorder(stream);
      const trozos: Blob[] = [];
      r.ondataavailable = (e) => trozos.push(e.data);
      r.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (!vivo.current) return;
        setGrabando(false);
        try {
          cb.current.alTerminar(await aWav(new Blob(trozos, { type: r.mimeType })));
        } catch {
          cb.current.alFallar();
        }
      };
      rec.current = r;
      r.start();
      setGrabando(true);
      window.setTimeout(() => r.state === 'recording' && r.stop(), MAX_MS);
    } catch {
      cb.current.alFallar();
    }
  }, []);

  const alternar = useCallback(() => {
    if (rec.current?.state === 'recording') parar();
    else void empezar();
  }, [empezar, parar]);

  return { grabando, empezar, parar, alternar };
}
