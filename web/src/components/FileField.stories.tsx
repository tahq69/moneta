import { useState } from 'react'

import preview from '#.storybook/preview'
import { FileField } from '@/components/FileField'

const meta = preview.meta({
  title: 'Components/FileField',
  component: FileField,
  args: { label: 'Backup file', accept: '.db', file: undefined, onFileChange: () => {} },
  render: function Render(args) {
    const [file, setFile] = useState(args.file)
    return (
      <div className="max-w-md">
        <FileField {...args} file={file} onFileChange={setFile} />
      </div>
    )
  },
})

export const Empty = meta.story()
export const OnPhone = meta.story({ globals: { viewport: { value: 'phone' } } })

export const Chosen = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.upload(canvas.getByLabelText('Backup file'), new File(['x'], 'moneta-2026-03-05.db'))
    await canvas.findByText('moneta-2026-03-05.db')
  },
})
