import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

/** Keep API requests same-origin in development, matching the planned CloudFront routing. */
export default defineConfig(({ mode }) => {
  const target =
    loadEnv(mode, process.cwd(), 'SAKSHAM_').SAKSHAM_API_URL?.trim() ||
    'http://127.0.0.1:8088';
  return {
    plugins: [react()],
    server: {
      port: 5188,
      strictPort: true,
      proxy: {
        '/local-media/': {
          target: 'http://127.0.0.1:8333',
          rewrite: path => path.slice('/local-media'.length),
          headers: { host: 's3:8333' },
        },
        '/v1': {
          target,
          changeOrigin: true,
        },
        '/health': {
          target,
          changeOrigin: true,
        },
      },
    },
  };
});
