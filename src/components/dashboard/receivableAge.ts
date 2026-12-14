import { businessInstantDateKey } from '../../utils/businessInstantDate'

export function filterByAge<T extends { createdAt: string }>(
  sales: T[],
  age: string,
  timeZone: string,
  today: string,
) {
  if (age === 'all') return sales
  const end = Date.parse(today)
  return sales.filter((sale) => {
    const days = (end - Date.parse(businessInstantDateKey(sale.createdAt, timeZone))) / 86400000
    if (age === 'recent') return days <= 30
    if (age === 'middle') return days > 30 && days <= 60
    return days > 60
  })
}
