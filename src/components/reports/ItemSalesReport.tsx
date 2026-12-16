import { ChannelFilter } from '../sales/Channels'
import { isAxiosError } from 'axios'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { FaEye } from 'react-icons/fa'
import { Link } from 'react-router-dom'
import {
  fetchItemSalesReport,
  searchItemSalesCatalog,
  type ItemSalesCatalog,
  type ItemSalesPeriod,
  type ItemSalesResult,
  type ReportItem,
} from '../../api/itemSalesReport'
import { formatBusinessDate, resolveBusinessTimezone } from '../../utils/businessTime.js'
import {
  KPI_CARD,
  KPI_LABEL,
  KPI_VALUE,
  PRIMARY_BTN,
  TABLE_WRAPPER,
} from '../../utils/expenseUiPatterns.js'
import formatCurrency from '../../utils/formatCurrency.js'

const labelClass = 'mb-2 block text-xs font-semibold uppercase tracking-wide text-gray-500'
const numberFormat = new Intl.NumberFormat('es-CL')

function itemDescription(item: ReportItem) {
  return `${item.kind === 'product' ? 'Producto' : 'Servicio'} · SKU ${item.sku}`
}

type CatalogSearch = { query: string; data: ItemSalesCatalog } | { query: string; error: string }

function ItemCatalogPicker({
  item,
  onSelect,
}: {
  item: ReportItem | null
  onSelect: (item: ReportItem | null) => void
}) {
  const [search, setSearch] = useState('')
  const [result, setResult] = useState<CatalogSearch>()
  const input = useRef<HTMLInputElement>(null)
  const query = search.trim()
  const current = result?.query === query ? result : undefined

  useEffect(() => {
    if (!query || item) return
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      try {
        const data = await searchItemSalesCatalog(query, controller.signal)
        if (!controller.signal.aborted) setResult({ query, data })
      } catch {
        if (!controller.signal.aborted) {
          setResult({
            query,
            error: 'No se pudo buscar en el catálogo. Escribe otra vez para reintentar.',
          })
        }
      }
    }, 250)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [query, item])

  return (
    <div className="min-w-0 sm:col-span-2">
      {item ? (
        <>
          <p className={labelClass}>Producto o servicio</p>
          <div className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <div className="min-w-0 break-words">
              <p className="text-sm font-semibold text-slate-900">{item.name}</p>
              <p className="text-xs text-slate-600">{itemDescription(item)}</p>
            </div>
            <button
              type="button"
              className="shrink-0 rounded-md px-2 py-2 text-sm font-semibold text-secondary hover:bg-slate-100"
              onClick={() => {
                onSelect(null)
                requestAnimationFrame(() => input.current?.focus())
              }}
            >
              Cambiar
            </button>
          </div>
        </>
      ) : (
        <>
          <label htmlFor="item-sales-search" className={labelClass}>
            Producto o servicio
          </label>
          <input
            id="item-sales-search"
            ref={input}
            type="search"
            placeholder="Buscar por nombre o SKU"
            value={search}
            onChange={(event) => setSearch(event.currentTarget.value)}
            autoComplete="off"
            maxLength={120}
            className="input-field h-11 w-full min-w-0"
          />
          {query && !current && (
            <p role="status" className="mt-2 text-sm text-slate-600">
              Buscando en el catálogo…
            </p>
          )}
          {current && 'error' in current && (
            <p role="alert" className="mt-2 text-sm text-red-700">
              {current.error}
            </p>
          )}
          {current &&
            'data' in current &&
            (current.data.items.length ? (
              <div className="mt-2 rounded-lg border border-slate-200">
                <ul
                  aria-label="Resultados del catálogo"
                  className="max-h-64 divide-y divide-slate-100 overflow-auto"
                >
                  {current.data.items.map((option) => (
                    <li key={`${option.kind}-${option.id}`}>
                      <button
                        type="button"
                        className="w-full px-3 py-2 text-left hover:bg-slate-50 focus-visible:bg-slate-100"
                        onClick={() => {
                          setSearch('')
                          setResult(undefined)
                          onSelect(option)
                        }}
                      >
                        <span className="block break-words text-sm font-semibold text-slate-900">
                          {option.name}
                        </span>
                        <span className="block break-words text-xs text-slate-600">
                          {itemDescription(option)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
                {current.data.hasMore && (
                  <p className="border-t border-slate-100 px-3 py-2 text-xs text-slate-600">
                    Escribe más del nombre o del SKU para precisar la búsqueda.
                  </p>
                )}
              </div>
            ) : (
              <p role="status" className="mt-2 text-sm text-slate-600">
                No se encontraron productos ni servicios con esa búsqueda.
              </p>
            ))}
        </>
      )}
    </div>
  )
}

function ItemSalesResults({
  showOrigin,
  report,
  loading,
  onPageChange,
}: {
  showOrigin: boolean
  report: ItemSalesResult
  loading: boolean
  onPageChange: (page: number) => void
}) {
  const { item, rows, totals, period, pagination } = report
  const saleDate = new Intl.DateTimeFormat('es-CL', {
    timeZone: resolveBusinessTimezone(period.timeZone),
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
  const metrics = [
    { name: 'Unidades vendidas', value: numberFormat.format(totals.quantity) },
    { name: 'Ventas con este ítem', value: numberFormat.format(totals.saleCount) },
    { name: 'Total vendido del ítem', value: formatCurrency(totals.amount) },
  ]

  return (
    <section
      className="space-y-4 border-t border-slate-200 pt-4"
      aria-label="Resultado del reporte por producto o servicio"
    >
      <div>
        <h3 className="break-words text-base font-semibold text-slate-900">{item.name}</h3>
        <p className="text-sm text-slate-600">
          {formatBusinessDate(period.startDate)} a {formatBusinessDate(period.endDate)}
        </p>
      </div>
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {metrics.map(({ name, value }) => (
          <div key={name} className={KPI_CARD}>
            <dt className={KPI_LABEL}>{name}</dt>
            <dd className={KPI_VALUE}>{value}</dd>
          </div>
        ))}
      </dl>
      {rows.length ? (
        <div className={TABLE_WRAPPER}>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Detalle de ventas del producto o servicio</caption>
              <thead className="bg-slate-50 text-xs text-slate-600">
                <tr>
                  <th scope="col" className="px-3 py-2">
                    Venta
                  </th>
                  {showOrigin && (
                    <th scope="col" className="px-3 py-2">
                      Origen
                    </th>
                  )}
                  <th scope="col" className="px-3 py-2">
                    Fecha
                  </th>
                  <th scope="col" className="px-3 py-2 text-right">
                    Unidades
                  </th>
                  <th scope="col" className="px-3 py-2 text-right">
                    Monto del ítem
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => (
                  <tr key={row.saleId}>
                    <td className="px-3 py-2">
                      <Link
                        className="break-all font-semibold text-secondary hover:underline"
                        to={`/sales/view/${encodeURIComponent(row.saleId)}`}
                      >
                        {row.saleNumber || row.saleId}
                      </Link>
                    </td>
                    {showOrigin && (
                      <td className="px-3 py-2">{row.saleChannel === 'WEB' ? 'Web' : 'Física'}</td>
                    )}
                    <td className="whitespace-nowrap px-3 py-2">
                      {saleDate.format(new Date(row.createdAt))}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {numberFormat.format(row.quantity)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right font-semibold tabular-nums">
                      {formatCurrency(row.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pagination.totalPages > 1 && (
            <nav
              aria-label="Páginas del detalle de ventas"
              className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-3 py-2"
            >
              <span className="text-sm text-slate-600">
                Página {pagination.page} de {pagination.totalPages}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={loading || pagination.page === 1}
                  onClick={() => onPageChange(pagination.page - 1)}
                >
                  Anterior
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={loading || pagination.page === pagination.totalPages}
                  onClick={() => onPageChange(pagination.page + 1)}
                >
                  Siguiente
                </button>
              </div>
            </nav>
          )}
        </div>
      ) : (
        <p className="rounded-lg bg-slate-50 px-4 py-6 text-sm text-slate-600">
          No se registraron ventas de este ítem en el período seleccionado.
        </p>
      )}
    </section>
  )
}

export default function ItemSalesReport({
  defaults,
  showOrigin = false,
}: {
  defaults: ItemSalesPeriod
  showOrigin?: boolean
}) {
  const [channel, setChannel] = useState('')
  const [period, setPeriod] = useState(defaults)
  const [item, setItem] = useState<ReportItem | null>(null)
  const [report, setReport] = useState<ItemSalesResult>()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const request = useRef<AbortController | null>(null)

  useEffect(() => () => request.current?.abort(), [])

  function clearReport() {
    setReport(undefined)
    setError('')
  }

  async function loadPage(page: number) {
    if (!item) {
      setError('Selecciona un producto o servicio.')
      return
    }
    if (!period.startDate || !period.endDate || period.startDate > period.endDate) {
      setError(
        'Ingresa un rango válido. La fecha de inicio debe ser igual o anterior a la fecha de fin.',
      )
      return
    }
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setError('')
    setLoading(true)
    try {
      const result = await fetchItemSalesReport(
        item,
        showOrigin && channel ? { ...period, channel } : period,
        page,
        controller.signal,
      )
      if (!controller.signal.aborted) setReport(result)
    } catch (error) {
      if (!controller.signal.aborted) {
        const message = isAxiosError<{ error?: string }>(error)
          ? error.response?.data?.error
          : undefined
        setError(message || 'No se pudo cargar el reporte. Intenta nuevamente.')
      }
    } finally {
      if (!controller.signal.aborted) setLoading(false)
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!loading) void loadPage(1)
  }

  return (
    <div className="space-y-4">
      <form onSubmit={submit} className="space-y-4">
        <fieldset disabled={loading} className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
          {showOrigin && (
            <ChannelFilter
              value={channel}
              onChange={(value) => {
                setChannel(value)
                clearReport()
              }}
            />
          )}
          <div className="min-w-0">
            <label htmlFor="item-sales-from" className={labelClass}>
              Fecha de inicio
            </label>
            <input
              id="item-sales-from"
              type="date"
              value={period.startDate}
              onChange={(event) => {
                setPeriod({ ...period, startDate: event.currentTarget.value })
                clearReport()
              }}
              className="input-field h-11 w-full min-w-0"
            />
          </div>
          <div className="min-w-0">
            <label htmlFor="item-sales-until" className={labelClass}>
              Fecha de fin
            </label>
            <input
              id="item-sales-until"
              type="date"
              value={period.endDate}
              onChange={(event) => {
                setPeriod({ ...period, endDate: event.currentTarget.value })
                clearReport()
              }}
              className="input-field h-11 w-full min-w-0"
            />
          </div>
          <ItemCatalogPicker
            item={item}
            onSelect={(selected) => {
              setItem(selected)
              clearReport()
            }}
          />
        </fieldset>
        <button type="submit" className={PRIMARY_BTN} disabled={loading}>
          <FaEye aria-hidden="true" /> Ver reporte
        </button>
      </form>
      {loading && (
        <p role="status" className="text-sm text-slate-600">
          Cargando ventas del ítem…
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
      {report && (
        <ItemSalesResults
          showOrigin={showOrigin}
          report={report}
          loading={loading}
          onPageChange={(page) => void loadPage(page)}
        />
      )}
    </div>
  )
}
