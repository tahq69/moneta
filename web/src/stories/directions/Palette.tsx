import { useTheme } from 'next-themes'

import { color, contrast, steps, stepOf, type Theme, themes } from '@/test/theme'

const FAMILIES = [
  { name: 'ink', use: 'Text, buttons, pages and panels. Most of every screen.' },
  { name: 'lagoon', use: 'The light behind the page and the ring around what has the focus.' },
  { name: 'dusk', use: 'The warm corner of the light. Never for text or messages.' },
  { name: 'mint', use: 'Went well: money in, saved, a goal reached.' },
  { name: 'coral', use: 'Went wrong: money short, not saved, about to delete.' },
  { name: 'amber', use: 'Look here: due soon, imported before.' },
]

const JOBS = [
  { token: 'background', use: 'Page' },
  { token: 'popover', use: 'Menus, dialogs, plain messages' },
  { token: 'foreground', use: 'Text' },
  { token: 'muted-foreground', use: 'Text that matters less' },
  { token: 'faint-foreground', use: 'A line of a list that does not count' },
  { token: 'primary', use: 'Main button, current page in the menu' },
  { token: 'input', use: 'Outline of fields, scrollbar' },
  { token: 'ring', use: 'Focus' },
  { token: 'tint', use: 'The light, unless the page has a category' },
  { token: 'warm', use: 'The warm corner' },
  { token: 'positive', use: 'Text and icons of success' },
  { token: 'positive-soft', use: 'Surface of a success message' },
  { token: 'negative', use: 'Text and icons of errors' },
  { token: 'negative-soft', use: 'Surface of an error message' },
  { token: 'warning', use: 'Text and icons of warnings' },
  { token: 'warning-soft', use: 'Surface of a warning' },
]

/** The ink that reads better on a step. */
function inkOn(theme: Theme, step: string) {
  const on = (ink: string) => contrast(color(theme, ink).rgb, color(theme, step).rgb)
  return on('ink-950') > on('ink-0') ? 'ink-950' : 'ink-0'
}

function Strip({ theme, of }: { theme: Theme; of: string[] }) {
  return (
    <ul className="flex flex-wrap overflow-hidden rounded-3xl">
      {of.map((step) => (
        <li
          key={step}
          className="flex h-24 min-w-20 flex-1 flex-col justify-end p-3 text-sm"
          style={{ background: `var(--${step})`, color: `var(--${inkOn(theme, step)})` }}
        >
          <span className="font-medium">{step.split('-')[1]}</span>
          <span>{themes[theme][step]}</span>
        </li>
      ))}
    </ul>
  )
}

function Step({ theme, token }: { theme: Theme; token: string }) {
  const step = stepOf(theme, token)!
  return (
    <span className="flex items-center gap-3 whitespace-nowrap">
      <span className="size-6 rounded-full ring-1 ring-border" style={{ background: themes[theme][step] }} />
      {step}
    </span>
  )
}

/** All colours of the app, read from palette.css and index.css, so this page cannot be out of date. */
export function Palette() {
  const theme: Theme = useTheme().resolvedTheme === 'dark' ? 'dark' : 'light'
  return (
    <main className="mx-auto max-w-5xl px-4 py-8 md:px-8 md:py-12">
      <h1 className="text-3xl font-medium tracking-tight">Palette</h1>
      <p className="mt-2 max-w-2xl text-pretty text-muted-foreground">
        The steps mean the same in every colour: 100 and 900 are surfaces of messages, on light and on dark. 700 and 300
        are text and icons, on light and on dark. 500 is the colour itself, for marks and light.
      </p>

      {FAMILIES.map(({ name, use }) => (
        <section key={name} className="mt-10">
          <h2 className="text-xl font-medium capitalize">{name}</h2>
          <p className="mt-1 mb-3 text-muted-foreground">{use}</p>
          <Strip theme={theme} of={steps.filter((step) => step.startsWith(`${name}-`))} />
        </section>
      ))}

      <section className="mt-10">
        <h2 className="text-xl font-medium">Categories</h2>
        <p className="mt-1 mb-3 text-muted-foreground">
          Always given out in this order, so neighbours in a chart stay apart for colour-blind readers too. They have their
          own steps in dark.
        </p>
        <Strip theme={theme} of={steps.filter((step) => step.startsWith('series-'))} />
      </section>

      <section className="mt-14">
        <h2 className="text-xl font-medium">Jobs</h2>
        <p className="mt-1 mb-3 text-muted-foreground">Components use these names, never a step.</p>
        {/* tabIndex: on a phone the table scrolls sideways, also with the keyboard. */}
        <div className="overflow-x-auto" tabIndex={0} role="group" aria-label="Jobs">
          <table className="w-full text-left">
            <thead className="text-sm text-muted-foreground">
              <tr>
                {['Name', 'For', 'Light', 'Dark'].map((title) => (
                  <th key={title} className="py-2 pr-6 font-normal">
                    {title}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {JOBS.map(({ token, use }) => (
                <tr key={token} className="border-t">
                  <th className="py-3 pr-6 font-medium whitespace-nowrap">{token}</th>
                  <td className="min-w-48 py-3 pr-6">{use}</td>
                  <td className="py-3 pr-6">
                    <Step theme="light" token={token} />
                  </td>
                  <td className="py-3 pr-6">
                    <Step theme="dark" token={token} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  )
}
