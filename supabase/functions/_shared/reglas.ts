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
  /** Meat, fish, eggs, dairy. Only on the phone that receives it, while it does. */
  animal?: boolean;
  /** 0 to 1, as reported by the model and lowered when the figures do not add up. */
  confianza: number;
};

/** One rate of the tax box of a note. */
export type Impuesto = { tipo: number; base: number; cuota: number };

export type AlbaranLeido = {
  proveedor: string;
  numero: string;
  fecha: string;
  palets: number | null;
  /** As printed. Empty when the note has no taxes on it. */
  impuestos: Impuesto[];
  /** What is to be paid, taxes included. */
  total: number | null;
  lineas: LineaLeida[];
  historial: Fallo[];
};

/** How a product of this supplier came the last time it came wrong. */
export type Fallo = { clave: string; faltaron: number; danadas: number };

/** What the agent asks for on a line, and why. `caducidad` is a picture of the label, which also has the lot. */
export type Peticion = { tipo: 'contar' | 'caducidad' | 'foto'; motivo: string };

export const MOTIVOS = ['Caja aplastada', 'Producto dañado', 'Cadena de frío', 'Falta mercancía', 'Merma'];

/** How much the agent asks for on a delivery. */
export type Control = 'poco' | 'normal' | 'mucho';

/** Who settles the differences of a delivery. */
export type Revisa = 'todos' | 'encargado';

/** The rules the office sets for its chain. The database applies them and keeps them in limits. */
export type Ajustes = {
  control: Control;
  revisa: Revisa;
  /** Breakages of up to this many boxes are approved without anybody looking at them. */
  rotura_sola: number;
  /** How many days before a lot expires the store is asked about it, and about how many a day. */
  caducidad_dias: number;
  caducidad_tareas: number;
  /** What a lot is marked down when nobody says otherwise, in %. */
  descuento: number;
  /** Days to send a claim. */
  reclamar_dias: number;
  /** A box has to get this much dearer, in %, to be pointed out. */
  subida_pct: number;
};

/** Same defaults and limits as the columns of `cadenas`. */
export const AJUSTES: Ajustes = {
  control: 'normal', revisa: 'todos', rotura_sola: 0, caducidad_dias: 2, caducidad_tareas: 5, descuento: 30, reclamar_dias: 4, subida_pct: 2,
};
export const LIMITES: Record<Exclude<keyof Ajustes, 'control' | 'revisa'>, [min: number, max: number]> = {
  rotura_sola: [0, 10], caducidad_dias: [1, 7], caducidad_tareas: [0, 15], descuento: [5, 80], reclamar_dias: [1, 15], subida_pct: [1, 25],
};

/** Below this the app asks the person to check what was read. */
export const CONFIANZA_MINIMA = 0.8;
/** `caras`: how many of the dearest lines are counted even if nothing ever failed. */
const TOPES: Record<Control, { total: number; caras: number; contar: number; foto: number; caducidad: number }> = {
  poco: { total: 2, caras: 1, contar: 1, foto: 1, caducidad: 1 },
  normal: { total: 4, caras: 1, contar: 2, foto: 1, caducidad: 2 },
  mucho: { total: 8, caras: 3, contar: 4, foto: 2, caducidad: 4 },
};

/** Of animal origin and nobody knows which lot: the supplier has to give a reference to it. */
export const faltaLote = (l: Pick<LineaLeida, 'animal' | 'lote'>) => !!l.animal && !l.lote.trim();

export const claveProducto = (l: { ean: string; nombre: string }) => l.ean || l.nombre.toLowerCase();

/** Same formula as `coste_caja` in the database, which is the one that counts. */
export const costeCaja = (l: { esperado: number; precio: number | null; importe: number | null }): number | null =>
  l.importe !== null && l.esperado > 0 ? l.importe / l.esperado : l.precio;

