import { defineMain } from '@storybook/react-vite/node'

export default defineMain({
  framework: '@storybook/react-vite',
  stories: ['../src/**/*.stories.tsx'],
  addons: ['@storybook/addon-docs', '@storybook/addon-a11y', '@storybook/addon-vitest'],
  core: { disableTelemetry: true, disableWhatsNewNotifications: true },
  // Storybook serves its own /favicon.svg, which would replace our logo.
  staticDirs: [{ from: '../public/favicon.svg', to: '/favicon.svg' }],
  features: {
    sidebarOnboardingChecklist: false,
    docgenServer: false, // needs the TypeScript 6 compiler API, which TypeScript 7 lacks
  },
  typescript: { reactDocgen: 'react-docgen' },
  storySorts: [{ order: ['Directions', 'Pages', 'Blocks', 'Components', 'UI'] }],
})
