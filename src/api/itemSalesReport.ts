import axios from './axios.js'

export type ReportItem = {
  id: string
  kind: 'product' | 'service'
  name: string
  sku: string
}

export type ItemSalesCatalog = {
  items: ReportItem[]
  hasMore: boolean
}

export type ItemSalesPeriod = { startDate: string; endDate: string }

export type ItemSalesResult = {
  reportType: 'item-sales'
  item: ReportItem
  period: ItemSalesPeriod & { timeZone: string }
  totals: { saleCount: number; quantity: number; amount: number }
  pagination: { page: number; totalPages: number }
  rows: {
    saleId: string
    saleNumber: string | null
    saleChannel?: string
    createdAt: string
    quantity: number
    amount: number
  }[]
}

export async function searchItemSalesCatalog(query: string, signal: AbortSignal) {
  const response = await axios.get<ItemSalesCatalog>('/reports/item-sales/catalog', {
    params: { q: query },
    signal,
  })
  return response.data
}

export async function fetchItemSalesReport(
  item: ReportItem,
  period: ItemSalesPeriod & { channel?: string },
  page: number,
  signal: AbortSignal,
) {
  const response = await axios.get<ItemSalesResult>('/reports/item-sales', {
    params: { ...period, itemId: item.id, itemKind: item.kind, page },
    signal,
  })
  return response.data
}
