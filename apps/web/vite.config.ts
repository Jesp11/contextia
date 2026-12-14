import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api/health': {
        target: 'http://127.0.0.1:3000',
        changeOrigin: true,
        rewrite: () => '/health',
      },
      '/api': {
        target: 'http://127.0.0.1:3000',
        changeOrigin: true,
      },
      '/mcp': {
        target: 'http://127.0.0.1:3000',
        changeOrigin: true,
      },
      '/webhooks': {
        target: 'http://127.0.0.1:3000',
        changeOrigin: true,
      },
    },
  },
});
