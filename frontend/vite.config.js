import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The SPA lives under /hostel/ and calls the API at /hostel/api/v1 (same origin, as in production
// behind Caddy). In development both paths are forwarded to the local API server.
const API_TARGET = process.env.API_PROXY_TARGET || 'http://localhost:5000';
// `ws: true` also forwards the live-updates WebSocket (/hostel/api/v1/live). Vite's own hot reload socket is at
// /hostel/, outside these paths, so it is not affected.
const apiProxy = {
  '/hostel/api': { target: API_TARGET, changeOrigin: false, ws: true },
  '/api': { target: API_TARGET, changeOrigin: false, ws: true },
};

export default defineConfig({
  base: '/hostel/',
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: apiProxy,
  },
  preview: {
    port: 5173,
    proxy: apiProxy,
  },
  build: {
    rollupOptions: {
      onwarn(warning, warn) {
        // zod ships /* @__PURE__ */ hints in positions Rollup ignores; harmless, so keep the build output clean.
        if (warning.code === 'INVALID_ANNOTATION' && warning.id?.includes('node_modules')) return;
        warn(warning);
      },
      output: {
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
          query: ['@tanstack/react-query', 'axios'],
          charts: ['recharts'],
          forms: ['react-hook-form', '@hookform/resolvers', 'zod'],
        },
      },
    },
  },
});
