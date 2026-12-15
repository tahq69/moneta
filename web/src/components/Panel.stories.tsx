import preview from '#.storybook/preview'
import { Panel } from '@/components/Panel'
import { PanelSection } from '@/components/PanelSection'

const meta = preview.meta({
  title: 'Components/Panel',
  component: Panel,
  render: () => (
    <Panel className="max-w-xl">
      <PanelSection title="Car loan" description="Paid off in March 2028">
        <p>What belongs to the title goes here.</p>
      </PanelSection>
      <PanelSection title="Another part">
        <p>Parts are divided by space, not by lines or boxes.</p>
      </PanelSection>
    </Panel>
  ),
})

export const Default = meta.story()
