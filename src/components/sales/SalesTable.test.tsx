import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, it } from 'vitest'
import SalesTable from './SalesTable.jsx'

it('distingue una venta anulada y mantiene la entrega pendiente de las ventas activas', () => {
  const rows = [
    {
      saleId: 'cancelled',
      saleNumber: '101',
      saleCancelledAt: '2026-12-01T15:00:00Z',
      saleDeliveryStatus: 'PENDING',
      salePendingAmount: 0,
    },
    {
      saleId: 'open',
      saleNumber: '102',
      saleDeliveryStatus: 'PENDING',
      salePendingAmount: 100,
    },
  ]
  render(
    <MemoryRouter>
      <SalesTable
        data={rows}
        showDeliveryColumn
        disableAnimation
        emptyHint={undefined}
        onDeliveryFilterChange={undefined}
        searchValue={undefined}
        onSearchChange={undefined}
        onPageChange={undefined}
      />
    </MemoryRouter>,
  )
  const saleCancelled = screen.getByRole('row', { name: /101/ })
  const activeSale = screen.getByRole('row', { name: /102/ })
  expect(within(saleCancelled).getByText('Anulada')).toBeVisible()
  expect(within(saleCancelled).queryByText('Pendiente de entrega')).not.toBeInTheDocument()
  expect(within(activeSale).getByText('Pendiente de entrega')).toBeVisible()
})
