import { type Backup, type BackupFolder, onlyHere, trouble } from '@/lib/backups'

const backup = (at: string): Backup => ({ name: 'moneta.db', at, reason: 'auto', size: 1 })
const folder: BackupFolder = { kind: 'onedrive', path: 'C:\\Users\\Anna\\OneDrive\\Moneta' }

describe('trouble', () => {
  it('is nothing while the last backup is fresh', () => {
    expect(trouble([backup('2026-11-30T12:00:00Z')], folder, '2026-11-30')).toBeUndefined()
    expect(trouble([backup('2026-11-27T12:00:00Z')], folder, '2026-11-30')).toBeUndefined()
  })

  it('begins after three days without one', () => {
    expect(trouble([backup('2026-11-26T12:00:00Z')], folder, '2026-11-30')).toBe('late')
    expect(trouble([], folder, '2026-11-30')).toBe('late')
  })

  it('names the folder first: that is what people can repair', () => {
    expect(trouble([], { ...folder, missing: true }, '2026-11-30')).toBe('folder')
  })
})

it('knows which folders are lost together with the computer', () => {
  expect(onlyHere({ kind: 'app', path: '' })).toBe(true)
  expect(onlyHere({ kind: 'documents', path: '' })).toBe(true)
  expect(onlyHere(folder)).toBe(false)
  expect(onlyHere({ kind: 'drive', path: 'E:\\Moneta' })).toBe(false)
})
