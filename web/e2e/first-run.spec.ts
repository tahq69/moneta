import { expect, test } from './moneta.ts'

const PASSWORD = 'correct horse'

test('first run, login and data that survives a restart', async ({ page, moneta, isMobile }) => {
  const preferences = page.getByRole('button', { name: 'Valoda, izskats un konts' })

  // First run: English is preselected, the rest follows the chosen language.
  await page.goto(moneta.url)
  await expect(page.getByRole('heading', { name: 'Welcome to Moneta' })).toBeVisible()
  await page.getByRole('button', { name: 'Latviešu' }).click()
  await page.getByLabel('Jūsu mājsaimniecības nosaukums').fill('Testa mājas')
  await page.getByLabel('Jūsu vārds', { exact: true }).fill('Anna')
  await page.getByLabel('Lietotājvārds').fill('anna')
  await page.getByLabel('Parole', { exact: true }).fill(PASSWORD)
  await page.getByLabel('Atkārtojiet paroli').fill('something else')
  await page.getByRole('button', { name: 'Sākt' }).click()
  await expect(page.getByRole('alert')).toContainText('Paroles nesakrīt')
  await page.getByLabel('Atkārtojiet paroli').fill(PASSWORD)
  await page.getByRole('button', { name: 'Sākt' }).click()

  // Every section has its page.
  await expect(page.getByRole('heading', { name: 'Pārskats' })).toBeVisible()
  const sections = ['Darījumi', 'Parādi', 'Uzkrājumi', 'Regulārie maksājumi', 'Konti', 'Imports', 'Iestatījumi']
  for (const [i, section] of sections.entries()) {
    // Phones show the dashboard and three more; the rest is behind "More".
    const behindMore = isMobile && i >= 3
    if (behindMore) await page.getByRole('button', { name: 'Vairāk' }).click()
    await page.getByRole(behindMore ? 'menuitem' : 'link', { name: section, exact: true }).click()
    await expect(page.getByRole('heading', { level: 1, name: section })).toBeVisible()
  }

  // Log out, then a wrong and a right password.
  await preferences.click()
  await page.getByRole('menuitem', { name: 'Iziet' }).click()
  await page.getByLabel('Lietotājvārds').fill('Anna')
  await page.getByLabel('Parole').fill('wrong password')
  await page.getByRole('button', { name: 'Pieslēgties' }).click()
  await expect(page.getByRole('alert')).toContainText('Lietotājvārds vai parole nav pareiza')
  await page.getByLabel('Parole').fill(PASSWORD)
  await page.getByRole('button', { name: 'Pieslēgties' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Iestatījumi' })).toBeVisible()

  // Preferences are saved, and everything is still there after a hard stop.
  await preferences.click()
  const saved = page.waitForResponse((r) => r.url().endsWith('/api/profile') && r.ok())
  await page.getByRole('menuitemradio', { name: 'Русский' }).click()
  await saved
  await moneta.kill()
  await moneta.start()
  await page.evaluate(() => localStorage.clear())
  await page.goto(`${moneta.url}/settings/profile`)
  await expect(page.getByLabel('Ваше имя')).toHaveValue('Anna')
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru')
})

test('changing the password', async ({ page, moneta }) => {
  const setup = await page.request.post(`${moneta.url}/api/setup`, {
    data: { language: 'en', householdName: 'Test home', displayName: 'Anna', username: 'anna', password: PASSWORD },
  })
  expect(setup.ok()).toBe(true)

  await page.goto(`${moneta.url}/settings/profile`)
  await page.getByLabel('Current password').fill('wrong password')
  await page.getByLabel('New password').fill('new password 2')
  await page.getByLabel('Repeat the password').fill('new password 2')
  await page.getByRole('button', { name: 'Change password' }).click()
  await expect(page.getByRole('alert')).toContainText('Your current password is not right')
  await page.getByLabel('Current password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Change password' }).click()
  await expect(page.getByText('Your password was changed.')).toBeVisible()

  // This browser stays logged in.
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible()
})
