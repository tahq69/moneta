import { useNavigate, useSearch } from '@tanstack/react-router'
import { LandmarkIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { useAccounts, usePeople } from '@/api/accounts'
import { type AvailableBank, type BankAccount, type BankConnection, type BankOverview, type BankReading, useBankActions, useBanks } from '@/api/banks'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { FileField } from '@/components/FileField'
import { FormError } from '@/components/FormError'
import { FormSheet } from '@/components/FormSheet'
import { ListRow } from '@/components/ListRow'
import { LoadFailed } from '@/components/LoadFailed'
import { LongList } from '@/components/LongList'
import { Mark } from '@/components/Mark'
import { Message } from '@/components/Message'
import { PanelSection } from '@/components/PanelSection'
import { SelectField } from '@/components/SelectField'
import { SwitchField } from '@/components/SwitchField'
import { TextField } from '@/components/TextField'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Skeleton } from '@/components/ui/skeleton'
import { Spinner } from '@/components/ui/spinner'
import { type Account, accountName, type Person } from '@/lib/accounts'
import { onThisPc } from '@/lib/device'
import { formatDate, formatDateTime, formatMoney } from '@/lib/format'

/** What the bank sent back, in the address of the page. */
export type BankReturn = { code?: string; state?: string; error?: string }

/** Matches the pages of the setup steps in the locales. */
const STEPS = ['register', 'application', 'key', 'link', 'here', 'delete'] as const
// The permission of a bank is shown as ending soon from here (as in "Needs your attention").
const SOON_DAYS = 14

export type BankActions = ReturnType<typeof useBankActions>
type Props = BankActions & {
  data: BankOverview | undefined
  error?: string
  onRetry: () => void
  accounts: Account[]
  people: Person[]
  back?: BankReturn
  /** The address was used: forget it. */
  onBackDone?: () => void
  here?: boolean
}

/** Settings → Bank connections on the server. */
export function BanksRoute() {
  const banks = useBanks()
  const accounts = useAccounts()
  const people = usePeople()
  const actions = useBankActions()
  const back = useSearch({ strict: false }) as BankReturn
  const navigate = useNavigate()
  return (
    <BanksPage
      data={accounts.data && people.data ? banks.data : undefined}
      error={(banks.error ?? accounts.error ?? people.error)?.message}
      onRetry={() => void banks.refetch()}
      accounts={accounts.data ?? []}
      people={people.data ?? []}
      back={back}
      onBackDone={() => void navigate({ to: '/settings/banks', search: {}, replace: true })}
      {...actions}
    />
  )
}

export function BanksPage({ data, error, onRetry, ...props }: Props) {
  const { t } = useTranslation()
  if (data && !error) return <Banks data={data} {...props} />
  return (
    <PanelSection title={t('settings.banks')} description={t('banks.description')}>
      {error ? (
        <LoadFailed message={error} onRetry={onRetry} />
      ) : (
        <div role="status" aria-label={t('app.loading')} className="flex max-w-xl flex-col gap-4">
          <Skeleton className="h-5 w-56" />
          <Skeleton className="h-5 w-40" />
        </div>
      )}
    </PanelSection>
  )
}