/** What to ask the person for, one thing per line at most. What failed last time goes first,
 *  then some of the dearest lines so that something is always counted, then what comes without its lot
 *  or its date. Few on purpose, or people stop looking; a doubtful reading is always asked about. */
export function elegirPeticiones(lineas: LineaLeida[], historial: Fallo[], control: Control = 'normal'): Map<number, Peticion> {
  const pedidas = new Map<number, Peticion>();
  const topes = TOPES[control];
  const quedan = { ...topes };
  const pedir = (i: number, tipo: Peticion['tipo'], motivo: string) => {
    if (pedidas.has(i) || pedidas.size >= topes.total || !quedan[tipo]) return;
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
  for (const { i } of claras)
    if (topes.contar - quedan.contar < topes.caras) pedir(i, 'contar', 'De lo más caro de la entrega');
  for (const { l, i } of claras) if (faltaLote(l)) pedir(i, 'caducidad', l.caducidad ? 'Es de origen animal y el albarán no trae el lote' : 'Es de origen animal y el albarán no trae lote ni fecha');
  for (const { l, i } of claras) if (l.fresco && !l.caducidad) pedir(i, 'caducidad', 'Es fresco y el albarán no trae la fecha');
  lineas.forEach((l, i) => {
    if (dudosa(l)) pedidas.set(i, { tipo: 'contar', motivo: 'No se lee bien en el albarán' });
  });
  return pedidas;
}

export const euros = (n: number) => n.toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });
export const cantidad = (n: number) => n.toLocaleString('es-ES', { maximumFractionDigits: 3 });

/** On a shelf people count units; in the back, boxes. */
export type Medida = 'cajas' | 'uds';
/** "12 uds", "1 caja". Same as `medida` in the database. */
export const medida = (n: number, en: Medida) => `${cantidad(n)} ${en === 'uds' ? (n === 1 ? 'ud' : 'uds') : n === 1 ? 'caja' : 'cajas'}`;

const redondo = (n: number) => Math.round(n * 100) / 100;

/** What the lines of a note add up to against what it says itself, before taxes. Null when it cannot
 *  be told or when it fits: a cent per line is only rounding. */
export function descuadre(lineas: { importe: number | null }[], impuestos: Impuesto[], total: number | null): { suman: number; dice: number } | null {
  if (!lineas.length || lineas.some((l) => l.importe === null)) return null;
  const suman = redondo(lineas.reduce((t, l) => t + l.importe!, 0));
  const dice = impuestos.length ? redondo(impuestos.reduce((t, i) => t + i.base, 0)) : total;
  if (!dice) return null;
  return Math.abs(suman - dice) <= Math.max(0.05, lineas.length * 0.01) ? null : { suman, dice };
}

/** Keeps the rates that make sense by themselves: a misread figure is worse than none. */
export const impuestosValidos = (xs: Impuesto[]): Impuesto[] =>
  xs.filter((i) => i.tipo >= 0 && i.tipo <= 30 && i.base > 0 && Math.abs(i.base * i.tipo / 100 - i.cuota) <= 0.05 + i.base * 0.001);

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

/** Boxes a line claims: the missing and the damaged. Same as `reclamadas` in the database. */
export const reclamadas = (l: Pick<LineaCaso, 'esperado' | 'contado' | 'danado'>) => Math.max(0, l.esperado - l.contado) + l.danado;

/** What accepting `n` boxes of a line comes to. Same as `importe_aceptado` in the database. */
export const importeAceptado = (l: Pick<LineaCaso, 'esperado' | 'contado' | 'danado' | 'importe'>, n: number): number | null =>
  // The nudge keeps half a cent from falling the wrong way in binary.
  l.importe === null ? null : Math.round((l.importe * n * 100) / reclamadas(l) + 1e-6) / 100;

/** Where the link goes in the text. The link opens the claim by itself, so it is only put in when the
 *  mail is opened and what gets saved keeps this in its place. */
export const MARCA_ENLACE = '[enlace de respuesta]';

