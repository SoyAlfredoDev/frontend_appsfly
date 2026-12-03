import { expect, test } from '@playwright/test'

test.use({ serviceWorkers: 'block', reducedMotion: 'reduce', locale: 'es-CL' })

const product = {
  id: 'demo-product',
  kind: 'product',
  name: 'Cristal multifocal con filtro azul',
  sku: 'CR-001',
} as const
const service = {
  id: 'demo-service',
  kind: 'service',
  name: 'Ajuste y calibración de montura',
  sku: 'SV-001',
} as const

test('consulta un producto por fechas, conserva totales al paginar y cambia a un servicio', async ({
  page,
}) => {
  const businessId = 'qa-optics'
  const requests: URLSearchParams[] = []
  await page.addInitScript(() => localStorage.setItem('token', 'qa-item-report-session'))
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    async (route) => {
      const url = new URL(route.request().url())
      const path = url.pathname
      let data: unknown = []
      if (path === '/api/verify') data = { id: 'qa-admin' }
      else if (path === '/api/users/isSuperAdmin') data = { isSuperAdmin: false }
      else if (path === '/api/users/qa-admin')
        data = { userId: 'qa-admin', userFirstName: 'Equipo' }
      else if (path === '/api/userBusiness')
        data = [{ userBusinessBusinessId: businessId, userBusinessRole: 'ADMIN' }]
      else if (path.startsWith('/api/subscriptions/'))
        data = [{ subscriptionStatus: 'ACTIVE', subscriptionEndDate: '2100-01-01' }]
      else if (path === `/api/business/${businessId}`)
        data = { businessId, businessName: 'Óptica Demo', businessType: 'optics' }
      else if (path === '/api/reports/item-sales/catalog')
        data = {
          items: [product, service].filter((item) =>
            item.sku.toLowerCase().includes(url.searchParams.get('q')?.toLowerCase() ?? ''),
          ),
          hasMore: false,
        }
      else if (path === '/api/reports/item-sales') {
        requests.push(url.searchParams)
        const item = url.searchParams.get('itemKind') === 'product' ? product : service
        const pageNumber = Number(url.searchParams.get('page'))
        expect(route.request().headers()['x-appsfly-business-id']).toBe(businessId)
        data = {
          reportType: 'item-sales',
          item,
          period: { startDate: '2026-12-01', endDate: '2026-12-02', timeZone: 'America/Santiago' },
          totals:
            item === product
              ? { saleCount: 26, quantity: 54, amount: 112000 }
              : {
                  saleCount: 0,
                  quantity: 0,
                  amount: 0,
                },
          pagination: { page: pageNumber, totalPages: item === product ? 2 : 1 },
          rows:
            item === product
              ? [
                  {
                    saleId: pageNumber === 1 ? 'sale-26' : 'sale-01',
                    saleNumber: pageNumber === 1 ? 'V-026' : 'V-001',
                    createdAt: '2026-12-03T00:00:00.000Z',
                    quantity: 3,
                    amount: 27000,
                  },
                ]
              : [],
        }
      }
      await route.fulfill({ json: data })
    },
  )

  await page.goto('/reports')
  await page.getByRole('button', { name: /Ventas por producto o servicio/ }).click()
  const start = page.getByLabel('Fecha de inicio')
  const end = page.getByLabel('Fecha de fin')
  const search = page.getByRole('searchbox', { name: 'Producto o servicio' })
  const generate = page.getByRole('button', { name: 'Ver reporte' })
  await start.fill('2026-12-03')
  await end.fill('2026-12-02')
  await search.fill('CR-001')
  await page.getByRole('button', { name: /Cristal multifocal/ }).click()
  await generate.click()
  await expect(page.getByRole('alert')).toHaveText(/La fecha de inicio/)
  expect(requests).toHaveLength(0)

  await start.fill('2026-12-01')
  await generate.click()
  const result = page.getByRole('region', { name: 'Resultado del reporte por producto o servicio' })
  await expect(result.getByText('Unidades vendidas', { exact: true })).toBeVisible()
  await expect(result.getByText('54', { exact: true })).toBeVisible()
  await expect(result.getByText('$112.000', { exact: true })).toBeVisible()
  const firstSale = result.getByRole('row', { name: /V-026/ })
  await expect(firstSale.getByRole('link')).toHaveAttribute('href', '/sales/view/sale-26')
  await expect(firstSale).toContainText('02-12-2026')
  expect(Object.fromEntries(requests[0])).toEqual({
    startDate: '2026-12-01',
    endDate: '2026-12-02',
    itemId: 'demo-product',
    itemKind: 'product',
    page: '1',
  })

  await page.setViewportSize({ width: 390, height: 844 })
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  await expect(firstSale).toBeVisible()

  await result.getByRole('button', { name: 'Siguiente' }).click()
  await expect(result.getByRole('link', { name: 'V-001' })).toBeVisible()
  await expect(result.getByText('$112.000', { exact: true })).toBeVisible()

  await page.getByRole('button', { name: 'Cambiar' }).click()
  await expect(result).toHaveCount(0)
  await search.fill('SV-001')
  await page.getByRole('button', { name: /Ajuste y calibración/ }).click()
  await generate.click()
  await expect(result.getByText(/No se registraron ventas/)).toBeVisible()
  expect(requests.at(-1)?.get('itemKind')).toBe('service')
})