/** Runs an action of the server: its words when it fails, and nothing else to do while it runs. */
function useRun() {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string>()
  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    setProblem(undefined)
    try {
      await action()
    } catch (failed) {
      setProblem((failed as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return { busy, problem, run }
}

function Banks({ data, accounts, people, back, onBackDone, here = onThisPc(), ...actions }: Omit<Props, 'data' | 'error' | 'onRetry'> & { data: BankOverview }) {
  const { t } = useTranslation()
  const finishing = useRun()
  const connecting = useRun()
  const done = useRef(false)
  const [adding, setAdding] = useState(false)
  const [available, setAvailable] = useState<AvailableBank[]>()
  const [sheet, setSheet] = useState<{ open: boolean; account?: BankAccount }>({ open: false })
  const hasKey = Boolean(data.appId) && !data.keyLost

  // Coming back from the bank finishes the login once.
  useEffect(() => {
    if (done.current || (!back?.state && !back?.error)) return
    done.current = true
    if (back.code && back.state) {
      const { code, state } = back
      void finishing.run(async () => {
        await actions.onFinish(state, code)
        toast.success(t('banks.connected'))
      })
    }
    onBackDone?.()
  })

  const nameOf = (id: number) => {
    const account = accounts.find((a) => a.id === id)
    return account ? accountName(account, people, t) : ''
  }
  const mine = data.connections.some((c) => c.own)

  return (
    <>
      <PanelSection title={t('settings.banks')} description={t('banks.description')}>
        <div className="flex max-w-xl flex-col gap-6">
          {finishing.busy && (
            <p role="status" className="flex items-center gap-3">
              <Spinner /> {t('banks.finishing')}
            </p>
          )}
          {finishing.problem && <FormError message={finishing.problem} />}
          {back?.error && <Message tone="warning" title={t('banks.notAgreed')} />}
          {data.keyLost && (
            <Message tone="warning" title={t('banks.keyLost')}>
              {t('banks.keyLostHint')}
            </Message>
          )}
          {!here && <Message title={t('banks.onPc')}>{t('banks.onPcHint')}</Message>}
          {data.connections.length === 0 && <p className="text-muted-foreground">{t('banks.none')}</p>}

          {here && !hasKey && !adding && (
            <Button className="self-start" onClick={() => setAdding(true)}>
              {t('banks.setUp')}
            </Button>
          )}
          {here && !hasKey && adding && <Setup returnPage={data.returnPage} onSaveKey={actions.onSaveKey} />}
          {here && hasKey && (
            <div className="flex flex-wrap gap-3">
              <Button
                disabled={connecting.busy}
                onClick={() => void connecting.run(async () => setAvailable(await actions.onBanks()))}
              >
                {connecting.busy && <Spinner />} {t('banks.connect')}
              </Button>
              <ConfirmDialog
                title={t('banks.forgetTitle')}
                text={t('banks.forgetText')}
                action={t('banks.forget')}
                onConfirm={() => void connecting.run(actions.onDeleteKey)}
              >
                <Button variant="ghost">{t('banks.forget')}</Button>
              </ConfirmDialog>
            </div>
          )}
          {connecting.problem && <FormError message={connecting.problem} />}
          {here && hasKey && <Pasted onFinish={actions.onFinish} />}
          {hasKey && !mine && !available && <p className="text-muted-foreground">{t('banks.keyReady')}</p>}
          {available && (
            <LongList items={available}>
              {(bank) => (
                <li key={bank.name}>
                  <ListRow
                    mark={
                      <Mark>
                        <LandmarkIcon aria-hidden />
                      </Mark>
                    }
                    title={bank.name}
                    detail={bank.untried ? t('banks.untried') : undefined}
                    onClick={() => void connecting.run(() => actions.onConnect(bank.name))}
                  />
                </li>
              )}
            </LongList>
          )}
        </div>
      </PanelSection>

      {data.held.length > 0 && <Held data={data} nameOf={nameOf} onAdd={actions.onAddHeld} onLeaveOut={actions.onLeaveOut} />}

      {data.connections.map((connection) => (
        <Connection
          key={connection.id}
          connection={connection}
          nameOf={nameOf}
          here={here}
          onOpen={(account) => setSheet({ open: true, account })}
          onConnect={actions.onConnect}
          onDisconnect={actions.onDisconnect}
        />
      ))}

      <FormSheet open={sheet.open} onClose={() => setSheet((old) => ({ ...old, open: false }))} title={sheet.account?.name || t('banks.account')}>
        {sheet.account && (
          <AccountSetup
            key={sheet.account.id}
            // What the server says now, not what it said when the sheet was opened.
            account={data.connections.flatMap((c) => c.accounts).find((a) => a.id === sheet.account?.id) ?? sheet.account}
            accounts={accounts}
            people={people}
            {...actions}
          />
        )}
      </FormSheet>
    </>
  )
}

function Setup({ returnPage, onSaveKey }: { returnPage: string; onSaveKey: (file: File, appId: string) => Promise<unknown> }) {
  const { t } = useTranslation()
  const { busy, problem, run } = useRun()
  const [file, setFile] = useState<File>()
  const [appId, setAppId] = useState('')
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (file) void run(() => onSaveKey(file, appId.trim()))
      }}
    >
      <Message title={t('banks.setup.before')}>{t('banks.setup.beforeHint')}</Message>
      <ol className="flex flex-col gap-4">
        {STEPS.map((step, i) => (
          <li key={step} className="flex gap-3">
            <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-secondary">
              {i + 1}
            </span>
            <span>{t(`banks.setup.${step}`)}</span>
          </li>
        ))}
      </ol>
      <p className="rounded-lg bg-secondary p-3 wrap-anywhere select-all">{returnPage}</p>
      <Button
        type="button"
        variant="secondary"
        className="self-start"
        onClick={() => void navigator.clipboard.writeText(returnPage).then(() => toast.success(t('banks.setup.copied')))}
      >
        {t('banks.setup.copy')}
      </Button>
      <Button asChild variant="link" className="self-start px-0">
        <a href="https://enablebanking.com/sign-in/" target="_blank" rel="noreferrer">
          {t('banks.setup.open')}
        </a>
      </Button>
      <FileField label={t('banks.setup.file')} accept=".pem" file={file} onFileChange={setFile} />
      <TextField label={t('banks.setup.appId')} hint={t('banks.setup.appIdHint')} value={appId} onValueChange={setAppId} />
      {problem && <FormError message={problem} />}
      <Button type="submit" className="self-start" disabled={!file || busy}>
        {busy && <Spinner />} {t('banks.setup.save')}
      </Button>
    </form>
  )
}

