// Drives the real app against the real Gemini function. The camera feed is replaced
// with a drawn delivery note / label whose data does not appear in the fixtures, so a
// fixture fallback can never pass for a successful scan.
import assert from 'node:assert/strict';

export function fakeCamera() {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1920;
  const c = canvas.getContext('2d');
  const text = (t, x, y, size = 30, weight = '') => {
    c.font = `${weight} ${size}px sans-serif`;
    c.fillText(t, x, y);
  };
  const draw = () => {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#6b6258';
    c.fillRect(0, 0, 1080, 1920);
    c.rotate(0.03);
    c.fillStyle = '#f3f0e6';
    c.fillRect(110, 200, 900, 1400);
    c.fillStyle = '#222';
    if (window.__scene === 'label') {
      text('PIMIENTO ROJO CAT. I', 160, 400, 60, 'bold');
      text('EAN 8437001234565', 160, 560, 54);
      text('LOTE PR-7731', 160, 680, 54);
      text('CADUCIDAD 14/01/27', 160, 800, 54);
      return;
    }
    text('HUERTAS DEL TAJO S.L.', 160, 300, 46, 'bold');
    text('ALBARÁN Nº HT-88213', 160, 370, 36);
    text('Fecha: 22/12/2026   Palets: 3', 160, 430, 32);
    text('Transportista: Transportes Ribera', 160, 480, 32);
    text('Producto', 160, 590, 32, 'bold');
    text('Cajas', 850, 590, 32, 'bold');
    [['Pimiento rojo cat. I', 17], ['Calabacín verde 5 kg', 41], ['Berenjena rayada', 9], ['Tomate pera 6 kg', 26]].forEach(
      ([name, n], i) => {
        text(name, 160, 670 + i * 75, 32);
        text(String(n), 870, 670 + i * 75, 32);
      },
    );
  };
  draw();
  setInterval(draw, 100);
  navigator.mediaDevices.getUserMedia = async () => canvas.captureStream(10);
}

export async function runFlow(page, shot) {
  const visible = (t, timeout = 30_000) => page.getByText(t).first().waitFor({ timeout });
  const shutter = async () => {
    await page.waitForFunction(() => document.querySelector('video')?.videoWidth > 0);
    await page.waitForTimeout(500);
    await page.locator('.tap').last().click();
  };

  await visible('Recepcionar');
  await page.getByText('Recepcionar', { exact: true }).click();
  let t = Date.now();
  await shutter();
  await visible('Pimiento rojo');
  console.log(`delivery note read in ${Date.now() - t}ms`);
  for (const s of ['HT-88213', 'Huertas del Tajo', 'Líneas leídas por la IA', '17 ', '41 ', 'Berenjena', 'Tomate pera'])
    await page.getByText(s, { exact: false }).first().waitFor({ timeout: 2000 });
  assert.equal(await page.getByText('Datos de ejemplo').count(), 0);
  await shot('lineas');

  await page.evaluate(() => { window.__scene = 'label'; });
  await page.getByText('Pimiento rojo').first().click();
  t = Date.now();
  await shutter();
  await visible('Leído de la etiqueta');
  console.log(`label read in ${Date.now() - t}ms`);
  for (const s of ['8437001234565', 'PR-7731', '14/01/27']) await visible(s, 2000);
  await shot('etiqueta');

  await page.getByText(/^Guardar/).click();
  await page.waitForTimeout(300);
  await page.locator('.tap-ghost, [style*="cursor: pointer"]').first().click();
  await visible('Recepcionar');
  // Keep the raw answers: a cut-off reply was seen once and is not reproducible on demand.
  await page.evaluate(() => {
    const real = window.fetch;
    window.__raw = [];
    window.fetch = async (...args) => {
      const res = await real(...args);
      const c = (await res.clone().json().catch(() => null))?.candidates?.[0];
      window.__raw.push({ status: res.status, finish: c?.finishReason, parts: c?.content?.parts?.map((p) => p.text) });
      return res;
    };
  });
  for (let n = 1; n <= 5; n++) {
    t = Date.now();
    await page.locator('input').fill('¿Cuántas cajas de calabacín trae el albarán en curso?');
    await page.locator('input').press('Enter');
    await page.getByText('Consultando recepciones').waitFor({ state: 'hidden' });
    await page.waitForFunction((k) => window.__raw.length === k, n);
    await page.waitForTimeout(500);
    console.log(`chat ${n} in ${Date.now() - t}ms`, JSON.stringify(await page.evaluate(() => window.__raw.at(-1))));
    const answers = await page.getByText(/41.*[.?!]$/).count();
    assert.equal(answers, n, `answer ${n} is missing or cut off`);
  }
  assert.equal(await page.getByText('respuesta de ejemplo').count(), 0);
  await shot('chat');
}
