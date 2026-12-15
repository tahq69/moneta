import { type ChildProcess, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { test as base } from '@playwright/test'

const EXE = path.resolve(import.meta.dirname, '../../bin/moneta-console.exe')

/** The real program on its own empty data folder. */
export class Moneta {
  private process?: ChildProcess
  readonly url: string
  private readonly port: number
  private readonly dataDir: string

  constructor(port: number, dataDir: string) {
    this.port = port
    this.dataDir = dataDir
    this.url = `http://127.0.0.1:${port}`
  }

  async start() {
    const child = spawn(EXE, ['--dev', '--addr', `127.0.0.1:${this.port}`, '--data-dir', this.dataDir], {
      stdio: ['ignore', 'ignore', 'inherit'],
    })
    this.process = child
    for (let i = 0; i < 100; i++) {
      if (child.exitCode !== null) throw new Error(`moneta stopped with code ${child.exitCode}`)
      const ok = await fetch(`${this.url}/api/health`).then((r) => r.ok, () => false)
      if (ok) return
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    throw new Error('moneta did not start')
  }

  /** Ends the program the hard way, as a power cut would. */
  async kill() {
    const child = this.process
    if (!child || child.exitCode !== null) return
    const exited = once(child, 'exit')
    child.kill()
    await exited
  }
}

async function freePort(): Promise<number> {
  const server = createServer().listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  server.close()
  await once(server, 'close')
  if (!address || typeof address === 'string') throw new Error('no port')
  return address.port
}

export const test = base.extend<{ moneta: Moneta }>({
  // oxlint-disable-next-line no-empty-pattern -- Playwright insists on a destructured first argument
  moneta: async ({}, provide) => {
    const dataDir = await mkdtemp(path.join(tmpdir(), 'moneta-e2e-'))
    const moneta = new Moneta(await freePort(), dataDir)
    await moneta.start()
    await provide(moneta)
    await moneta.kill()
    await rm(dataDir, { recursive: true, force: true, maxRetries: 5 })
  },
})

export { expect } from '@playwright/test'
