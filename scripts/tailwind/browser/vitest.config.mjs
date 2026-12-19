import { defineConfig } from 'vitest/config'

// Gegenbeispiel-Test des Stil-Vergleichs im Browser (@GS-002): eigener Lauf `npm run test:stilvergleich`, braucht Chromium.
export default defineConfig({
  test: {
    name: 'stilvergleich-browser',
    environment: 'node',
    include: ['scripts/tailwind/browser/*.test.ts'],
    testTimeout: 60000,
  },
})
