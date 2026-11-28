import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': path.resolve(__dirname, './src') } },
  // host: true listens on the LAN too; preview proxies /api so a production build talks to the FastAPI backend.
  server: { host: true, proxy: { '/api': 'http://localhost:8000' } },
  preview: { host: true, proxy: { '/api': 'http://localhost:8000' } },
  build: { sourcemap: false },
})
