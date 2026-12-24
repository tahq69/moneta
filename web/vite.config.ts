import path from 'node:path'
import { storybookTest } from '@storybook/addon-vitest/vitest-plugin'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { playwright } from '@vitest/browser-playwright'
import { defineConfig } from 'vitest/config'
import { licenses } from './licenses.ts'

// Every story is a test, in both themes: it must render, pass its play function and the
// accessibility check.
const stories = (theme: 'light' | 'dark') => ({
  extends: true as const,
  plugins: [storybookTest({ storybookScript: 'pnpm storybook', initialGlobals: { theme } })],
  test: {
    name: `stories-${theme}`,
    // On a busy computer a sheet that is still closing can hide the page for a moment; a story fails only twice in a row.
    retry: 1,
    browser: {
      enabled: true,
      headless: true,
      provider: playwright({
        launchOptions: { channel: 'msedge' }, // part of Windows
        contextOptions: { reducedMotion: 'reduce' }, // axe must not judge a page that is still fading in
      }),
      instances: [{ browser: 'chromium' as const }],
    },
  },
})

// Go serves /api on :8080 in dev (`task dev`); Vite forwards to it.
export default defineConfig({
  plugins: [react(), tailwindcss(), licenses()],
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, './src') },
  },
  server: {
    port: 5173,
    proxy: { '/api': 'http://127.0.0.1:8080' },
  },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['src/**/*.test.{ts,tsx}'],
          environment: 'jsdom',
          globals: true,
          setupFiles: ['./src/test/setup.ts'],
          testTimeout: 30_000, // the stories run at the same time and slow the computer down (CI's windows runner hit 15 s)
          css: { include: [/src.(index|palette)\.css/] }, // theme.test.ts reads them; other style sheets stay empty
        },
      },
      stories('light'),
      stories('dark'),
    ],
  },
})
