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
  /** Units inside one box, when the note says so. */
  uds_caja: number | null;
  /** Short-dated goods: fruit, meat, fish, dairy… */
  fresco: boolean;
  /** 0 to 1, as reported by the model and lowered when the figures do not add up. */
  confianza: number;
};

export type AlbaranLeido = {
  proveedor: string;
  numero: string;
  fecha: string;
  palets: number | null;
  lineas: LineaLeida[];
  historial: Fallo[];
};

/** How a product of this supplier came the last time it came wrong. */
export type Fallo = { clave: string; faltaron: number; danadas: number };

/** What the agent asks for on a line, and why. */
export type Peticion = { tipo: 'contar' | 'caducidad' | 'foto'; motivo: string };

export const MOTIVOS = ['Caja aplastada', 'Producto dañado', 'Cadena de frío', 'Falta mercancía', 'Merma'];

/** Below this the app asks the person to check what was read. */
export const CONFIANZA_MINIMA = 0.8;
const MAX_PETICIONES = 4;
const MAX_POR_TIPO = { contar: 2, foto: 1, caducidad: 2 };

export const claveProducto = (l: { ean: string; nombre: string }) => l.ean || l.nombre.toLowerCase();

/** Same formula as `coste_caja` in the database, which is the one that counts. */
export const costeCaja = (l: { esperado: number; precio: number | null; importe: number | null }): number | null =>
  l.importe !== null && l.esperado > 0 ? l.importe / l.esperado : l.precio;

/** What to ask the person for, one thing per line at most. What failed last time goes first,
 *  then fresh goods without a date, then one of the dearest lines so that something is always
 *  counted. Few on purpose, or people stop looking; a doubtful reading is always asked about. */
export function elegirPeticiones(lineas: LineaLeida[], historial: Fallo[]): Map<number, Peticion> {
  const pedidas = new Map<number, Peticion>();
  const quedan = { ...MAX_POR_TIPO };
  const pedir = (i: number, tipo: Peticion['tipo'], motivo: string) => {
    if (pedidas.has(i) || pedidas.size >= MAX_PETICIONES || !quedan[tipo]) return;
    quedan[tipo] -= 1;
    pedidas.set(i, { tipo, motivo });
  };
  const porImporte = lineas.map((l, i) => ({ l, i })).sort((a, b) => (b.l.importe ?? 0) - (a.l.importe ?? 0));
  const dudosa = (l: LineaLeida) => l.confianza < CONFIANZA_MINIMA;
  const claras = porImporte.filter(({ l }) => !dudosa(l));

  for (const { l, i } of claras) {
    const f = historial.find((x) => x.clave === claveProducto(l));
    if (f && f.faltaron > 0) pedir(i, 'contar', `La última vez ${f.faltaron === 1 ? 'faltó 1' : `faltaron ${cantidad(f.faltaron)}`}`);
    else if (f) pedir(i, 'foto', `La última vez ${f.danadas === 1 ? 'llegó 1 dañada' : `llegaron ${cantidad(f.danadas)} dañadas`}`);
  }
  if (quedan.contar === MAX_POR_TIPO.contar)
    for (const { i } of claras) if (quedan.contar === MAX_POR_TIPO.contar) pedir(i, 'contar', 'De lo más caro de la entrega');
  for (const { l, i } of claras) if (l.fresco && !l.caducidad) pedir(i, 'caducidad', 'Es fresco y el albarán no trae la fecha');
  lineas.forEach((l, i) => {
    if (dudosa(l)) pedidas.set(i, { tipo: 'contar', motivo: 'No se lee bien en el albarán' });
  });
  return pedidas;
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

/** Check digit of EAN-8, UPC-A, EAN-13 and ITF-14: a misread code almost never passes it. */
export function eanValido(t: string): boolean {
  if (!/^(\d{8}|\d{12,14})$/.test(t)) return false;
  const suma = [...t].reverse().reduce((s, c, i) => s + Number(c) * (i % 2 ? 3 : 1), 0);
  return suma % 10 === 0;
}

/** Every figure in the assistant's answer has to be in what it was given. */
export function cifrasRespaldadas(respuesta: string, contexto: string): boolean {
  const cifras = (t: string) => (t.match(/\d+(?:[.,]\d+)*/g) ?? []).map((c) => c.replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.').replace(/^0+(?=\d)/, ''));
  const conocidas = new Set(cifras(contexto).flatMap((c) => [c, String(Number(c))]));
  return cifras(respuesta).every((c) => conocidas.has(c) || conocidas.has(String(Number(c))));
}
