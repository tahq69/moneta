// Prints the GitHub release text for a version from its in-app notes:
//   node installer/release-notes.mjs 1.2.3
// With --asset it prints whatsnew.json instead, the plain sentences by language that the update check reads:
//   node installer/release-notes.mjs 1.2.3 --asset
import { readFile } from 'node:fs/promises'

const version = process.argv[2]
const file = JSON.parse(await readFile(new URL(`../internal/whatsnew/notes/${version}.json`, import.meta.url), 'utf8'))
// A note is a sentence or { text, to }.
const text = (note) => (typeof note === 'string' ? note : note.text)

if (process.argv.includes('--asset')) {
  console.log(JSON.stringify(Object.fromEntries(Object.entries(file.notes).map(([code, list]) => [code, list.map(text)]))))
  process.exit(0)
}

const languages = [
  ['en', 'English', `To install, download **Moneta-Setup-${version}.exe** below and open it. Windows may say "Windows protected your PC", because the file is not signed yet: choose **More info**, then **Run anyway**.`],
  ['lv', 'Latviešu', `Lai instalētu, lejupielādējiet **Moneta-Setup-${version}.exe** zemāk un atveriet to. Windows var parādīt brīdinājumu, jo fails vēl nav parakstīts: izvēlieties **Papildinformācija** (More info) un pēc tam **Tik un tā palaist** (Run anyway).`],
  ['ru', 'Русский', `Чтобы установить, скачайте **Moneta-Setup-${version}.exe** ниже и откройте файл. Windows может показать предупреждение, потому что файл пока не подписан: выберите **Подробнее**, затем **Выполнить в любом случае**.`],
]
console.log(
  languages
    .map(([code, name, install]) => `## ${name}\n\n${file.notes[code].map((n) => `- ${text(n)}`).join('\n')}\n\n${install}`)
    .join('\n\n'),
)
