import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import SaleCancellationDialog from './SaleCancellationDialog'
import { cancelSale, getSaleCancellation, registerSaleRefund } from '../../api/saleCancellation'

vi.mock('../../api/saleCancellation', () => ({
  getSaleCancellation: vi.fn(),
  cancelSale: vi.fn(),
  registerSaleRefund: vi.fn(),
}))

const preview = {
  cancelledAt: null,
  pending: 20000,
  products: [{ detailId: 'line', name: 'Polera negra', sku: 'POL-M', maxQuantity: 2 }],
  payments: [
    {
      paymentId: 'payment',
      paymentAmount: 10000,
      paymentMethod: '2',
      createdAt: '2026-12-01T14:00:00Z',
      refundedAt: null,
    },
  ],
  taxDocument: null,
  blockReason: null,
}

function renderDialog(isCancelled = false) {
  const onCancelled = vi.fn()
  const onClose = vi.fn()
  render(
    <SaleCancellationDialog
      saleId="sale"
      isCancelled={isCancelled}
      onCancelled={onCancelled}
      onClose={onClose}
    />,
  )
  return { onClose, onCancelled }
}

beforeEach(() => {
  vi.resetAllMocks()
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: {
      configurable: true,
      value() {
        this.setAttribute('open', '')
      },
    },
    close: {
      configurable: true,
      value() {
        this.removeAttribute('open')
      },
    },
  })
  vi.mocked(getSaleCancellation).mockResolvedValue(preview)
  vi.mocked(cancelSale).mockResolvedValue({
    saleCancelledAt: '2026-12-01T15:00:00Z',
    saleCancellationReason: 'Error de registro',
    saleCreditNoteFolio: null,
    cancelledBy: { userFirstName: 'Ana', userLastName: 'Pérez' },
  })
  vi.mocked(registerSaleRefund).mockResolvedValue({ refundedAt: '2026-12-01T15:04:00Z' })
})

