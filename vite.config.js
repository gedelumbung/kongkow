import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [vue(), tailwindcss()],
  server: { port: 5173 },
  build: { chunkSizeWarningLimit: 700 }, // livekit-client (~450 kB) hanya dimuat di halaman room
})