/** Adds the way to answer to a claim, before the goodbye. */
export function conEnlace(cuerpo: string): string {
  if (cuerpo.includes(MARCA_ENLACE)) return cuerpo;
  const parrafo = `Podéis ver las fotos y responder línea a línea aquí, sin crear ninguna cuenta:\n${MARCA_ENLACE}`;
  const i = cuerpo.lastIndexOf('\n\nUn saludo');
  return i < 0 ? `${cuerpo}\n\n${parrafo}` : `${cuerpo.slice(0, i)}\n\n${parrafo}${cuerpo.slice(i)}`;
}

/** The short mail after the claim: nobody has answered, or the answer is not enough. */
export function redactarAviso(tipo: 'recordar' | 'insistir', c: { numero: string; cadena: string; importe: number; ofrecido: number | null }): string {
  const albaran = c.numero ? `del albarán ${c.numero}` : 'de vuestra entrega';
  return [
    'Hola:',
    tipo === 'recordar'
      ? `Seguimos esperando vuestra respuesta a la incidencia ${albaran}${c.importe > 0 ? `, de ${euros(c.importe)}` : ''}.`
      : `Hemos visto vuestra respuesta a la incidencia ${albaran}${c.importe > 0 && c.ofrecido !== null ? `. Pedíamos ${euros(c.importe)} y aceptáis ${euros(c.ofrecido)}` : ''}. No estamos de acuerdo y os pedimos que la reviséis.`,
    `Podéis hacerlo aquí:\n${MARCA_ENLACE}`,
    `Un saludo,\n${c.cadena}`,
  ].join('\n\n');
}

/** Why a supplier does not accept everything. Anything else is written by hand. */
export const MOTIVOS_RESPUESTA = ['Salió completo de nuestro almacén', 'No se aprecia el daño en la foto', 'El daño es del transporte', 'Ya está abonado'];
export const COMO_ABONA = { rectificativa: 'una rectificativa', factura: 'la próxima factura' } as const;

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

/** What a barcode reader got, as products are filed, or '' if it cannot be right. A UPC-A comes as
 *  an EAN-13 with a zero in front. Part of an ITF reads like a shorter one: only a whole one will do. */
export function eanDeBarras(t: string, itf: boolean): string {
  if (!eanValido(t) || (itf && t.length !== 14)) return '';
  return t.length === 13 && t[0] === '0' ? t.slice(1) : t;
}

const DICHOS: Record<string, number> = {
  dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, docena: 12, trece: 13,
  catorce: 14, quince: 15, veinte: 20, treinta: 30, cuarenta: 40, cincuenta: 50,
};
/** These also mean "a" and "half": they count as a figure for whoever asks, not in an answer. */
const AMBIGUOS: Record<string, number> = { un: 1, una: 1, uno: 1, medio: 0.5, media: 0.5 };

