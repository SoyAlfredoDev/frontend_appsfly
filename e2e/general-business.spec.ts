import { expect, test, type Page } from '@playwright/test'

async function addSaleItem(page: Page, sku: string) {
  await page.getByRole('button', { name: 'Agregar ítem', exact: true }).click()
  const catalog = page.getByRole('dialog', { name: 'Agregar producto o servicio' })
  await catalog.getByRole('searchbox', { name: 'Buscar en el catálogo' }).fill(sku)
  await catalog.getByRole('button', { name: new RegExp(`SKU ${sku}$`) }).click()
}

async function mockBusiness(
  page: Page,
  businessType: 'general' | 'optics' | 'clothing_store' | 'hardware_store',
) {
  const businessId = `qa-${businessType}`
  const customer = { customerId: 'customer-a', customerFirstName: 'Ana', customerLastName: 'Pérez' }
  const sale = {
    saleId: 'sale-a',
    saleNumber: 'a00001',
    saleCustomerId: customer.customerId,
    createdAt: '2025-01-02T18:00:00.000Z',
    saleTotal: 30000,
    saleTotalPayments: 10000,
    salePendingAmount: 20000,
    saleCancelledAt: null as string | null,
    saleCancellationReason: '',
    customerPendingAmount: 20000,
    customer,
  }
  const clothingStock = ['M', 'L'].map((talla, index) => ({
    productId: `pol-${talla}`,
    productName: `Polera · Talla ${talla} · Color negro`,
    modelName: 'Polera',
    productSKU: `POL-${talla}`,
    productPrice: 12000,
    productPriceFixed: true,
    productStock: index + 2,
    quantityOnHand: index + 2,
    variantOptions: { talla, color: 'negro' },
  }))
  const hardwareCategory = {
    categoryId: 'tornilleria',
    categoryName: 'Tornillería',
    allowedFor: 'PRODUCTS',
    attributes: [
      {
        categoryAttributeId: 'largo',
        attributeKey: 'largo_mm',
        attributeLabel: 'Largo (mm)',
        dataType: 'NUMBER',
        isRequired: false,
        isVisible: true,
      },
      {
        categoryAttributeId: 'material',
        attributeKey: 'material',
        attributeLabel: 'Material',
        dataType: 'TEXT',
        isRequired: false,
        isVisible: true,
      },
    ],
  }
  const paymentRows = [
    { paymentId: 'payment-1', paymentMethod: '2', paymentAmount: 10000, createdAt: sale.createdAt },
  ]
  let refundedAt: string | null = null
  await page.addInitScript(() => localStorage.setItem('token', 'qa-business-session'))
  await page.route((url) => url.pathname.startsWith('/api/'), async (route) => {
    const path = new URL(route.request().url()).pathname.replace(/^\/api/, '')
    let data: unknown = []
    if (path === '/verify') data = { id: 'qa-owner' }
    else if (path === '/users/isSuperAdmin') data = { isSuperAdmin: false }
    else if (path.startsWith('/users/')) data = { userId: 'qa-owner', userFirstName: 'Dueña' }
    else if (path === '/userBusiness')
      data = [{ userBusinessBusinessId: businessId, userBusinessRole: 'ADMIN' }]
    else if (path.startsWith('/subscriptions/'))
      data = [{ subscriptionStatus: 'ACTIVE', subscriptionEndDate: '2100-01-01' }]
    else if (path === `/business/${businessId}`)
      data = { businessId, businessName: 'Local QA', businessType, businessAllowCreditSales: true }
    else if (path === '/customers') {
      expect(route.request().method()).toBe('GET')
      data = [customer]
    } else if (path === '/categories')
      data =
        businessType === 'hardware_store'
          ? [hardwareCategory]
          : [{ categoryId: 'ropa', categoryName: 'Ropa', allowedFor: 'PRODUCTS' }]
    else if (path === '/categories/tornilleria' && route.request().method() === 'PUT') {
      expect(route.request().postDataJSON()).toEqual({ categoryName: 'Tornillos' })
      hardwareCategory.categoryName = 'Tornillos'
      data = hardwareCategory
    } else if (
      path === '/categories/tornilleria/attributes/material' &&
      route.request().method() === 'PUT'
    ) {
      expect(route.request().postDataJSON()).toEqual({
        attributeLabel: 'Material base',
        isRequired: false,
        optionsJson: null,
      })
      hardwareCategory.attributes[1].attributeLabel = 'Material base'
      data = hardwareCategory.attributes[1]
    } else if (
      path === '/products' &&
      route.request().method() === 'POST' &&
      businessType === 'hardware_store'
    ) {
      expect(route.request().postDataJSON()).toMatchObject({
        categoryId: 'tornilleria',
        name: 'Tornillo',
        sku: 'TOR-1',
        attributes: { largo_mm: '12.5' },
      })
      data = { product: { productId: 'product-a', productName: 'Tornillo' } }
    } else if (path === '/products')
      data =
        businessType === 'clothing_store'
          ? clothingStock
          : [
              {
                productId: 'product-a',
                productName: businessType === 'hardware_store' ? 'Tornillo' : 'Cuaderno',
                productSKU: businessType === 'hardware_store' ? 'TOR-1' : 'CUAD-1',
                productPrice: 12000,
                productPriceFixed: true,
                productStock: 2,
              },
            ]
    else if (path === '/products/variants/bulk' && route.request().method() === 'POST') {
      expect(route.request().postDataJSON()).toMatchObject({
        parent: { name: 'Polera', sku: 'POL', categoryId: 'ropa', price: 12000 },
        variants: [
          { sku: 'POL-M', options: { talla: 'M', color: 'Negro' }, initialStock: 2 },
          { sku: 'POL-L', options: { talla: 'L', color: 'Negro' }, initialStock: 3 },
        ],
      })
      data = { createdCount: 2, skippedCount: 0 }
    } else if (path === '/dailySales/closure-status') data = { blocked: false }
    else if (path === '/sales/general' && route.request().method() === 'POST') {
      const input = route.request().postDataJSON()
      const itemId = businessType === 'clothing_store' ? 'pol-M' : 'product-a'
      expect(input).toMatchObject({
        customerId: customer.customerId,
        documentType: 'RECEIPT',
        lines: [{ itemId, type: 'PRODUCT', quantity: 1, price: 12000 }],
        payments: [],
      })
      if (businessType === 'clothing_store') {
        clothingStock[0].quantityOnHand -= 1
        clothingStock[0].productStock -= 1
      }
      data = { sale: { saleId: input.saleId, saleNumber: 'a00002' } }
    } else if (path === '/inventory/summary')
      data = { totalSku: 1, totalUnits: 2, totalValuation: 20000 }
    else if (path === '/inventory/stock')
      data =
        businessType === 'clothing_store'
          ? clothingStock
          : [
              {
                productId: 'product-a',
                productName: businessType === 'hardware_store' ? 'Tornillo' : 'Cuaderno',
                productSKU: businessType === 'hardware_store' ? 'TOR-1' : 'CUAD-1',
                quantityOnHand: 2,
              },
            ]
    else if (path === '/inventory/movements')
      data = { rows: [], pagination: { total: 0, pages: 1 } }
    else if (path === '/sales/receivables') {
      expect(route.request().headers()['x-appsfly-business-id']).toBe(businessId)
      data = {
        rows: sale.salePendingAmount ? [sale] : [],
        totalPending: sale.salePendingAmount,
        pagination: { total: Number(sale.salePendingAmount > 0), pages: 1 },
      }
    } else if (path === '/sales/sale-a/cancellation') {
      if (route.request().method() === 'POST') {
        expect(route.request().postDataJSON()).toEqual({ reason: 'Venta duplicada', restock: {} })
        sale.saleCancelledAt = new Date().toISOString()
        sale.saleCancellationReason = 'Venta duplicada'
        sale.salePendingAmount = 0
        data = { saleCancelledAt: sale.saleCancelledAt }
      } else {
        data = {
          cancelledAt: sale.saleCancelledAt,
          pending: sale.salePendingAmount,
          products: [],
          payments: paymentRows.map((payment) => ({ ...payment, refundedAt })),
          blockReason: null,
          taxDocument: null,
        }
      }
    } else if (path === '/sales/sale-a/refunds') {
      expect(route.request().postDataJSON()).toEqual({ paymentId: 'payment-1' })
      refundedAt = new Date().toISOString()
      data = { refundedAt }
    } else if (path === '/sales/sale-a') data = sale
    else if (path === '/saleDetails/sale-a') data = []
    else if (path === '/payments/sale-a') data = paymentRows
    else if (path === '/payments' && route.request().method() === 'POST') {
      const input = route.request().postDataJSON()
      expect(input).toMatchObject({ saleId: sale.saleId, paymentMethod: '2', paymentAmount: 20000 })
      sale.saleTotalPayments += input.paymentAmount
      sale.salePendingAmount -= input.paymentAmount
      paymentRows.push({ ...input, createdAt: sale.createdAt })
      data = { payment: input }
    } else if (path === '/work-orders') {
      data = [
        {
          workOrderId: 'optics-order',
          workOrderNumber: 'OT-QA-1',
          workOrderStatus: 'PENDING',
          customer,
        },
      ]
    }
    await route.fulfill({ status: 200, json: data })
  })
}

