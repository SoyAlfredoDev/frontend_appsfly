import { FaClipboardList, FaEye, FaUserTie } from 'react-icons/fa'
import { formatBusinessDate } from '../../utils/businessTime.js'
import {
  KPI_CARD,
  KPI_ICON_AMBER,
  KPI_ICON_PRIMARY,
  KPI_ICON_SECONDARY,
  KPI_LABEL,
  KPI_VALUE,
  TABLE_WRAPPER,
  TBODY,
  TD,
  TD_AMOUNT,
  TH,
  THEAD,
  TR_ROW,
} from '../../utils/expenseUiPatterns.js'
import formatCurrency from '../../utils/formatCurrency.js'
import type { CustomerPurchasesReport } from '../../utils/customerPurchasesWorkbook'

type FiltersProps = {
  startDate: string
  endDate: string
  excludeRepurchases: boolean
  disabled: boolean
  onStartDateChange: (value: string) => void
  onEndDateChange: (value: string) => void
  onExcludeRepurchasesChange: (value: boolean) => void
}

const dateLabelClass = 'mb-2 block text-xs font-semibold uppercase tracking-wide text-gray-500'
const previewRowLimit = 50

export function CustomerPurchasesFilters({
  startDate,
  endDate,
  excludeRepurchases,
  disabled,
  onStartDateChange,
  onEndDateChange,
  onExcludeRepurchasesChange,
}: FiltersProps) {
  return (
    <>
      <div>
        <label htmlFor="customer-purchases-start-date" className={dateLabelClass}>
          Desde
        </label>
        <input
          id="customer-purchases-start-date"
          type="date"
          value={startDate}
          onChange={(event) => onStartDateChange(event.target.value)}
          disabled={disabled}
          className="input-field h-11 w-full"
        />
      </div>
      <div>
        <label htmlFor="customer-purchases-end-date" className={dateLabelClass}>
          Hasta
        </label>
        <input
          id="customer-purchases-end-date"
          type="date"
          value={endDate}
          onChange={(event) => onEndDateChange(event.target.value)}
          disabled={disabled}
          className="input-field h-11 w-full"
        />
      </div>
      <div className="space-y-1.5 sm:col-span-full">
        <label className="flex w-fit items-center gap-2.5 text-sm font-medium text-slate-800">
          <input
            type="checkbox"
            checked={excludeRepurchases}
            onChange={(event) => onExcludeRepurchasesChange(event.target.checked)}
            disabled={disabled}
            aria-describedby="customer-purchases-repurchase-hint"
            className="h-4 w-4 shrink-0 rounded accent-primary"
          />
          Excluir clientes que volvieron a comprar después del período
        </label>
        <p id="customer-purchases-repurchase-hint" className="pl-6 text-xs text-slate-500">
          Se revisan las compras desde el día siguiente a «Hasta» hasta hoy.
        </p>
      </div>
    </>
  )
}

export function CustomerPurchasesPreview({ report }: { report: CustomerPurchasesReport }) {
  const { rows, review, excludedRepurchases, includeWorkOrder, period } = report
  const visibleRows = rows.slice(0, previewRowLimit)
  const overview = [
    {
      label: 'Clientes para descargar',
      count: rows.length,
      icon: FaUserTie,
      iconClass: KPI_ICON_PRIMARY,
    },
    {
      label: 'Excluidos por recompra',
      count: excludedRepurchases,
      icon: FaEye,
      iconClass: KPI_ICON_SECONDARY,
    },
    {
      label: 'Fichas por revisar',
      count: review.length,
      icon: FaClipboardList,
      iconClass: KPI_ICON_AMBER,
    },
  ]

  return (
    <section className="space-y-4" aria-label="Resultado de clientes por compras">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {overview.map(({ label, count, icon: Icon, iconClass }) => (
          <div key={label} className={KPI_CARD}>
            <div className={iconClass}>
              <Icon aria-hidden="true" className="text-xl" />
            </div>
            <div>
              <p className={KPI_LABEL}>{label}</p>
              <p className={KPI_VALUE}>{count}</p>
            </div>
          </div>
        ))}
      </div>

      {review.length > 0 && (
        <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Las coincidencias de identidad pendientes aparecen con su motivo en la pestaña
          {' «Revisar» del Excel.'}
        </p>
      )}

      <div className={TABLE_WRAPPER}>
        <div className="border-b border-gray-100 px-6 py-4">
          <p id="customer-purchases-preview-title" className="text-sm font-semibold text-gray-800">
            Vista previa · {formatBusinessDate(period.startDate)} a{' '}
            {formatBusinessDate(period.endDate)}
          </p>
          {visibleRows.length < rows.length && (
            <p className="mt-0.5 text-xs text-gray-500">
              Mostrando {visibleRows.length} de {rows.length} clientes. El Excel incluye la lista
              completa.
            </p>
          )}
        </div>
        {visibleRows.length === 0 ? (
          <p className="px-6 py-10 text-center text-sm text-slate-500">
            No hay clientes para los filtros seleccionados.
          </p>
        ) : (
          <div className="max-h-[420px] overflow-auto">
            <table className="w-full" aria-labelledby="customer-purchases-preview-title">
              <thead className={THEAD}>
                <tr>
                  <th scope="col" className={TH}>
                    Nombre
                  </th>
                  <th scope="col" className={TH}>
                    Apellido
                  </th>
                  <th scope="col" className={TH}>
                    Teléfono
                  </th>
                  <th scope="col" className={TH}>
                    Fecha de compra
                  </th>
                  {includeWorkOrder && (
                    <th scope="col" className={TH}>
                      OT
                    </th>
                  )}
                  <th scope="col" className={TH}>
                    Monto
                  </th>
                </tr>
              </thead>
              <tbody className={TBODY}>
                {visibleRows.map((row, index) => (
                  <tr key={index} className={TR_ROW}>
                    <td className={TD}>{row.firstName}</td>
                    <td className={TD}>{row.lastName}</td>
                    <td className={TD}>{row.phone ?? '—'}</td>
                    <td className={TD}>{formatBusinessDate(row.purchaseDate)}</td>
                    {includeWorkOrder && <td className={TD}>{row.workOrder ?? '—'}</td>}
                    <td className={TD_AMOUNT}>{formatCurrency(row.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  )
}