const cifras = (t: string) =>
  (t.match(/\d+(?:[.,]\d+)*/g) ?? []).map((c) => c.replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.').replace(/^0+(?=\d)/, ''));
const palabras = (t: string) => t.toLowerCase().match(/\p{L}+/gu) ?? [];
const conocidas = (t: string) =>
  new Set([...cifras(t).flatMap((c) => [c, String(Number(c))]), ...palabras(t).flatMap((w) => DICHOS[w] ?? AMBIGUOS[w] ?? []).map(String)]);

const temperaturas = (t: string) =>
  [...t.matchAll(/([-−]\s?)?(\d+(?:[.,]\d+)?)\s*(?:[°º]\s?C?|grados)(\s+bajo cero)?/gi)].map((m) => Number(m[2].replace(',', '.')) * (m[1] || m[3] ? -1 : 1));

/** Every figure in the assistant's answer, written or spelled out, has to be in what it was given. */
export function cifrasRespaldadas(respuesta: string, contexto: string): boolean {
  const si = conocidas(contexto);
  // A freezer at 18 is not one at −18: the sign of a temperature is part of the figure.
  const grados = temperaturas(contexto);
  if (temperaturas(respuesta).some((g) => !grados.includes(g) && grados.includes(-g))) return false;
  return cifras(respuesta).every((c) => si.has(c) || si.has(String(Number(c)))) && palabras(respuesta).every((w) => !DICHOS[w] || si.has(String(DICHOS[w])));
}

// ---------------------------------------------------------------------------
// What the assistant can offer. It never writes: a button opens the screen with what is already
// known filled in, and the person confirms there.
// ---------------------------------------------------------------------------

export type Accion =
  | { tipo: 'rotura'; producto_id: string | null; ean: string; nombre: string; cajas: number | null; motivo: string | null; observaciones: string }
  | { tipo: 'contar'; producto_id: string; nombre: string }
  | { tipo: 'fecha'; producto_id: string; nombre: string; caducidad: string | null; lote: string; cuantas: number | null; en: Medida | null }
  | { tipo: 'lote'; lote: string; nombre: string; cuantas: number | null; en: Medida | null; que: Que | null; descuento: number | null }
  | { tipo: 'relevo'; texto: string }
  | { tipo: 'anotar'; control: string; nombre: string; valor: number | null }
  | { tipo: 'recepcionar' | 'buscar' | 'cantidades' | 'caducidades' | 'reclamaciones' | 'entregas' | 'controles' };

/** What is done with a lot about to expire. */
export const QUE = ['rebajar', 'donar', 'tirar', 'nada'] as const;
export type Que = (typeof QUE)[number];

/** As the model asks for it: nothing in it is to be trusted. */
export type AccionPedida = {
  tipo?: unknown; producto?: unknown; nombre?: unknown; cajas?: unknown; motivo?: unknown; observaciones?: unknown;
  lote?: unknown; caducidad?: unknown; cuantas?: unknown; en?: unknown; que?: unknown; descuento?: unknown; texto?: unknown;
  control?: unknown; valor?: unknown;
};
export type ProductoVisto = { id: string; nombre: string; ean: string };
/** `id`: of the line or of the lot, whichever it is. */
export type LoteVisto = { id: string; nombre: string };
/** `mide`: there is a figure to write down. */
export type ControlVisto = { id: string; nombre: string; mide: boolean };
/** `controles`: their app has the screens for the checks. One from before would break with them. */
export type QuienPide = { enTienda: boolean; oficina: boolean; controles?: boolean };

const MAX_ACCIONES = 3;

export const ACCIONES_TIENDA = ['rotura', 'contar', 'recepcionar', 'fecha', 'relevo'];
export const accionesPara = (u: QuienPide): string[] => [
  ...(u.enTienda ? ACCIONES_TIENDA : []), ...(u.controles ? ['controles', ...(u.enTienda ? ['anotar'] : [])] : []), 'lote', 'buscar', 'cantidades', 'caducidades', 'entregas', ...(u.oficina ? ['reclamaciones'] : []),
];

const NINGUNA = /\b(ningun|nada|cero|0|no qued|se acab|agotad|vendid)/i;
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** A date counts as said when its day and its month are there, the month in figures or by name. */
function fechaDicha(iso: string | null, dicho: string): string | null {
  if (!iso) return null;
  const [, m, d] = iso.split('-').map(Number);
  const si = conocidas(dicho);
  return si.has(String(d)) && (si.has(String(m)) || dicho.toLowerCase().includes(MESES[m - 1])) ? iso : null;
}

/** Keeps what this person may do and what they really said. `dicho` is their side of the
 *  conversation: a quantity that is not there is left for them to fill in. */
export function accionesValidas(
  pedidas: AccionPedida[],
  u: QuienPide,
  producto: (clave: string) => ProductoVisto | undefined,
  dicho: string,
  lote: (clave: string) => LoteVisto | undefined = () => undefined,
  control: (clave: string) => ControlVisto | undefined = () => undefined,
): Accion[] {
  const texto = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 200) : '');
  const permitidas = accionesPara(u);
  // What is printed on a photo, or in a date, is not how many there are.
  const dichas = conocidas(dicho.replace(/\[Manda una foto:[^\]]*\]/g, ' ').replace(/\d+([/.-])\d+\1\d+/g, ' '));
  const dicha = (v: unknown) => (typeof v === 'number' && (v > 0 ? dichas.has(String(v)) : v === 0 && NINGUNA.test(dicho)) ? v : null);
  const medidaDe = (v: unknown) => (v === 'cajas' || v === 'uds' ? v : null);
  const salida = new Map<string, Accion>();
  for (const a of pedidas) {
    const tipo = texto(a?.tipo);
    if (!permitidas.includes(tipo)) continue;
    const p = producto(texto(a.producto));
    if (tipo === 'contar') {
      if (p) salida.set(`contar ${p.id}`, { tipo, producto_id: p.id, nombre: p.nombre });
    } else if (tipo === 'fecha') {
      if (p) salida.set(`fecha ${p.id}`, {
        tipo, producto_id: p.id, nombre: p.nombre, caducidad: fechaDicha(fechaIso(texto(a.caducidad)), dicho), lote: texto(a.lote).slice(0, 40),
        cuantas: dicha(a.cuantas) || null, en: medidaDe(a.en),
      });
    } else if (tipo === 'lote') {
      const l = lote(texto(a.lote));
      const que = QUE.find((q) => q === a.que) ?? null;
      if (l) salida.set(`lote ${l.id}`, {
        tipo, lote: l.id, nombre: l.nombre, cuantas: dicha(a.cuantas), en: medidaDe(a.en), que, descuento: que === 'rebajar' ? dicha(a.descuento) || null : null,
      });
    } else if (tipo === 'anotar') {
      const c = control(texto(a.control));
      const v = typeof a.valor === 'number' && c?.mide && dichas.has(String(Math.abs(a.valor))) && temperaturaPosible(a.valor) ? a.valor : null;
      if (c) salida.set(`anotar ${c.id}`, { tipo, control: c.id, nombre: c.nombre, valor: v });
    } else if (tipo === 'relevo') {
      // Their own words, never a figure they did not give.
      const t = texto(a.texto);
      if (t && cifrasRespaldadas(t, dicho)) salida.set('relevo', { tipo, texto: t });
    } else if (tipo === 'rotura') {
      const nombre = p?.nombre ?? texto(a.nombre);
      salida.set(`rotura ${p?.id ?? nombre.toLowerCase()}`, {
        tipo,
        producto_id: p?.id ?? null,
        ean: p?.ean ?? '',
        nombre,
        cajas: typeof a.cajas === 'number' && a.cajas > 0 && dichas.has(String(a.cajas)) ? a.cajas : null,
        motivo: MOTIVOS.includes(texto(a.motivo)) ? texto(a.motivo) : null,
        observaciones: texto(a.observaciones),
      });
    } else salida.set(tipo, { tipo } as Accion);
  }
  return [...salida.values()].slice(0, MAX_ACCIONES);
}

