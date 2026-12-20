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

test('The dashboard says what is free, and the page that looks ahead what is expected', async ({ page, moneta }) => {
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

  // Without recurring payments nobody knows what comes; the dashboard says what to do, and the payments
  // that look recurring wait in "Needs your attention".
  await page.goto(`${moneta.url}/`)
  await expect(page.getByText('Needs your attention').first()).toBeVisible()

  // One press makes the four payments one recurring payment: now the dashboard counts what is to come.
  await page.goto(`${moneta.url}/recurring`)
  const accepted = page.waitForResponse((r) => r.url().endsWith('/api/series/suggestions/accept'))
  await page.getByRole('button', { name: 'Yes, add it' }).first().click()
  expect((await accepted).ok()).toBe(true)

  await page.goto(`${moneta.url}/`)
  await expect(page.getByText(/Free until/).first()).toBeVisible()
  await page.getByRole('button', { name: 'Look further ahead' }).click()
  await expect(page).toHaveURL(/\/forecast$/)
  await expect(page.getByRole('heading', { name: 'Look ahead', level: 1 })).toBeVisible()
  await expect(page.getByText('Test Internet').first()).toBeVisible()

  // The money of an account can be left out of the count, and it is saved.
  const left = await page.request.put(`${moneta.url}/api/accounts/${accounts[0].id}/forecast`, { data: { counted: false } })
  expect(left.ok()).toBe(true)
  const dashboard = (await (await page.request.get(`${moneta.url}/api/dashboard`)).json()) as {
    forecast: { start: number; accounts: { id: number; counted: boolean }[] }
  }
  expect(dashboard.forecast.accounts.find((a) => a.id === accounts[0].id)?.counted).toBe(false)
  expect(dashboard.forecast.start).toBe(0)
})
