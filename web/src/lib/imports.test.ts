import { type FormatSettings, missingRoles, type Role, withRole } from './imports'

describe('withRole', () => {
  const columns: Role[] = ['date', 'amount', 'ignore', 'description']

  it('moves a role that another column had', () => {
    expect(withRole(columns, 2, 'date')).toEqual(['ignore', 'amount', 'date', 'description'])
  })

  it('lets several columns be the description, or nothing', () => {
    expect(withRole(columns, 2, 'description')).toEqual(['date', 'amount', 'description', 'description'])
    expect(withRole(columns, 1, 'ignore')).toEqual(['date', 'ignore', 'ignore', 'description'])
  })
})

describe('missingRoles', () => {
  const settings = (columns: Role[], outValue = ''): FormatSettings => ({
    separator: ';',
    firstLine: 2,
    decimal: ',',
    dates: 'DD.MM.YYYY',
    columns,
    outValue,
  })

  it.each([
    [['date', 'amount'], '', []],
    [['date', 'out', 'in'], '', []],
    [['ignore'], '', ['date', 'amount']],
    [['date', 'amount', 'direction'], ' ', ['outValue']],
    [['date', 'amount', 'direction'], 'D', []],
  ] as [Role[], string, string[]][])('%o with "%s" lacks %o', (columns, outValue, missing) => {
    expect(missingRoles(settings(columns, outValue))).toEqual(missing)
  })
})
