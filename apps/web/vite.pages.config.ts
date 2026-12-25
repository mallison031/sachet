import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

/** Builds the public page, which only checks bills. Paths are relative, so it works in any folder. */
export default defineConfig({
  root: 'pages',
  base: './',
  publicDir: '../public',
  plugins: [react()],
  build: { outDir: '../dist/pages', emptyOutDir: true },
})
