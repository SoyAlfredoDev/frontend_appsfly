import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import DashboardSalesDetailModal from './DashboardSalesDetailModal.jsx'

const load = vi.hoisted(() => vi.fn())
vi.mock('../../api/sale.js', () => ({ getDashboardSalesView: load }))
vi.mock('../../utils/businessTime.js', async (original) => ({
  ...(await original<object>()),
  getTodayBusinessDate: () => '2026-12-14',
}))

it('muestra la cartera completa y filtra por días locales sin cambiar el indicador', async () => {
  const total = vi.fn()
  load.mockResolvedValue({
    data: [
      {
        saleId: '1',
        saleNumber: 'Anterior',
        createdAt: '2026-11-14T02:59:59Z',
        salePendingAmount: 5000,
      },
      {
        saleId: '2',
        saleNumber: 'Reciente',
        createdAt: '2026-11-14T03:00:00Z',
        salePendingAmount: 9000,
      },
    ],
  })
  render(
    <DashboardSalesDetailModal
      isOpen
      title="Por cobrar"
      subtitle="Todas"
      filterView="pending"
      onClose={vi.fn()}
      timeZone="America/Santiago"
      onPendingTotal={total}
    />,
    { wrapper: MemoryRouter },
  )
  await waitFor(() => expect(screen.getByText('Anterior')).toBeVisible())
  expect(screen.getByText('Reciente')).toBeVisible()
  expect(load).toHaveBeenCalledWith('pending')
  expect(total).toHaveBeenCalledWith(14000)
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'middle' } })
  expect(screen.queryByText('Reciente')).toBeNull()
  expect(screen.getByText('Anterior')).toBeVisible()
  expect(total).toHaveBeenCalledTimes(1)
})
