// Stands in for Gemini in the end-to-end test: same envelope, fixed answers.
import { createServer } from 'node:http';

const en = (dias) => {
  const [a, m, d] = new Date(Date.now() + dias * 86_400_000).toISOString().slice(0, 10).split('-');
  return `${d}/${m}/${a}`;
};
const linea = (nombre, cajas, importe, confianza = 0.95) => ({ nombre, ean: '', lote: '', caducidad: '', unidad: 'caja', cajas, kilos: null, precio: null, importe, confianza });

const RESPUESTAS = [
  [/Extrae el albarán/, () => ({
    proveedor: 'Huertas del Tajo', numero: 'HT-88213', fecha: '22/12/2026',
    lineas: [linea('Aguacate Hass', 10, 120), linea('Mango Kent', 7, 90), linea('Pimiento rojo', 17, 80), linea('Calabacín', 41, 60), linea('Berenjena', 9, 20)],
  })],
  [/Lee la etiqueta/, () => ({ ean: '8437001234565', lote: 'PR-7731', caducidad: en(1) })],
  [/enseña o cuenta un problema/, () => ({ tipo: 'merma', producto: 'Yogur natural', cantidad: 4, unidad: 'packs', motivo: 'Caducados en la nevera 2' })],
  [/cuántas cajas han llegado/, () => ({ entendido: true, contado: 8, danado: 2 })],
  [/primera frase|proveedor/, () => ({ entrada: 'Os escribimos porque la entrega de hoy llegó con faltas y con producto dañado.' })],
];

export const peticiones = [];
export const falso = () =>
  createServer(async (req, res) => {
    let raw = '';
    for await (const c of req) raw += c;
    const partes = JSON.parse(raw).contents[0].parts;
    const texto = partes.map((p) => p.text ?? '').join(' ');
    peticiones.push({ texto, mime: partes.find((p) => p.inlineData)?.inlineData.mimeType, bytes: partes.find((p) => p.inlineData)?.inlineData.data.length });
    const r = RESPUESTAS.find(([re]) => re.test(texto))?.[1]();
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(r) }] } }] }));
  });
