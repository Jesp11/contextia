import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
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
