import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://atelierotaku.es',
  output: 'static',
  trailingSlash: 'always',
  build: {
    format: 'directory',
    inlineStylesheets: 'never',
  },
  vite: {
    build: {
      assetsInlineLimit: 0,
    },
    server: {
      proxy: {
        '/api': {
          target: 'http://127.0.0.1:8788',
          rewrite: (path) => path.replace(/\/+$/, '') || '/',
        },
      },
    },
  },
  devToolbar: {
    enabled: false,
  },
});
