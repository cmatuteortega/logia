// Employee badges. The code is made on the phone of whoever hands it out and shown there once;
// the server only ever gets its digest (see `tarjetas` in the database).

export const PREFIJO_QR = 'logia:emp:';

/** 32 random bytes, as the `tarjeta` function expects them. */
export function crearCodigo(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

export async function huellaDe(codigo: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(codigo)));
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** The QR as an SVG path and its side, drawn here so the code never goes through a web service. */
export async function dibujarQr(codigo: string): Promise<{ d: string; lado: number }> {
  const { BarcodeFormat, QRCodeWriter } = await import('@zxing/library');
  const m = new QRCodeWriter().encode(PREFIJO_QR + codigo, BarcodeFormat.QR_CODE, 0, 0, new Map());
  let d = '';
  for (let y = 0; y < m.getHeight(); y++) for (let x = 0; x < m.getWidth(); x++) if (m.get(x, y)) d += `M${x} ${y}h1v1h-1z`;
  return { d, lado: m.getWidth() };
}
