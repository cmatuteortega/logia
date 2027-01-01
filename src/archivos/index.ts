// From what the database gives to a file. Loaded apart, when somebody asks for the first one.
import { strToU8, zipSync, type Zippable } from 'fflate';
import type { Descarga, Pedido } from '../datos/tipos';
import type { Archivo } from './entregar';
import { libro } from './excel';
import { pdfInspeccion } from './inspeccion';
import { hojasDesperdicio, hojasGestoria, nombresFotos } from './oficina';

export { entregar } from './entregar';

const EXCEL = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
/** They are all in memory at once, and a phone does not have much. */
export const MAX_FOTOS = 200;
export class DemasiadasFotos extends Error {}

const limpio = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);

/** `bajar`: brings the photo of a path, when they go in the package. */
export async function preparar(d: Descarga, p: Pedido, bajar: ((ruta: string) => Promise<Blob | null>) | null, avance: (hechas: number, total: number) => void = () => {}): Promise<Archivo> {
  const nombre = [`alba-${d.paquete}`, limpio(p.texto), limpio(d.tienda), p.desde, p.hasta].filter(Boolean).join('_');
  if (d.paquete === 'inspeccion') return { nombre: `${nombre}.pdf`, tipo: 'application/pdf', datos: pdfInspeccion(d, p) };
  if (d.paquete === 'desperdicio') return { nombre: `${nombre}.xlsx`, tipo: EXCEL, datos: libro(hojasDesperdicio(d)) };
  if (!bajar) return { nombre: `${nombre}.xlsx`, tipo: EXCEL, datos: libro(hojasGestoria(d, null)) };

  const fotos = nombresFotos(d);
  if (fotos.size > MAX_FOTOS) throw new DemasiadasFotos();
  const dentro: Zippable = {};
  const pendientes = [...fotos];
  const faltan: string[] = [];
  let hechas = 0;
  const uno = async () => {
    for (let x = pendientes.shift(); x; x = pendientes.shift()) {
      const [ruta, como] = x;
      const foto = await bajar(ruta).catch(() => null);
      // A photo is already compressed: trying again only takes time.
      if (foto) dentro[`fotos/${como}`] = [new Uint8Array(await foto.arrayBuffer()), { level: 0 }];
      else faltan.push(como);
      avance(++hechas, fotos.size);
    }
  };
  await Promise.all(Array.from({ length: 4 }, uno));
  dentro[`${nombre}.xlsx`] = libro(hojasGestoria(d, fotos));
  // Better to know it now than when somebody asks for that note.
  if (faltan.length) dentro['FALTAN FOTOS.txt'] = strToU8(`No se han podido traer estas fotos. Vuelve a descargar el paquete con mejor conexión:\r\n\r\n${faltan.join('\r\n')}\r\n`);
  return { nombre: `${nombre}.zip`, tipo: 'application/zip', datos: zipSync(dentro) as Uint8Array };
}
