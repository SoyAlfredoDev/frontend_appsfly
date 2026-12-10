import { fireEvent, render, screen, within } from '@testing-library/react'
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

it('muestra el día del negocio y ordena por el instante aun al cruzar de mes', () => {
  render(
    <MemoryRouter>
      <SalesTable
        data={[
          { saleId: 'after', saleNumber: '102', createdAt: '2026-12-01T03:00:00Z' },
          {
            saleId: 'before',
            saleNumber: '101',
            createdAt: '2026-12-01T01:00:00Z',
            saleDate: '01-12-2026',
          },
        ]}
        timeZone="America/Santiago"
        disableAnimation
        emptyHint={undefined}
        onDeliveryFilterChange={undefined}
        searchValue={undefined}
        onSearchChange={undefined}
        onPageChange={undefined}
      />
    </MemoryRouter>,
  )
  expect(screen.getByRole('row', { name: /101/ })).toHaveTextContent('30-11-2026')
  fireEvent.click(screen.getByRole('columnheader', { name: 'Fecha' }))
  expect(screen.getAllByRole('row')[1]).toHaveTextContent('101')
  fireEvent.click(screen.getByRole('columnheader', { name: 'Fecha' }))
  expect(screen.getAllByRole('row')[1]).toHaveTextContent('102')
})
