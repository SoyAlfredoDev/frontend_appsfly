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
  [320, 740],
]) {
  test(`Nueva Venta mantiene los ítems y sus controles utilizables a ${width} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height })
    await mockOpticalStore(page)
    await page.goto('/sales/register')

    await expect(page.getByRole('heading', { name: 'Nueva Venta' })).toBeVisible()
    if (width < 768) {
      await expect(page.getByRole('button', { name: 'Abrir menú', exact: true })).toBeVisible()
    } else {
      await expect(page.getByRole('link', { name: 'Dashboard', exact: true })).toBeVisible()
    }
    const assistant = page
      .locator('#sale-register-assistant')
      .getByRole('button', { name: 'Abrir asistente' })
    await expect(assistant).toBeInViewport()

    await page.getByPlaceholder('Buscar cliente').fill('Camila')
    await page.getByRole('button', { name: /Camila Demo/ }).click()

    const addItem = page.getByRole('button', { name: 'Agregar ítem' })
    const catalog = page.getByRole('dialog', { name: 'Agregar producto o servicio' })
    const catalogSearch = catalog.getByRole('searchbox', { name: 'Buscar en el catálogo' })
    await addItem.click()
    await expect(catalogSearch).toBeFocused()
    await catalogSearch.fill('no hay coincidencias')
    await expect(catalog.getByRole('status')).toHaveText(
      'No se encontraron productos ni servicios.',
    )
    await catalogSearch.press('Escape')
    await expect(catalog).toBeHidden()
    await expect(addItem).toBeFocused()
    await expect(page.getByRole('article', { name: /^Ítem / })).toHaveCount(0)

    await addItem.click()
    await catalogSearch.fill(product.productSKU)
    await catalog.getByRole('button', { name: new RegExp(product.productName) }).click()

    await addItem.click()
    await catalogSearch.fill('calibracion')
    await catalog.getByRole('button', { name: new RegExp(service.serviceName) }).click()

    const firstItem = page.getByRole('article', { name: 'Ítem 1' })
    const productSelect = firstItem.getByRole('button', { name: product.productName, exact: true })
    const secondItem = page.getByRole('article', { name: 'Ítem 2' })
    await expect(
      secondItem.getByRole('button', { name: service.serviceName, exact: true }),
    ).toBeVisible()
    const productName = productSelect.getByText(product.productName, { exact: true })
    const nameLayout = await productName.evaluate((element) => {
      const frame = element.getBoundingClientRect()
      const range = document.createRange()
      range.selectNodeContents(element)
      const lines = Array.from(range.getClientRects())
      return {
        lineCount: lines.length,
        fits: lines.every(
          (line) => line.right <= frame.right + 1 && line.bottom <= frame.bottom + 1,
        ),
      }
    })
    expect(nameLayout.fits).toBe(true)
    if (width === 1280 || width < 768) expect(nameLayout.lineCount).toBeGreaterThan(1)

    await productSelect.click()
    const changeCatalog = page.getByRole('dialog', { name: 'Cambiar producto o servicio' })
    await expect(
      changeCatalog.getByRole('button', { name: new RegExp(product.productName) }),
    ).toHaveAttribute('aria-current', 'true')
    await changeCatalog.getByRole('button', { name: 'Cerrar catálogo' }).click()
    await expect(productSelect).toBeFocused()
    await firstItem.getByRole('button', { name: 'Aumentar cantidad' }).click()
    const quantity = firstItem.getByRole('spinbutton', { name: 'Cantidad' })
    const price = firstItem.getByRole('spinbutton', { name: 'Precio unitario' })
    await expect(quantity).toHaveValue('2')
    await expect(firstItem.getByText('$84.000', { exact: true })).toBeVisible()
    await expect(secondItem.getByText('$9.000', { exact: true })).toBeVisible()
    await expectNoOverlap(productSelect, quantity)
    await expectNoOverlap(quantity, price)

    if (width < 768) {
      const document = page.getByRole('combobox', { name: 'Tipo de comprobante' })
      await expect(document.getByRole('option', { name: 'Boleta', exact: true })).toBeDisabled()
      await expect(document.getByRole('option', { name: 'Factura', exact: true })).toBeDisabled()
      await document.selectOption('QUOTATION')
      await expect(page.getByRole('button', { name: 'Generar cotización' })).toBeVisible()
      await document.selectOption('RECEIPT')
      await expect(firstItem.getByRole('button', { name: product.productName })).toBeVisible()
    }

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
