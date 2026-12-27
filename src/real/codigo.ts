import { leerCodigos } from '../lector/lector';

/** The barcode in a photo, or '' when there is none it can read. */
export async function codigoDeBarras(foto: Blob): Promise<string> {
  const [c] = await leerCodigos(await createImageBitmap(foto), 'barras');
  return c?.texto ?? '';
}
