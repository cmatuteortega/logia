import { useState } from 'react';
import { DATOS, type Datos, type LineaRecibida, type Producto, type Resultado, type RoturaDemo } from '../data/demo';
import { HOY, type LineaEstado } from '../data/fixtures';
import type { Albaran } from '../services/reception';

const horaActual = () => new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });

const conCajas = (d: Datos, id: string, cambio: number): Producto[] =>
  d.productos.map((p) => (p.id === id ? { ...p, cajas: Math.max(0, p.cajas + cambio) } : p));

const conLinea = (d: Datos, albaran: string, producto: string, cambio: Partial<LineaRecibida>) =>
  d.recepciones.map((r) =>
    r.albaran === albaran
      ? { ...r, lineas: r.lineas.map((l) => (l.producto === producto ? { ...l, ...cambio } : l)) }
      : r,
  );

/** Demo store: keeps the screens consistent with each other until the app is closed. */
export function useDemo() {
  const [datos, setDatos] = useState<Datos>(DATOS);

  return {
    datos,

    cerrarRecepcion(albaran: Albaran, lineas: LineaEstado[], palets: number, recibidoPor: string, foto: string | null) {
      setDatos((d) => {
        const productos = [...d.productos];
        const recibidas = lineas.map((l): LineaRecibida => {
          const id = l.ean || l.name;
          const i = productos.findIndex((p) => p.id === id || p.otrosEan?.includes(id));
          const entra = l.done ? l.real : 0;
          const lote = l.lote || productos[i]?.lote || '';
          const cad = l.cad || productos[i]?.cad || '';
          if (i >= 0) productos[i] = { ...productos[i], cajas: productos[i].cajas + entra, lote, cad };
          else productos.push({ id, ean: l.ean, nombre: l.name, formato: l.unidad, cajas: entra, lote, cad });
          return {
            producto: i >= 0 ? productos[i].id : id,
            esperado: l.esperado,
            real: l.real,
            sinEscanear: !l.done,
          };
        });
        const cerrada = {
          albaran: albaran.numero,
          proveedor: albaran.proveedorCorto,
          dia: HOY,
          hora: horaActual(),
          palets,
          recibidoPor,
          foto,
          lineas: recibidas,
        };
        return { ...d, productos, recepciones: [cerrada, ...d.recepciones.filter((r) => r.albaran !== albaran.numero)] };
      });
    },

    resolver(albaran: string, linea: LineaRecibida, resultado: Resultado, real = linea.real) {
      setDatos((d) => ({
        ...d,
        productos: conCajas(d, linea.producto, real - linea.real),
        recepciones: conLinea(d, albaran, linea.producto, { revision: resultado, real }),
      }));
    },

    /** `descontar` is off for boxes that were already missing from the count. */
    registrarRotura(rotura: Omit<RoturaDemo, 'id' | 'dia' | 'estado'>, descontar: boolean) {
      setDatos((d) => ({
        ...d,
        productos: descontar && rotura.producto ? conCajas(d, rotura.producto, -rotura.cajas) : d.productos,
        roturas: [{ ...rotura, id: d.roturas.length + 1, dia: HOY, estado: 'Pendiente' }, ...d.roturas],
      }));
    },

    recontar(producto: string, cajas: number) {
      setDatos((d) => ({
        ...d,
        productos: d.productos.map((p) => (p.id === producto ? { ...p, cajas, recontado: true } : p)),
      }));
    },

    crearProducto(ean: string, nombre: string, foto: string | null) {
      const nuevo: Producto = { id: ean, ean, nombre, formato: 'Sin recepciones', cajas: 0, lote: '', cad: '', foto };
      setDatos((d) => ({ ...d, productos: [...d.productos.filter((p) => p.id !== ean), nuevo] }));
    },

    unirEan(producto: string, ean: string) {
      setDatos((d) => ({
        ...d,
        productos: d.productos.map((p) =>
          p.id === producto ? { ...p, otrosEan: [...(p.otrosEan ?? []), ean] } : p,
        ),
      }));
    },
  };
}

export type Demo = ReturnType<typeof useDemo>;
