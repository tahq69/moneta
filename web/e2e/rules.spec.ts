import { readFile } from 'node:fs/promises'
import path from 'node:path'

import { expect, test } from './moneta.ts'

// Invented statements, shared with the Go tests.
const STATEMENTS = path.resolve(import.meta.dirname, '../../testdata/statements')

test('a rule made from a payment sorts the others, and can be undone', async ({ page, moneta, isMobile }) => {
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
  const content = await readFile(path.join(STATEMENTS, 'swedbank.csv'))
  const imported = await page.request.post(`${moneta.url}/api/imports`, {
    data: {
      fileName: 'swedbank.csv',
      content: content.toString('base64'),
      format: formats.find((f) => f.name.startsWith('Swedbank'))!.id,
      account: accounts[0].id,
    },
  })
  expect(imported.ok()).toBe(true)

  // From the payment: the words of its name are pressed already.
  await page.goto(`${moneta.url}/transactions`)
  await page.getByRole('button', { name: 'Bakery on the Square', exact: true }).first().click()
  await page.getByRole('button', { name: 'Make a rule from it' }).click()
  await expect(page.getByRole('heading', { name: 'New rule' })).toBeVisible()
  await page.getByRole('button', { name: /^Category/ }).click()
  await page.getByRole('option', { name: 'Cafes and restaurants' }).first().click()

  // What it does is shown before it is saved; on phones that is the second step.
  if (isMobile) await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByText('2 payments will go to “Cafes and restaurants”')).toBeVisible()
  await page.getByRole('button', { name: 'Create the rule' }).click()
  await expect(page.getByText('The rule is ready. 2 payments changed.')).toBeVisible()

  // Back at the payments, each one says which rule chose its category.
  await expect(page).toHaveURL(/\/transactions/)
  await page.getByRole('button', { name: 'Bakery on the Square', exact: true }).first().click()
  await expect(page.getByText(/Chosen by the rule “Bakery on the Square → Cafes and restaurants”/)).toBeVisible()
  await page.keyboard.press('Escape')

  // The rule is in Settings; deleting it can be undone.
  await page.goto(`${moneta.url}/settings/rules`)
  const rule = page.getByRole('button', { name: /^Bakery on the Square → Cafes and restaurants/ })
  await expect(rule).toBeVisible()
  await rule.click()
  await expect(page.getByRole('dialog').getByText('2 payments')).toBeVisible()
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await page.getByRole('button', { name: 'Delete, clear categories' }).click()
  await expect(page.getByText('“Bakery on the Square → Cafes and restaurants” is deleted.')).toBeVisible()
  await expect(rule).toBeHidden()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(rule).toBeVisible()
})
