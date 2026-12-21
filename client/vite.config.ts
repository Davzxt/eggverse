import { defineConfig } from 'vite';
// The Eggverse client is served by the site at /client/. site/client is the build output and is committed,
// so Vercel needs no build step: run `npm run build` here after changing the client.
export default defineConfig({ base: '/client/', build: { outDir: '../site/client', emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 4000 } });
