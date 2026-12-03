import { useEffect, useRef, type ChangeEvent, type FormEvent } from 'react'
import { FaPlus, FaTrash } from 'react-icons/fa'
import BarcodeScanListener from '../scan/BarcodeScanListener.jsx'
import formatCurrency from '../../utils/formatCurrency.js'
import { PRIMARY_BTN, TABLE_INPUT } from '../../utils/expenseUiPatterns.js'
import { ProductSelect, QuantityStepper } from './SaleRegisterLineItem.jsx'
import './SaleRegisterItems.css'

type SaleLine = {
  saleDetailId: string
  saleDetailProductServiceId: string | null
  saleDetailType: 'PRODUCT' | 'SERVICE' | null
  saleDetailSKU: string | null
  saleDetailAmount: number
  saleDetailPrice: number
  saleDetailPriceFixed?: boolean
  saleDetailTotal: number
}

type CatalogItem = {
  productId?: string
  productName?: string
  serviceId?: string
  serviceName?: string
}

type SaleRegisterItemsProps = {
  rows: SaleLine[]
  productsServices: CatalogItem[]
  disabled: boolean
  scanEnabled: boolean
  onScan: (code: string) => void | Promise<void>
  onAdd: () => void
  onSelectProduct: (event: ChangeEvent<HTMLSelectElement>, index: number) => void
  onAmountStep: (index: number, direction: -1 | 1) => void
  onAmountInput: (index: number, field: 'saleDetailAmount', value: string) => void
  onPriceInput: (index: number, field: 'saleDetailPrice', value: string) => void
  onDelete: (id: string) => void
}

export function SaleRegisterItems({
  rows,
  productsServices,
  disabled,
  scanEnabled,
  onScan,
  onAdd,
  onSelectProduct,
  onAmountStep,
  onAmountInput,
  onPriceInput,
  onDelete,
}: SaleRegisterItemsProps) {
  const latestRow = useRef<HTMLElement>(null)
  const focusAddedItem = useRef(false)
  const itemCount = rows.filter((row) => row.saleDetailProductServiceId).length
  const catalogNames = new Map(
    productsServices.map((item) => [
      item.productId ?? item.serviceId,
      item.productName ?? item.serviceName,
    ]),
  )

  useEffect(() => {
    if (!focusAddedItem.current) return
    focusAddedItem.current = false
    const selector = latestRow.current?.querySelector('select')
    selector?.focus({ preventScroll: true })
    selector?.scrollIntoView({ block: 'nearest' })
  }, [rows.length])

  return (
    <section aria-labelledby="sale-register-items-title" className="sale-register-items">
      <div className="sale-register-items__toolbar">
        <div className="min-w-0">
          <h2 id="sale-register-items-title" className="text-sm font-semibold text-gray-900">
            Productos y Servicios
          </h2>
          <p className="text-xs text-gray-500">
            {itemCount} {itemCount === 1 ? 'ítem agregado' : 'ítems agregados'}
          </p>
        </div>
        <fieldset className="sale-register-items__scanner" disabled={!scanEnabled}>
          <BarcodeScanListener
            enabled={scanEnabled}
            onScan={onScan}
            placeholder="Escanear barcode / QR / SKU…"
          />
        </fieldset>
        <button
          type="button"
          className={`${PRIMARY_BTN} sale-register-items__add`}
          onClick={() => {
            focusAddedItem.current = true
            onAdd()
          }}
          disabled={disabled}
        >
          <FaPlus aria-hidden="true" /> Agregar ítem
        </button>
      </div>

      {!rows.length && <p className="px-4 py-6 text-sm text-gray-500">Sin ítems agregados.</p>}
      {rows.map((row, index) => {
        const selectedName = catalogNames.get(row.saleDetailProductServiceId ?? undefined)
        const typeLabel =
          row.saleDetailType === 'PRODUCT'
            ? 'Producto'
            : row.saleDetailType === 'SERVICE'
              ? 'Servicio'
              : null

        return (
          <article
            key={row.saleDetailId}
            ref={index === rows.length - 1 ? latestRow : undefined}
            aria-label={`Ítem ${index + 1}`}
            className="sale-register-items__row"
          >
            <div className="sale-register-items__product">
              <span aria-hidden="true" className="sale-register-items__caption">
                Producto o servicio
              </span>
              <ProductSelect
                productsServices={productsServices}
                value={row.saleDetailProductServiceId}
                onChange={(event: ChangeEvent<HTMLSelectElement>) => onSelectProduct(event, index)}
                className="sale-register-items__field"
                disabled={disabled}
                label="Producto o servicio"
              />
              {selectedName && selectedName.length > 28 && (
                <p className="sale-register-items__full-name">{selectedName}</p>
              )}
              {(typeLabel || row.saleDetailSKU) && (
                <div className="sale-register-items__details">
                  {typeLabel && <span>{typeLabel}</span>}
                  {row.saleDetailSKU && <span className="font-mono">SKU {row.saleDetailSKU}</span>}
                </div>
              )}
            </div>

            <div className="sale-register-items__quantity">
              <span aria-hidden="true" className="sale-register-items__caption">
                Cantidad
              </span>
              <QuantityStepper
                amount={row.saleDetailAmount}
                onStep={(direction: -1 | 1) => onAmountStep(index, direction)}
                onInput={(event: FormEvent<HTMLInputElement>) =>
                  onAmountInput(index, 'saleDetailAmount', event.currentTarget.value)
                }
                mobile
                disabled={disabled}
              />
            </div>

            <div className="sale-register-items__price">
              <label className="sale-register-items__caption" htmlFor={`sale-item-price-${index}`}>
                Precio unitario
              </label>
              <input
                id={`sale-item-price-${index}`}
                type="number"
                inputMode="decimal"
                value={row.saleDetailPrice}
                onInput={(event) =>
                  onPriceInput(index, 'saleDetailPrice', event.currentTarget.value)
                }
                disabled={disabled || row.saleDetailPriceFixed}
                className={`${TABLE_INPUT} sale-register-items__field text-right font-mono disabled:bg-gray-50 disabled:text-gray-500`}
              />
            </div>

            <div className="sale-register-items__subtotal">
              <span className="sale-register-items__caption">Subtotal</span>
              <strong className="font-mono text-sm text-primary">
                {formatCurrency(row.saleDetailTotal)}
              </strong>
            </div>

            <button
              type="button"
              aria-label="Eliminar ítem"
              title="Eliminar ítem"
              className="sale-register-items__delete text-red-600 hover:bg-red-50"
              disabled={disabled}
              onClick={() => onDelete(row.saleDetailId)}
            >
              <FaTrash aria-hidden="true" />
            </button>
          </article>
        )
      })}
    </section>
  )
}
