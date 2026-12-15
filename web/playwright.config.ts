import { defineConfig, devices } from '@playwright/test'

// End-to-end tests against the built program (`task e2e`). Edge is part of Windows, so no
// browser has to be downloaded.
export default defineConfig({
  testDir: './e2e',
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: { channel: 'msedge', locale: 'en-GB', trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
    {
      name: 'phone',
      use: { ...devices['Pixel 7'], channel: 'msedge', viewport: { width: 390, height: 844 }, colorScheme: 'dark' },
    },
  ],
})
