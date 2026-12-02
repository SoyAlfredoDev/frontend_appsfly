import type { Worksheet } from 'exceljs'
import { triggerBlobDownload } from './downloadFile.js'

export type CustomerPurchaseRow = {
  firstName: string
  lastName: string
  phone: string | null
  purchaseDate: string
  workOrder: string | null
  amount: number
}

export type CustomerPurchaseReviewRow = CustomerPurchaseRow & { reason: string }

export type CustomerPurchasesReport = {
  reportType: 'customer-purchases'
  period: { startDate: string; endDate: string }
  includeWorkOrder: boolean
  rows: CustomerPurchaseRow[]
  review: CustomerPurchaseReviewRow[]
  excludedRepurchases: number
}

const columns = [
  { header: 'Nombre', key: 'firstName', width: 23 },
  { header: 'Apellido', key: 'lastName', width: 23 },
  { header: 'Teléfono', key: 'phone', width: 19, style: { numFmt: '@' } },
  { header: 'Fecha de compra', key: 'purchaseDate', width: 19, style: { numFmt: 'dd/mm/yyyy' } },
]
const workOrderColumn = { header: 'OT', key: 'workOrder', width: 18, style: { numFmt: '@' } }
const amountColumn = { header: 'Monto (CLP)', key: 'amount', width: 16, style: { numFmt: '#,##0' } }
const reasonColumn = {
  header: 'Qué confirmar',
  key: 'reason',
  width: 58,
  style: { alignment: { wrapText: true, vertical: 'middle' as const } },
}

function writeSheet(
  sheet: Worksheet,
  rows: CustomerPurchaseRow[] | CustomerPurchaseReviewRow[],
  includeWorkOrder: boolean,
  isReview: boolean,
) {
  sheet.columns = [
    ...columns,
    ...(includeWorkOrder ? [workOrderColumn] : []),
    amountColumn,
    ...(isReview ? [reasonColumn] : []),
  ]
  for (const row of rows) {
    sheet.addRow({ ...row, purchaseDate: new Date(`${row.purchaseDate}T00:00:00Z`) })
  }
  sheet.views = [{ state: 'frozen', ySplit: 1 }]
  const header = sheet.getRow(1)
  header.height = 22
  header.font = { bold: true, color: { argb: 'FF142C40' } }
  header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEAF1F5' } }
  header.alignment = { vertical: 'middle' }
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: sheet.rowCount, column: sheet.columnCount },
  }
}

export async function buildCustomerPurchasesWorkbook(report: CustomerPurchasesReport) {
  const { default: ExcelJS } = await import('exceljs')
  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'AppsFly'
  writeSheet(workbook.addWorksheet('Clientes'), report.rows, report.includeWorkOrder, false)
  if (report.review.length) {
    writeSheet(workbook.addWorksheet('Revisar'), report.review, report.includeWorkOrder, true)
  }
  return workbook.xlsx.writeBuffer()
}

export async function downloadCustomerPurchasesWorkbook(
  report: CustomerPurchasesReport,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted()
  const buffer = await buildCustomerPurchasesWorkbook(report)
  signal?.throwIfAborted()
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
  const { startDate, endDate } = report.period
  triggerBlobDownload(blob, `appsfly_clientes_${startDate}_${endDate}.xlsx`)
}
