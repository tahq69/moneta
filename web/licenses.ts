import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import type { Plugin } from 'vite'

// Most open-source licenses want their text to go with the program. This writes them into licenses.txt of the build,
// which the program serves, Settings links to and the installer puts beside it. It lists what really ships: the npm
// packages in the bundle and in the style sheets, and the Go modules of the program.

type Item = { name: string; version: string; license?: string; dir: string }

/** The folder of the package a file of node_modules belongs to. */
export function packageDir(file: string): string | undefined {
  const clean = file.replaceAll('\\', '/').split('?')[0]
  const at = clean.lastIndexOf('/node_modules/')
  if (at < 0) return
  const rest = clean.slice(at + '/node_modules/'.length).split('/')
  return clean.slice(0, at) + '/node_modules/' + rest.slice(0, rest[0].startsWith('@') ? 2 : 1).join('/')
}

/** The packages a style sheet takes in: `@import "name/file.css"`. */
export function cssImports(css: string): string[] {
  return [...css.matchAll(/^@import ["']((?:@[^/"']+\/)?[^./"'][^/"']*)/gm)].map((m) => m[1])
}

function texts(dir: string): string {
  return readdirSync(dir)
    .filter((name) => /^(licen[cs]e|copying|notice)/i.test(name))
    .sort()
    .map((name) => readFileSync(path.join(dir, name), 'utf8').trim())
    .join('\n\n')
}

function npmPackage(dir: string): Item {
  const json = JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8')) as { name: string; version: string; license?: string }
  return { name: json.name, version: json.version, license: json.license, dir }
}

function goModules(root: string): Item[] {
  const go = (...args: string[]) => execFileSync('go', args, { cwd: root, encoding: 'utf8', env: { ...process.env, GOOS: 'windows' } })
  const listed = go('list', '-deps', '-f', '{{with .Module}}{{if not .Main}}{{.Path}}|{{.Version}}|{{.Dir}}{{end}}{{end}}', './cmd/moneta')
  const modules = [...new Set(listed.split('\n').filter(Boolean))].map((line) => {
    const [name, version, dir] = line.split('|')
    return { name, version, dir }
  })
  const [goroot, goversion] = go('env', 'GOROOT', 'GOVERSION').split('\n')
  return [{ name: 'Go', version: goversion, dir: goroot }, ...modules]
}

export function licenses(): Plugin {
  return {
    name: 'moneta-licenses',
    apply: 'build',
    generateBundle(_, bundle) {
      const web = import.meta.dirname
      const dirs = new Set<string>()
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== 'chunk') continue
        for (const id of chunk.moduleIds) {
          const dir = packageDir(id)
          if (dir) dirs.add(dir)
        }
      }
      for (const name of cssImports(readFileSync(path.join(web, 'src/index.css'), 'utf8'))) {
        const dir = path.join(web, 'node_modules', name)
        if (!existsSync(dir)) this.error(`no package ${name} for the style sheet`)
        dirs.add(dir.replaceAll('\\', '/'))
      }
      const items = [...[...dirs].map(npmPackage), ...goModules(path.dirname(web))]
      const parts = new Map<string, string>()
      for (const item of items) {
        const text = texts(item.dir) || (item.license && `License: ${item.license}`)
        if (!text) this.error(`no license found for ${item.name}`)
        parts.set(`${item.name} ${item.version}`, text)
      }
      const source = [...parts]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([name, text]) => `${'='.repeat(80)}\n${name}\n${'='.repeat(80)}\n\n${text}\n`)
        .join('\n')
      this.emitFile({ type: 'asset', fileName: 'licenses.txt', source: `Moneta is built with these libraries.\n\n${source}` })
    },
  }
}
