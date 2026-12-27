import { elegirPeticiones } from '../../supabase/functions/_shared/reglas';
import type { AlbaranLeido, Control, Entrega, Linea } from './tipos';

/** A note just read, ready to check: with what the agent asks for on each line. */
export function conLectura(r: AlbaranLeido, control?: Control): Partial<Entrega> {
  const peticiones = elegirPeticiones(r.lineas, r.historial, control);
  return {
    proveedor: r.proveedor,
    numero: r.numero,
    fecha: r.fecha,
    palets: r.palets,
    estado: 'en_curso',
    lineas: r.lineas.map((l, i) => ({
      ...l,
      id: crypto.randomUUID(),
      producto_id: null,
      contado: null,
      danado: 0,
      modo: null,
      corregida: false,
      peticion: peticiones.get(i) ?? null,
      revision: null,
      revisado: null,
      danado_revisado: null,
    })),
  };
}

export const lineaVacia = (): Linea => ({
  id: crypto.randomUUID(),
  producto_id: null,
  nombre: '',
  ean: '',
  lote: '',
  caducidad: null,
  unidad: '',
  uds_caja: null,
  fresco: false,
  esperado: 0,
  kilos: null,
  precio: null,
  importe: null,
  confianza: 1,
  contado: null,
  danado: 0,
  modo: null,
  corregida: false,
  peticion: null,
  revision: null,
  revisado: null,
  danado_revisado: null,
});
