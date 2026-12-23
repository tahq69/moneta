import { expect, test } from './moneta.ts'

test('what a tag cost is one click away in Reports', async ({ page, moneta }) => {
  const setup = await page.request.post(`${moneta.url}/api/setup`, {
    data: {
      language: 'en',
      householdName: 'Test home',
      people: [{ name: 'Anna', login: true, username: 'anna', password: 'correct horse' }],
      accounts: [{ owner: 0, bank: '', type: 'cash', label: '', openingBalance: 50000, since: '2026-01-01' }],
    },
  })
  expect(setup.ok()).toBe(true)
  const [account] = (await (await page.request.get(`${moneta.url}/api/accounts`)).json()) as { id: number }[]

  const cash = async (who: string, amount: number) => {
    const made = await page.request.post(`${moneta.url}/api/cash`, { data: { account: account.id, date: '2026-07-10', amount, who } })
    expect(made.ok()).toBe(true)
    return ((await made.json()) as { id: number }).id
  }
  const hotel = await cash('Seaside hotel', -12000)
  await cash('Corner shop', -300)
  const tag = await page.request.post(`${moneta.url}/api/tags`, { data: { name: 'Vacation', color: 1 } })
  expect(tag.ok()).toBe(true)
  const { id } = (await tag.json()) as { id: number }
  const tagged = await page.request.put(`${moneta.url}/api/tag-payments`, { data: { tags: [id], payments: [hotel], on: true } })
  expect(tagged.ok()).toBe(true)

  await page.goto(`${moneta.url}/reports`)
  // A new install says what is new first.
  await page.getByRole('button', { name: 'Got it' }).click()
  await page.getByText('Vacation').first().click()
  await expect(page).toHaveURL(new RegExp(`/reports/tags/${id}`))
  await expect(page.getByText('Seaside hotel').first()).toBeVisible()
  await expect(page.getByText('Corner shop')).toHaveCount(0)

  // The payments of the tag in Transactions.
  await page.goto(`${moneta.url}/transactions?month=all&tag=${id}`)
  await expect(page.getByText('Seaside hotel').first()).toBeVisible()
  await expect(page.getByText('Corner shop')).toHaveCount(0)
})
