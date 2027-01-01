import { useCallback, useState } from 'react';
import type { Accion, OrigenAlba, Paquete } from '../datos/tipos';
import type { CamMode } from '../screens/Camera';

type De<T extends Accion['tipo']> = Omit<Extract<Accion, { tipo: T }>, 'tipo' | 'nombre'>;

export type Ruta =
  | { s: 'landing' | 'chat' | 'charlas' | 'hist' | 'cola' | 'revisar' | 'roturaOrigen' | 'roturaForm' | 'ajustes' | 'historico' | 'equipo' | 'proveedores' }
  /** `tienda`: the one being looked at. */
  | { s: 'controles' | 'controlesAjustes'; tienda: string }
  | { s: 'registroForm'; control: string; entrega?: string; corrige?: string; /** What Alba understood. */ valor?: number | null; alba?: OrigenAlba }
  | { s: 'descargar'; paquete?: Paquete; tienda: string | null }
  | { s: 'camera'; mode: Extract<CamMode, 'albaran' | 'rotura-ean' | 'rotura-albaran'> }
  | { s: 'lineas' | 'datos' | 'producto' | 'recepcion' | 'registro' | 'rotura' | 'caso'; id: string }
  | { s: 'form' | 'diferencia'; id: string; linea: string }
  | { s: 'recuento'; id: string; alba?: OrigenAlba }
  /** `id`: of the lot, its line or its question. `inicial`: what Alba understood. */
  | { s: 'tarea'; id: string; inicial?: De<'lote'>; alba?: OrigenAlba }
  | { s: 'fecha'; id: string; inicial?: De<'fecha'>; alba?: OrigenAlba }
  | { s: 'relevo'; texto?: string; alba?: OrigenAlba }
  | { s: 'semana'; anterior?: boolean }
  /** `fecha`: the product is wanted to write down a date of it. */
  | { s: 'buscar'; unir?: string; fecha?: boolean }
  | { s: 'sinFicha'; ean: string; fecha?: boolean };

const INICIO: Ruta[] = [{ s: 'landing' }];
const misma = (a: Ruta, b: Ruta) => JSON.stringify(a) === JSON.stringify(b);

/** A sheet already in the trail is returned to instead of piled up, so going round
 *  product → reception → product never needs more than one tap back per screen. */
const apilar = (pila: Ruta[], r: Ruta) => {
  const i = pila.findIndex((x) => misma(x, r));
  return i >= 0 ? pila.slice(0, i + 1) : [...pila, r];
};

/** Trail of screens, so "back" leads to wherever the employee came from. */
export function useRutas() {
  const [pila, setPila] = useState<Ruta[]>(INICIO);

  return {
    ruta: pila[pila.length - 1],
    ir: useCallback((r: Ruta) => setPila((p) => apilar(p, r)), []),
    volver: useCallback(() => setPila((p) => (p.length > 1 ? p.slice(0, -1) : p)), []),
    inicio: useCallback(() => setPila(INICIO), []),
    /** From the main menu: starts a new trail. */
    abrir: useCallback((r: Ruta) => setPila([...INICIO, r]), []),
    sustituir: useCallback((r: Ruta) => setPila((p) => apilar(p.slice(0, -1), r)), []),
    /** Drops finished screens from the end of the trail. */
    quitar: useCallback(
      (s: Ruta['s'][]) =>
        setPila((p) => {
          let n = p.length;
          while (n > 1 && s.includes(p[n - 1].s)) n -= 1;
          return p.slice(0, n);
        }),
      [],
    ),
  };
}
