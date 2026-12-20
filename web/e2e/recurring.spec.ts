import { expect, test } from './moneta.ts'

const pad = (n: number) => String(n).padStart(2, '0')
const swedbank = (day: Date) => `${pad(day.getDate())}.${pad(day.getMonth() + 1)}.${day.getFullYear()}`

/** An invented statement in the Swedbank layout: the same payment on the 5th of the last four months. */
function statement() {
  const now = new Date()
  const last = new Date(now.getFullYear(), now.getMonth() - (now.getDate() < 5 ? 1 : 0), 5)
  const days = [3, 2, 1, 0].map((back) => new Date(last.getFullYear(), last.getMonth() - back, 5))
  const header = '"Klienta konts";"Ieraksta tips";"Datums";"Saņēmējs/Maksātājs";"Informācija saņēmējam";"Summa";"Valūta";"Debets/Kredīts";"Arhīva kods";"Maksājuma veids";"Refernces numurs";"Dokumenta numurs";'
  const rows = days.map(
    (day, i) => `"LV00TEST0000000001234";"20";"${swedbank(day)}";"Test Internet";"Home internet";"12,00";"EUR";"D";"20260${i}0500021";"MK";"";"";`,
  )
  return [
    header,
    `"LV00TEST0000000001234";"10";"${swedbank(days[0])}";"";"Sākuma atlikums";"1000,00";"EUR";"K";"";"AS";"";"";`,
    ...rows,
    `"LV00TEST0000000001234";"82";"${swedbank(last)}";"";"Apgrozījums";"48,00";"EUR";"D";"";"K2";"";"";`,
    `"LV00TEST0000000001234";"86";"${swedbank(last)}";"";"Beigu atlikums";"952,00";"EUR";"K";"";"LS";"";"";`,
  ].join('\n')
}

test('Moneta finds a payment that comes every month, and its payments join it', async ({ page, moneta }) => {
  const setup = await page.request.post(`${moneta.url}/api/setup`, {
    data: {
      language: 'en',
      householdName: 'Test home',
      people: [{ name: 'Anna', login: true, username: 'anna', password: 'correct horse' }],
      accounts: [{ owner: 0, bank: 'Swedbank', type: 'checking', label: '', openingBalance: 0 }],
    },
  })
  expect(setup.ok()).toBe(true)
  const accounts = (await (await page.request.get(`${moneta.url}/api/accounts`)).json()) as { id: number }[]
  const formats = (await (await page.request.get(`${moneta.url}/api/formats`)).json()) as { id: number; name: string }[]
  const imported = await page.request.post(`${moneta.url}/api/imports`, {
    data: {
      fileName: 'internet.csv',
      content: Buffer.from(statement(), 'utf8').toString('base64'),
      format: formats.find((f) => f.name.startsWith('Swedbank'))!.id,
      account: accounts[0].id,
    },
  })
  expect(imported.ok()).toBe(true)

  // The page says that the payments look recurring; one press makes them one.
  await page.goto(`${moneta.url}/recurring`)
  await expect(page.getByText('What do you pay every month?')).toBeVisible()
  const accepted = page.waitForResponse((r) => r.url().endsWith('/api/series/suggestions/accept'))
  await page.getByRole('button', { name: 'Yes, add it' }).first().click()
  expect((await accepted).ok()).toBe(true)

  // All four payments joined it, found by a rule.
  const overview = (await (await page.request.get(`${moneta.url}/api/series`)).json()) as { series: { id: number; name: string }[] }
  expect(overview.series.map((s) => s.name)).toEqual(['Test Internet'])
  const { id } = overview.series[0]
  const details = (await (await page.request.get(`${moneta.url}/api/series/${id}`)).json()) as { payments: unknown[]; rules: unknown[] }
  expect(details.payments).toHaveLength(4)
  expect(details.rules).toHaveLength(1)

  // Its page lists the payments.
  await page.goto(`${moneta.url}/recurring/${id}`)
  await expect(page.getByText('Test Internet').first()).toBeVisible()
  await expect(page.getByText('€12.00').first()).toBeVisible()
})
