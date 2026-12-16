import { FolderSearchIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { FormError } from '@/components/FormError'
import { FormSheet, SheetForm } from '@/components/FormSheet'
import { RadioList } from '@/components/RadioList'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import type { BackupFolder } from '@/lib/backups'

type Props = {
  open: boolean
  onClose: () => void
  folder: BackupFolder
  /** What Moneta found on this computer. */
  folders: BackupFolder[]
  onSave: (folder: BackupFolder) => Promise<unknown>
  /** Lets people choose in a window of Windows. Nothing comes back when they close it. */
  onPick: () => Promise<BackupFolder | undefined>
}

/** Where the backups are kept: places people know by name, and any other folder. */
export function BackupFolderSheet({ open, onClose, folder, folders, onSave, onPick }: Props) {
  const { t } = useTranslation()
  const [path, setPath] = useState(folder.path)
  const [picked, setPicked] = useState<BackupFolder>()
  const [picking, setPicking] = useState(false)
  const [problem, setProblem] = useState<string>()
  const all = [...folders, folder, ...(picked ? [picked] : [])].filter((f, i, list) => list.findIndex((g) => g.path === f.path) === i)

  async function pick() {
    setPicking(true)
    setProblem(undefined)
    try {
      const found = await onPick()
      if (!found) return
      setPicked(found)
      setPath(found.path)
    } catch (reason) {
      setProblem((reason as Error).message)
    } finally {
      setPicking(false)
    }
  }

  return (
    <FormSheet open={open} onClose={onClose} title={t('backups.folder')}>
      <SheetForm submit={t('common.save')} onSubmit={() => onSave(all.find((f) => f.path === path)!)}>
        <RadioList
          label={t('backups.folderLabel')}
          hint={t('backups.folderHint')}
          options={all.map((f) => ({
            value: f.path,
            title: t(`backups.folders.${f.kind}`),
            detail: (
              <>
                {t(`backups.folders.${f.kind}Hint`)}
                <span className="block">{f.path}</span>
              </>
            ),
          }))}
          value={path}
          onValueChange={setPath}
        />
        <div className="flex flex-col items-start gap-3">
          <Button type="button" variant="ghost" className="-ml-4" disabled={picking} onClick={() => void pick()}>
            {picking ? <Spinner aria-hidden /> : <FolderSearchIcon aria-hidden />}
            {t('backups.pick')}
          </Button>
          {picking && (
            <p role="status" className="text-sm text-muted-foreground">
              {t('backups.picking')}
            </p>
          )}
          <FormError message={problem} />
        </div>
      </SheetForm>
    </FormSheet>
  )
}
