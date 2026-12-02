import { defineConfig } from 'vite';

const appEdition = process.env.RULER_FLICK_EDITION === 'FULL' ? 'FULL' : 'WEB_TRIAL';

export default defineConfig({
  base: './',
  define: {
    __APP_EDITION__: JSON.stringify(appEdition)
  },
  build: {
    outDir: 'dist/web',
    emptyOutDir: true,
    target: 'es2022',
    assetsInlineLimit: 100000
  },
  server: {
    port: 5173,
    strictPort: false
  }
});
