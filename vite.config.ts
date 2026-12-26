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
    // Web 版は背景画像を別ファイルのまま必要な時だけ読み込む。Windows 版は bundle.html に全部埋め込む
    assetsInlineLimit: (file) => (appEdition === 'FULL' ? true : file.endsWith('.webp') ? false : undefined),
    // Windows 版は単一の bundle.html にインライン化するため、3D ワールドの遅延チャンクも 1 本にまとめる
    chunkSizeWarningLimit: 1200,
    rollupOptions: appEdition === 'FULL' ? { output: { inlineDynamicImports: true } } : {}
  },
  server: {
    port: 5173,
    strictPort: false
  }
});
