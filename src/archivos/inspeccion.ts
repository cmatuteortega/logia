// What is handed over in an inspection: the checks with their gaps and failures in sight, and where
// each lot came from and where it went. Nothing in it is in euros.
import { jsPDF } from 'jspdf';
import { autoTable, type RowInput } from 'jspdf-autotable';
import { ACCIONES_CONTROL, limiteTexto, medida } from '../../supabase/functions/_shared/reglas';
import { anteriores, faltan, huecosDe, reglaTexto, valen, valorTexto, type Turno } from '../datos/controles';
import { diaMadrid } from '../datos/dias';
import type { ControlTienda, DescargaDe, Pedido, Registro } from '../datos/tipos';

const VERDE: [number, number, number] = [31, 92, 66];
const ROJO: [number, number, number] = [168, 50, 38];
const GRIS: [number, number, number] = [96, 104, 99];
const MARGEN = 14;

/** The letters every PDF reader brings do not have these ones. */
export const legible = (t: string) =>
  t.normalize('NFC').replace(/[−‐‑]/g, '-').replace(/[\u00a0\u202f\u2009]/g, ' ').replace(/[≤]/g, 'hasta ').replace(/[≥]/g, 'desde ').replace(/[^\x0a\x20-\x7e\u00a1-\u00ff–—‘’“”•…€]/gu, (c) => c.normalize('NFD').replace(/[^\x20-\x7e]/g, '') || '?');

const fecha = (dia: string) => dia.split('-').reverse().join('/');
const cuando = (iso: string) => new Date(iso).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', '');
const hora = (iso: string) => cuando(iso).slice(-5);
/** One after the other, whether or not they came with their full stop. */
const frases = (...xs: (string | false | null | undefined)[]) => xs.flatMap((x) => (x ? x.trim().replace(/\.$/, '') : [])).join('. ');
/** Later than this, a record says when it reached the server. */
const TARDE_MS = 60 * 60_000;
const llegoTarde = (r: Registro) => !!r.recibido_at && !r.corrige && Date.parse(r.recibido_at) - Date.parse(r.ocurrido_at) > TARDE_MS;
const SALE = { rebajar: 'Rebajado', donar: 'Donado', tirar: 'Retirado', rotura: 'Roto' } as const;

type Datos = DescargaDe<'inspeccion'>;

