import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/** Local development shares an origin through Vite's proxy; production uses CloudFront /api. */
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/v1': {
        target: process.env.SAKSHAM_API_URL ?? 'http://localhost:8088',
        changeOrigin: true,
      },
      '/health': {
        target: process.env.SAKSHAM_API_URL ?? 'http://localhost:8088',
        changeOrigin: true,
      },
    },
  },
});
