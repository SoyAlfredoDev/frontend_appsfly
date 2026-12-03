import { expect, test, type Page } from '@playwright/test'
import ExcelJS from 'exceljs'
import type {
  CustomerPurchaseRow,
  CustomerPurchasesReport,
} from '../src/utils/customerPurchasesWorkbook'

const period = { startDate: '2025-01-01', endDate: '2025-12-31' }
const customer: CustomerPurchaseRow = {
  firstName: 'Andrea',
  lastName: 'Óptica QA',
  phone: '+56 900000001',
  purchaseDate: '2025-12-31',
  workOrder: '0042',
  amount: 55_000,
}
const repurchased = { ...customer, firstName: 'Camila', workOrder: '0021' }
const generalCustomer = {
  ...customer,
  firstName: 'Marcelo',
  lastName: 'Comercio QA',
  workOrder: null,
}

const tenantOptics = { id: 'qa-optics', name: 'Óptica QA', type: 'optics' }
const tenantGeneral = { id: 'qa-general', name: 'Comercio QA', type: 'general' }

async function selectReport(page: Page) {
  await page.getByRole('button', { name: /Clientes por compras/ }).click()
  await page.getByLabel('Desde', { exact: true }).fill(period.startDate)
  await page.getByLabel('Hasta', { exact: true }).fill(period.endDate)
}

async function downloadWorkbook(page: Page) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Descargar Excel' }).click(),
  ])
  expect(download.suggestedFilename()).toBe('appsfly_clientes_2025-01-01_2025-12-31.xlsx')
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.readFile(await download.path())
  return workbook
}

test.use({ serviceWorkers: 'block', reducedMotion: 'reduce' })

test('descarga las compras con ambos filtros y conserva el negocio de la sesión activa', async ({
  context,
  page,
}) => {
  const reportRequests: { businessId: string; excludeRepurchases: boolean }[] = []
  await context.route(/^https?:\/\/[^/]+\/api\//, async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const path = url.pathname.replace(/^\/api/, '')
    const isOptics = request.headers().authorization === 'Bearer qa-optics-session'
    const tenant = isOptics ? tenantOptics : tenantGeneral
    const userId = `${tenant.id}-admin`
    let data: unknown = []
    if (path === '/verify') data = { id: userId }
    else if (path === '/users/isSuperAdmin') data = { isSuperAdmin: false }
    else if (path === `/users/${userId}`) data = { userId, userFirstName: 'QA' }
    else if (path === '/userBusiness') {
      data = [{ userBusinessBusinessId: tenant.id, userBusinessRole: 'ADMIN' }]
    } else if (path.startsWith('/subscriptions/')) {
      data = [{ subscriptionStatus: 'ACTIVE', subscriptionEndDate: '2100-01-01' }]
    } else if (path === `/business/${tenant.id}`) {
      data = { businessId: tenant.id, businessName: tenant.name, businessType: tenant.type }
    } else if (path === '/reports/customer-purchases') {
      const businessId = request.headers()['x-appsfly-business-id']
      expect(businessId).toBe(tenant.id)
      expect(url.searchParams.get('startDate')).toBe(period.startDate)
      expect(url.searchParams.get('endDate')).toBe(period.endDate)
      const excludeRepurchases = url.searchParams.get('excludeRepurchases') === 'true'
      reportRequests.push({ businessId, excludeRepurchases })
      data = {
        reportType: 'customer-purchases',
        period,
        includeWorkOrder: isOptics,
        rows: isOptics
          ? excludeRepurchases
            ? [customer]
            : [customer, repurchased]
          : [generalCustomer],
        review: [],
        excludedRepurchases: isOptics && excludeRepurchases ? 1 : 0,
      } satisfies CustomerPurchasesReport
    }
    await route.fulfill({ status: 200, json: data })
  })

  await page.goto('/login')
  await page.evaluate(() => localStorage.setItem('token', 'qa-optics-session'))
  await page.goto('/reports')
  await selectReport(page)

  const allPurchases = (await downloadWorkbook(page)).getWorksheet('Clientes')!
  expect(allPurchases.rowCount).toBe(3)
  expect(allPurchases.getCell('C2').value).toBe(customer.phone)
  expect(allPurchases.getCell('E2').value).toBe(customer.workOrder)
  expect(allPurchases.getCell('A3').value).toBe(repurchased.firstName)

  await page.getByRole('checkbox', { name: /Excluir clientes que volvieron a comprar/ }).check()
  await expect(page.getByText(repurchased.firstName)).toHaveCount(0)
  const withoutRepurchases = (await downloadWorkbook(page)).getWorksheet('Clientes')!
  expect(withoutRepurchases.rowCount).toBe(2)
  expect(withoutRepurchases.getCell('A2').value).toBe(customer.firstName)
  await expect(page.getByText(customer.firstName)).toBeVisible()

  const otherTab = await context.newPage()
  await otherTab.goto('/login')
  await Promise.all([
    page.waitForEvent('load'),
    otherTab.evaluate(() => localStorage.setItem('token', 'qa-general-session')),
  ])
  await expect
    .poll(() => page.evaluate(() => sessionStorage.getItem('appsfly_business_id')))
    .toBe(tenantGeneral.id)
  await expect(page.getByText(customer.firstName)).toHaveCount(0)

  await selectReport(page)
  const otherPurchases = (await downloadWorkbook(page)).getWorksheet('Clientes')!
  expect(otherPurchases.rowCount).toBe(2)
  expect(otherPurchases.getCell('A2').value).toBe(generalCustomer.firstName)
  expect(otherPurchases.getCell('E1').value).toBe('Monto (CLP)')
  expect(reportRequests).toEqual([
    { businessId: tenantOptics.id, excludeRepurchases: false },
    { businessId: tenantOptics.id, excludeRepurchases: true },
    { businessId: tenantGeneral.id, excludeRepurchases: false },
  ])
})
