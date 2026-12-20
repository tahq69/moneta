// Installer smoke test: "updates never lose data", with the real installers.
//
//   node installer/smoke.mjs <old-setup.exe> <new-setup.exe> [--in-app]
//
// Installs the old version, adds data, updates, and checks the data is still there; then
// uninstalls and checks the data is still there. With --in-app the app updates itself from
// a fake GitHub (the old version must be a smoke build, see Taskfile.yml), and then the new
// installer runs once more over the running app, as if somebody started it by hand.
//
// Everything happens in a temporary folder. `task smoke` uses "Moneta Test" installers, which
// do not touch a real Moneta. Released installers are only accepted in CI.
import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)
const FAKE_GITHUB_PORT = 47899 // also in Taskfile.yml
const NOTE = 'Smoke test note'

const [oldSetup, newSetup, flag] = process.argv.slice(2)
const inApp = flag === '--in-app'
assert(oldSetup && newSetup, 'usage: node smoke.mjs <old-setup.exe> <new-setup.exe> [--in-app]')
assert(inApp || process.env.CI, 'released installers would replace your own Moneta: CI only')
const versionOf = (setup) => /(\d+\.\d+\.\d+)\.exe$/.exec(setup)[1]
const oldVersion = versionOf(oldSetup)
const newVersion = versionOf(newSetup)

const root = await mkdtemp(path.join(tmpdir(), 'moneta-smoke-'))
const program = path.join(root, 'program')
const exe = path.join(program, 'moneta.exe')
const data = path.join(root, 'local', 'Moneta')
// The app finds its data folder through LOCALAPPDATA; the installer passes this on to it.
const env = { ...process.env, LOCALAPPDATA: path.join(root, 'local') }

const step = (text) => console.log(`- ${text}`)
const setup = (file, ...args) =>
  run(path.resolve(file), ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', `/DIR=${program}`, ...args], { env })

async function until(what, check, seconds = 60) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; ) {
    const result = await Promise.resolve().then(check).catch(() => false)
    if (result) return result
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error(`timed out: ${what}`)
}

let base = ''
let cookie = ''
async function api(method, url, body) {
  const res = await fetch(base + url, {
    method,
    headers: { cookie, ...(body && { 'content-type': 'application/json' }) },
    body: body && JSON.stringify(body),
  })
  const text = await res.text()
  assert(res.ok, `${method} ${url}: ${res.status} ${text}`)
  const set = res.headers.getSetCookie().find((c) => c.startsWith('moneta_session='))
  if (set) cookie = set.split(';')[0]
  return text ? JSON.parse(text) : undefined
}

const running = (version) =>
  until(`version ${version} answers`, async () => {
    const settings = JSON.parse(await readFile(path.join(data, 'settings.json'), 'utf8'))
    base = `http://127.0.0.1:${settings.port}`
    return (await api('GET', '/api/health')).version === version
  })

async function dataIsThere() {
  const { user } = await api('GET', '/api/session') // the login itself survives, too
  assert.equal(user?.displayName, NOTE)
}

async function fakeGitHub(file, version) {
  const name = `Moneta-Setup-${version}.exe`
  const download = `/smoke/test/releases/download/v${version}`
  const server = createServer(async (req, res) => {
    const content = await readFile(file)
    const answers = {
      '/repos/smoke/test/releases/latest': JSON.stringify({
        tag_name: `v${version}`,
        assets: [{ name }, { name: 'checksums.txt' }, { name: 'whatsnew.json' }],
      }),
      [`${download}/${name}`]: content,
      [`${download}/checksums.txt`]: `${createHash('sha256').update(content).digest('hex')} *${name}\n`,
      [`${download}/whatsnew.json`]: JSON.stringify({ en: ['Smoke'] }),
    }
    res.writeHead(answers[req.url] ? 200 : 404).end(answers[req.url])
  }).listen(FAKE_GITHUB_PORT, '127.0.0.1')
  await once(server, 'listening')
  return server
}

let github
try {
  step(`install ${oldVersion}`)
  await setup(oldSetup)
  spawn(exe, ['--background'], { env, detached: true, stdio: 'ignore' }).unref()
  await running(oldVersion)

  step('create a login')
  await api('POST', '/api/setup', {
    language: 'en',
    householdName: 'Smoke',
    people: [{ name: NOTE, login: true, username: 'smoke', password: 'smoke test 1' }],
    accounts: [],
  })
  await dataIsThere()

  if (inApp) {
    step(`update to ${newVersion} from inside the app`)
    github = await fakeGitHub(newSetup, newVersion)
    const update = await api('POST', '/api/update/check')
    assert.equal(update.available?.version, newVersion)
    assert.deepEqual(update.available.notes, ['Smoke'])
    await api('POST', '/api/update/install')
    await running(newVersion)
    await dataIsThere()
  }

  step(`run the ${newVersion} installer over the running app`)
  await setup(newSetup, '/RESTARTAPP=1')
  await running(newVersion)
  await dataIsThere()

  step('uninstall, keeping the data')
  await run(path.join(program, 'unins000.exe'), ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART'], { env })
  await until('the program is gone', () => !existsSync(exe))
  await assert.rejects(fetch(`${base}/api/health`), 'the app still runs')
  assert(existsSync(path.join(data, 'moneta.db')), 'the data is gone')
  console.log('ok: the data survived')
} catch (err) {
  const log = await readFile(path.join(data, 'logs', 'moneta.log'), 'utf8').catch(() => '(no log)')
  console.error(`${err.stack}\n--- moneta.log\n${log}`)
  process.exitCode = 1
} finally {
  github?.close()
  if (existsSync(exe)) await run(exe, ['--quit'], { env }).catch(() => {})
  const uninstaller = path.join(program, 'unins000.exe')
  if (existsSync(uninstaller)) await run(uninstaller, ['/VERYSILENT', '/SUPPRESSMSGBOXES'], { env }).catch(() => {})
  await rm(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }).catch(() => {})
}
