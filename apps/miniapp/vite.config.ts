import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@ts/core': path.resolve(__dirname, '../../packages/core/src/index.ts') } },
  server: { port: 5173, proxy: { '/api': 'http://localhost:3000' } },
});
