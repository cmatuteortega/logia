import { eanValido } from '../../supabase/functions/_shared/reglas';

/** Reads a barcode from a photo on the phone itself, so it also works without coverage.
 *  Android's WebView has no BarcodeDetector. Returns '' when there is none it can read. */
export async function codigoDeBarras(foto: Blob): Promise<string> {
  const { BarcodeFormat, BinaryBitmap, DecodeHintType, HybridBinarizer, MultiFormatReader, RGBLuminanceSource } = await import('@zxing/library');
  const img = await createImageBitmap(foto);
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  const lector = new MultiFormatReader();
  lector.setHints(
    new Map<number, unknown>([
      [DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.ITF]],
      [DecodeHintType.TRY_HARDER, true],
    ]) as Map<(typeof DecodeHintType)['TRY_HARDER'], unknown>,
  );
  // A small code in a large photo reads better at one size and a blurred one at another.
  for (const lado of [1920, 1000]) {
    const k = Math.min(1, lado / Math.max(img.width, img.height));
    c.width = Math.round(img.width * k);
    c.height = Math.round(img.height * k);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const { data } = ctx.getImageData(0, 0, c.width, c.height);
    const gris = new Uint8ClampedArray(c.width * c.height);
    for (let i = 0; i < gris.length; i++) gris[i] = (data[i * 4] * 2 + data[i * 4 + 1] * 5 + data[i * 4 + 2]) >> 3;
    try {
      const t = lector.decodeWithState(new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(gris, c.width, c.height)))).getText();
      if (eanValido(t)) return t;
    } catch {
      // Nothing at this size.
    }
  }
  return '';
}