export const QUE_TEXTO: Record<Que, string> = { rebajar: 'Rebajar', donar: 'Donar', tirar: 'Tirar', nada: 'Dejar' };

/** Title and detail of the button. */
export function textoAccion(a: Accion): [string, string] {
  switch (a.tipo) {
    case 'rotura':
      return ['Registrar rotura', [a.nombre, a.cajas && `${cantidad(a.cajas)} ${a.cajas === 1 ? 'caja' : 'cajas'}`].filter(Boolean).join(' · ') || 'Repásalo y confirma'];
    case 'contar':
      return ['Contar lo que hay', a.nombre];
    case 'fecha':
      return ['Apuntar una caducidad', [a.nombre, a.caducidad && a.caducidad.split('-').reverse().join('/'), a.cuantas && a.en && medida(a.cuantas, a.en)].filter(Boolean).join(' · ')];
    case 'lote':
      return [
        a.cuantas === 0 ? 'Ya no queda ninguna' : a.que && a.que !== 'nada' ? `${QUE_TEXTO[a.que]} lo que queda` : 'Decir cuántas quedan',
        [a.nombre, a.cuantas && (a.en ? medida(a.cuantas, a.en) : cantidad(a.cuantas)), a.descuento && `−${a.descuento} %`].filter(Boolean).join(' · '),
      ];
    case 'relevo':
      return ['Dejar una nota de relevo', a.texto];
    case 'anotar':
      return ['Anotar el control', [a.nombre, a.valor !== null && grados(a.valor)].filter(Boolean).join(' · ')];
    case 'controles':
      return ['Ver los controles', 'Temperaturas, limpieza y lo que falta'];
    case 'recepcionar':
      return ['Recepcionar una entrega', 'Con una foto del albarán'];
    case 'buscar':
      return ['Escanear o buscar un producto', 'Si no tiene ficha, la creas ahí'];
    case 'cantidades':
      return ['Revisar diferencias', 'Lo que no cuadra con el albarán'];
    case 'caducidades':
      return ['Revisar caducidades', 'Lotes que caducan pronto'];
    case 'reclamaciones':
      return ['Ver reclamaciones', 'Por enviar y por cobrar'];
    case 'entregas':
      return ['Ver las entregas', 'Todo lo recibido'];
  }
}

