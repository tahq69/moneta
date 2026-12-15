/**
 * For stories with an open menu. Radix hides the rest of the page from screen readers and keeps
 * the focus inside the menu, so the hidden button that opened it is not a problem.
 */
export const openMenu = { config: { rules: [{ id: 'aria-hidden-focus', enabled: false }] } }
