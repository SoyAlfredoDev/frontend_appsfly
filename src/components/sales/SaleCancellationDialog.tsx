import { isAxiosError } from 'axios'
import { type FormEvent, useEffect, useId, useRef, useState } from 'react'
import {
  cancelSale,
  getSaleCancellation,
  registerSaleRefund,
  type SaleCancellationPreview,
  type SaleCancellationResult,
} from '../../api/saleCancellation'
import { formatBusinessDate, formatBusinessDateTime } from '../../utils/businessTime.js'
import { getDailySalePaymentLabel } from '../../utils/dailySalesUi.js'

const currency = new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP' })
const secondaryButton =
  'rounded-lg border border-slate-300 bg-white px-4 py-2 font-semibold text-slate-800'
const primaryButton =
  'rounded-lg bg-red-700 px-4 py-2 font-semibold text-white hover:bg-red-800 disabled:opacity-60'
const field = 'w-full rounded-lg border border-slate-300 p-2 text-slate-900'

function readOperationError(error: unknown) {
  const response = isAxiosError<{ message?: string; code?: string }>(error)
    ? error.response
    : undefined
  if (!response || response.status >= 500) {
    return {
      message: 'No se pudo confirmar el resultado. Actualiza los datos antes de reintentar.',
      refresh: true,
    }
  }
  const { data } = response
  return {
    message: data?.message || 'No se pudo completar la operación. Intenta nuevamente.',
    refresh: ['SALE_CHANGED', 'SALE_ALREADY_CANCELLED', 'DAY_CLOSED'].includes(data?.code ?? ''),
  }
}

