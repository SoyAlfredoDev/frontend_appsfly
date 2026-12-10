import { expect, it } from 'vitest'
import { formatBusinessInstantDate } from './businessInstantDate'

it.each([
  ['2026-12-10T02:05:03.216Z', 'America/Santiago', '09-12-2026'],
  ['2026-12-10T00:00:00.000Z', 'America/Santiago', '09-12-2026'],
  ['2026-12-10T03:00:00.000Z', 'America/Santiago', '10-12-2026'],
  ['2026-12-10T03:30:00.000Z', 'Pacific/Easter', '09-12-2026'],
  ['2026-12-10T03:30:00.000Z', 'UTC', '10-12-2026'],
  ['2026-12-01T01:00:00.000Z', 'America/Santiago', '30-11-2026'],
])('formats instant %s in %s as %s', (timestamp, businessTimezone, expected) => {
  expect(formatBusinessInstantDate(timestamp, { businessTimezone })).toBe(expected)
})
