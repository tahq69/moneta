import { readFile } from 'node:fs/promises'
import path from 'node:path'

import { expect, test } from './moneta.ts'

// Invented statements, shared with the Go tests.
const STATEMENTS = path.resolve(import.meta.dirname, '../../testdata/statements')

test('sorting the payments of a month by hand, and writing down cash', async ({ page, moneta }) => {
  const setup = await page.request.post(`${moneta.url}/api/setup`, {
    data: {
      language: 'en',
      householdName: 'Test home',
      people: [{ name: 'Anna', login: true, username: 'anna', password: 'correct horse' }],
      accounts: [
        { owner: 0, bank: 'Swedbank', type: 'checking', label: '', openingBalance: 0 },
        { owner: 0, bank: '', type: 'cash', label: '', openingBalance: 5000, since: '2026-11-01' },
      ],
    },
  })
  expect(setup.ok()).toBe(true)
  const accounts = (await (await page.request.get(`${moneta.url}/api/accounts`)).json()) as { id: number; type: string }[]
  const formats = (await (await page.request.get(`${moneta.url}/api/formats`)).json()) as { id: number; name: string }[]
  const content = await readFile(path.join(STATEMENTS, 'swedbank.csv'))
  const imported = await page.request.post(`${moneta.url}/api/imports`, {
    data: {
      fileName: 'swedbank.csv',
      content: content.toString('base64'),
      format: formats.find((f) => f.name.startsWith('Swedbank'))!.id,
      account: accounts.find((a) => a.type === 'checking')!.id,
    },
  })
  expect(imported.ok()).toBe(true)

  // The page opens on the newest month that has payments, and says what is left to do.
  await page.goto(`${moneta.url}/transactions`)
  await expect(page.getByText(/payments have no category yet/)).toBeVisible()

  // Choosing a category saves at once.
  await page.getByRole('button', { name: /category of “Northwind Ltd”/ }).click()
  await page.getByRole('combobox', { name: 'Search categories' }).fill('sala')
  await page.getByRole('option', { name: 'Salary' }).click()
  await expect(page.getByText('Northwind Ltd: Salary')).toBeVisible()

  // Only those without a category: the salary is not among them any more.
  await page.getByText(/payments have no category yet/).click()
  await expect(page).toHaveURL(/category=none/)
  await expect(page.getByRole('button', { name: /category of “Bakery on the Square”/ }).first()).toBeVisible()
  await expect(page.getByRole('button', { name: /category of “Northwind Ltd”/ })).toHaveCount(0)

  // A payment in cash.
  await page.goto(`${moneta.url}/transactions`)
  await page.getByRole('button', { name: 'Cash payment' }).click()
  await page.getByLabel('How much?').fill('3.20')
  await page.getByLabel('Where (optional)').fill('Market stall')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('Market stall: €3.20 saved.')).toBeVisible()
  await page.goto(`${moneta.url}/transactions?month=all&search=market`)
  await expect(page.getByText('Market stall').first()).toBeVisible()
})
