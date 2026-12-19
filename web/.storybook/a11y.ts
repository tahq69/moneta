/**
 * For every story. The list of a combobox does not take the focus: people move through it with the
 * arrow keys from the field (aria-activedescendant). While it opens or closes it can scroll for a
 * moment, and axe would then ask for a scrollable region that the keyboard can reach.
 */
const comboboxList = { id: 'scrollable-region-focusable', selector: '*:not([data-slot="combobox-list"])' }

export const everyStory = { test: 'error' as const, config: { rules: [comboboxList] } }

/**
 * For stories with an open menu. Radix hides the rest of the page from screen readers and keeps
 * the focus inside the menu, so the hidden button that opened it is not a problem.
 */
export const openMenu = { config: { rules: [comboboxList, { id: 'aria-hidden-focus', enabled: false }] } }
