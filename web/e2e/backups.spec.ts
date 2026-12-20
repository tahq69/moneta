import { expect, test } from './moneta.ts'

test('Backups: a new budget is backed up by itself, one press makes another, and the file can be taken away', async ({
  page,
  moneta,
}) => {
  const setup = await page.request.post(`${moneta.url}/api/setup`, {
    data: {
      language: 'en',
      householdName: 'Test home',
      people: [{ name: 'Anna', login: true, username: 'anna', password: 'correct horse' }],
      accounts: [{ owner: 0, bank: 'Swedbank', type: 'checking', label: '', openingBalance: 0 }],
    },
  })
  expect(setup.ok()).toBe(true)

  const names = async () =>
    ((await (await page.request.get(`${moneta.url}/api/backups`)).json()) as { backups: { name: string }[] }).backups.map((b) => b.name)

  // Finishing the first run makes the first backup; nobody has to wait for the next day.
  await expect.poll(async () => (await names()).length).toBe(1)

  await page.goto(`${moneta.url}/settings/backups`)
  await expect(page.getByRole('heading', { name: 'Your backups' })).toBeVisible()
  await expect(page.getByText('There is no new backup')).toBeHidden()

  await page.getByRole('button', { name: 'Make a backup now' }).click()
  await expect(page.getByText('The backup is ready.')).toBeVisible()
  await expect.poll(async () => (await names()).length).toBe(2)

  // The file is there to take to another computer.
  const file = await page.request.get(`${moneta.url}/api/backups/${(await names())[0]}/file`)
  expect(file.ok()).toBe(true)
  expect((await file.body()).subarray(0, 15).toString('latin1')).toBe('SQLite format 3')
})