for (const businessType of ['general', 'hardware_store'] as const) {
  test(`${businessType} muestra clientes, stock y cobranza de una venta anterior`, async ({
    page,
  }) => {
    await mockBusiness(page, businessType)
    await page.goto('/customers')
    await expect(page.getByText('Ana Pérez')).toBeVisible()
    await expect(page.getByRole('link', { name: 'Ventas', exact: true })).toBeVisible()
    await page.getByRole('link', { name: 'Inventario', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Control de Inventario' })).toBeVisible()
    await expect(
      page.getByText(businessType === 'hardware_store' ? 'Tornillo' : 'Cuaderno'),
    ).toBeVisible()

    await page.getByRole('link', { name: 'Cuentas por cobrar', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Cuentas por cobrar' })).toBeVisible()
    await expect(page.getByRole('row').filter({ hasText: 'Ana Pérez' })).toContainText('20.000')
    await page.getByRole('link', { name: 'Ver y abonar venta a00001' }).click()
    await page.getByRole('button', { name: 'Abonar', exact: true }).click()
    await page.getByRole('button', { name: 'Efectivo', exact: true }).click()
    await page.getByRole('button', { name: 'Confirmar Pago' }).click()
    await expect(page.getByRole('button', { name: 'Abonar', exact: true })).toHaveCount(0)
    await page.getByRole('link', { name: 'Cuentas por cobrar', exact: true }).click()
    await expect(page.getByText('No hay ventas con saldo pendiente.')).toBeVisible()

    await page.goto('/work-orders')
    await expect(page.getByRole('heading', { name: 'Acceso restringido' })).toBeVisible()
  })

  test(`${businessType} registra una venta con saldo por cobrar`, async ({ page }) => {
    await mockBusiness(page, businessType)
    await page.goto('/sales/register')
    await page.getByRole('textbox', { name: 'Buscar cliente' }).fill('Ana')
    await page.getByRole('button', { name: /Ana Pérez/ }).click()
    await addSaleItem(page, businessType === 'hardware_store' ? 'TOR-1' : 'CUAD-1')
    await page.getByRole('button', { name: /^Finalizar(?: venta)?$/ }).click()
    const saved = page.waitForResponse(
      (response) => new URL(response.url()).pathname === '/api/sales/general',
    )
    await page.getByRole('button', { name: 'Confirmar venta', exact: true }).click()
    expect((await saved).ok()).toBe(true)
    await expect(page.getByText('La venta se registró correctamente.')).toBeVisible()
  })
}

test('óptica conserva su navegación y la consulta de órdenes de trabajo', async ({ page }) => {
  await mockBusiness(page, 'optics')
  await page.goto('/work-orders')
  await expect(page.getByRole('heading', { name: 'Órdenes de Trabajo', exact: true })).toBeVisible()
  await expect(page.getByText('OT-QA-1')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Pacientes' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Cuentas por cobrar' })).toHaveCount(0)
  await page.goto('/sales/receivables')
  await expect(page.getByRole('heading', { name: 'Acceso restringido' })).toBeVisible()
})

test('tienda de ropa registra y vende la talla seleccionada y filtra su stock', async ({
  page,
}) => {
  await mockBusiness(page, 'clothing_store')
  await page.goto('/products_services')
  await page.getByRole('link', { name: 'Nuevo modelo con variantes' }).click()
  await expect(page.getByRole('heading', { name: 'Modelo de ropa con variantes' })).toBeVisible()
  await page.getByLabel('Nombre del modelo').fill('Polera')
  await page.getByLabel('SKU del modelo').fill('POL')
  await page.getByLabel('Precio unitario (CLP)').fill('12000')
  await page.getByRole('button', { name: 'Agregar variante' }).click()
  for (const [number, talla, stock] of [
    [1, 'M', '2'],
    [2, 'L', '3'],
  ] as const) {
    const group = page.getByRole('group', { name: `Variante ${number}` })
    await group.getByLabel('Talla', { exact: true }).fill(talla)
    await group.getByLabel('Color', { exact: true }).fill('Negro')
    await group.getByLabel('SKU de la variante').fill(`POL-${talla}`)
    await group.getByLabel('Stock inicial').fill(stock)
  }
  await page.getByRole('button', { name: 'Guardar modelo' }).click()
  await expect(
    page.getByRole('heading', { name: 'Productos y Servicios', exact: true }),
  ).toBeVisible()

  await page.goto('/sales/register')
  await page.getByRole('textbox', { name: 'Buscar cliente' }).fill('Ana')
  await page.getByRole('button', { name: /Ana Pérez/ }).click()
  await addSaleItem(page, 'POL-M')
  await page.getByRole('button', { name: /^Finalizar(?: venta)?$/ }).click()
  await page.getByRole('button', { name: 'Confirmar venta', exact: true }).click()
  await expect(page.getByText('La venta se registró correctamente.')).toBeVisible()

  await page.goto('/inventory')
  await page.getByRole('combobox', { name: 'Talla', exact: true }).selectOption('M')
  await page.getByRole('combobox', { name: 'Color', exact: true }).selectOption('negro')
  const medium = page.getByRole('row').filter({ hasText: 'POL-M' })
  await expect(medium.getByRole('cell', { name: '1', exact: true })).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: 'POL-L' })).toHaveCount(0)
  await page.getByRole('combobox', { name: 'Talla', exact: true }).selectOption('L')
  await expect(
    page
      .getByRole('row')
      .filter({ hasText: 'POL-L' })
      .getByRole('cell', { name: '3', exact: true }),
  ).toBeVisible()
  await page.getByRole('link', { name: 'Cuentas por cobrar', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Cuentas por cobrar', exact: true })).toBeVisible()
})

test('ferretería edita categorías y atributos y guarda un producto con una medida decimal', async ({
  page,
}) => {
  await mockBusiness(page, 'hardware_store')
  await page.goto('/products_services')
  await expect(page.getByRole('link', { name: 'Ventas', exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Inventario', exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Cuentas por cobrar', exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Nuevo modelo con variantes' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Categorías y atributos' }).click()
  await page.getByRole('button', { name: 'Editar categoría Tornillería' }).click()
  await page.getByRole('textbox', { name: /Nombre/ }).fill('Tornillos')
  await page.getByRole('button', { name: 'Guardar categoría' }).click()
  await page.getByRole('button', { name: 'Atributos', exact: true }).click()
  await page.getByRole('button', { name: 'Editar atributo Material' }).click()
  await page.getByRole('textbox', { name: /Etiqueta/ }).fill('Material base')
  await page.getByRole('button', { name: 'Guardar atributo' }).click()
  await expect(page.getByRole('button', { name: 'Editar atributo Material base' })).toBeVisible()
  await page.getByRole('button', { name: 'Cerrar categorías' }).click()

  await page.getByRole('button', { name: 'Agregar', exact: true }).click()
  await page.getByRole('textbox', { name: /^SKU/ }).fill('TOR-1')
  await page.getByRole('textbox', { name: /^Nombre/ }).fill('Tornillo')
  await page.getByRole('textbox', { name: /^Descripción/ }).fill('Tornillo de acero')
  await page.getByRole('combobox', { name: 'Categoría' }).selectOption('tornilleria')
  await page.getByRole('spinbutton', { name: 'Largo (mm)' }).fill('12.5')
  await expect(page.getByRole('textbox', { name: 'Material base' })).toHaveValue('')
  await page.getByRole('spinbutton', { name: /^Precio/ }).fill('12000')
  const saved = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/products' &&
      response.request().method() === 'POST',
  )
  await page.getByRole('button', { name: 'Crear Registro' }).click()
  expect((await saved).ok()).toBe(true)
  await expect(page.getByText('El producto se registró correctamente.')).toBeVisible()
})

test('Óptica cierra un día pendiente con una sola acción y abre su detalle', async ({ page }) => {
  await mockBusiness(page, 'optics')
  let saved = false
  const closure = {
    dailySalesId: 'cierre-qa',
    dailySalesDay: '2026-11-12',
    dailySalesNumberOfSales: 3,
    dailySalesTotalSales: 170000,
    dailySalesTotalIncome: 170000,
    dailySalesExpectedCash: 22000,
    dailySalesCountedCash: 22000,
    dailySalesCashDifference: 0,
  }
  await page.route(/\/api\/dailySales(?:\/|$)/, async (route) => {
    const { pathname } = new URL(route.request().url())
    if (pathname.endsWith('/closure-status')) {
      return route.fulfill({
        json: saved
          ? { blocked: false, fechasPendientes: [] }
          : {
              blocked: true,
              error: 'BLOQUEO_CIERRE_PENDIENTE',
              fechaPendiente: closure.dailySalesDay,
              fechasPendientes: [closure.dailySalesDay],
            },
      })
    }
    if (pathname.endsWith('/detail')) {
      return route.fulfill({
        json: {
          closure,
          sales: [],
          payments: [],
          hourlySales: [],
          totals: { sales: 170000, income: 170000, pending: 0, transactions: 3 },
        },
      })
    }
    if (route.request().method() === 'POST') {
      expect(pathname).toBe('/api/dailySales')
      expect(route.request().postDataJSON()).toEqual({
        dailySalesDay: closure.dailySalesDay,
        countedCash: 22000,
      })
      saved = true
      return route.fulfill({ status: 201, json: closure })
    }
    return route.fulfill({ json: saved ? [closure] : [] })
  })
  await page.goto('/sales/dailySales')
  await expect(page.getByText('Cierres pendientes detectados')).toBeVisible()
  await expect(page.getByRole('button', { name: /cerrar|cierre diario/i })).toHaveCount(1)
  await page.getByRole('button', { name: 'Realizar cierre diario' }).click()
  await page.getByLabel('Efectivo contado').fill('22000')
  await page.getByRole('button', { name: 'Guardar cierre' }).click()
  await expect(page.getByText('Cierre realizado', { exact: true })).toBeVisible()
  await expect(page.getByText('Cierres pendientes detectados')).toHaveCount(0)
  await page.getByRole('link', { name: 'Ver detalle completo' }).click()
  await expect(page.getByText('Efectivo esperado', { exact: true })).toBeVisible()
})

test('busca el RUT antes de registrar y agrega al cliente existente con un clic', async ({
  page,
}) => {
  await mockBusiness(page, 'general')
  const lookedUp = {
    customerId: 'existing-rut',
    customerFirstName: 'Camila',
    customerLastName: 'Prueba',
    customerDocumentNumber: '12345678-5',
  }
  await page.route('**/api/customers/rut-lookup', async (route) => {
    expect(route.request().postDataJSON()).toEqual({ rut: '12.345.678-5' })
    await route.fulfill({ json: { rut: '12345678-5', customers: [lookedUp] } })
  })
  await page.goto('/sales/register')
  await page.getByTitle('Registrar cliente').filter({ visible: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Registrar Cliente' })
  await expect(dialog.getByRole('textbox', { name: /^Nombre/ })).toHaveCount(0)
  await dialog.getByRole('textbox', { name: 'RUT del cliente' }).fill('12.345.678-5')
  await dialog.getByRole('button', { name: 'Buscar RUT' }).click()
  await expect(dialog.getByRole('status')).toHaveText('Este cliente ya está registrado')
  await dialog.getByRole('button', { name: 'Agregar a la venta' }).click()
  await expect(dialog).not.toBeVisible()
  await expect(
    page.getByText('Camila Prueba', { exact: true }).filter({ visible: true }),
  ).toBeVisible()
})

test('abre el formulario con el RUT validado si la búsqueda no encuentra clientes', async ({
  page,
}) => {
  await mockBusiness(page, 'general')
  await page.route('**/api/customers/rut-lookup', async (route) => {
    await route.fulfill({ json: { rut: '12345678-5', customers: [] } })
  })
  const newCustomer = { customerId: 'new-rut', customerFirstName: 'Sofía', customerLastName: 'QA' }
  await page.route('**/api/customers', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    expect(route.request().postDataJSON()).toMatchObject({
      customerFirstName: 'Sofía',
      customerDocumentNumber: '12345678-5',
    })
    return route.fulfill({ status: 201, json: { customer: newCustomer } })
  })
  await page.route('**/api/customers/new-rut', (route) => route.fulfill({ json: newCustomer }))
  await page.goto('/sales/register')
  await page.getByTitle('Registrar cliente').filter({ visible: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Registrar Cliente' })
  await dialog.getByRole('textbox', { name: 'RUT del cliente' }).fill('12.345.678-5')
  await dialog.getByRole('button', { name: 'Buscar RUT' }).click()
  await expect(dialog.getByRole('textbox', { name: /^Nombre/ })).toBeVisible()
  await expect(dialog.getByRole('textbox', { name: 'Número de Documento' })).toHaveValue(
    '12345678-5',
  )
  await dialog.getByRole('textbox', { name: /^Nombre/ }).fill('Sofía')
  await dialog.getByRole('button', { name: 'Crear Cliente' }).click()
  await expect(dialog).not.toBeVisible()
  await expect(page.getByText('Sofía QA', { exact: true }).filter({ visible: true })).toBeVisible()
})

test('anula la venta y registra el abono devuelto desde la ficha', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await mockBusiness(page, 'general')
  await page.goto('/sales/view/sale-a')
  await page.getByRole('button', { name: 'Anular venta' }).click()
  const cancellation = page.getByRole('dialog', { name: 'Anular venta' })
  await expect(cancellation.getByText(/cuentas por cobrar/)).toBeVisible()
  await cancellation.getByLabel('Motivo de anulación').fill('Venta duplicada')
  await cancellation.getByRole('button', { name: 'Confirmar anulación' }).click()
  await expect(page.getByRole('region', { name: 'Registro de anulación' })).toContainText(
    'Venta duplicada',
  )
  await expect(page.getByRole('button', { name: 'Abonar' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Ver devoluciones' }).click()
  const refunds = page.getByRole('dialog', { name: 'Devoluciones de la venta' })
  await refunds.getByLabel('Abono ya devuelto').selectOption('payment-1')
  await refunds.getByRole('button', { name: 'Registrar devolución' }).click()
  await expect(refunds.getByText(/Devuelto el/)).toBeVisible()
})
