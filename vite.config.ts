import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // jspdf only asks for these to turn a web page into a PDF, which nothing here does.
  build: { rollupOptions: { external: ['html2canvas', 'dompurify', 'canvg'] } },
  server: { host: true, port: 5173 },
});
