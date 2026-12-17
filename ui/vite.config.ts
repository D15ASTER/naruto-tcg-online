import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Root is ui/ (run as `vite ui`); card art is imported from ../data/assets via import.meta.glob.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { outDir: 'dist', emptyOutDir: true, assetsInlineLimit: 0 },
});
