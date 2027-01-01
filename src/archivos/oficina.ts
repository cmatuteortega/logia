// The two spreadsheets: the one for the accountant and the one of what was not sold.
import { diaMadrid } from '../datos/dias';
import { fechaIso } from '../../supabase/functions/_shared/reglas';
import type { DescargaDe } from '../datos/tipos';
import type { Celda, Hoja } from './excel';

const dia = (iso: string): Celda => ({ fecha: diaMadrid(iso) });
/** As printed on the note, or as it was read when it does not look like a date. */
const delAlbaran = (t: string): Celda => {
  const iso = fechaIso(t);
  return iso ? { fecha: iso } : t;
};
const redondo = (n: number) => Math.round(n * 100) / 100;

/** What a photo of a note is called inside the package: the sheet says the same name. */
export const nombreFoto = (e: { fecha: string; recibida_at: string; proveedor: string; numero: string }, i: number, n: number) =>
  `${diaMadrid(e.recibida_at)} ${[e.proveedor, e.numero].filter(Boolean).join(' ')}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w\- ]+/g, '-').trim().slice(0, 90) + `${n > 1 ? ` ${i + 1}` : ''}.jpg`;

/** Path of each photo → the name it gets. Two notes may look the same, so the repeated ones get a number. */
export function nombresFotos(d: DescargaDe<'gestoria'>): Map<string, string> {
  const usados = new Set<string>();
  const out = new Map<string, string>();
  for (const e of d.entregas)
    e.fotos.forEach((ruta, i) => {
      const base = nombreFoto(e, i, e.fotos.length);
      let nombre = base;
      for (let k = 2; usados.has(nombre); k++) nombre = base.replace(/\.jpg$/, ` (${k}).jpg`);
      usados.add(nombre);
      out.set(ruta, nombre);
    });
  return out;
}

/** `fotos`: the ones that go in the same package. */
export function hojasGestoria(d: DescargaDe<'gestoria'>, fotos: Map<string, string> | null): Hoja[] {
  const base = (e: (typeof d.entregas)[number]) => (e.impuestos.length ? redondo(e.impuestos.reduce((t, i) => t + i.base, 0)) : e.completo ? redondo(e.sumado) : null);
  return [
    {
      nombre: 'Albaranes',
      columnas: [
        { titulo: 'Recibido' }, { titulo: 'Fecha del albarán', ancho: 18 }, { titulo: 'Tienda', ancho: 18 }, { titulo: 'Proveedor', ancho: 30 }, { titulo: 'NIF' }, { titulo: 'Número', ancho: 18 },
        { titulo: 'Base', como: 'euros' }, { titulo: 'IVA', como: 'euros' }, { titulo: 'Total del albarán', como: 'euros', ancho: 18 },
        { titulo: 'Reclamado', como: 'euros' }, { titulo: 'Abonado', como: 'euros' }, { titulo: 'Documento del abono', ancho: 22 }, { titulo: 'Notas', ancho: 34 }, ...(fotos ? [{ titulo: 'Fotos', ancho: 50 }] : []),
      ],
      filas: d.entregas.map((e) => [
        dia(e.recibida_at), delAlbaran(e.fecha), e.tienda, e.proveedor, e.nif, e.numero,
        base(e), e.impuestos.length ? redondo(e.impuestos.reduce((t, i) => t + i.cuota, 0)) : null, e.total,
        e.reclamado, e.abonado, e.abono,
        // What is missing is said, never worked out.
        [!e.impuestos.length && 'El albarán no desglosa el IVA', !e.impuestos.length && !e.completo && 'hay líneas sin importe'].filter(Boolean).join('; '),
        ...(fotos ? [e.fotos.flatMap((r) => fotos.get(r) ?? []).join(', ')] : []),
      ]),
    },
    {
      nombre: 'IVA por tipos',
      columnas: [{ titulo: 'Recibido' }, { titulo: 'Tienda', ancho: 18 }, { titulo: 'Proveedor', ancho: 30 }, { titulo: 'NIF' }, { titulo: 'Número', ancho: 18 }, { titulo: 'Tipo (%)' }, { titulo: 'Base', como: 'euros' }, { titulo: 'Cuota', como: 'euros' }],
      filas: d.entregas.flatMap((e) => e.impuestos.map((i): Celda[] => [dia(e.recibida_at), e.tienda, e.proveedor, e.nif, e.numero, i.tipo, i.base, i.cuota])),
    },
    {
      nombre: 'Abonos',
      columnas: [{ titulo: 'Recibido' }, { titulo: 'Tienda', ancho: 18 }, { titulo: 'Proveedor', ancho: 30 }, { titulo: 'NIF' }, { titulo: 'Albarán', ancho: 18 }, { titulo: 'Abonado', como: 'euros' }, { titulo: 'Documento', ancho: 22 }],
      filas: d.entregas.filter((e) => e.abonado !== null).map((e) => [dia(e.recibida_at), e.tienda, e.proveedor, e.nif, e.numero, e.abonado, e.abono]),
    },
  ];
}

const QUE = { tirado: 'Tirado', donado: 'Donado', rebajado: 'Rebajado', salvado: 'Vendido tras rebajar', roto: 'Roto en tienda' } as const;
type Que = keyof typeof QUE;
/** What was marked down is not added up: what became of it is in the others. */
const SUMAN: Que[] = ['tirado', 'donado', 'salvado', 'roto'];

export function hojasDesperdicio(d: DescargaDe<'desperdicio'>): Hoja[] {
  const grupos = new Map<string, typeof d.movimientos>();
  for (const m of d.movimientos) {
    const k = `${diaMadrid(m.at).slice(0, 7)}|${m.tienda}`;
    grupos.set(k, [...(grupos.get(k) ?? []), m]);
  }
  const de = (ms: typeof d.movimientos, que: Que) => ms.filter((m) => m.que === que);
  const suma = (ms: typeof d.movimientos, k: 'euros' | 'kilos') => redondo(ms.reduce((t, m) => t + (m[k] ?? 0), 0));
  return [
    {
      nombre: 'Por meses',
      columnas: [
        { titulo: 'Mes' }, { titulo: 'Tienda', ancho: 18 }, ...SUMAN.map((q) => ({ titulo: `${QUE[q]} (€)`, como: 'euros' as const, ancho: 24 })),
        { titulo: 'Tirado (kg)', como: 'numero' }, { titulo: 'Donado (kg)', como: 'numero' }, { titulo: 'Anotaciones sin precio', ancho: 24 }, { titulo: 'Tirado o donado sin peso', ancho: 26 },
      ],
      filas: [...grupos].sort(([a], [b]) => a.localeCompare(b)).map(([k, ms]) => {
        const [mes, tienda] = k.split('|');
        return [
          mes, tienda, ...SUMAN.map((q) => suma(de(ms, q), 'euros')), suma(de(ms, 'tirado'), 'kilos'), suma(de(ms, 'donado'), 'kilos'),
          ms.filter((m) => m.que !== 'rebajado' && m.euros === null).length, [...de(ms, 'tirado'), ...de(ms, 'donado')].filter((m) => m.kilos === null).length,
        ];
      }),
    },
    {
      nombre: 'Detalle',
      columnas: [
        { titulo: 'Fecha' }, { titulo: 'Tienda', ancho: 18 }, { titulo: 'Qué se hizo', ancho: 20 }, { titulo: 'Producto', ancho: 34 }, { titulo: 'Lote' }, { titulo: 'Caducidad' },
        { titulo: 'Cantidad' }, { titulo: 'En' }, { titulo: 'Kilos' }, { titulo: 'Coste', como: 'euros' }, { titulo: 'Descuento (%)' }, { titulo: 'Donado a', ancho: 30 }, { titulo: 'Motivo', ancho: 24 },
      ],
      filas: d.movimientos.map((m) => [
        dia(m.at), m.tienda, QUE[m.que], m.nombre, m.lote, m.caducidad ? { fecha: m.caducidad } : null, m.cuantas, m.en === 'uds' ? 'unidades' : 'cajas', m.kilos, m.euros, m.descuento,
        m.que === 'donado' ? m.detalle || 'Sin anotar' : '', m.que === 'roto' ? m.detalle : '',
      ]),
    },
  ];
}
