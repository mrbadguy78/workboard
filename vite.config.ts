import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  publicDir: false,
  build: {
    outDir: 'public/build',
    emptyOutDir: true,
    rollupOptions: {
      input: 'assets/main.tsx',
      // Fixed names: the Twig template references them directly.
      output: { entryFileNames: 'app.js', assetFileNames: 'app[extname]' },
    },
  },
  test: {
    environment: 'jsdom',
    include: ['assets/**/*.test.{ts,tsx}'],
  },
});