/** Short replies the person can send with one tap. */
export const sugerenciasValidas = (pedidas: unknown, contexto: string): string[] =>
  [...new Set((Array.isArray(pedidas) ? pedidas : []).flatMap((s) => (typeof s === 'string' ? s.trim() : [])))]
    .filter((s) => s.length > 1 && s.length <= 48 && cifrasRespaldadas(s, contexto))
    .slice(0, 3);

// ---------------------------------------------------------------------------
// Checks of the food safety plan, and what gets downloaded
// ---------------------------------------------------------------------------

export type Cada = 'dia' | 'semana' | 'mes' | 'entrega';
/** One thing a store has to look at. Same columns as `controles`. */
export type ControlTienda = {
  id: string;
  tienda_id: string;
  /** The first of its versions: changing a check means a new one. */
  serie: string;
  tipo: 'temperatura' | 'hecho';
  nombre: string;
  /** What to do if it goes wrong. */
  instrucciones: string;
  minimo: number | null;
  maximo: number | null;
  cada: Cada;
  /** Times a day. */
  veces: number;
  /** 1 is Monday. Only for the daily ones. */
  dias: number[];
  desde: string;
  /** The first day it no longer counts. */
  hasta: string | null;
};

/** Same as in `guardar_registro`, which is the one that counts. */
export const dentroDeLimite = (c: Pick<ControlTienda, 'minimo' | 'maximo'>, valor: number) => valor >= (c.minimo ?? -Infinity) && valor <= (c.maximo ?? Infinity);

/** "−18,5 °C" */
export const grados = (n: number) => `${n < 0 ? '−' : ''}${Math.abs(n).toLocaleString('es-ES', { maximumFractionDigits: 1 })} °C`;
export const limiteTexto = ({ minimo, maximo }: Pick<ControlTienda, 'minimo' | 'maximo'>) =>
  minimo !== null && maximo !== null ? `entre ${grados(minimo)} y ${grados(maximo)}` : maximo !== null ? `hasta ${grados(maximo)}` : minimo !== null ? `desde ${grados(minimo)}` : '';

export const ACCIONES_CONTROL = {
  ajustar: 'Ajustarlo y volver a medir',
  mover: 'Mover el producto a otro sitio',
  tirar: 'Retirar el producto',
  avisar: 'Avisar al técnico o al encargado',
  otra: 'Otra cosa',
} as const;
export type AccionControl = keyof typeof ACCIONES_CONTROL;

