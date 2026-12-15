import preview from '#.storybook/preview'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSeparator,
  FieldSet,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'

const meta = preview.meta({
  title: 'UI/Field',
  component: Field,
  decorators: [
    (Story) => (
      <div className="max-w-sm">
        <Story />
      </div>
    ),
  ],
})

export const Default = meta.story({
  render: () => (
    <Field>
      <FieldLabel htmlFor="name">Name</FieldLabel>
      <Input id="name" defaultValue="Car loan" aria-describedby="name-hint" />
      <FieldDescription id="name-hint">As you want to see it in lists.</FieldDescription>
    </Field>
  ),
})

export const Invalid = meta.story({
  render: () => (
    <Field data-invalid>
      <FieldLabel htmlFor="day">Payment day</FieldLabel>
      <Input id="day" defaultValue="32" aria-invalid aria-describedby="day-error" />
      <FieldError id="day-error">Enter a day from 1 to 31.</FieldError>
    </Field>
  ),
})

export const Horizontal = meta.story({
  render: () => (
    <Field orientation="horizontal">
      <FieldLabel htmlFor="rate">Yearly rate, %</FieldLabel>
      <Input id="rate" defaultValue="6.9" className="w-24" />
    </Field>
  ),
})

export const Group = meta.story({
  render: () => (
    <FieldSet>
      <FieldLegend>Loan</FieldLegend>
      <FieldDescription>You find these numbers in the contract.</FieldDescription>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="lender">Lender</FieldLabel>
          <Input id="lender" />
        </Field>
        <FieldSeparator />
        <Field>
          <FieldLabel htmlFor="contract">Contract number</FieldLabel>
          <Input id="contract" />
        </Field>
      </FieldGroup>
    </FieldSet>
  ),
})
