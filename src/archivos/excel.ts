// A spreadsheet with what the accountant and the office need: plain sheets, real numbers and real
// dates, so they can be added up and filtered without touching anything.
import { strToU8, zipSync } from 'fflate';

export type Celda = string | number | null | { fecha: string };
export type Columna = { titulo: string; ancho?: number; /** How its figures are shown. */ como?: 'euros' | 'numero' };
export type Hoja = { nombre: string; columnas: Columna[]; filas: Celda[][] };

// Characters a file of these cannot hold at all.
const xml = (t: string) => t.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const letra = (n: number): string => (n < 26 ? '' : letra(Math.floor(n / 26) - 1)) + String.fromCharCode(65 + (n % 26));
/** Days since 1899-12-30, which is how a spreadsheet counts them. */
const serie = (dia: string) => Math.round(Date.parse(dia) / 86_400_000) + 25569;

const ESTILO = { normal: 0, cabecera: 1, euros: 2, numero: 3, fecha: 4 };
const CABECERA = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const ESTILOS = `${CABECERA}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="3"><numFmt numFmtId="164" formatCode="#,##0.00\\ &quot;€&quot;"/><numFmt numFmtId="165" formatCode="#,##0.###"/><numFmt numFmtId="166" formatCode="dd/mm/yyyy"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

const celda = (v: Celda, ref: string, como: Columna['como'], estilo = ESTILO.normal) => {
  if (v === null || v === '') return '';
  if (typeof v === 'object') return `<c r="${ref}" s="${ESTILO.fecha}"><v>${serie(v.fecha)}</v></c>`;
  if (typeof v === 'number') return `<c r="${ref}" s="${ESTILO[como ?? 'numero']}"><v>${v}</v></c>`;
  // As text and never as a formula, whatever a supplier called itself.
  return `<c r="${ref}" t="inlineStr" s="${estilo}"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
};

const hojaXml = ({ columnas, filas }: Hoja) => {
  const fin = `${letra(columnas.length - 1)}${filas.length + 1}`;
  return [
    `${CABECERA}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:${fin}"/>`,
    '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>',
    `<cols>${columnas.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.ancho ?? 14}" customWidth="1"/>`).join('')}</cols><sheetData>`,
    `<row r="1">${columnas.map((c, i) => celda(c.titulo, `${letra(i)}1`, undefined, ESTILO.cabecera)).join('')}</row>`,
    ...filas.map((f, y) => `<row r="${y + 2}">${f.map((v, x) => celda(v, `${letra(x)}${y + 2}`, columnas[x].como)).join('')}</row>`),
    `</sheetData><autoFilter ref="A1:${fin}"/></worksheet>`,
  ].join('');
};

export function libro(hojas: Hoja[]): Uint8Array {
  const r = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const n = (x: number) => x + 1;
  return zipSync({
    '[Content_Types].xml': strToU8(
      `${CABECERA}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${hojas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${n(i)}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
    ),
    '_rels/.rels': strToU8(`${CABECERA}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${r}/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    'xl/workbook.xml': strToU8(
      `${CABECERA}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${r}"><sheets>${hojas.map((h, i) => `<sheet name="${xml(h.nombre)}" sheetId="${n(i)}" r:id="rId${n(i)}"/>`).join('')}</sheets></workbook>`,
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      `${CABECERA}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${hojas.map((_, i) => `<Relationship Id="rId${n(i)}" Type="${r}/worksheet" Target="worksheets/sheet${n(i)}.xml"/>`).join('')}<Relationship Id="rId${hojas.length + 1}" Type="${r}/styles" Target="styles.xml"/></Relationships>`,
    ),
    'xl/styles.xml': strToU8(ESTILOS),
    ...Object.fromEntries(hojas.map((h, i) => [`xl/worksheets/sheet${n(i)}.xml`, strToU8(hojaXml(h))])),
  });
}