export function pdfInspeccion(d: Datos, p: Pedido): Uint8Array {
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
  const ancho = pdf.internal.pageSize.getWidth();
  const alto = pdf.internal.pageSize.getHeight();
  const quien = (id: string | null) => (id && d.personas[id]) || 'Sin nombre';
  let y = MARGEN + 4;

  const sitio = (mm: number) => {
    if (y + mm <= alto - 18) return;
    pdf.addPage();
    y = MARGEN + 4;
  };
  const texto = (t: string, tam = 9, o: { negrita?: boolean; color?: [number, number, number]; salto?: number } = {}) => {
    pdf.setFont('helvetica', o.negrita ? 'bold' : 'normal').setFontSize(tam).setTextColor(...(o.color ?? [29, 42, 35]));
    for (const linea of pdf.splitTextToSize(legible(t), ancho - MARGEN * 2) as string[]) {
      sitio(tam * 0.45);
      pdf.text(linea, MARGEN, y);
      y += tam * 0.45;
    }
    y += o.salto ?? 1.5;
  };
  const titulo = (t: string) => {
    y += 4;
    sitio(24);
    texto(t, 13, { negrita: true, color: VERDE, salto: 2 });
  };
  /** Never on its own at the bottom of a page. */
  const subtitulo = (t: string) => {
    sitio(26);
    texto(t, 10, { negrita: true, salto: 0 });
  };
  const tabla = (cabeza: string[], filas: RowInput[], anchos: Record<number, number> = {}, rojas: (fila: number) => boolean = () => false) => {
    autoTable(pdf, {
      head: [cabeza.map(legible)],
      body: filas.map((f) => (f as string[]).map((c) => legible(String(c ?? '')))),
      startY: y,
      margin: { left: MARGEN, right: MARGEN, top: MARGEN, bottom: 18 },
      theme: 'grid',
      styles: { font: 'helvetica', fontSize: 7.5, cellPadding: 1.4, textColor: [29, 42, 35], lineColor: [222, 224, 216], lineWidth: 0.15, overflow: 'linebreak' },
      headStyles: { fillColor: VERDE, textColor: 255, fontStyle: 'bold' },
      columnStyles: Object.fromEntries(Object.entries(anchos).map(([i, cellWidth]) => [i, { cellWidth }])),
      rowPageBreak: 'avoid',
      didParseCell: (c) => {
        if (c.section === 'body' && rojas(c.row.index)) c.cell.styles.textColor = ROJO;
      },
    });
    y = (pdf as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5;
  };

  // ---- Cover ---------------------------------------------------------------
  texto(d.cadena, 18, { negrita: true, salto: 1 });
  texto(d.tienda, 13, { salto: 3 });
  texto(p.texto.trim() ? `Trazabilidad de «${p.texto.trim()}», del ${fecha(p.desde)} al ${fecha(p.hasta)}` : `Registros del ${fecha(p.desde)} al ${fecha(p.hasta)}`, 11, { negrita: true });
  texto(`Descargado de Alba AI el ${cuando(d.hecha_at)} por ${d.por}.`, 9, { color: GRIS, salto: 2 });

  if (!p.texto.trim()) controles();
  trazabilidad();

  const paginas = pdf.getNumberOfPages();
  for (let i = 1; i <= paginas; i++) {
    pdf.setPage(i).setFont('helvetica', 'normal').setFontSize(7.5).setTextColor(...GRIS);
    pdf.text(legible(`${d.cadena} · ${d.tienda} · del ${fecha(p.desde)} al ${fecha(p.hasta)}`), MARGEN, alto - 9);
    pdf.text(`${i} de ${paginas}`, ancho - MARGEN, alto - 9, { align: 'right' });
  }
  return new Uint8Array(pdf.output('arraybuffer'));

  function controles() {
    const registros: Registro[] = d.registros.map((r) => ({ ...r, fotos: [] }));
    const datos = { controles: d.controles, registros, cierres: d.cierres };
    const tienda = d.controles[0]?.tienda_id ?? '';
    const huecos = huecosDe(datos, tienda, p.desde, p.hasta);
    const buenos = valen(registros).filter((r) => diaMadrid(r.ocurrido_at) >= p.desde);
    const malos = registros.filter((r) => diaMadrid(r.ocurrido_at) >= p.desde && !r.bien);
    const entrega = new Map(d.registros.map((r) => [r.id, [r.proveedor, r.numero].filter(Boolean).join(' ')]));

    titulo('Controles');
    if (!d.controles.length) return texto('Esta tienda no tenía controles puestos en la app en estas fechas.');
    texto(
      [
        `${buenos.length} registros, ${malos.length} fuera de límite o sin hacer, y ${huecos.reduce((t, h) => t + faltan(h), 0)} sin anotar.`,
        'El resultado lo decide el límite que tenía el control ese día. Un registro no se puede cambiar ni borrar: si se corrige, salen los dos. Lo que no se anotó a tiempo sale como «sin anotar», y si un registro tardó más de una hora en llegar al servidor, se dice cuándo llegó.',
      ].join(' '),
      9, { salto: 3 },
    );

    subtitulo('Qué se controla');
    tabla(
      ['Control', 'Límite y frecuencia', 'Qué hacer si falla', 'Desde', 'Hasta'],
      d.controles.filter((c) => !c.hasta || c.hasta > p.desde).map((c) => [c.nombre, reglaTexto(c), c.instrucciones, fecha(c.desde), c.hasta ? fecha(c.hasta) : 'En vigor']),
      { 0: 55, 1: 60, 3: 20, 4: 20 },
    );

    if (malos.length) {
      subtitulo('Fuera de límite o sin hacer, y qué se hizo');
      const de = (r: Registro) => d.controles.find((c) => c.id === r.control_id)!;
      tabla(
        ['Cuándo', 'Control', 'Resultado', 'Límite', 'Lo anotó', 'Qué se hizo', 'Revisado'],
        malos.map((r) => {
          const nueva = registros.find((x) => x.corrige === r.id);
          // Who looks at a corrected one does it on the record that took its place.
          const mirada = [r, ...registros.filter((x) => anteriores(registros, x).includes(r))].find((x) => x.revisado_at);
          return [
            cuando(r.ocurrido_at), de(r).nombre, valorTexto(de(r), r), limiteTexto(de(r)), quien(r.creado_por),
            frases(r.accion && ACCIONES_CONTROL[r.accion], r.nota, nueva && `Corregido a ${valorTexto(de(r), nueva)} por ${quien(nueva.creado_por)}: ${nueva.nota}`) || 'Sin anotar',
            mirada ? frases(`${quien(mirada.revisado_por)}, ${cuando(mirada.revisado_at!)}`, mirada.revision) : 'Sin revisar',
          ];
        }),
        { 0: 26, 1: 42, 2: 20, 3: 28, 4: 28, 6: 45 },
      );
    }

    if (huecos.length) {
      subtitulo('Sin anotar');
      tabla(['Cuándo', 'Control', 'Anotados'], huecos.map((h) => [tramo(h), h.control.nombre, `${h.hechas.length} de ${h.deben}`]), { 0: 50, 2: 25 });
    }
    const cerrados = d.cierres.filter((c) => c.cerrada);
    if (cerrados.length) texto(`Días que la tienda no abrió: ${cerrados.map((c) => `${fecha(c.dia)} (lo dijo ${quien(c.creado_por)})`).join(', ')}.`, 9, { salto: 3 });

    // One table per check and one row per day, so three months of it can still be read. The days
    // without what they asked for are in their place, among the others.
    for (const serie of new Set(d.controles.map((c) => c.serie))) {
      const versiones = d.controles.filter((c) => c.serie === serie);
      const c = versiones.at(-1)!;
      const suyos = registros.filter((r) => diaMadrid(r.ocurrido_at) >= p.desde && versiones.some((v) => v.id === r.control_id));
      const faltas = huecos.filter((h) => h.control.serie === serie);
      if (!suyos.length && !faltas.length) continue;
      const corregidos = new Set(suyos.flatMap((r) => r.corrige ?? []));
      const filas = new Map<string, { registros: Registro[]; falta?: Turno }>();
      for (const r of suyos) filas.set(diaMadrid(r.ocurrido_at), { registros: [...(filas.get(diaMadrid(r.ocurrido_at))?.registros ?? []), r] });
      for (const h of faltas) filas.set(h.hasta, { registros: filas.get(h.hasta)?.registros ?? [], falta: h });
      const orden = [...filas].sort(([a], [b]) => a.localeCompare(b));
      const limites = [...new Set(versiones.map(limiteTexto))].filter(Boolean);
      y += 2;
      subtitulo([c.nombre, limites.length === 1 && limites[0]].filter(Boolean).join(', '));
      const normal = (r: Registro) => r.bien && !r.corrige && !llegoTarde(r);
      tabla(
        ['Día', 'Registros', 'Notas'],
        orden.map(([dia, { registros: rs, falta }]) => [
          fecha(dia),
          [
            ...rs.map((r) => {
              const v = versiones.find((x) => x.id === r.control_id) as ControlTienda;
              return [
                `${hora(r.ocurrido_at)}  ${valorTexto(v, r)}, ${quien(r.creado_por)}`,
                !r.bien && (v.tipo === 'temperatura' ? `fuera de límite${limites.length > 1 ? ` (${limiteTexto(v)})` : ''}` : ''),
                corregidos.has(r.id) && 'corregido después', r.corrige && `corrección${r.recibido_at ? ` del ${cuando(r.recibido_at)}` : ''}`, llegoTarde(r) && `llegó al servidor el ${cuando(r.recibido_at!)}`,
              ].filter(Boolean).join(', ');
            }),
            ...(falta ? [`Sin anotar: ${falta.hechas.length} de ${falta.deben}${falta.control.cada === 'dia' ? '' : `, ${tramo(falta)}`}`] : []),
          ].join(!falta && rs.length <= 3 && rs.every(normal) ? '          ' : '\n'),
          rs.map((r) => frases(entrega.get(r.id), r.nota, fotosDe(r.id))).filter(Boolean).join('\n'),
        ]),
        { 0: 22, 1: 130 },
        (i) => !!orden[i][1].falta || orden[i][1].registros.some((r) => !r.bien),
      );
    }
  }

  function fotosDe(id: string) {
    const n = d.registros.find((r) => r.id === id)!.fotos;
    return n ? `${n === 1 ? '1 foto' : `${n} fotos`} en la app` : '';
  }

  function trazabilidad() {
    titulo('De dónde vino');
    if (!d.recibido.length) texto('No se recibió nada en estas fechas.');
    else {
      texto('Lo que entró por la tienda, con el albarán que lo trajo. «Según albarán» es lo que nadie contó al recibir.', 9, { salto: 3 });
      tabla(
        ['Recibido', 'Proveedor', 'Albarán', 'Producto', 'Lote', 'Caducidad', 'Cantidad', 'Lo recibió'],
        d.recibido.map((l) => [
          cuando(l.at), frases(l.proveedor || 'Sin nombre', l.nif, l.direccion), [l.numero || 'Sin número', l.fecha].filter(Boolean).join(', '), frases(l.nombre, l.ean),
          l.lote || 'Sin lote', l.caducidad ? fecha(l.caducidad) : '', `${cantidadDe(l)}${l.comprobada ? '' : ' (según albarán)'}`, l.por ?? '',
        ]),
        { 0: 26, 1: 55, 2: 34, 4: 24, 5: 20, 6: 30, 7: 26 },
      );
    }
    titulo('A dónde fue');
    texto('Lo que se rebajó, se donó, se retiró o se rompió. De lo demás no hay otra salida anotada: la tienda vende al consumidor final.', 9, { salto: 3 });
    if (d.salidas.length)
      tabla(
        ['Cuándo', 'Qué', 'Producto', 'Lote', 'Caducidad', 'Cantidad', 'Detalle'],
        d.salidas.map((s) => [cuando(s.at), SALE[s.que], s.nombre, s.lote || 'Sin lote', s.caducidad ? fecha(s.caducidad) : '', medida(s.cuantas, s.en), s.que === 'donar' ? `Entregado a ${s.detalle || '(sin anotar)'}` : s.detalle]),
        { 0: 28, 1: 24, 3: 28, 4: 24, 5: 28, 6: 55 },
      );
    else texto('No hay nada anotado en estas fechas.');
  }
}

/** "24 cajas (4 kg)" */
const cantidadDe = (l: { cuantas: number; unidad: string }) => {
  const formato = l.unidad.replace(/^cajas?\b\s*/i, '');
  return `${medida(l.cuantas, 'cajas')}${formato ? ` (${formato})` : ''}`;
};
const tramo = (t: Turno) => (t.control.cada === 'dia' ? fecha(t.hasta) : `del ${fecha(t.desde)} al ${fecha(t.hasta)}`);
