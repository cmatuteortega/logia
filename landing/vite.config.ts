import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// What Vercel serves: the public marketing site and the page where suppliers answer a claim.
// Separate root from the app, which ships only as the Android APK.
const ruta = (x: string) => fileURLToPath(new URL(x, import.meta.url));

export default defineConfig({
  root: ruta('.'),
  plugins: [react()],
  build: { outDir: '../dist-landing', emptyOutDir: true, rollupOptions: { input: [ruta('index.html'), ruta('privacidad.html'), ruta('responder.html')] } },
  // The supplier's page is built from the pieces of the app.
  server: { host: true, port: 5174, fs: { allow: ['..'] } },
});
