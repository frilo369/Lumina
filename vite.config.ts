import { defineConfig } from 'vite'

export default defineConfig({
  clearScreen: false,
  optimizeDeps: { entries: ['index.html'] },
  build: {
    rollupOptions: {
      output: {
        // Keep the two window entry points dynamic. Group their common dependencies
        // separately so opening the HUD never preloads the desktop workspaces.
        manualChunks: {
          'app-shell': ['./src/poe-terms.ts', './src/map-runs.ts'],
          'trade-stats': ['./src/trade-stats-data.json'],
          'item-data': [
            './src/item-art-data.json', './src/price-bases.json', './src/price-variants.json',
            './src/price-reference-uniques.json', './src/trade-bulk-tags.json',
          ],
          pricing: ['./src/trade-search.ts'],
          shared: ['./src/ui.ts', './src/price-check.ts', './src/item-card.ts'],
          inspection: [
            './src/overlay.ts', './src/native.ts', './src/inspection-history.ts', './src/storage.ts',
            './src/waystones.ts', './src/guide-progress.ts', './src/economy-price-presentation.ts',
          ],
          'craft-data': ['./src/craft-essence-data.json'],
          planner: ['./src/pob-view.ts'],
          dashboard: ['./src/dashboard.ts'],
        },
      },
    },
  },
  server: {
    port: 1420,
    strictPort: true,
    watch: { ignored: ['**/src-tauri/**', '**/installer/**', '**/test-results/**'] },
  },
})
