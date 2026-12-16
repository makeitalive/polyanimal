import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// `@shared` points at the pure-TypeScript rules that are used BOTH by the browser demo
// backend and by the Supabase Edge Functions, so the reward maths exists exactly once.
export default defineConfig({
  // "/" for local dev and normal hosting. A project site on GitHub Pages lives under /<repo>/, so the deploy
  // workflow sets VITE_BASE (e.g. "/polyanimal/"). Model and asset URLs go through assetUrl(), which honours it.
  base: process.env.VITE_BASE || '/',
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@shared': fileURLToPath(new URL('./supabase/functions/_shared', import.meta.url)),
    },
  },
  build: {
    // The three.js chunk (~1 MB) is loaded lazily, only by the 3D viewer, so it is split out and exempted here.
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (id.includes('node_modules/three') || id.includes('@react-three')) return 'three';
        },
      },
    },
  },
});
