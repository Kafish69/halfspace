import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// BASE: "/halfspace/" for GitHub Pages, "./" for the Android app bundle.
export default defineConfig({
  base: process.env.HS_BASE ?? './',
  plugins: [react()],
  build: { outDir: process.env.HS_OUT ?? 'dist', sourcemap: false, chunkSizeWarningLimit: 700 },
  test: { include: ['tests/**/*.test.ts'] },
} as any);
