// Runs the smoke flow inside the installed debug APK, through the WebView's devtools.
import { mkdirSync } from 'node:fs';
import { _android as android } from 'playwright';
import { fakeCamera, runFlow } from './smoke-flow.mjs';

const pkg = 'com.ailelog.recepcion';
mkdirSync('smoke', { recursive: true });
const [device] = await android.devices();
const shot = (name) => device.screenshot({ path: `smoke/${name}.png` });
try {
  await device.shell(`pm grant ${pkg} android.permission.CAMERA`);
  await device.shell(`am start -W -n ${pkg}/.MainActivity`);
  const page = await (await device.webView({ pkg }, { timeout: 60_000 })).page();
  page.setDefaultTimeout(30_000);
  // The login viewfinder doubles as proof of the camera permission.
  await page.waitForFunction(() => document.querySelector('video')?.videoWidth > 0);
  await shot('login');
  await page.getByText('Entrar con usuario y contraseña').click();
  await page.getByLabel('Usuario').fill('javi');
  await page.getByLabel('Contraseña').fill('muelle3');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.getByText('Recepcionar').first().waitFor();
  await shot('inicio');

  // The emulator's own camera first: proves the manifest permission and the live preview.
  await page.getByText('Recepcionar', { exact: true }).click();
  await page.waitForFunction(() => document.querySelector('video')?.videoWidth > 0);
  await page.waitForTimeout(1500);
  await shot('camara');
  console.log('native camera ok');

  await page.reload();
  await page.evaluate(fakeCamera);
  await runFlow(page, shot);
  console.log('SMOKE OK');
} catch (e) {
  await shot('fallo');
  throw e;
} finally {
  await device.close();
}