describe('anulación y devolución de abonos', () => {
  it('exige motivo y solo envía las unidades seleccionadas', async () => {
    const { onCancelled } = renderDialog()
    const dialog = await screen.findByRole('dialog', { name: 'Anular venta' })
    await within(dialog).findByText(/cuentas por cobrar/i)
    const submit = within(dialog).getByRole('button', { name: 'Confirmar anulación' })
    expect(submit).toBeDisabled()
    fireEvent.change(within(dialog).getByLabelText('Motivo de anulación'), {
      target: { value: '  Error de registro  ' },
    })
    fireEvent.change(within(dialog).getByRole('spinbutton', { name: /Polera negra/ }), {
      target: { value: '1' },
    })
    fireEvent.click(submit)
    expect(cancelSale).toHaveBeenCalledWith('sale', {
      reason: 'Error de registro',
      restock: { line: 1 },
    })
    await vi.waitFor(() =>
      expect(onCancelled).toHaveBeenCalledWith(
        expect.objectContaining({
          saleCancelledAt: '2026-12-01T15:00:00Z',
          saleCancellationReason: 'Error de registro',
        }),
      ),
    )
    expect(registerSaleRefund).not.toHaveBeenCalled()
  })

  it('muestra el folio requerido de una venta fiscal y el error del servidor', async () => {
    vi.mocked(getSaleCancellation).mockResolvedValue({
      ...preview,
      taxDocument: { documentType: 'BOLETA', folio: 32 },
    })
    vi.mocked(cancelSale).mockRejectedValueOnce({
      isAxiosError: true,
      response: { data: { message: 'El día de caja está cerrado.' } },
    })
    renderDialog()
    expect(
      await screen.findByRole('spinbutton', { name: /Folio de nota de crédito/ }),
    ).toBeRequired()
    fireEvent.change(screen.getByLabelText('Motivo de anulación'), {
      target: { value: 'Duplicada' },
    })
    fireEvent.change(screen.getByRole('spinbutton', { name: /Folio de nota de crédito/ }), {
      target: { value: '33' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar anulación' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('El día de caja está cerrado.')
  })

  it('muestra una devolución confirmada sin depender de otra consulta', async () => {
    vi.mocked(getSaleCancellation)
      .mockResolvedValueOnce({ ...preview, cancelledAt: '2026-12-01' })
      .mockRejectedValueOnce(new Error('Servicio temporalmente sin conexión'))
    renderDialog(true)
    const select = await screen.findByLabelText('Abono ya devuelto')
    fireEvent.change(select, { target: { value: 'payment' } })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar devolución' }))
    expect(registerSaleRefund).toHaveBeenCalledWith('sale', 'payment')
    expect(await screen.findByText(/Devuelto el/)).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Registrar devolución' })).not.toBeInTheDocument()
    expect(getSaleCancellation).toHaveBeenCalledOnce()
  })

  it('permite revisar devoluciones aunque la caja esté cerrada', async () => {
    vi.mocked(getSaleCancellation).mockResolvedValueOnce({
      ...preview,
      cancelledAt: '2026-12-01',
      blockReason: 'El día de caja está cerrado.',
      payments: [
        ...preview.payments,
        {
          ...preview.payments[0],
          paymentId: 'previous-payment',
          refundedAt: '2026-12-01T15:04:00Z',
        },
      ],
    })
    renderDialog(true)
    expect(await screen.findByText(/Devuelto el/)).toBeVisible()
    expect(screen.getByRole('alert')).toHaveTextContent('El día de caja está cerrado.')
    expect(screen.queryByRole('button', { name: 'Registrar devolución' })).not.toBeInTheDocument()
    expect(registerSaleRefund).not.toHaveBeenCalled()
  })

  it('comprueba si quedó registrada la devolución cuando se pierde la respuesta', async () => {
    const cancelled = { ...preview, cancelledAt: '2026-12-01' }
    vi.mocked(getSaleCancellation)
      .mockResolvedValueOnce(cancelled)
      .mockResolvedValueOnce({
        ...cancelled,
        payments: [{ ...preview.payments[0], refundedAt: '2026-12-01T15:04:00Z' }],
      })
    vi.mocked(registerSaleRefund).mockRejectedValueOnce(new Error('Conexión interrumpida'))
    renderDialog(true)
    const select = await screen.findByLabelText('Abono ya devuelto')
    fireEvent.change(select, { target: { value: 'payment' } })
    const submit = screen.getByRole('button', { name: 'Registrar devolución' })
    fireEvent.click(submit)
    const update = await screen.findByRole('button', { name: 'Actualizar datos' })
    expect(submit).toBeDisabled()
    fireEvent.click(update)
    expect(await screen.findByText(/Devuelto el/)).toBeVisible()
    expect(registerSaleRefund).toHaveBeenCalledOnce()
  })

  it('exige revisar las cantidades de nuevo si la venta cambió', async () => {
    vi.mocked(getSaleCancellation)
      .mockResolvedValueOnce({ ...preview, previewVersion: 'before-edit' })
      .mockResolvedValueOnce({
        ...preview,
        previewVersion: 'after-edit',
        products: [{ ...preview.products[0], maxQuantity: 1 }],
      })
    vi.mocked(cancelSale).mockRejectedValueOnce({
      isAxiosError: true,
      response: { data: { code: 'SALE_CHANGED', message: 'La venta cambió.' } },
    })
    renderDialog()
    fireEvent.change(await screen.findByLabelText('Motivo de anulación'), {
      target: { value: 'Error de registro' },
    })
    fireEvent.change(screen.getByRole('spinbutton', { name: /Polera negra/ }), {
      target: { value: '2' },
    })
    const confirm = screen.getByRole('button', { name: 'Confirmar anulación' })
    fireEvent.click(confirm)
    expect(cancelSale).toHaveBeenCalledWith('sale', {
      reason: 'Error de registro',
      restock: { line: 2 },
      previewVersion: 'before-edit',
    })
    const update = await screen.findByRole('button', { name: 'Actualizar datos' })
    expect(confirm).toBeDisabled()
    fireEvent.click(update)
    expect(await screen.findByRole('spinbutton', { name: /Polera negra/ })).toHaveValue(0)
    expect(screen.getByRole('spinbutton', { name: /Polera negra/ })).toHaveAttribute('max', '1')
    expect(screen.getByRole('button', { name: 'Confirmar anulación' })).toBeEnabled()
  })

  it('actualiza la ficha si otro usuario ya confirmó la anulación', async () => {
    const cancellation = {
      saleCancelledAt: '2026-12-01T15:00:00Z',
      saleCancellationReason: 'Ya se anuló',
    }
    vi.mocked(getSaleCancellation).mockResolvedValueOnce({
      ...preview,
      cancelledAt: cancellation.saleCancelledAt,
      cancellation,
    })
    const { onClose, onCancelled } = renderDialog()
    const dialog = await screen.findByRole('dialog', { name: 'Devoluciones de la venta' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cerrar' }))
    expect(onCancelled).toHaveBeenCalledWith(cancellation)
    expect(onClose).toHaveBeenCalledOnce()
  })
})
