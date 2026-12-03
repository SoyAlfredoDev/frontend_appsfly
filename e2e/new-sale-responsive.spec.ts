import { expect, test, type Locator, type Page } from '@playwright/test'

const customer = {
  customerId: 'qa-customer',
  customerFirstName: 'Camila',
  customerLastName: 'Demo',
  customerEmail: 'camila@example.invalid',
}
const product = {
  productId: 'qa-crystal',
  productName: 'Cristal multifocal fotocromático con antirreflejo premium y protección UV',
  productSKU: 'CR-MF-PREM-042',
  productPrice: 42000,
  productPriceFixed: true,
  productStock: 12,
}
const service = {
  serviceId: 'qa-adjustment',
  serviceName: 'Ajuste y calibración de montura',
  serviceSKU: 'SV-CAL-01',
  servicePrice: 9000,
  servicePriceFixed: false,
}

async function mockOpticalStore(page: Page) {
  const businessId = 'qa-optics'
  await page.addInitScript(() => localStorage.setItem('token', 'qa-new-sale-session'))
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    async (route) => {
      const request = route.request()
      const path = new URL(request.url()).pathname.replace(/^\/api/, '')
      expect(request.method()).toBe('GET')

      let data: unknown = []
      if (path === '/verify') data = { id: 'qa-owner' }
      else if (path === '/users/isSuperAdmin') data = { isSuperAdmin: false }
      else if (path === '/users/qa-owner')
        data = { userId: 'qa-owner', userFirstName: 'Vendedora QA' }
      else if (path === '/userBusiness')
        data = [{ userBusinessBusinessId: businessId, userBusinessRole: 'ADMIN' }]
      else if (path.startsWith('/subscriptions/'))
        data = [{ subscriptionStatus: 'ACTIVE', subscriptionEndDate: '2100-01-01' }]
      else if (path === `/business/${businessId}`)
        data = { businessId, businessName: 'Óptica Demo', businessType: 'optics' }
      else if (path === '/customers') data = [customer]
      else if (path === '/products') data = [product]
      else if (path === '/services') data = [service]
      else if (path === '/dailySales/closure-status') data = { blocked: false }
      else if (path === '/assistant/status') data = { canAccess: true, enabled: true }

      await route.fulfill({ status: 200, json: data })
    },
  )
}

async function expectNoOverlap(first: Locator, second: Locator) {
  const a = await first.boundingBox()
  const b = await second.boundingBox()
  expect(a).not.toBeNull()
  expect(b).not.toBeNull()
  if (!a || !b) return

  const xOverlap = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)
  const yOverlap = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
  expect(Math.min(xOverlap, yOverlap)).toBeLessThanOrEqual(0)
}

test.use({ locale: 'es-CL', reducedMotion: 'reduce', serviceWorkers: 'block' })

for (const [width, height] of [
  [1710, 1056],
  [1280, 800],
  [1024, 768],
  [768, 768],
  [390, 844],
]) {
  test(`Nueva Venta mantiene los ítems y sus controles utilizables a ${width} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height })
    await mockOpticalStore(page)
    await page.goto('/sales/register')

    await expect(page.getByRole('heading', { name: 'Nueva Venta' })).toBeVisible()
    if (width === 390) {
      await expect(page.getByRole('button', { name: 'Abrir menú', exact: true })).toBeVisible()
    } else {
      await expect(page.getByRole('link', { name: 'Dashboard', exact: true })).toBeVisible()
    }
    const assistant = page
      .locator('#sale-register-assistant')
      .getByRole('button', { name: 'Abrir asistente' })
    await expect(assistant).toBeInViewport()

    await page.getByPlaceholder('Buscar por nombre, RUT, teléfono o correo...').fill('Camila')
    await page.getByRole('button', { name: /Camila Demo/ }).click()

    const firstItem = page.getByRole('article', { name: 'Ítem 1' })
    const productSelect = firstItem.getByRole('combobox', { name: 'Producto o servicio' })
    await productSelect.selectOption(product.productId)
    await expect(firstItem.getByText(product.productName, { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Agregar ítem' }).click()
    const secondItem = page.getByRole('article', { name: 'Ítem 2' })
    const serviceSelect = secondItem.getByRole('combobox', { name: 'Producto o servicio' })
    await expect(serviceSelect).toBeFocused()
    await serviceSelect.selectOption(service.serviceId)
    await firstItem.getByRole('button', { name: 'Aumentar cantidad' }).click()
    const quantity = firstItem.getByRole('spinbutton', { name: 'Cantidad' })
    const price = firstItem.getByRole('spinbutton', { name: 'Precio unitario' })
    await expect(quantity).toHaveValue('2')
    await expect(firstItem.getByText('$84.000', { exact: true })).toBeVisible()
    await expect(secondItem.getByText('$9.000', { exact: true })).toBeVisible()
    await expectNoOverlap(productSelect, quantity)
    await expectNoOverlap(quantity, price)

    const comments = page.getByRole('textbox', { name: 'Comentarios' })
    const commentsToggle = page.getByText('Comentarios', { exact: true })
    await expect(comments).toBeHidden()
    await commentsToggle.click()
    await comments.fill('Entregar el viernes.')
    await commentsToggle.click()
    await commentsToggle.click()
    await expect(comments).toHaveValue('Entregar el viernes.')
    await commentsToggle.click()

    const finish = page.getByRole('button', { name: /^Finalizar(?: venta)?$/i })
    const method = page.getByRole('combobox', { name: 'Método de pago' })
    const amount = page.getByRole('spinbutton', { name: 'Monto del pago' })
    await expect(finish).toBeDisabled()
    await method.selectOption({ label: 'Efectivo' })
    await expect(amount).toHaveValue('93000')
    await expectNoOverlap(method, amount)
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)

    await expect(finish).toBeEnabled()
    await expect(finish).toBeInViewport({ ratio: 1 })
    await expectNoOverlap(assistant, finish)
    await finish.click()
    await expect(page.getByRole('button', { name: 'Confirmar venta', exact: true })).toBeVisible()
  })
}
