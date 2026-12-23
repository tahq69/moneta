import '@testing-library/jest-dom/vitest'
import { configure } from '@testing-library/react'

// As in the stories: a slow computer needs more than the usual second to show the next page.
configure({ asyncUtilTimeout: 5000 })

// jsdom measures nothing and has no ResizeObserver; parts that follow their size just never hear of a change.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}
