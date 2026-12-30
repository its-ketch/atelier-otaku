import { resolve } from 'node:path';
import { cloudflare } from '@cloudflare/vite-plugin';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const statePath = resolve(import.meta.dirname, '../../.wrangler/state');

export default defineConfig({
  plugins: [
    react(),
    cloudflare({
      persistState: { path: statePath },
    }),
  ],
  server: {
    host: '127.0.0.1',
    port: 8787,
    strictPort: true,
  },
  preview: {
    host: '127.0.0.1',
    port: 8787,
    strictPort: true,
  },
  build: {
    sourcemap: false,
  },
});
