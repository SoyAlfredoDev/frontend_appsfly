import { useState, type FormEvent } from 'react'
import { FaChevronDown, FaPlus, FaTrash } from 'react-icons/fa'
import BarcodeScanListener from '../scan/BarcodeScanListener.jsx'
import formatCurrency from '../../utils/formatCurrency.js'
import { PRIMARY_BTN, TABLE_INPUT } from '../../utils/expenseUiPatterns.js'
import { QuantityStepper } from './SaleRegisterLineItem.jsx'
import { SaleCatalogDialog, type SaleCatalogEntry } from './SaleCatalogDialog'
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
  productSKU?: string | null
  productStock?: number | null
  quantityOnHand?: number | null
  serviceId?: string
  serviceName?: string
  serviceSKU?: string | null
}

type SaleRegisterItemsProps = {
  rows: SaleLine[]
  productsServices: CatalogItem[]
  disabled: boolean
  scanEnabled: boolean
  onScan: (code: string) => void | Promise<void>
  onSelectProduct: (catalogId: string, rowId: string | null) => void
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
  onSelectProduct,
  onAmountStep,
  onAmountInput,
  onPriceInput,
  onDelete,
}: SaleRegisterItemsProps) {
  const [picker, setPicker] = useState<{ rowId: string | null } | null>(null)
  const catalog = productsServices.flatMap((item): SaleCatalogEntry[] => {
    if (item.productId) {
      return [
        {
          id: item.productId,
          name: item.productName || 'Producto sin nombre',
          sku: item.productSKU,
          stock: Number(item.productStock ?? item.quantityOnHand ?? 0),
        },
      ]
    }
    if (item.serviceId) {
      return [
        {
          id: item.serviceId,
          name: item.serviceName || 'Servicio sin nombre',
          sku: item.serviceSKU,
        },
      ]
    }
    return []
  })
  const catalogById = new Map(catalog.map((entry) => [entry.id, entry]))
  const selectedRows = rows.filter((row) => row.saleDetailProductServiceId)
  const activeRow = rows.find((row) => row.saleDetailId === picker?.rowId)
  const closePicker = () => setPicker(null)

  return (
    <section aria-labelledby="sale-register-items-title" className="sale-register-items">
      <div className="sale-register-items__toolbar">
        <div className="min-w-0">
          <h2 id="sale-register-items-title" className="text-sm font-semibold text-gray-900">
            Productos y Servicios
          </h2>
          <p className="text-xs text-gray-500">
            {selectedRows.length} {selectedRows.length === 1 ? 'ítem' : 'ítems'}
          </p>
        </div>
        <fieldset className="sale-register-items__scanner" disabled={!scanEnabled}>
          <BarcodeScanListener
            enabled={scanEnabled}
            onScan={onScan}
            placeholder="Escanear código o SKU"
          />
        </fieldset>
        <button
          type="button"
          className={`${PRIMARY_BTN} sale-register-items__add`}
          onClick={() => setPicker({ rowId: null })}
          aria-haspopup="dialog"
          disabled={disabled}
        >
          <FaPlus aria-hidden="true" /> Agregar ítem
        </button>
      </div>

      {!selectedRows.length && (
        <p className="sale-register-items__empty">Aún no hay productos ni servicios en la venta.</p>
      )}
      <div className="sale-register-items__list">
        {rows.map((row, index) => {
          if (!row.saleDetailProductServiceId) return null
          const entry = catalogById.get(row.saleDetailProductServiceId)
          const typeLabel = row.saleDetailType === 'PRODUCT' ? 'Producto' : 'Servicio'

          return (
            <article
              key={row.saleDetailId}
              aria-label={`Ítem ${index + 1}`}
              className="sale-register-items__row"
            >
              <div className="sale-register-items__product">
                <button
                  type="button"
                  className="sale-register-items__selector"
                  aria-haspopup="dialog"
                  disabled={disabled}
                  onClick={() => setPicker({ rowId: row.saleDetailId })}
                >
                  <span className="sale-register-items__name">{entry?.name ?? typeLabel}</span>
                  <FaChevronDown aria-hidden="true" />
                </button>
                <div className="sale-register-items__details">
                  <span>{typeLabel}</span>
                  {row.saleDetailSKU && <span className="font-mono">SKU {row.saleDetailSKU}</span>}
                </div>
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
                <label
                  className="sale-register-items__caption"
                  htmlFor={`sale-item-price-${index}`}
                >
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
      </div>
      {picker && !disabled && (
        <SaleCatalogDialog
          catalog={catalog}
          selectedId={activeRow?.saleDetailProductServiceId}
          onClose={closePicker}
          onSelect={(catalogId) => {
            onSelectProduct(catalogId, picker.rowId)
            closePicker()
          }}
        />
      )}
    </section>
  )
}
