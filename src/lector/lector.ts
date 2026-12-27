export type Que = 'qr' | 'barras';
/** `x`, `y`: its centre in the picture. */
export type Codigo = { texto: string; x: number; y: number };
export type Pedido = { id: number; imagen: ImageBitmap; que: Que };
/** Null when the picture could not be looked at, which is not the same as having no code. */
export type Respuesta = { id: number; codigos: Codigo[] | null };

let worker: Worker | null = null;
let ultimo = 0;
const esperando = new Map<number, { ok: (c: Codigo[]) => void; ko: (e: Error) => void }>();

/** Starts the decoder, so it is ready by the time the camera is. */
export function preparar(): Worker {
  if (worker) return worker;
  const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  w.onmessage = ({ data }: MessageEvent<Respuesta>) => {
    const p = esperando.get(data.id);
    esperando.delete(data.id);
    if (data.codigos) p?.ok(data.codigos);
    else p?.ko(new Error('lector'));
  };
  // Without this, whoever is waiting would wait for ever. The next picture tries again.
  w.onerror = () => {
    w.terminate();
    worker = null;
    for (const p of esperando.values()) p.ko(new Error('lector'));
    esperando.clear();
  };
  return (worker = w);
}

/** Reads the codes in a picture on the phone itself, so it also works without coverage, and
 *  off the main thread. Android's WebView has no BarcodeDetector. The picture is used up. */
export function leerCodigos(imagen: ImageBitmap, que: Que): Promise<Codigo[]> {
  return new Promise((ok, ko) => {
    const id = ++ultimo;
    const w = preparar();
    esperando.set(id, { ok, ko });
    w.postMessage({ id, imagen, que } satisfies Pedido, [imagen]);
  });
}
