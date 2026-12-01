import axios from './axios.js'

export type SaleCancellationResult = {
  saleCancelledAt: string
  saleCancellationReason?: string | null
  saleCreditNoteFolio?: number | null
  cancelledBy?: { userFirstName: string; userLastName: string } | null
}

export type SaleCancellationPreview = {
  cancelledAt: string | null
  cancellation?: SaleCancellationResult | null
  previewVersion?: string
  pending: number
  products: Array<{ detailId: string; name: string; sku: string | null; maxQuantity: number }>
  payments: Array<{
    paymentId: string
    paymentAmount: number
    paymentMethod: string
    createdAt: string
    refundedAt: string | null
  }>
  taxDocument: { documentType: string; folio: number | null } | null
  blockReason: string | null
}

export const getSaleCancellation = async (saleId: string) =>
  (await axios.get<SaleCancellationPreview>(`/sales/${encodeURIComponent(saleId)}/cancellation`))
    .data

export const cancelSale = async (
  saleId: string,
  input: {
    reason: string
    restock: Record<string, number>
    creditNoteFolio?: number
    previewVersion?: string
  },
) =>
  (
    await axios.post<SaleCancellationResult>(
      `/sales/${encodeURIComponent(saleId)}/cancellation`,
      input,
    )
  ).data

export const registerSaleRefund = async (saleId: string, paymentId: string) =>
  (
    await axios.post<{ refundedAt: string }>(`/sales/${encodeURIComponent(saleId)}/refunds`, {
      paymentId,
    })
  ).data
