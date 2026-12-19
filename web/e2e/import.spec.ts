import path from 'node:path'

import { expect, test } from './moneta.ts'

// Invented statements, shared with the Go tests.
const STATEMENTS = path.resolve(import.meta.dirname, '../../testdata/statements')

test('importing a statement, again, and undoing it', async ({ page, moneta }) => {
  const setup = await page.request.post(`${moneta.url}/api/setup`, {
    data: {
      language: 'en',
      householdName: 'Test home',
      people: [{ name: 'Anna', login: true, username: 'anna', password: 'correct horse' }],
      accounts: [{ owner: 0, bank: 'Swedbank', type: 'checking', label: '', openingBalance: 0 }],
    },
  })
  expect(setup.ok()).toBe(true)

  // Moneta knows the format, but not yet the account.
  await page.goto(`${moneta.url}/import`)
  await page.getByLabel('Bank statement').setInputFiles(path.join(STATEMENTS, 'swedbank.csv'))
  await expect(page.getByRole('heading', { name: '7 new payments' })).toBeVisible()
  await page.getByRole('combobox', { name: 'Account' }).click()
  await page.getByRole('option', { name: 'Anna Swedbank Checking' }).click()
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await expect(page.getByRole('heading', { name: '7 payments added' })).toBeVisible()
  await expect(page.getByText('The balance matches your bank')).toBeVisible()

  // The account took the opening balance of the statement, and has its payments.
  await page.getByRole('button', { name: /See your accounts/ }).click()
  await expect(page.getByText('€2,427.78').first()).toBeVisible()

  // The same file again: the account is known by its number, and nothing is new.
  await page.goto(`${moneta.url}/import`)
  await page.getByLabel('Bank statement').setInputFiles(path.join(STATEMENTS, 'swedbank.csv'))
  await expect(page.getByRole('heading', { name: 'Nothing new here' })).toBeVisible()
  await expect(page.getByRole('combobox', { name: 'Account' })).toContainText('Anna Swedbank Checking')

  // Undo from the history puts the account back as it was.
  await page.getByRole('button', { name: 'Choose another file' }).click()
  await page.getByRole('button', { name: /Anna Swedbank Checking/ }).click()
  await page.getByRole('button', { name: 'Undo this import' }).click()
  await page.getByRole('button', { name: 'Undo the import' }).click()
  await expect(page.getByText('The import is undone: 7 payments removed.')).toBeVisible()
  await page.goto(`${moneta.url}/accounts`)
  await expect(page.getByText('€0.00').first()).toBeVisible()
})
