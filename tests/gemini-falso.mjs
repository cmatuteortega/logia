// Stands in for Gemini in the end-to-end test: same envelope, fixed answers.
import { createServer } from 'node:http';

const en = (dias) => {
  const [a, m, d] = new Date(Date.now() + dias * 86_400_000).toISOString().slice(0, 10).split('-');
  return `${d}/${m}/${a}`;
};
const linea = (nombre, cajas, importe, extra = {}) => ({ nombre, ean: '', lote: '', caducidad: '', unidad: 'caja', cajas, kilos: null, precio: null, importe, fresco: false, confianza: 0.95, ...extra });

export const EAN = '8437001234561';

/** A note of three pages, the last of them forgotten. */
let falta = false;
const DUERO = { proveedor: 'Lácteos Duero', numero: 'LD-5', fecha: en(0), palets: 1, impuestos: [{ tipo: 4, base: 150, cuota: 6 }], total: 156 };

const RESPUESTAS = [
  [/Son 2 páginas/, () => ((falta = true), { ...DUERO, lineas: [linea('Queso fresco', 10, 60, { uds_caja: 12, caducidad: en(1), lote: 'Q1' }), linea('Mantequilla', 5, 40)] })],
  [/Extrae el albarán/, () => falta && ((falta = false), { proveedor: '', numero: '', lineas: [linea('Nata', 4, 50, { animal: true })] })],
  [/Extrae el albarán/, () => ({
    proveedor: 'Huertas del Tajo', numero: 'HT-88213', fecha: en(0), palets: 2,
    lineas: [
      linea('Aguacate Hass', 10, 120), linea('Mango Kent', 7, 90, { fresco: true }), linea('Pimiento rojo', 17, 80, { confianza: 0.5 }),
      linea('Calabacín', 41, 60), linea('Berenjena', 9, 20), linea('Lechuga romana', 12, 18),
    ],
  })],
  [/aguja de un termómetro/, () => ({ se_lee: true, grados: -19.44 })],
  [/Lee la etiqueta/, () => ({ nombre: 'Granada Mollar', ean: EAN, lote: 'PR-7731', caducidad: en(1) })],
  [/enseña o cuenta una rotura/, () => ({ producto: 'Yogur natural', cajas: 4, motivo: 'Merma', observaciones: 'Caducados en la nevera 2' })],
  [/cuántas cajas han llegado/, () => ({ entendido: true, contado: 8, danado: 2 })],
  [/Lee solo el proveedor/, () => ({ proveedor: 'Huertas del Tajo', numero: 'HT 88213' })],
  [/Transcribe/, () => ({ texto: '¿Qué me falta por revisar?' })],
  [/primera frase|proveedor/, () => ({ entrada: 'Os escribimos porque la entrega de hoy llegó con faltas y con producto dañado.' })],
];

/** Alba: looks one thing up and repeats what it was given, with its key. */
function llamada({ contents }) {
  const datos = contents.at(-1).parts[0].functionResponse?.response.datos;
  if (!datos) return /rot[ao]s/.test(contents.at(-1).parts[0].text) ? ['buscar_productos', { texto: 'aguacate' }] : ['buscar_diferencias', {}];
  const p = datos.match(/\[(p\d+)\] Aguacate/);
  if (p) return ['responder', { respuesta: 'Repásalo y confírmalo.', acciones: [{ tipo: 'rotura', producto: p[1], cajas: 2, motivo: 'Caja aplastada' }] }];
  const [, n, id, resto] = datos.match(/SIN REVISAR: (\d+)\n\[(\w+)\] (.*?), Huertas/);
  return ['responder', { respuesta: `Diferencias sin revisar: ${n}. ${resto}`, fichas: [id] }];
}

export const peticiones = [];
export const falso = () =>
  createServer(async (req, res) => {
    let raw = '';
    for await (const c of req) raw += c;
    const cuerpo = JSON.parse(raw);
    if (cuerpo.tools) {
      const [name, args] = llamada(cuerpo);
      return res.end(JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { role: 'model', parts: [{ functionCall: { name, args } }] } }] }));
    }
    const partes = cuerpo.contents[0].parts;
    const texto = partes.map((p) => p.text ?? '').join(' ');
    peticiones.push({ texto, mime: partes.find((p) => p.inlineData)?.inlineData.mimeType, bytes: partes.find((p) => p.inlineData)?.inlineData.data.length });
    let r;
    for (const [re, dar] of RESPUESTAS) if (!r && re.test(texto)) r = dar(texto);
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(r) }] } }] }));
  });
