import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import RegisterPayments from './RegisterPayments.jsx'

describe('campos de pago de Nueva Venta', () => {
  it('muestra el total actualizado en el monto bloqueado y lo conserva al elegir un método', () => {
    const sendDetailPayment = vi.fn()
    const props = {
      sendDetailPayment,
      paymentId: 'pago-1',
      methodId: '',
      amount: 12500,
      lockAmount: true,
      required: true,
      disableDelete: true,
    }

    const { rerender } = render(<RegisterPayments {...props} />)
    const paymentMethod = screen.getByRole('combobox', { name: 'Método de pago' })
    const paymentAmount = screen.getByRole('spinbutton', { name: 'Monto del pago' })
    expect(paymentMethod).toBeRequired()
    expect(paymentAmount).toHaveAttribute('readonly')
    expect(paymentAmount).toHaveValue(12500)
    expect(screen.queryByRole('button', { name: 'Eliminar pago' })).not.toBeInTheDocument()

    rerender(<RegisterPayments {...props} amount={29000} />)
    expect(paymentAmount).toHaveValue(29000)
    fireEvent.change(paymentMethod, { target: { value: '3' } })
    expect(sendDetailPayment).toHaveBeenLastCalledWith({
      paymentId: 'pago-1',
      methodId: 3,
      amount: 29000,
    })
  })

  it('conserva la edición y eliminación de pagos que permiten un monto libre', () => {
    const sendDetailPayment = vi.fn()
    render(
      <RegisterPayments
        sendDetailPayment={sendDetailPayment}
        paymentId="pago-2"
        methodId={2}
        amount={6000}
      />,
    )

    fireEvent.change(screen.getByRole('spinbutton', { name: 'Monto del pago' }), {
      target: { value: '7500' },
    })
    expect(sendDetailPayment).toHaveBeenLastCalledWith({
      paymentId: 'pago-2',
      methodId: 2,
      amount: 7500,
    })

    fireEvent.click(screen.getByRole('button', { name: 'Eliminar pago' }))
    expect(sendDetailPayment).toHaveBeenLastCalledWith({ paymentId: 'pago-2', delete: true })
  })
})
