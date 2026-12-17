import '@testing-library/jest-dom/vitest'

// jsdom measures nothing and has no ResizeObserver; parts that follow their size just never hear of a change.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}
