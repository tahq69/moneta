import { expect, test } from './moneta.ts'

// An invented statement in the Swedbank layout: one payment with a contract number in its text.
const STATEMENT = [
  '"Klienta konts";"Ieraksta tips";"Datums";"Saņēmējs/Maksātājs";"Informācija saņēmējam";"Summa";"Valūta";"Debets/Kredīts";"Arhīva kods";"Maksājuma veids";"Refernces numurs";"Dokumenta numurs";',
  '"LV00TEST0000000005678";"10";"01.11.2026";"";"Sākuma atlikums";"1000,00";"EUR";"K";"";"AS";"";"";',
  '"LV00TEST0000000005678";"20";"05.11.2026";"Test Lender";"Loan TL-4417, principal";"150,00";"EUR";"D";"2026110500021";"MK";"";"";',
  '"LV00TEST0000000005678";"82";"30.11.2026";"";"Apgrozījums";"150,00";"EUR";"D";"";"K2";"";"";',
  '"LV00TEST0000000005678";"86";"30.11.2026";"";"Beigu atlikums";"850,00";"EUR";"K";"";"LS";"";"";',
].join('\n')

test('a payment of a loan makes the debt smaller, and it can be undone', async ({ page, moneta }) => {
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
      fileName: 'loan.csv',
      content: Buffer.from(STATEMENT, 'utf8').toString('base64'),
      format: formats.find((f) => f.name.startsWith('Swedbank'))!.id,
      account: accounts[0].id,
    },
  })
  expect(imported.ok()).toBe(true)

  // A new debt, from the page of debts.
  await page.goto(`${moneta.url}/debts`)
  await page.getByRole('button', { name: 'Add a debt' }).first().click()
  const sheet = page.getByRole('dialog')
  await sheet.getByLabel('Name', { exact: true }).fill('Test loan')
  await sheet.getByLabel('Left to pay').fill('1000')
  await sheet.getByLabel('Payment each month').fill('150')
  await sheet.getByLabel('Interest rate a year, %').fill('6')
  await sheet.getByLabel('Contract number (optional)').fill('TL-4417')
  await sheet.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('“Test loan” is saved.')).toBeVisible()
  // The balance is as of the end of October, before the payment (the sheet starts with today).
  const listed = (await (await page.request.get(`${moneta.url}/api/debts`)).json()) as {
    debts: { id: number; name: string; kind: string; day: number; payment: number; rate: number; reference?: string }[]
  }
  const { id, name, kind, day, payment, rate, reference } = listed.debts.find((d) => d.name === 'Test loan')!
  const moved = await page.request.put(`${moneta.url}/api/debts/${id}`, {
    data: { name, kind, day, payment, rate, reference, balance: 100000, asOf: '2026-10-31' },
  })
  expect(moved.ok()).toBe(true)

  // The payment says which debt it pays back.
  await page.goto(`${moneta.url}/transactions`)
  await page.getByRole('button', { name: /Test Lender/ }).first().click()
  await page.getByRole('button', { name: 'Payment of a debt' }).click()
  await page.getByRole('combobox', { name: 'Debt' }).click()
  await page.getByRole('option', { name: 'Test loan' }).click()
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText(/Test loan/).first()).toBeVisible()
  // The month summary has a part for the debts, with the payment in it.
  await expect(
    page.getByRole('region', { name: 'Where the money went' }).getByRole('button', { name: /Debts.*€150\.00/ }),
  ).toBeVisible()

  // The debt page lists the payment.
  await page.goto(`${moneta.url}/debts`)
  await page.getByRole('button', { name: /Test loan/ }).first().click()
  await expect(page).toHaveURL(/\/debts\/\d+/)
  await expect(page.getByText('€150.00').first()).toBeVisible()
  await expect(page.getByText('No payments of this debt yet')).toHaveCount(0)
  // What is left: the balance of €1,000.00 minus the €145.00 that paid the debt back (the other €5.00 is interest).
  await expect(page.getByText('€855.00').first()).toBeVisible()

  // It does not pay a debt after all.
  await page.goto(`${moneta.url}/transactions`)
  await page.getByRole('button', { name: /Test Lender/ }).first().click()
  await page.getByRole('button', { name: 'It does not pay a debt' }).click()
  await expect(page.getByText(/no longer a payment of a debt\./)).toBeVisible()
})
