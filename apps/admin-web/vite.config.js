import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: true,
    allowedHosts: ['ardian.tail1dde31.ts.net', '.ts.net', 'localhost', '127.0.0.1'],
  },
  preview: {
    host: true,
    allowedHosts: ['ardian.tail1dde31.ts.net', '.ts.net', 'localhost', '127.0.0.1'],
  },
});