/** For when the page on the way back from the bank does not open Moneta: its address is pasted here. */
function Pasted({ onFinish }: { onFinish: (state: string, code: string) => Promise<unknown> }) {
  const { t } = useTranslation()
  const { busy, problem, run } = useRun()
  const [address, setAddress] = useState('')
  // What follows "#" is not part of the code.
  const query = new URLSearchParams(address.trim().split('#')[0].split('?')[1])
  const code = query.get('code')
  const state = query.get('state')
  return (
    <details>
      <summary className="cursor-pointer text-muted-foreground">{t('banks.paste.title')}</summary>
      <form
        className="flex flex-col gap-3 pt-3"
        onSubmit={(event) => {
          event.preventDefault()
          if (!code || !state) return
          void run(async () => {
            await onFinish(state, code)
            setAddress('')
            toast.success(t('banks.connected'))
          })
        }}
      >
        {/* An address with a state and a code is longer than a field takes by default. */}
        <TextField label={t('banks.paste.label')} hint={t('banks.paste.hint')} value={address} onValueChange={setAddress} maxLength={2000} />
        {problem && <FormError message={problem} />}
        <Button type="submit" variant="secondary" className="self-start" disabled={!code || !state || busy}>
          {busy && <Spinner />} {t('banks.paste.finish')}
        </Button>
      </form>
    </details>
  )
}

type ConnectionProps = {
  connection: BankConnection
  nameOf: (id: number) => string
  here: boolean
  onOpen: (account: BankAccount) => void
  onConnect: (bank: string) => Promise<unknown>
  onDisconnect: (id: number) => Promise<unknown>
}

function Connection({ connection: c, nameOf, here, onOpen, onConnect, onDisconnect }: ConnectionProps) {
  const { t, i18n } = useTranslation()
  const { busy, problem, run } = useRun()
  const until = formatDate(c.validUntil.slice(0, 10), i18n.language)
  const soon = !c.ended && c.daysLeft <= SOON_DAYS

  const detail = (a: BankAccount) => {
    if (!a.account) return t('banks.notRead')
    if (a.problem) return t(`banks.problems.${a.problem}`)
    if (a.paused) return t('banks.paused')
    if (!a.started) return t('banks.firstWaits')
    return t('banks.updated', { account: nameOf(a.account), when: formatDateTime(a.updatedAt!, i18n.language) })
  }

  return (
    <PanelSection title={`${c.bank} · ${c.person}`} description={c.ended ? undefined : t('banks.until', { date: until })}>
      <div className="flex max-w-xl flex-col gap-4">
        {(c.ended || soon) && (
          <Message tone="warning" title={c.ended ? t('banks.ended') : t('banks.endsSoon', { date: until })}>
            {c.own ? t('banks.again') : t('banks.theirs', { name: c.person })}
          </Message>
        )}
        <ul>
          {c.accounts.map((a) => (
            <li key={a.id}>
              <ListRow
                title={a.name || a.iban || t('banks.account')}
                detail={detail(a)}
                end={a.iban && <span className="text-sm text-muted-foreground">…{a.iban.slice(-4)}</span>}
                faint={!a.account}
                onClick={c.own ? () => onOpen(a) : undefined}
              />
            </li>
          ))}
        </ul>
        {problem && <FormError message={problem} />}
        {c.own && (
          <div className="flex flex-wrap gap-3">
            {here && (c.ended || soon) && (
              <Button disabled={busy} onClick={() => void run(() => onConnect(c.bank))}>
                {t('banks.connectAgain')}
              </Button>
            )}
            <ConfirmDialog
              title={t('banks.disconnectTitle', { bank: c.bank })}
              text={t('banks.disconnectText')}
              action={t('banks.disconnect')}
              onConfirm={() => void run(() => onDisconnect(c.id))}
            >
              <Button variant="ghost">{t('banks.disconnect')}</Button>
            </ConfirmDialog>
          </div>
        )}
      </div>
    </PanelSection>
  )
}

type SetupProps = Pick<BankActions, 'onMatch' | 'onAuto' | 'onPreview' | 'onUpdate'> & {
  account: BankAccount
  accounts: Account[]
  people: Person[]
}

