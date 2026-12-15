/** People who turned animations off in Windows get changes at once. */
export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
