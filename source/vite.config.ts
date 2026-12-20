import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'

// `npm run build` produces ONE self-contained dist/index.html (JS + CSS inlined),
// which works offline and straight from the filesystem — no server needed.
export default defineConfig({
  plugins: [react(), viteSingleFile()],
  base: './',
})
