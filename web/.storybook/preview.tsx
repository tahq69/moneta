import addonA11y from '@storybook/addon-a11y'
import addonDocs from '@storybook/addon-docs'
import { definePreview } from '@storybook/react-vite'
import { definePreviewAddon } from 'storybook/internal/csf'
import { configure } from 'storybook/test'

import { LANGUAGE_NAMES, LANGUAGES } from '@/lib/i18n'
import type { Theme } from '@/api/session'
import type { Language } from '@/lib/i18n'
import { queryClient } from '@/lib/query'

import { everyStory } from './a11y'
import { type Answers, installFakeApi } from './fakeApi'
import { StoryFrame } from './StoryFrame'
import '../src/index.css'
import './preview.css'

/** What our stories can set besides the usual Storybook parameters. */
const moneta = definePreviewAddon<{
  parameters: {
    /** Answers of the fake API that differ from the default ones in fakeApi.ts. */
    api?: Answers
    /** The address the story thinks it is at; links to it show as active. */
    path?: string
  }
}>({})

queryClient.setDefaultOptions({ queries: { retry: false, staleTime: Infinity } })
// Both themes run side by side in the tests; on a busy computer one second is not always enough to find something.
configure({ asyncUtilTimeout: 5000 })

export default definePreview({
  addons: [addonDocs(), addonA11y(), moneta],
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    backgrounds: { disable: true }, // the theme switch does this
    viewport: {
      options: {
        phone: { name: 'Phone', styles: { width: '390px', height: '844px' }, type: 'mobile' },
        tablet: { name: 'Tablet', styles: { width: '820px', height: '1180px' }, type: 'tablet' },
        desktop: { name: 'Desktop', styles: { width: '1280px', height: '800px' }, type: 'desktop' },
      },
    },
    a11y: everyStory,
  },
  initialGlobals: { language: 'en', theme: 'light' },
  globalTypes: {
    language: {
      description: 'Language',
      toolbar: {
        icon: 'globe',
        dynamicTitle: true,
        items: LANGUAGES.map((value) => ({ value, title: LANGUAGE_NAMES[value] })),
      },
    },
    theme: {
      description: 'Theme',
      toolbar: {
        dynamicTitle: true,
        items: [
          { value: 'light', title: 'Light', icon: 'sun' },
          { value: 'dark', title: 'Dark', icon: 'moon' },
        ],
      },
    },
  },
  beforeEach({ globals, parameters }) {
    queryClient.clear()
    document.documentElement.toggleAttribute('data-without-light', import.meta.env.MODE === 'test')
    return installFakeApi(parameters.api as Answers, globals.language as Language, globals.theme as Theme)
  },
  // On a phone no page may be wider than the screen: it would move sideways under the finger. Parts without a page
  // around them have no margins in tests, so they cannot be judged.
  afterEach({ globals, parameters }) {
    const { scrollWidth, clientWidth } = document.documentElement
    const phone = (globals.viewport as { value?: string } | undefined)?.value === 'phone'
    if (!phone || parameters.layout !== 'fullscreen' || scrollWidth <= clientWidth) return
    const wide = [...document.querySelectorAll('body *')].filter((el) => el.getBoundingClientRect().right > clientWidth)
    const names = wide.map((el) => `<${el.tagName.toLowerCase()} class="${el.getAttribute('class')}">`).join('\n')
    throw new Error(`The page is ${scrollWidth}px wide, the screen ${clientWidth}px. Too wide:\n${names}`)
  },
  decorators: [
    (Story, { globals, parameters }) => (
      <StoryFrame
        language={globals.language as Language}
        theme={globals.theme as Theme}
        path={(parameters.path as string) ?? '/'}
      >
        <Story />
      </StoryFrame>
    ),
  ],
})
