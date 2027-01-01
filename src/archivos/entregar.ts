// Gets a file out of the app: on a phone, through what the person shares everything else with; in a
// browser, as any other download. It never goes through a server of ours.
import { Capacitor } from '@capacitor/core';

export type Archivo = { nombre: string; tipo: string; datos: Uint8Array };

/** A multiple of 3, so the pieces can be put one after the other once encoded. */
const TROZO = 3 * 256 * 1024;

const base64 = (b: Uint8Array) => {
  let t = '';
  for (let i = 0; i < b.length; i += 8192) t += String.fromCharCode(...b.subarray(i, i + 8192));
  return btoa(t);
};

export async function entregar({ nombre, tipo, datos }: Archivo): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    const url = URL.createObjectURL(new Blob([datos], { type: tipo }));
    const a = Object.assign(document.createElement('a'), { href: url, download: nombre });
    document.body.append(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return;
  }
  const [{ Directory, Filesystem }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')]);
  // Android empties this folder when it needs room. The last one goes now: it may be large.
  const carpeta = 'descargas';
  await Filesystem.rmdir({ path: carpeta, directory: Directory.Cache, recursive: true }).catch(() => {});
  const path = `${carpeta}/${nombre}`;
  await Filesystem.writeFile({ path, directory: Directory.Cache, data: base64(datos.subarray(0, TROZO)), recursive: true });
  for (let i = TROZO; i < datos.length; i += TROZO) await Filesystem.appendFile({ path, directory: Directory.Cache, data: base64(datos.subarray(i, i + TROZO)) });
  const { uri } = await Filesystem.getUri({ path, directory: Directory.Cache });
  try {
    await Share.share({ title: nombre, files: [uri], dialogTitle: 'Guardar o enviar' });
  } catch (e) {
    // Closing the list without choosing is not a failure.
    if (!/cancel/i.test((e as Error).message ?? '')) throw e;
  }
}