export default function SaleCancellationDialog({
  saleId,
  isCancelled,
  timeZone,
  onClose,
  onCancelled,
}: {
  saleId: string
  isCancelled: boolean
  timeZone?: string
  onClose: () => void
  onCancelled: (result: SaleCancellationResult) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const [preview, setPreview] = useState<SaleCancellationPreview>()
  const [loadError, setLoadError] = useState('')
  const [operationError, setOperationError] = useState<ReturnType<typeof readOperationError>>()
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [reason, setReason] = useState('')
  const [creditNoteFolio, setCreditNoteFolio] = useState('')
  const [restock, setRestock] = useState<Record<string, number>>({})
  const [paymentId, setPaymentId] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])

  useEffect(() => {
    let active = true
    getSaleCancellation(saleId)
      .then((value) => {
        if (active) setPreview(value)
      })
      .catch(() => {
        if (active) setLoadError('No se pudo consultar la venta.')
      })
    return () => {
      active = false
    }
  }, [saleId, loadAttempt])

  const cancelled = isCancelled || Boolean(preview?.cancelledAt)
  const pendingRefunds = preview?.payments.filter((payment) => !payment.refundedAt) ?? []
  const paid = preview?.payments.reduce((total, payment) => total + payment.paymentAmount, 0) ?? 0
  const canSave = !saving && !operationError?.refresh && !preview?.blockReason

  function close() {
    if (preview?.cancelledAt && !isCancelled) {
      onCancelled(preview.cancellation ?? { saleCancelledAt: preview.cancelledAt })
    }
    onClose()
  }

  function reloadPreview() {
    setPreview(undefined)
    setLoadError('')
    setOperationError(undefined)
    setPaymentId('')
    setRestock({})
    setCreditNoteFolio('')
    setLoadAttempt((attempt) => attempt + 1)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canSave || !preview || (cancelled ? !paymentId : !reason.trim())) return
    setSaving(true)
    setOperationError(undefined)
    try {
      if (cancelled) {
        const { refundedAt } = await registerSaleRefund(saleId, paymentId)
        setPreview({
          ...preview,
          payments: preview.payments.map((payment) =>
            payment.paymentId === paymentId ? { ...payment, refundedAt } : payment,
          ),
        })
        setPaymentId('')
      } else {
        const result = await cancelSale(saleId, {
          reason: reason.trim(),
          restock: Object.fromEntries(
            Object.entries(restock).filter(([, quantity]) => quantity > 0),
          ),
          ...(creditNoteFolio && { creditNoteFolio: Number(creditNoteFolio) }),
          ...(preview.previewVersion && { previewVersion: preview.previewVersion }),
        })
        onCancelled(result)
        onClose()
      }
    } catch (error) {
      setOperationError(readOperationError(error))
    } finally {
      setSaving(false)
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        if (!saving) close()
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-xl rounded-2xl bg-white p-5 text-slate-900 shadow-xl backdrop:bg-slate-900/60 sm:p-6"
    >
      <form onSubmit={submit} className="space-y-4">
        <h2 id={titleId} className="text-xl font-bold">
          {cancelled ? 'Devoluciones de la venta' : 'Anular venta'}
        </h2>
        {loadError && (
          <div role="alert" className="text-sm text-red-800">
            {loadError}{' '}
            <button type="button" className="underline" onClick={reloadPreview}>
              Reintentar
            </button>
          </div>
        )}
        {!preview && !loadError && <p role="status">Consultando la venta…</p>}
        {preview &&
          (cancelled ? (
            <>
              {preview.payments.length === 0 && <p>Esta venta no tiene abonos.</p>}
              {preview.payments
                .filter((payment) => payment.refundedAt)
                .map((payment) => (
                  <p key={payment.paymentId} className="text-sm text-emerald-800">
                    {currency.format(payment.paymentAmount)} ·{' '}
                    {getDailySalePaymentLabel(payment.paymentMethod)} · Devuelto el{' '}
                    {formatBusinessDateTime(payment.refundedAt, timeZone)}
                  </p>
                ))}
              {pendingRefunds.length > 0 && preview.blockReason && (
                <p role="alert" className="rounded-lg bg-amber-50 p-3 text-amber-900">
                  {preview.blockReason}
                </p>
              )}
              {pendingRefunds.length > 0 && !preview.blockReason && (
                <>
                  <p className="text-sm text-slate-700">
                    Registra el abono completo después de devolverlo por el medio de pago original.
                  </p>
                  <label className="block space-y-1 font-semibold">
                    <span>Abono ya devuelto</span>
                    <select
                      required
                      disabled={!canSave}
                      className={field}
                      value={paymentId}
                      onChange={(event) => setPaymentId(event.target.value)}
                    >
                      <option value="">Seleccionar abono</option>
                      {pendingRefunds.map((p, index) => (
                        <option key={p.paymentId} value={p.paymentId}>
                          Abono {index + 1} · {currency.format(p.paymentAmount)} ·{' '}
                          {getDailySalePaymentLabel(p.paymentMethod)} ·{' '}
                          {formatBusinessDate(p.createdAt, timeZone)}
                        </option>
                      ))}
                    </select>
                  </label>
                </>
              )}
            </>
          ) : preview.blockReason ? (
            <p role="alert" className="rounded-lg bg-amber-50 p-3 text-amber-900">
              {preview.blockReason}
            </p>
          ) : (
            <>
              <p className="text-sm text-slate-700">
                La venta quedará anulada en el historial. Se retirarán{' '}
                {currency.format(preview.pending)} de cuentas por cobrar.
              </p>
              {paid > 0 && (
                <p className="text-sm text-slate-700">
                  Abonos por devolver {currency.format(paid)}. Podrás registrar cada devolución
                  después de hacerla.
                </p>
              )}
              <label className="block space-y-1 font-semibold">
                <span>Motivo de anulación</span>
                <textarea
                  required
                  disabled={!canSave}
                  maxLength={500}
                  className={field}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
              </label>
              {preview.products.length > 0 && (
                <fieldset className="space-y-2">
                  <legend className="font-semibold">Unidades a reponer</legend>
                  <p className="text-sm text-slate-700">
                    Indica solo las unidades sin entregar o que volvieron al inventario.
                  </p>
                  {preview.products.map((product) => (
                    <label
                      key={product.detailId}
                      className="flex items-center justify-between gap-3"
                    >
                      <span className="min-w-0 break-words text-sm">
                        {product.name}
                        {product.sku && ` · ${product.sku}`} (máx. {product.maxQuantity})
                      </span>
                      <input
                        type="number"
                        disabled={!canSave}
                        min={0}
                        max={product.maxQuantity}
                        className={`${field} max-w-24 shrink-0`}
                        value={restock[product.detailId] ?? 0}
                        onChange={(event) =>
                          setRestock({ ...restock, [product.detailId]: Number(event.target.value) })
                        }
                      />
                    </label>
                  ))}
                </fieldset>
              )}
              <label className="block space-y-1 font-semibold">
                <span>
                  Folio de nota de crédito{preview.taxDocument ? '' : ' (si corresponde)'}
                </span>
                {preview.taxDocument && (
                  <span className="block text-sm font-normal">
                    Ingresa la nota de crédito ya emitida para el documento
                    {preview.taxDocument.folio ? ` N.º ${preview.taxDocument.folio}` : ''}.
                  </span>
                )}
                <input
                  type="number"
                  disabled={!canSave}
                  min={1}
                  max={2147483647}
                  required={Boolean(preview.taxDocument)}
                  value={creditNoteFolio}
                  className={field}
                  onChange={(event) => setCreditNoteFolio(event.target.value)}
                />
              </label>
            </>
          ))}
        {operationError && (
          <div role="alert" className="text-sm text-red-800">
            {operationError.message}{' '}
            {operationError.refresh && (
              <button type="button" className="underline" onClick={reloadPreview}>
                Actualizar datos
              </button>
            )}
          </div>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={secondaryButton} disabled={saving} onClick={close}>
            Cerrar
          </button>
          {preview && !cancelled && !preview.blockReason && (
            <button type="submit" className={primaryButton} disabled={!canSave || !reason.trim()}>
              {saving ? 'Guardando…' : 'Confirmar anulación'}
            </button>
          )}
          {cancelled && pendingRefunds.length > 0 && !preview?.blockReason && (
            <button type="submit" className={primaryButton} disabled={!canSave || !paymentId}>
              {saving ? 'Guardando…' : 'Registrar devolución'}
            </button>
          )}
        </div>
      </form>
    </dialog>
  )
}
