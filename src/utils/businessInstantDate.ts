import { resolveBusinessTimezone } from './businessTime.js'

type BusinessTimezone = string | { businessTimezone?: string | null } | null

export function businessInstantDateKey(
  value: string | Date | null | undefined,
  timezoneOrBusiness?: BusinessTimezone,
) {
  if (!value) return ''
  const date = value instanceof Date ? value : new Date(value)
  return Number.isFinite(date.getTime())
    ? date.toLocaleDateString('en-CA', { timeZone: resolveBusinessTimezone(timezoneOrBusiness) })
    : ''
}

export function formatBusinessInstantDate(
  value: string | Date | null | undefined,
  timezoneOrBusiness?: BusinessTimezone,
  options?: Intl.DateTimeFormatOptions,
) {
  if (!value) return ''
  const date = value instanceof Date ? value : new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  return date.toLocaleDateString('es-CL', {
    ...options,
    timeZone: resolveBusinessTimezone(timezoneOrBusiness),
  })
}
