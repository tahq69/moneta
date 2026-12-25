import { CompassIcon, FileDownIcon, HistoryIcon, PlusIcon, SproutIcon, XIcon } from 'lucide-react'
import { type FormEvent, type ReactNode, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { AccountSheet } from '@/components/AccountSheet'
import { ChoiceRow } from '@/components/ChoiceRow'
import { FileField } from '@/components/FileField'
import { FormError } from '@/components/FormError'
import { AccountIcon, Mark } from '@/components/Mark'
import { PackList } from '@/components/PackList'
import { PeopleEditor } from '@/components/PeopleEditor'
import { SubmitButton } from '@/components/SubmitButton'
import { TextField } from '@/components/TextField'
import { RadioList } from '@/components/RadioList'
import { WizardFrame } from '@/components/WizardFrame'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { FieldGroup } from '@/components/ui/field'
import type { components } from '@/api/schema'
import { type Account, type AccountFields, accountName, BANKS, type Person, type PersonFields } from '@/lib/accounts'
import type { Category } from '@/lib/categories'
import { type Language, LANGUAGE_NAMES, LANGUAGES, setLanguage } from '@/lib/i18n'
import { type Pack, pickAll, type Picks } from '@/lib/rules'
import { usePages } from '@/lib/usePages'

const STEPS = ['language', 'start', 'you', 'people', 'banks', 'accounts', 'rules'] as const
type Step = (typeof STEPS)[number] | 'restore' | 'restored' | 'done'

const TINTS: Partial<Record<Step, string>> = {
  start: 'var(--series-7)',
  restore: 'var(--series-7)',
  you: 'var(--series-1)',
  people: 'var(--series-5)',
  banks: 'var(--series-3)',
  accounts: 'var(--series-4)',
  rules: 'var(--series-2)',
  done: 'var(--series-6)',
  restored: 'var(--series-6)',
}

const ME = 1 // the id of the first person until everything is saved

/** Everyone in the household, the person setting it up first. */
const everyoneIn = ({ me, people }: Answers): Person[] => [
  { id: ME, name: me.name, username: me.username, active: true, you: true },
  ...people,
]

/** What the server needs for the first run. Owners of accounts are places in `people` there. */
export function setupBody(answers: Answers, language: Language): components['schemas']['SetupInputBody'] {
  const { me, people, accounts, householdName, rules } = answers
  const ids = everyoneIn(answers).map((p) => p.id)
  return {
    language,
    householdName,
    people: [
      { name: me.name, login: true, username: me.username, password: me.password },
      ...people.map(({ name, active, username, password }) => ({
        name,
        login: !!active,
        username: active ? (username ?? '') : '',
        password: active ? password : '',
      })),
    ],
    accounts: accounts.map(({ owner, bank, type, label, openingBalance, tax, since }) => ({
      owner: owner === 'shared' ? undefined : ids.indexOf(owner),
      bank,
      type,
      label,
      openingBalance,
      tax,
      since,
    })),
    // Each gives the ready-made category of its pack: in the first run all of them are there.
    rules: Object.keys(rules ?? {}),
  }
}

export type Answers = {
  householdName: string
  me: { name: string; username: string; password: string }
  /** Without the first person. */
  people: (Person & { password: string })[]
  banks: string[]
  accounts: Account[]
  /** The ready-made rules to start with. Undefined: the step was not seen yet. */
  rules?: Picks
}

const nothing: Answers = {
  householdName: '',
  me: { name: '', username: '', password: '' },
  people: [],
  banks: [],
  accounts: [],
}

type Props = {
  /**
   * What rules can be added, and the categories they need. They come with Moneta, so they are here at once.
   * Without them there is no step for rules (until M4), and the accounts are the last step.
   */
  packs?: Pack[]
  categories?: Category[]
  /** Writes everything at once; until then nothing is saved (docs/spec.md §3.1). */
  onFinish: (answers: Answers) => Promise<unknown>
  onRestore: (file: File) => Promise<unknown>
  onOpen: (page: '/' | '/import') => void
  /** For the stories: where to start and what is already filled in. */
  at?: Step
  answers?: Partial<Answers>
}

// The first run (docs/spec.md §3.1). Nothing is saved until the last step.
export function SetupWizard({ packs, categories, onFinish, onRestore, onOpen, at = 'language', answers: start }: Props) {
  const { t } = useTranslation()
  const { page: step, move, show } = usePages<Step>(at)
  const [answers, setAnswers] = useState<Answers>({ ...nothing, ...start })
  const change = (next: Partial<Answers>) => setAnswers((old) => ({ ...old, ...next }))
  const everyone = everyoneIn(answers)
  const steps = packs ? STEPS : STEPS.filter((s) => s !== 'rules')

  // Restoring belongs to the question "new or restore"; the last pages come after all steps.
  const index = steps.findIndex((s) => s === (step === 'restore' ? 'start' : step))
  const number = index < 0 ? steps.length + 1 : index + 1
  const finish = (rules?: Picks) => onFinish({ ...answers, rules }).then(() => show('done'))
  const go = (by: 1 | -1) => (index + by === steps.length ? finish() : show(steps[index + by], by))
  const nav = { onBack: () => go(-1), onNext: () => go(1) }
  const part = { answers, everyone, change, last: index === steps.length - 1, ...nav }
  const texts = step === 'restored' ? ['wizard.restore.doneTitle', 'wizard.restore.doneText'] : [`wizard.${step}.title`, `wizard.${step}.text`]

  return (
    <WizardFrame
      page={step}
      move={move}
      title={t(texts[0])}
      text={t(texts[1])}
      step={number}
      count={steps.length}
      tint={TINTS[step]}
      languages={step !== 'language'}
    >
      {step === 'language' && <LanguageStep onNext={nav.onNext} />}
      {step === 'start' && <StartStep {...nav} onRestore={() => show('restore')} />}
      {step === 'restore' && (
        <RestoreStep onBack={() => show('start', -1)} onRestore={(file) => onRestore(file).then(() => show('restored'))} />
      )}
      {step === 'restored' && <Button onClick={() => onOpen('/')}>{t('login.submit')}</Button>}
      {step === 'you' && <YouStep {...part} />}
      {step === 'people' && <PeopleStep {...part} />}
      {step === 'banks' && <BanksStep {...part} />}
      {step === 'accounts' && <AccountsStep {...part} />}
      {step === 'rules' && packs && (
        <RulesStep {...part} packs={packs} categories={categories ?? []} onNext={finish} />
      )}
      {step === 'done' && (
        <>
          <ChoiceRow icon={<FileDownIcon />} title={t('wizard.done.import')} hint={t('wizard.done.importHint')} onClick={() => onOpen('/import')} />
          <ChoiceRow icon={<CompassIcon />} title={t('wizard.done.look')} hint={t('wizard.done.lookHint')} onClick={() => onOpen('/')} />
        </>
      )}
    </WizardFrame>
  )
}

type StepProps = {
  answers: Answers
  everyone: Person[]
  /** The step that saves everything. */
  last: boolean
  change: (next: Partial<Answers>) => void
  onBack: () => void
  onNext: () => unknown
}

/** The answer of a step with its buttons. Saving may take a while or fail: then it says so. */
function StepForm({
  onBack,
  onNext,
  submit,
  ready = true,
  children,
}: {
  onBack?: () => void
  onNext: () => unknown
  submit?: string
  /** Nothing to send yet: the button comes later. */
  ready?: boolean
  children: ReactNode
}) {
  const { t } = useTranslation()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string>()

  async function send(e: FormEvent) {
    e.preventDefault()
    setPending(true)
    setError(undefined)
    try {
      await onNext()
    } catch (problem) {
      setError((problem as Error).message)
    } finally {
      setPending(false)
    }
  }

  return (
    <form onSubmit={(e) => void send(e)} className="flex flex-col gap-8">
      {children}
      <FormError message={error} />
      <div className="flex flex-wrap justify-between gap-2">
        {onBack && (
          <Button type="button" variant="ghost" className="-ml-3" onClick={onBack}>
            {t('common.back')}
          </Button>
        )}
        {ready && (
          <SubmitButton pending={pending} className="ml-auto">
            {submit ?? t('common.continue')}
          </SubmitButton>
        )}
      </div>
    </form>
  )
}

function LanguageStep({ onNext }: { onNext: () => void }) {
  const { t, i18n } = useTranslation()
  return (
    <StepForm onNext={onNext}>
      <RadioList
        label={t('preferences.language')}
        hideLabel
        options={LANGUAGES.map((language: Language) => ({
          value: language,
          title: (
            <span lang={language} className="text-lg">
              {LANGUAGE_NAMES[language]}
            </span>
          ),
        }))}
        value={i18n.language as Language}
        onValueChange={(language) => void setLanguage(language)}
      />
    </StepForm>
  )
}

function StartStep({ onBack, onNext, onRestore }: { onBack: () => void; onNext: () => void; onRestore: () => void }) {
  const { t } = useTranslation()
  return (
    <>
      <ChoiceRow icon={<SproutIcon />} title={t('wizard.start.fresh')} hint={t('wizard.start.freshHint')} onClick={onNext} />
      <ChoiceRow icon={<HistoryIcon />} title={t('wizard.start.restore')} hint={t('wizard.start.restoreHint')} onClick={onRestore} />
      <Button variant="ghost" className="mt-8 -ml-3" onClick={onBack}>
        {t('common.back')}
      </Button>
    </>
  )
}

function RestoreStep({ onBack, onRestore }: { onBack: () => void; onRestore: (file: File) => Promise<unknown> }) {
  const { t } = useTranslation()
  const [file, setFile] = useState<File>()
  return (
    <StepForm onBack={onBack} onNext={() => file && onRestore(file)} submit={t('wizard.restore.submit')} ready={!!file}>
      <FileField label={t('wizard.restore.file')} accept=".db" file={file} onFileChange={setFile} />
    </StepForm>
  )
}

function YouStep({ answers, change, onBack, onNext }: StepProps) {
  const { t } = useTranslation()
  const { me } = answers
  const [repeated, setRepeated] = useState(me.password)
  const [tried, setTried] = useState(false)
  const set = (next: Partial<Answers['me']>) => change({ me: { ...me, ...next } })
  const different = me.password !== repeated

  return (
    <StepForm
      onBack={onBack}
      onNext={() => {
        setTried(true)
        if (!different) onNext()
      }}
    >
      <FieldGroup>
        <TextField
          label={t('setup.householdName')}
          hint={t('setup.householdHint')}
          value={answers.householdName}
          onValueChange={(householdName) => change({ householdName })}
        />
        <TextField
          label={t('setup.displayName')}
          value={me.name}
          onValueChange={(name) => set({ name })}
          autoComplete="name"
        />
        <TextField
          label={t('login.username')}
          hint={t('setup.usernameHint')}
          pattern="\S+"
          value={me.username}
          onValueChange={(username) => set({ username })}
          autoComplete="username"
          autoCapitalize="none"
        />
        <TextField
          label={t('login.password')}
          hint={t('password.hint')}
          type="password"
          minLength={8}
          maxLength={200}
          value={me.password}
          onValueChange={(password) => set({ password })}
          autoComplete="new-password"
        />
        <TextField
          label={t('password.repeat')}
          error={tried && different ? t('password.mismatch') : undefined}
          type="password"
          maxLength={200}
          value={repeated}
          onValueChange={setRepeated}
          autoComplete="new-password"
        />
      </FieldGroup>
    </StepForm>
  )
}

const nextId = (items: { id: number }[]) => Math.max(ME, ...items.map((i) => i.id)) + 1

function PeopleStep({ answers, everyone, change, onBack, onNext }: StepProps) {
  const { t } = useTranslation()
  const { people, accounts } = answers

  function save({ name, login, username, password }: PersonFields, person?: Person) {
    const old = people.find((p) => p.id === person?.id)
    const saved = {
      id: old?.id ?? nextId(people),
      name,
      username: login ? username : undefined,
      active: login,
      password: login ? password || (old?.password ?? '') : '',
    }
    change({ people: old ? people.map((p) => (p === old ? saved : p)) : [...people, saved] })
    return Promise.resolve()
  }

  return (
    <StepForm onBack={onBack} onNext={onNext} submit={people.length ? undefined : t('common.skip')}>
      <div>
        <PeopleEditor
          people={everyone.map((p) => ({ ...p, accounts: accounts.filter((a) => a.owner === p.id).length }))}
          onSave={save}
          onRemove={(person) => change({ people: people.filter((p) => p.id !== person.id) })}
          lockYou
        />
      </div>
    </StepForm>
  )
}

function BanksStep({ answers, change, onBack, onNext }: StepProps) {
  const { t } = useTranslation()
  const { banks } = answers
  const known = BANKS.filter((bank) => bank !== 'Swedbank Life') // it has no accounts for every day
  const typed = banks.find((bank) => !known.includes(bank))
  const other = typed !== undefined
  const toggle = (bank: string) =>
    change({ banks: banks.includes(bank) ? banks.filter((b) => b !== bank) : [...banks, bank] })

  return (
    <StepForm
      onBack={onBack}
      onNext={() => {
        change({ banks: [...new Set(banks.map((b) => b.trim()))] })
        onNext()
      }}
      submit={banks.length ? undefined : t('common.skip')}
    >
      <div role="group" aria-label={t('wizard.banks.title')} className="flex flex-col">
        {known.map((bank) => (
          <BankLine key={bank} name={bank} checked={banks.includes(bank)} onToggle={() => toggle(bank)} />
        ))}
        <BankLine name={t('accounts.bankOther')} checked={other} onToggle={() => toggle(typed ?? '')} />
      </div>
      {other && (
        <TextField
          label={t('accounts.bankName')}
          hint={t('wizard.banks.otherHint')}
          maxLength={40}
          value={typed}
          onValueChange={(name) => change({ banks: banks.map((b) => (b === typed ? name : b)) })}
        />
      )}
    </StepForm>
  )
}

/** Several banks can be ticked, so boxes and not the dots of one choice. */
function BankLine({ name, checked, onToggle }: { name: string; checked: boolean; onToggle: () => void }) {
  return (
    <label className="-mx-3 flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl px-3 py-2 hover:bg-accent">
      <Checkbox checked={checked} onCheckedChange={onToggle} />
      <span className="min-w-0 wrap-anywhere">{name}</span>
    </label>
  )
}

type RulesProps = Omit<StepProps, 'onNext'> & {
  packs: Pack[]
  categories: Category[]
  onNext: (rules: Picks) => Promise<unknown>
}

function RulesStep({ answers, change, packs, categories, onBack, onNext }: RulesProps) {
  const { t } = useTranslation()
  // Those of other banks would never find a payment.
  const useful = packs.filter(({ bank }) => !bank || answers.banks.includes(bank))
  const picks = answers.rules ?? pickAll(useful)
  return (
    <StepForm onBack={onBack} onNext={() => onNext(picks)} submit={t('wizard.finish')}>
      <PackList packs={useful} picks={picks} onPicks={(rules) => change({ rules })} categories={categories} />
      {Object.keys(picks).length === 0 && <p className="text-muted-foreground">{t('wizard.rules.none')}</p>}
    </StepForm>
  )
}

function AccountsStep({ answers, everyone, change, last, onBack, onNext }: StepProps) {
  const { t } = useTranslation()
  const { accounts, banks } = answers
  const [open, setOpen] = useState(false)
  const name = (account: Omit<AccountFields, 'openingBalance'>) => accountName(account, everyone, t)

  // What most households have: for everyone with a login one account in each bank.
  const suggestions = everyone
    .filter((person) => person.username)
    .flatMap((person) =>
      banks.map((bank): AccountFields => {
        return { owner: person.id, bank, type: bank === 'Revolut' ? 'card' : 'checking', label: '', openingBalance: 0 }
      }),
    )
    .filter((s) => !accounts.some((a) => name(a) === name(s)))

  function add(fields: AccountFields) {
    const account = { ...fields, id: nextId(accounts), balance: fields.openingBalance, archived: false, hasPayments: false }
    change({ accounts: [...accounts, account] })
    setOpen(false)
    return Promise.resolve()
  }

  return (
    <StepForm
      onBack={onBack}
      onNext={onNext}
      submit={last ? t('wizard.finish') : accounts.length ? undefined : t('common.skip')}
    >
      <div>
        {accounts.length > 0 && (
          <ul className="mb-6">
            {accounts.map((account) => (
              <li key={account.id} className="flex min-h-14 items-center gap-4">
                <Mark>
                  <AccountIcon type={account.type} />
                </Mark>
                <span className="min-w-0 flex-1 wrap-break-word">{name(account)}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={t('wizard.accounts.remove', { name: name(account) })}
                  onClick={() => change({ accounts: accounts.filter((a) => a !== account) })}
                >
                  <XIcon />
                </Button>
              </li>
            ))}
          </ul>
        )}
        {suggestions.length > 0 && (
          <div role="group" aria-label={t('wizard.accounts.suggestions')} className="mb-6">
            <p className="mb-3 text-sm text-muted-foreground">{t('wizard.accounts.suggestions')}</p>
            <div className="flex flex-wrap gap-2">
              {suggestions.map((s) => (
                <Button
                  key={name(s)}
                  type="button"
                  variant="outline"
                  className="h-auto! min-h-10 whitespace-normal"
                  onClick={() => void add(s)}
                >
                  <PlusIcon aria-hidden />
                  {name(s)}
                </Button>
              ))}
            </div>
          </div>
        )}
        <Button type="button" variant="secondary" onClick={() => setOpen(true)}>
          <PlusIcon aria-hidden />
          {t('accounts.add')}
        </Button>
      </div>
      <AccountSheet open={open} onClose={() => setOpen(false)} people={everyone} accounts={accounts} onSave={add} />
    </StepForm>
  )
}
