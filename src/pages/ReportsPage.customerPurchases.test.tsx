import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AppLayout from '../components/layout/AppLayout.jsx'
import type { CustomerPurchasesReport } from '../utils/customerPurchasesWorkbook'
import ReportsPage from './ReportsPage.jsx'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  download: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
  auth: {
    activeBusinessId: 'optics',
    user: { userId: 'user-id' },
    loginSessionKey: 1,
    businessSelected: { userBusinessBusinessId: 'optics' },
    business: { businessType: 'optics', businessTimezone: 'America/Santiago' },
  },
}))

vi.mock('../api/axios.js', () => ({
  default: {
    get: (url: string, config: unknown) =>
      url === '/store-connection/channels'
        ? Promise.resolve({ data: { enabled: false } })
        : mocks.get(url, config),
  },
}))
vi.mock('../context/authContext.jsx', () => ({ useAuth: () => mocks.auth }))
vi.mock('../context/ToastContext.jsx', () => ({ useToast: () => mocks.toast }))
vi.mock('../utils/reportExport.jsx', () => ({
  downloadReportCsv: vi.fn(),
  downloadReportPdf: vi.fn(),
}))
vi.mock('../utils/customerPurchasesWorkbook', () => ({
  downloadCustomerPurchasesWorkbook: mocks.download,
}))
vi.mock('../components/ProtectedView.jsx', () => ({
  default: ({ children }: { children: ReactNode }) => children,
}))
vi.mock('../components/layout/SidebarNavigation.jsx', () => ({ default: () => null }))
vi.mock('../components/assistant/AssistantPanel.jsx', () => ({ default: () => null }))

const period = { startDate: '2025-01-01', endDate: '2025-12-31' }

const opticsReport: CustomerPurchasesReport = {
  reportType: 'customer-purchases',
  period,
  includeWorkOrder: true,
  rows: [
    {
      firstName: 'Inés',
      lastName: 'Prueba',
      phone: '+56 900000001',
      purchaseDate: '2025-11-16',
      workOrder: '0012',
      amount: 40000,
    },
  ],
  review: [
    {
      firstName: 'Ana',
      lastName: 'Revisión',
      phone: null,
      purchaseDate: '2025-09-16',
      workOrder: null,
      amount: 20000,
      reason: 'Coincidencia por confirmar',
    },
  ],
  excludedRepurchases: 0,
}

function AppReports() {
  return (
    <MemoryRouter initialEntries={['/reports']}>
      <Routes>
        <Route element={<AppLayout />}>
          <Route path="/reports" element={<ReportsPage />} />
        </Route>
      </Routes>
    </MemoryRouter>
  )
}

async function selectCustomerReport(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: /Clientes por compras/ }))
  fireEvent.change(screen.getByLabelText('Desde'), { target: { value: period.startDate } })
  fireEvent.change(screen.getByLabelText('Hasta'), { target: { value: period.endDate } })
}

