import ExcelJS from 'exceljs'
import { describe, expect, it } from 'vitest'
import {
  buildCustomerPurchasesWorkbook,
  downloadCustomerPurchasesWorkbook,
  type CustomerPurchasesReport,
} from './customerPurchasesWorkbook'

const purchase = {
  firstName: '=1+1',
  lastName: 'Pérez',
  phone: '+56 987654321',
  purchaseDate: '2025-12-31',
  workOrder: '00123',
  amount: 35000,
}
const report: CustomerPurchasesReport = {
  reportType: 'customer-purchases',
  period: { startDate: '2025-01-01', endDate: '2025-12-31' },
  includeWorkOrder: true,
  rows: [purchase],
  review: [{ ...purchase, firstName: 'Ficha pendiente', reason: 'RUT compartido' }],
  excludedRepurchases: 1,
}

describe('customer purchases Excel export', () => {
  it('preserves phone, OT and names as text, types dates and amounts, and isolates review rows', async () => {
    const book = new ExcelJS.Workbook()
    await book.xlsx.load(await buildCustomerPurchasesWorkbook(report))
    const customers = book.getWorksheet('Clientes')!
    expect(customers.getRow(2).values).toEqual([
      ,
      '=1+1',
      'Pérez',
      '+56 987654321',
      new Date('2025-12-31T00:00:00Z'),
      '00123',
      35000,
    ])
    expect(customers.getCell('A2').type).toBe(ExcelJS.ValueType.String)
    expect(customers.rowCount).toBe(2)
    expect(book.getWorksheet('Revisar')?.getCell('A2').value).toBe('Ficha pendiente')
    expect(book.getWorksheet('Revisar')?.getCell('G2').value).toBe('RUT compartido')
  })

  it('omits the OT column for other rubros and retains headers for an empty report', async () => {
    const book = new ExcelJS.Workbook()
    await book.xlsx.load(
      await buildCustomerPurchasesWorkbook({
        ...report,
        includeWorkOrder: false,
        rows: [],
        review: [],
      }),
    )
    const customers = book.getWorksheet('Clientes')!
    expect(customers.getRow(1).values).toEqual([
      ,
      'Nombre',
      'Apellido',
      'Teléfono',
      'Fecha de compra',
      'Monto (CLP)',
    ])
    expect(customers.rowCount).toBe(1)
    expect(book.worksheets).toHaveLength(1)
  })

  it('cancels the download when the report is invalidated while creating the workbook', async () => {
    const controller = new AbortController()
    const downloading = downloadCustomerPurchasesWorkbook(report, controller.signal)
    controller.abort()
    await expect(downloading).rejects.toMatchObject({ name: 'AbortError' })
  })
})