/** What a thermometer of a store can say. Anything else is a slip. */
export const temperaturaPosible = (n: number) => n >= -80 && n <= 150;

export type Plantilla = Pick<ControlTienda, 'tipo' | 'nombre' | 'minimo' | 'maximo' | 'cada' | 'instrucciones'> & { veces?: number; /** Where the limit comes from, or what to bear in mind. */ nota: string };

const FRIO = 'Comprueba que cierra bien y vuelve a medir en media hora. Si sigue fuera, pasa el producto a otra cámara y avisa al técnico.';
const RD = 'RD 1021/2022, artículo 4';
const frio = (nombre: string, maximo: number, nota = RD, minimo: number | null = null): Plantilla => ({ tipo: 'temperatura', nombre, minimo, maximo, cada: 'dia', veces: 2, instrucciones: FRIO, nota });
const hecho = (nombre: string, cada: Cada, nota = '', instrucciones = ''): Plantilla => ({ tipo: 'hecho', nombre, minimo: null, maximo: null, cada, instrucciones, nota });

/** To start from. The plan of each chain has the last word, and the office can change any of them. The
 *  limits are those of the product by law; without one of its own, the label of the product says it. */
export const PLANTILLAS: { grupo: string; controles: Plantilla[] }[] = [
  {
    grupo: 'Frío',
    controles: [
      frio('Carne fresca', 7),
      frio('Aves y conejo', 4),
      frio('Preparados de carne', 4),
      frio('Carne picada', 2),
      frio('Despojos', 3),
      frio('Pescado y marisco fresco', 4, RD, 0),
      frio('Fruta y verdura cortada', 4, `${RD}: la que se corta en la tienda`),
      frio('Pastelería rellena', 4),
      frio('Lácteos y charcutería envasada', 8, 'Sin límite propio en la norma: pon el de la etiqueta más exigente'),
      { ...frio('Congelados', -18, `${RD}. El almacén de ultracongelados necesita además un registrador automático`), instrucciones: 'Comprueba que cierra bien y vuelve a medir en media hora. Lo que se haya descongelado no se vuelve a congelar: retíralo.' },
      { ...frio('Temperatura al recibir refrigerado', 7, 'Se pide en cada entrega. Ajusta el límite a lo que recibes'), cada: 'entrega', veces: 1, instrucciones: 'Mide entre dos envases. Si viene por encima, no lo metas en la cámara: enséñaselo al transportista y avisa al encargado.' },
    ],
  },
  {
    grupo: 'Limpieza',
    controles: [
      hecho('Suelos y superficies de trabajo', 'dia'),
      hecho('Cubos y zona de basura', 'dia'),
      hecho('Cortadoras y utensilios', 'dia'),
      hecho('Murales y vitrinas', 'semana'),
      hecho('Cámaras', 'semana'),
      hecho('Almacén y muelle', 'semana'),
    ],
  },
  {
    grupo: 'Cada mes',
    controles: [
      hecho('Trampas y señales de plagas', 'mes', '', 'Apunta dónde y avisa a la empresa de control de plagas.'),
      hecho('Revisión de los equipos de frío', 'mes'),
      { tipo: 'temperatura', nombre: 'Termómetro en agua con hielo', minimo: -1, maximo: 1, cada: 'mes', instrucciones: 'Repítelo. Si no marca 0 °C, cambia el termómetro.', nota: 'Con hielo picado y agua tiene que marcar 0 °C' },
    ],
  },
];

export type Paquete = 'inspeccion' | 'gestoria' | 'desperdicio';
/** Days each download covers at most. Same as `descarga_dias` in the database. */
export const DESCARGA_DIAS = (paquete: Paquete, buscando = false) => (paquete === 'desperdicio' || (paquete === 'inspeccion' && buscando) ? 400 : 100);
