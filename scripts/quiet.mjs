// Runs one command and keeps its full output in bin/logs/<name>.log. A passing run prints one line;
// a failing run prints only the lines that say what failed, and the log path for the rest.
// Usage: node scripts/quiet.mjs <name> <command> [args...]
import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const [name, ...command] = process.argv.slice(2)
if (!name || command.length === 0) {
  console.error('usage: node scripts/quiet.mjs <name> <command> [args...]')
  process.exit(2)
}

const log = join('bin', 'logs', `${name}.log`)
await mkdir(join('bin', 'logs'), { recursive: true })

const child = spawn(command.join(' '), { shell: true, stdio: ['ignore', 'pipe', 'pipe'] })
let output = ''
child.stdout.on('data', (chunk) => (output += chunk))
child.stderr.on('data', (chunk) => (output += chunk))
const code = await new Promise((resolve) => child.on('close', resolve))
await writeFile(log, output)

if (code === 0) {
  console.log(`${name}: passed (full output: ${log})`)
  process.exit(0)
}

const says = /FAIL|✘|×|Error|Expected|Received|failed|warning|Tests\s+\d|Test Files/i
const lines = output.split('\n').filter((line) => says.test(line)).slice(0, 80)
console.log(lines.join('\n'))
console.log(`${name}: failed with exit code ${code}. Full output: ${log}`)
process.exit(code ?? 1)
