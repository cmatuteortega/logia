import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

// The public marketing site, deployed by Vercel. Separate root from the app, which
// ships only as the Android APK.
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  build: { outDir: '../dist-landing', emptyOutDir: true },
  server: { host: true, port: 5174 },
});
