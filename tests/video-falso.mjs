// Pictures for the fake camera: Chromium plays a single JPEG as if it were a live video.
import { writeFile } from 'node:fs/promises';
import { qrSvg } from '../scripts/alta-cliente.mjs';

const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const PARIDAD = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
const R = (d) => L[d].replace(/./g, (b) => (b === '0' ? '1' : '0'));
const G = (d) => [...R(d)].reverse().join('');

function eanSvg(ean) {
  const d = [...ean].map(Number);
  const bits = ['101', ...d.slice(1, 7).map((x, i) => (PARIDAD[d[0]][i] === 'L' ? L[x] : G(x))), '01010', ...d.slice(7).map(R), '101'].join('');
  return `<svg width="380" height="180" viewBox="0 0 95 45" shape-rendering="crispEdges">${[...bits].map((b, i) => (b === '1' ? `<rect x="${i}" width="1" height="45"/>` : '')).join('')}</svg>`;
}

/** Writes the picture of a badge or a barcode and returns its path. */
export async function video(nav, tipo, codigo, ruta) {
  const p = await nav.newPage({ viewport: { width: 640, height: 480 } });
  await p.setContent(`<body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#fff">${tipo === 'qr' ? qrSvg(codigo, 300) : eanSvg(codigo)}`);
  await writeFile(ruta, await p.screenshot({ type: 'jpeg', quality: 95 }));
  await p.close();
  return ruta;
}
