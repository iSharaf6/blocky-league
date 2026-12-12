import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

// The v1.2.0 preview (preview.html, src/preview/changes.ts): its own build into dist-preview/, with the dev hooks on
// (window.__bl, __road, __unveil, __blaudio are import.meta.env.DEV only: `npm run build:preview` sets NODE_ENV to
// development for this). Development mode also keeps .env.production out (no accounts, no cloud). The release builds
// (scripts/release.mjs) use vite.config.ts and index.html only: nothing of this reaches a zip.
export default defineConfig({
  base: './',
  mode: 'development',
  build: {
    target: 'es2022',
    outDir: 'dist-preview',
    emptyOutDir: true,
    chunkSizeWarningLimit: 4000,
    // One stylesheet in the game's own import order (the dev hooks split the chunks differently from a release build,
    // and a split sheet could load in another order and change the cascade).
    cssCodeSplit: false,
    rollupOptions: { input: fileURLToPath(new URL('./preview.html', import.meta.url)) },
  },
  preview: { port: 4190, strictPort: true },
});
