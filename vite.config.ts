import { defineConfig } from 'vite'

export default defineConfig({
  clearScreen: false,
  optimizeDeps: { entries: ['index.html'] },
  server: {
    port: 1420,
    strictPort: true,
    watch: { ignored: ['**/src-tauri/**', '**/installer/**', '**/test-results/**'] },
  },
})
