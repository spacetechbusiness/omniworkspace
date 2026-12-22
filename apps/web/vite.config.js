import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// VITE_BASE: '/' on Netlify, '/omniworkspace/' on GitHub Pages (project site).
// VITE_EDITION: server | client | lite (see src/features.js). Each edition builds to its own folder.
const edition = process.env.VITE_EDITION || 'server';

export default defineConfig({
  base: process.env.VITE_BASE || '/',
  plugins: [react()],
  build: {
    target: 'es2022', // BigInt literals in @omni/multiomni
    sourcemap: true,
    chunkSizeWarningLimit: 900,
    outDir: process.env.VITE_OUT || (edition === 'server' ? 'dist' : `dist-${edition}`),
  },
  optimizeDeps: {
    esbuildOptions: { target: 'es2022' },
    exclude: ['@mediapipe/tasks-vision'],
  },
  server: { port: 5173 },
  preview: { port: 4173 },
});
