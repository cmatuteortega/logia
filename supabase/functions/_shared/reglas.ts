// Business rules in plain code, shared by the app and the edge functions. No imports:
// Vite and Deno both load this file as it is.

export type LineaLeida = {
  nombre: string;
  ean: string;
  lote: string;
  /** ISO date, or null when the note does not say. */
  caducidad: string | null;
  unidad: string;
  esperado: number;
  kilos: number | null;
  precio: number | null;
  importe: number | null;
  /** 0 to 1, as reported by the model and lowered when the figures do not add up. */
  confianza: number;
};

export type AlbaranLeido = {
  proveedor: string;
  numero: string;
  fecha: string;
  lineas: LineaLeida[];
  /** Product keys this supplier has failed on in the last weeks. */
  fallos: string[];
};

/** Below this the app asks the person to check what was read. */
export const CONFIANZA_MINIMA = 0.8;
const MAX_A_CIEGAS = 3;

export const claveProducto = (l: { ean: string; nombre: string }) => l.ean || l.nombre.toLowerCase();

/** Same formula as `coste_caja` in the database, which is the one that counts. */
export const costeCaja = (l: { esperado: number; precio: number | null; importe: number | null }): number | null =>
  l.importe !== null && l.esperado > 0 ? l.importe / l.esperado : l.precio;

export type MotivoConteo = 'fallo' | 'importe' | 'lectura';

/** Which lines are counted blind: what failed lately, then what costs the most. Few on
 *  purpose, or people stop counting. Doubtful readings are always asked about. */
export function elegirConteo(lineas: LineaLeida[], fallos: string[]): Map<number, MotivoConteo> {
  const elegidas = new Map<number, MotivoConteo>();
  const porImporte = lineas.map((l, i) => ({ l, i })).sort((a, b) => (b.l.importe ?? 0) - (a.l.importe ?? 0));
  for (const { l, i } of porImporte)
    if (elegidas.size < MAX_A_CIEGAS && fallos.includes(claveProducto(l))) elegidas.set(i, 'fallo');
  for (const { i } of porImporte) if (elegidas.size < MAX_A_CIEGAS && !elegidas.has(i)) elegidas.set(i, 'importe');
  lineas.forEach((l, i) => {
    if (l.confianza < CONFIANZA_MINIMA && !elegidas.has(i)) elegidas.set(i, 'lectura');
  });
  return elegidas;
}

export const euros = (n: number) => n.toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });
export const cantidad = (n: number) => n.toLocaleString('es-ES', { maximumFractionDigits: 3 });

export type LineaCaso = {
  nombre: string;
  unidad: string;
  esperado: number;
  contado: number;
  danado: number;
  importe: number | null;
};

export type DatosCaso = {
  proveedor: string;
  numero: string;
  fecha: string;
  tienda: string;
  cadena: string;
  importe: number;
  lineas: LineaCaso[];
};

export function detalleLinea(l: LineaCaso): string {
  const faltan = Math.max(0, l.esperado - l.contado);
  return [
    faltan > 0 && `${faltan === 1 ? 'falta' : 'faltan'} ${cantidad(faltan)} de ${cantidad(l.esperado)}`,
    l.danado > 0 && `${cantidad(l.danado)} ${l.danado === 1 ? 'dañada' : 'dañadas'}`,
  ]
    .filter(Boolean)
    .join(' y ');
}

/** The claim. Every figure is written here; the model only contributes `entrada`. */
export function redactarReclamacion(c: DatosCaso, entrada?: string): { asunto: string; cuerpo: string } {
  const albaran = c.numero ? `albarán ${c.numero}` : 'albarán sin número';
  const sinPrecio = c.lineas.some((l) => l.importe === null);
  const cuerpo = [
    'Hola:',
    entrada ?? 'Al recibir vuestra entrega hemos comprobado la mercancía y no coincide con el albarán.',
    `Entrega: ${albaran}${c.fecha ? `, con fecha ${c.fecha}` : ''}. Recibida en ${c.tienda}.`,
    c.lineas
      .map((l) => `- ${l.nombre}: ${detalleLinea(l)}${l.importe !== null ? ` (${euros(l.importe)})` : ' (sin precio en el albarán)'}`)
      .join('\n'),
    ...(c.importe > 0 ? [`Importe a abonar${sinPrecio ? ', sin contar las líneas sin precio' : ''}: ${euros(c.importe)}, según los precios del albarán.`] : []),
    'Os pedimos que nos confirméis el abono y en qué factura aparecerá.',
    `Un saludo,\n${c.cadena}`,
  ].join('\n\n');
  return { asunto: `Incidencia en la entrega · ${albaran}`, cuerpo };
}

/** The model's paragraph is used only if it is short and has no figures of its own. */
export const entradaValida = (t: string) => t.length > 20 && t.length < 400 && !/\d|€|http|@/.test(t);

/** "05/08/26", "2026-08-05"… to ISO. Anything else is unread, never guessed. */
export function fechaIso(texto: string | null | undefined): string | null {
  const t = (texto ?? '').trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  const es = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(t);
  const [a, m, d] = iso
    ? [Number(iso[1]), Number(iso[2]), Number(iso[3])]
    : es
      ? [Number(es[3]) + (es[3].length === 2 ? 2000 : 0), Number(es[2]), Number(es[1])]
      : [0, 0, 0];
  if (!a) return null;
  const f = new Date(Date.UTC(a, m - 1, d));
  return f.getUTCMonth() === m - 1 && f.getUTCDate() === d ? f.toISOString().slice(0, 10) : null;
}
