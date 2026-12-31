import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';

// The library is opened straight from disk (file://), where module scripts and fetches of
// sibling files are blocked. Build one classic IIFE script plus one stylesheet next to the
// reader template; engine/shell/order.json loads them first.
const out = fileURLToPath(new URL('..', import.meta.url));

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    outDir: out,
    emptyOutDir: false,
    target: 'es2022',
    minify: true,
    sourcemap: false,
    cssCodeSplit: false,
    lib: {
      entry: fileURLToPath(new URL('src/main.tsx', import.meta.url)),
      formats: ['iife'],
      name: 'PGRUIBundle',
      fileName: () => 'ui.js',
      cssFileName: 'ui',
    },
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});
