import { prepareZXingModule, readBarcodes, type ReaderOptions } from 'zxing-wasm/reader';
import wasm from 'zxing-wasm/reader/zxing_reader.wasm?url';
import { eanDeBarras } from '../../supabase/functions/_shared/reglas';
import type { Codigo, Pedido, Respuesta } from './lector';

// The decoder travels in the app: by default the library downloads it, and there may be no coverage.
void prepareZXingModule({ overrides: { locateFile: () => wasm }, fireImmediately: true });

const OPCIONES: Record<Pedido['que'], ReaderOptions> = {
  qr: { formats: ['QRCode'], tryInvert: false, maxNumberOfSymbols: 1 },
  barras: { formats: ['EAN13', 'EAN8', 'ITF14'], tryInvert: false },
};

const lienzo = new OffscreenCanvas(1, 1);
const ctx = lienzo.getContext('2d', { willReadFrequently: true })!;

async function leer({ imagen, que }: Pedido): Promise<Codigo[]> {
  const { width, height } = imagen;
  lienzo.width = width;
  lienzo.height = height;
  ctx.drawImage(imagen, 0, 0);
  imagen.close();
  const leidos = await readBarcodes(ctx.getImageData(0, 0, width, height), OPCIONES[que]);
  return leidos.flatMap(({ text, symbology, position: p }) => {
    const texto = que === 'qr' ? text : eanDeBarras(text, symbology === 'ITF');
    const centro = (eje: 'x' | 'y') => (p.topLeft[eje] + p.topRight[eje] + p.bottomLeft[eje] + p.bottomRight[eje]) / 4;
    return texto ? [{ texto, x: centro('x'), y: centro('y') }] : [];
  });
}

self.onmessage = async ({ data }: MessageEvent<Pedido>) => {
  let r: Respuesta;
  try {
    r = { id: data.id, codigos: await leer(data) };
  } catch {
    r = { id: data.id, codigos: null };
  }
  self.postMessage(r);
};
