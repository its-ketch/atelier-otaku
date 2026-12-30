import { resolve } from 'node:path';
import { cloudflare } from '@cloudflare/vite-plugin';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const statePath = resolve(import.meta.dirname, '../../.wrangler/state');
const previewConfigPath = resolve(import.meta.dirname, 'wrangler.preview.jsonc');

export default defineConfig(({ mode }) => {
  const isPreview = mode === 'preview';
  return {
    plugins: [
      react(),
      cloudflare({
        ...(isPreview ? { configPath: previewConfigPath } : {}),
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
  };
});
