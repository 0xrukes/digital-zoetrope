import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (
            id.includes('STLExporter') ||
            id.includes('/fflate/')
          ) {
            return 'print-kit-vendor';
          }
          if (id.includes('/three/')) {
            return 'three-vendor';
          }
          if (
            id.includes('/react/') ||
            id.includes('/react-dom/') ||
            id.includes('/scheduler/') ||
            id.includes('/lucide-react/')
          ) {
            return 'react-vendor';
          }
          return undefined;
        },
      },
    },
  },
});
