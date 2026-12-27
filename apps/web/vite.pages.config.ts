import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

/** Files other sites link to, so their names must not change. */
const FIXED_NAMES = /\.(mp4|jpg)$/

/** Builds the public page: what Sachet is, and the bill checker. Paths are relative, so it works in any folder. */
export default defineConfig({
  root: 'pages',
  base: './',
  publicDir: '../public',
  plugins: [react()],
  build: {
    outDir: '../dist/pages',
    emptyOutDir: true,
    rolldownOptions: {
      output: {
        assetFileNames: ({ names }) => (FIXED_NAMES.test(names[0] ?? '') ? '[name][extname]' : 'assets/[name]-[hash][extname]'),
      },
    },
  },
})
