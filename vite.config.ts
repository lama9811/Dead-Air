import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

// Phones only allow the microphone over https, so the dev server uses a self-signed cert.
// GitHub Pages serves the app from /<repo-name>/; relative base works for both.
export default defineConfig({
  base: process.env.BASE ?? './',
  plugins: [basicSsl()],
  optimizeDeps: { include: ['ggwave'] },
});