/** One account of a bank: where it is read into, and its readings. */
function AccountSetup({ account: a, accounts, people, onMatch, onAuto, onPreview, onUpdate }: SetupProps) {
  const { t, i18n } = useTranslation()
  const { busy, problem, run } = useRun()
  const [preview, setPreview] = useState<BankReading>()
  const [take, setTake] = useState<string[]>([])
  const [result, setResult] = useState<BankReading>()

  const options = [
    { value: 0, label: t('banks.dontRead') },
    ...accounts.filter((x) => x.type !== 'cash' && (!x.archived || x.id === a.account)).map((x) => ({ value: x.id, label: accountName(x, people, t) })),
  ]
  const update = () =>
    run(async () => {
      setResult(await onUpdate(a.id, take))
      setPreview(undefined)
    })

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
      <SelectField
        label={t('banks.into')}
        hint={t('banks.intoHint')}
        options={options}
        value={a.account ?? (a.suggested || 0)}
        onValueChange={(account) =>
          void run(async () => {
            setPreview(undefined)
            setResult(undefined)
            await onMatch(a.id, account)
          })
        }
      />
      {!a.account && Boolean(a.suggested) && (
        <Button disabled={busy} onClick={() => void run(() => onMatch(a.id, a.suggested!))}>
          {t('banks.useSuggested')}
        </Button>
      )}
      {a.account && a.started && (
        <SwitchField label={t('banks.daily')} hint={t('banks.dailyHint')} checked={a.auto && !a.paused} disabled={busy} onCheckedChange={(on) => void run(() => onAuto(a.id, on))} />
      )}
      {a.account && !a.started && !preview && (
        <Button disabled={busy} onClick={() => void run(async () => setPreview(await onPreview(a.id)))}>
          {busy && <Spinner />} {t('banks.look')}
        </Button>
      )}
      {a.account && a.started && (
        <Button disabled={busy} onClick={() => void update()}>
          {busy && <Spinner />} {t('banks.updateNow')}
        </Button>
      )}
      {preview && (
        <>
          <p>{t('banks.wouldAdd', { count: preview.added + take.length })}</p>
          {preview.similar > 0 && <p className="text-muted-foreground">{t('banks.similarHint')}</p>}
          <ul>
            {preview.lines
              .filter((l) => l.status !== 'known')
              .map((l) => (
                <li key={l.id}>
                  <ListRow
                    mark={
                      l.status === 'similar' ? (
                        <Checkbox
                          aria-label={t('banks.takeIt', { who: l.who || l.description })}
                          checked={take.includes(l.id)}
                          onCheckedChange={(on) => setTake(on === true ? [...take, l.id] : take.filter((id) => id !== l.id))}
                        />
                      ) : undefined
                    }
                    title={l.who || l.description}
                    detail={l.problem || formatDate(l.date, i18n.language)}
                    end={<span className="tabular-nums">{formatMoney(l.amount, i18n.language)}</span>}
                    faint={l.status === 'skipped'}
                  />
                </li>
              ))}
          </ul>
          <Button disabled={busy} onClick={() => void update()}>
            {busy && <Spinner />} {t('banks.add')}
          </Button>
        </>
      )}
      {result && <Message tone="positive" title={t('banks.added', { count: result.added })} />}
      {problem && <FormError message={problem} />}
    </div>
  )
}

type HeldProps = {
  data: BankOverview
  nameOf: (id: number) => string
  onAdd: (id: number) => Promise<unknown>
  onLeaveOut: (id: number) => Promise<unknown>
}

/** Payments of a bank that look like ones Moneta has: somebody says which they are. */
function Held({ data, nameOf, onAdd, onLeaveOut }: HeldProps) {
  const { t, i18n } = useTranslation()
  const { busy, problem, run } = useRun()
  const accounts = data.connections.flatMap((c) => c.accounts)
  return (
    <PanelSection title={t('banks.held', { count: data.held.length })} description={t('banks.heldHint')}>
      <div className="flex max-w-xl flex-col gap-3">
        <ul>
          {data.held.map((h) => (
            <li key={h.id} className="flex flex-col gap-2 pb-3">
              <ListRow
                title={h.who || h.description}
                detail={`${formatDate(h.date, i18n.language)} · ${nameOf(accounts.find((a) => a.id === h.bankAccount)?.account ?? 0)}`}
                end={<span className="tabular-nums">{formatMoney(h.amount, i18n.language)}</span>}
              />
              <div className="flex flex-wrap gap-3">
                <Button variant="secondary" disabled={busy} onClick={() => void run(() => onAdd(h.id))}>
                  {t('banks.another')}
                </Button>
                <Button variant="ghost" disabled={busy} onClick={() => void run(() => onLeaveOut(h.id))}>
                  {t('banks.same')}
                </Button>
              </div>
            </li>
          ))}
        </ul>
        {problem && <FormError message={problem} />}
      </div>
    </PanelSection>
  )
}
