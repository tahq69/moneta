import { readFile } from 'node:fs/promises'
import path from 'node:path'

import { expect, test } from './moneta.ts'

// Invented statements, shared with the Go tests.
const STATEMENTS = path.resolve(import.meta.dirname, '../../testdata/statements')

test('money paid into savings is a transfer, and shows on the page of savings', async ({ page, moneta }) => {
  const setup = await page.request.post(`${moneta.url}/api/setup`, {
    data: {
      language: 'en',
      householdName: 'Test home',
      people: [{ name: 'Anna', login: true, username: 'anna', password: 'correct horse' }],
      accounts: [
        { owner: 0, bank: 'Swedbank', type: 'checking', label: '', openingBalance: 0 },
        { owner: 0, bank: 'Swedbank', type: 'savings', label: '', openingBalance: 0 },
      ],
    },
  })
  expect(setup.ok()).toBe(true)
  const accounts = (await (await page.request.get(`${moneta.url}/api/accounts`)).json()) as { id: number; type: string }[]
  const formats = (await (await page.request.get(`${moneta.url}/api/formats`)).json()) as { id: number; name: string }[]
  const content = await readFile(path.join(STATEMENTS, 'swedbank-own.csv'))
  const imported = await page.request.post(`${moneta.url}/api/imports`, {
    data: {
      fileName: 'swedbank-own.csv',
      content: content.toString('base64'),
      format: formats.find((f) => f.name.startsWith('Swedbank'))!.id,
      account: accounts.find((a) => a.type === 'checking')!.id,
    },
  })
  expect(imported.ok()).toBe(true)

  // The savings account has no statements: Moneta adds the money there itself.
  await page.goto(`${moneta.url}/transactions`)
  await page.getByRole('button', { name: 'Anna Test', exact: true }).first().click()
  await page.getByRole('button', { name: 'Transfer between own accounts' }).click()
  await page.getByRole('combobox', { name: 'Which account did it go to?' }).click()
  await page.getByRole('option', { name: /Savings/ }).click()
  await expect(page.getByText('It counts as paid in to savings.')).toBeVisible()
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText(/^Anna Test: transfer · /)).toBeVisible()

  await page.goto(`${moneta.url}/savings`)
  await expect(page.getByText('€100.00').first()).toBeVisible()

  // It is not a transfer after all: it is a payment like any other again.
  await page.goto(`${moneta.url}/transactions`)
  await page.getByRole('button', { name: 'Anna Test', exact: true }).first().click()
  await page.getByRole('button', { name: 'It is not a transfer' }).click()
  await expect(page.getByText('Anna Test: no longer a transfer.')).toBeVisible()
})
