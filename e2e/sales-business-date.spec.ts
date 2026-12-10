import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

test.use({ timezoneId: 'UTC', locale: 'es-CL', serviceWorkers: 'block', reducedMotion: 'reduce' })

test('la venta nocturna conserva su fecha en el dashboard, historial, detalle y reporte', async ({
  page,
}) => {
  const business = {
    businessId: 'qa-optics',
    businessName: 'Óptica de prueba',
    businessType: 'optics',
    businessTimezone: 'America/Santiago',
  }
  const sale = {
    saleId: 'night-sale',
    saleNumber: 'V-0123',
    saleCustomerId: 'qa-customer',
    createdAt: '2026-12-10T02:05:03.216Z',
    saleDate: '10-12-2026',
    saleTotal: 20000,
    saleTotalPayments: 20000,
    salePendingAmount: 0,
    customer: { customerFirstName: 'Cliente', customerLastName: 'Demo' },
    user: { userFirstName: 'Vendedor', userLastName: 'Demo' },
  }
  await page.addInitScript(() => localStorage.setItem('token', 'qa-sale-timezone'))
  await page.route(/^https?:\/\/[^/]+\/api\//, async (route) => {
    const path = new URL(route.request().url()).pathname.replace(/^\/api/, '')
    let data: unknown = []
    if (path === '/verify') data = { id: 'qa-admin' }
    else if (path === '/users/isSuperAdmin') data = { isSuperAdmin: false }
    else if (path === '/users/qa-admin') data = { userId: 'qa-admin', userFirstName: 'QA' }
    else if (path === '/userBusiness') {
      data = [{ userBusinessBusinessId: business.businessId, userBusinessRole: 'ADMIN' }]
    } else if (path.startsWith('/subscriptions/')) {
      data = [{ subscriptionStatus: 'ACTIVE', subscriptionEndDate: '2100-01-01' }]
    } else if (path === `/business/${business.businessId}`) data = business
    else if (path === '/sales/monthNow') data = { saleTotal: sale.saleTotal }
    else if (path === '/sales/dashboard/month' || path === '/sales/customer/qa-customer') {
      data = [sale]
    } else if (path === '/sales') {
      data = { rows: [sale], pagination: { total: 1, currentPage: 1, limit: 50, pages: 1 } }
    } else if (path === `/sales/${sale.saleId}`) data = sale
    else if (path === '/customers/qa-customer') {
      data = { ...sale.customer, customerId: sale.saleCustomerId }
    } else if (path === `/payments/${sale.saleId}` || path === '/payments/customer/qa-customer') {
      data = [
        {
          paymentId: 'qa-payment',
          paymentMethod: '3',
          paymentAmount: sale.saleTotalPayments,
          createdAt: sale.createdAt,
        },
      ]
    } else if (path === '/reports/monthly-sales') {
      data = {
        reportType: 'monthly-sales',
        period: { month: 12, year: 2026 },
        summary: {
          totalSales: sale.saleTotal,
          totalPending: 0,
          totalPaid: 20000,
          transactionCount: 1,
        },
        rows: [
          {
            id: sale.saleId,
            number: sale.saleNumber,
            date: sale.createdAt,
            customer: 'Cliente Demo',
            total: sale.saleTotal,
            paid: sale.saleTotalPayments,
            pending: 0,
          },
        ],
      }
    } else if (path === '/transactions/summary') {
      data = { month: 11, year: 2026, totalInMonth: 20000 }
    } else if (path === '/transactions') {
      data = [
        {
          transactionId: 'before-local-month',
          transactionDescription: 'Cobro de noviembre',
          transactionType: 'PAYMENT',
          transactionMethod: '3',
          transactionNewValue: { amount: 20000, direction: 'IN' },
          createdAt: '2026-12-01T00:00:00Z',
        },
        {
          transactionId: 'after-local-month',
          transactionDescription: 'Cobro de diciembre',
          transactionType: 'PAYMENT',
          transactionMethod: '3',
          transactionNewValue: { amount: 20000, direction: 'IN' },
          createdAt: '2026-12-01T03:00:00Z',
        },
      ]
    }
    await route.fulfill({ json: data })
  })

  await page.goto('/dashboard')
  await page.getByRole('button', { name: /^Ventas del Mes\b/i }).click()
  const monthlyList = page.getByRole('dialog', { name: 'Ventas del mes' })
  const expectedDate = '09-12-2026'
  const saleRow = monthlyList.getByRole('row').filter({ hasText: sale.saleNumber })
  await expect(saleRow).toContainText(expectedDate)
  await saleRow.getByRole('button', { name: 'Ver detalle' }).click()
  await expect(page.getByRole('heading', { name: /Detalle de Venta/ })).toBeVisible()
  await expect(page.getByText(expectedDate, { exact: true })).toHaveCount(2)

  await page.goto('/sales')
  await expect(page.getByRole('row').filter({ hasText: sale.saleNumber })).toContainText(
    expectedDate,
  )
  await page.goto('/customers/qa-customer')
  await expect(page.getByText(expectedDate, { exact: true })).toHaveCount(2)

  await page.goto('/reports')
  await page.getByRole('button', { name: /Ventas del Mes/ }).click()
  await page.getByRole('button', { name: 'Ver reporte' }).click()
  await expect(page.getByRole('row').filter({ hasText: sale.saleNumber })).toContainText(
    expectedDate,
  )
  await page.getByText('Excel (CSV)', { exact: true }).click()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Descargar CSV' }).click(),
  ])
  const csv = await readFile(await download.path(), 'utf8')
  expect(csv).toContain(`${expectedDate},${sale.saleNumber},Cliente Demo`)

  await page.clock.setFixedTime(new Date('2026-12-01T02:30:00Z'))
  await page.goto('/transactions')
  await expect(page.getByText('Cobro de noviembre')).toBeVisible()
  await page.getByRole('button', { name: /Total entradas mes/ }).click()
  const entries = page.getByRole('dialog', { name: 'Entradas del mes' })
  await expect(entries.getByText(/Noviembre 2026/)).toBeVisible()
  await expect(entries.getByRole('row', { name: /Cobro de noviembre/ })).toContainText('30-11-2026')
  await expect(entries.getByText('Cobro de diciembre')).toHaveCount(0)

  await page.goto('/sales/register')
  await expect(page.getByRole('heading', { name: 'Nueva Venta' })).toBeVisible()
  await expect(
    page.getByText('30 de noviembre de 2026', { exact: true }).filter({ visible: true }),
  ).toBeVisible()
})
