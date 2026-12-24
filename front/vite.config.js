import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The storefront runs on 4000 and talks to the API on 3000.
//
// In development every /api call is proxied, so the browser only ever
// sees one origin: no CORS preflights, and the refresh-token cookie is
// a first-party cookie. In production VITE_API_URL points at the real
// API host instead.
// The two weights the first screen is set in, asked for with the page
// instead of after the stylesheet: text no longer changes shape - and pushes
// the page around - a moment after it appears.
const PRELOADED_FONTS = /Morabba-(Regular|Bold)-[^/]+\.woff2$/;
const preloadFonts = {
  name: 'preload-fonts',
  transformIndexHtml: {
    order: 'post',
    handler: (_html, { bundle }) =>
      Object.keys(bundle ?? {})
        .filter((file) => PRELOADED_FONTS.test(file))
        .map((file) => ({
          tag: 'link',
          attrs: { rel: 'preload', as: 'font', type: 'font/woff2', href: `/${file}`, crossorigin: '' },
          injectTo: 'head-prepend',
        })),
  },
};

export default defineConfig({
  plugins: [react(), preloadFonts],
  server: {
    port: 4000,
    strictPort: true,
    proxy: {
      '/api': {
        target: process.env.VITE_PROXY_TARGET || 'http://localhost:3000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
      // As nginx does in production: the sitemap and robots.txt are made
      // by the API.
      '^/(sitemap\\.xml|robots\\.txt)$': {
        target: process.env.VITE_PROXY_TARGET || 'http://localhost:3000',
        changeOrigin: true,
        rewrite: (path) => `/seo${path}`,
      },
      // Product images are served by the API from its own uploads folder.
      '/uploads': {
        target: process.env.VITE_PROXY_TARGET || 'http://localhost:3000',
        changeOrigin: true,
      },
    },
  },
  preview: { port: 4000, strictPort: true },
});
