import { expect, fn, screen, waitFor } from 'storybook/test'

import { accounts, people } from '#.storybook/fakeHousehold'
import preview from '#.storybook/preview'
import type { BankAccount, BankConnection, BankOverview } from '@/api/banks'
import { Panel } from '@/components/Panel'

import { BanksPage } from './BanksPage'

const account: BankAccount = {
  id: 1,
  name: 'Everyday',
  iban: 'LV00TEST0000000001234',
  currency: 'EUR',
  account: accounts[0].id,
  started: true,
  auto: true,
  paused: false,
  updatedAt: '2026-11-18T08:12:00Z',
}
const connection: BankConnection = { id: 1, bank: 'Swedbank', person: 'Anna', own: true, validUntil: '2027-05-01T00:00:00Z', daysLeft: 164, ended: false, accounts: [account] }
const none: BankOverview = { returnPage: 'https://tahq69.github.io/moneta/bank/', keyLost: false, connections: [], held: [] }
const connected: BankOverview = { ...none, appId: 'invented-app', connections: [connection] }
const withAccount = (change: Partial<BankAccount>): BankOverview => ({ ...connected, connections: [{ ...connection, accounts: [{ ...account, ...change }] }] })
const withConnection = (change: Partial<BankConnection>): BankOverview => ({ ...connected, connections: [{ ...connection, ...change }] })

const meta = preview.meta({
  title: 'Pages/Bank connections',
  component: BanksPage,
  parameters: { docs: { story: { inline: false, height: '900px' } } },
  decorators: [
    (Story) => (
      <Panel className="flex flex-col">
        <Story />
      </Panel>
    ),
  ],
  args: {
    data: connected,
    accounts,
    people,
    here: true,
    onRetry: fn(),
    onSaveKey: fn(),
    onDeleteKey: fn(),
    onBanks: fn(() =>
      Promise.resolve([
        { name: 'Swedbank', untried: false },
        { name: 'Citadele', untried: true },
      ]),
    ),
    onConnect: fn(),
    onFinish: fn(),
    onDisconnect: fn(),
    onMatch: fn(),
    onAuto: fn(),
    onPreview: fn(() =>
      Promise.resolve({
        added: 1,
        similar: 1,
        lines: [
          { id: 'a', status: 'new' as const, date: '2026-11-16', who: 'Bakery', amount: -250 },
          { id: 'b', status: 'similar' as const, date: '2026-11-17', who: 'Kiosk', amount: -700 },
        ],
      }),
    ),
    onUpdate: fn(() => Promise.resolve({ added: 2, similar: 0, lines: [] })),
    onAddHeld: fn(),
    onLeaveOut: fn(),
  },
})

export const Connected = meta.story()
export const OnPhoneSize = meta.story({ globals: { viewport: { value: 'phone' } } })
export const NeverConnected = meta.story({ args: { data: none } })
export const Waiting = meta.story({ args: { data: undefined } })
export const Failed = meta.story({ args: { data: undefined, error: 'Moneta could not load this. Try again.' } })
export const FromAPhone = meta.story({ args: { data: none, here: false } })
export const KeyLost = meta.story({ args: { data: { ...connected, keyLost: true } } })
export const CameBackRefused = meta.story({ args: { back: { error: 'access_denied' } } })

export const SetUp = meta.story({
  args: { data: none },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Set up my connection' }))
    await expect(canvas.getByRole('button', { name: 'Save my key' })).toBeDisabled()
  },
})

export const ChooseABank = meta.story({
  args: { data: { ...none, appId: 'invented-app' } },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Connect a bank' }))
    await userEvent.click(await canvas.findByRole('button', { name: /Citadele/ }))
    await expect(args.onConnect).toHaveBeenCalledWith('Citadele')
  },
})

export const PastedAddress = meta.story({
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(await canvas.findByText('The browser did not come back to Moneta?'))
    // As long as a real one: a field that cuts it sends a code the bank refuses.
    const state = 'l5173.invented0invented0invented00'
    const code = '00000000-1111-2222-3333-444444444444'
    await userEvent.type(canvas.getByLabelText('Address of the page'), `https://tahq69.github.io/moneta/bank/?state=${state}&code=${code}#_=_`)
    await userEvent.click(canvas.getByRole('button', { name: 'Finish connecting' }))
    await expect(args.onFinish).toHaveBeenCalledWith(state, code)
  },
})

export const EndsSoon = meta.story({ args: { data: withConnection({ daysLeft: 5 }) } })
export const Ended = meta.story({ args: { data: withConnection({ ended: true, daysLeft: 0 }) } })
export const UpdateFailed = meta.story({ args: { data: withAccount({ problem: 'limit' }) } })
export const Paused = meta.story({ args: { data: withAccount({ paused: true }) } })

export const ToCheck = meta.story({
  args: { data: { ...connected, held: [{ id: 7, bankAccount: 1, date: '2026-11-17', amount: -700, who: 'Kiosk' }] } },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'I have it already' }))
    await expect(args.onLeaveOut).toHaveBeenCalledWith(7)
  },
})

export const FirstReading = meta.story({
  args: { data: withAccount({ started: false, updatedAt: undefined }) },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^Everyday/ }))
    await userEvent.click(await screen.findByRole('button', { name: 'Look at the first reading' }))
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Add the payment of Kiosk' }))
    await userEvent.click(screen.getByRole('button', { name: 'Add these payments' }))
    await expect(args.onUpdate).toHaveBeenCalledWith(1, ['b'])
  },
})

// A first reading of months: the button under the list must still be reached.
export const LongFirstReading = meta.story({
  args: {
    data: withAccount({ started: false, updatedAt: undefined }),
    onPreview: fn(() =>
      Promise.resolve({
        added: 60,
        similar: 0,
        lines: Array.from({ length: 60 }, (_, i) => ({ id: `l${i}`, status: 'new' as const, date: '2026-11-16', who: `Shop ${i + 1}`, amount: -100 })),
      }),
    ),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^Everyday/ }))
    await userEvent.click(await screen.findByRole('button', { name: 'Look at the first reading' }))
    const add = await screen.findByRole('button', { name: 'Add these payments' })
    // The sheet of a phone grows from below, so ask until it stands.
    await waitFor(() => {
      add.scrollIntoView({ block: 'nearest' })
      expect(add.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight)
    })
  },
})

export const LongFirstReadingOnPhoneSize = LongFirstReading.extend({ globals: { viewport: { value: 'phone' } } })