describe('Clientes por compras en Reportes', () => {
  beforeEach(() => {
    mocks.get.mockReset()
    mocks.download.mockReset().mockResolvedValue(undefined)
    mocks.toast.success.mockClear()
    mocks.toast.error.mockClear()
    mocks.auth.activeBusinessId = 'optics'
    mocks.auth.businessSelected.userBusinessBusinessId = 'optics'
    mocks.auth.business.businessType = 'optics'
  })

  it('previsualiza, limpia el resultado al cambiar el filtro y descarga ambos conjuntos', async () => {
    const user = userEvent.setup()
    const filteredReport = { ...opticsReport, rows: [], excludedRepurchases: 1 }
    mocks.get
      .mockResolvedValueOnce({ data: opticsReport })
      .mockResolvedValueOnce({ data: filteredReport })
      .mockResolvedValueOnce({ data: opticsReport })
    render(<AppReports />)
    await selectCustomerReport(user)

    const exclude = screen.getByRole('checkbox', {
      name: 'Excluir clientes que volvieron a comprar después del período',
    })
    expect(exclude).not.toBeChecked()
    expect(mocks.get).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Ver reporte' }))
    const preview = await screen.findByRole('region', { name: 'Resultado de clientes por compras' })
    expect(within(preview).getByText('0012')).toBeVisible()
    expect(within(preview).getByText(/pestaña «Revisar»/)).toBeVisible()
    expect(mocks.get).toHaveBeenLastCalledWith(
      '/reports/customer-purchases',
      expect.objectContaining({ params: { ...period, excludeRepurchases: false } }),
    )

    await user.click(exclude)
    expect(screen.queryByText('Inés')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Descargar Excel' }))
    await waitFor(() =>
      expect(mocks.download).toHaveBeenLastCalledWith(filteredReport, expect.any(AbortSignal)),
    )
    expect(mocks.get).toHaveBeenLastCalledWith(
      '/reports/customer-purchases',
      expect.objectContaining({ params: { ...period, excludeRepurchases: true } }),
    )
    expect(screen.getByText('No hay clientes para los filtros seleccionados.')).toBeVisible()

    await user.click(exclude)
    await user.click(screen.getByRole('button', { name: 'Descargar Excel' }))
    await waitFor(() =>
      expect(mocks.download).toHaveBeenLastCalledWith(opticsReport, expect.any(AbortSignal)),
    )
    expect(mocks.get).toHaveBeenLastCalledWith(
      '/reports/customer-purchases',
      expect.objectContaining({ params: { ...period, excludeRepurchases: false } }),
    )
  })

  it('interrumpe la consulta anterior al cambiar de negocio y muestra la lista del nuevo', async () => {
    const user = userEvent.setup()
    let completeOpticsRequest!: (value: { data: CustomerPurchasesReport }) => void
    const opticsRequest = new Promise<{ data: CustomerPurchasesReport }>((resolve) => {
      completeOpticsRequest = resolve
    })
    const generalReport = {
      ...opticsReport,
      includeWorkOrder: false,
      rows: [{ ...opticsReport.rows[0], firstName: 'Mateo', workOrder: null }],
      review: [],
    }
    mocks.get.mockReturnValueOnce(opticsRequest).mockResolvedValueOnce({ data: generalReport })

    const { rerender } = render(<AppReports />)
    await selectCustomerReport(user)
    await user.click(screen.getByRole('button', { name: 'Descargar Excel' }))
    const { signal } = mocks.get.mock.calls[0][1] as { signal: AbortSignal }

    mocks.auth.activeBusinessId = 'general'
    mocks.auth.businessSelected.userBusinessBusinessId = 'general'
    mocks.auth.business.businessType = 'general'
    rerender(<AppReports />)
    expect(signal.aborted).toBe(true)
    await act(async () => completeOpticsRequest({ data: opticsReport }))
    expect(mocks.download).not.toHaveBeenCalled()
    expect(screen.queryByText('Inés')).not.toBeInTheDocument()

    await selectCustomerReport(user)
    await user.click(screen.getByRole('button', { name: 'Ver reporte' }))
    expect(await screen.findByText('Mateo')).toBeVisible()
    expect(screen.queryByRole('columnheader', { name: 'OT' })).not.toBeInTheDocument()
  })

  it('interrumpe la generación del Excel si cambia el negocio durante la descarga', async () => {
    const user = userEvent.setup()
    mocks.get.mockResolvedValueOnce({ data: opticsReport })
    mocks.download.mockImplementationOnce(
      (_report: CustomerPurchasesReport, signal: AbortSignal) =>
        new Promise<void>((resolve) => {
          signal.addEventListener('abort', () => resolve(), { once: true })
        }),
    )
    const { rerender } = render(<AppReports />)
    await selectCustomerReport(user)
    await user.click(screen.getByRole('button', { name: 'Descargar Excel' }))
    await waitFor(() => expect(mocks.download).toHaveBeenCalledTimes(1))
    const signal = mocks.download.mock.calls[0][1] as AbortSignal

    mocks.auth.activeBusinessId = 'general'
    mocks.auth.businessSelected.userBusinessBusinessId = 'general'
    await act(async () => rerender(<AppReports />))
    expect(signal.aborted).toBe(true)
    expect(mocks.toast.success).not.toHaveBeenCalled()
    expect(screen.queryByText('Inés')).not.toBeInTheDocument()
  })

  it('informa errores de consulta y fechas invertidas', async () => {
    const user = userEvent.setup()
    mocks.get.mockRejectedValueOnce({
      response: { data: { error: 'El rango seleccionado supera el máximo permitido.' } },
    })
    render(<AppReports />)
    await selectCustomerReport(user)
    await user.click(screen.getByRole('button', { name: 'Ver reporte' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'El rango seleccionado supera el máximo permitido.',
    )
    fireEvent.change(screen.getByLabelText('Hasta'), { target: { value: '2024-12-31' } })
    await user.click(screen.getByRole('button', { name: 'Descargar Excel' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'La fecha de inicio debe ser anterior a la fecha de fin.',
    )
    expect(mocks.get).toHaveBeenCalledTimes(1)
    expect(mocks.download).not.toHaveBeenCalled()
  })
})
