import { useEffect, useId, useRef, useState } from 'react'
import { FaCheck, FaSearch, FaTimes } from 'react-icons/fa'

export type SaleCatalogEntry = {
  id: string
  name: string
  sku?: string | null
  stock?: number
}

function normalizeSearch(value: string) {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('es-CL')
    .trim()
}

export function SaleCatalogDialog({
  catalog,
  selectedId,
  onSelect,
  onClose,
}: {
  catalog: SaleCatalogEntry[]
  selectedId?: string | null
  onSelect: (id: string) => void
  onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const titleId = useId()
  const [search, setSearch] = useState('')
  const query = normalizeSearch(search)
  const results = catalog.filter(({ name, sku }) =>
    normalizeSearch(`${name} ${sku ?? ''}`).includes(query),
  )

  useEffect(() => {
    const element = dialog.current
    const trigger = document.activeElement
    element?.showModal()
    searchInput.current?.focus()
    return () => {
      element?.close()
      if (trigger instanceof HTMLElement) trigger.focus({ preventScroll: true })
    }
  }, [])

  return (
    <dialog
      ref={dialog}
      className="sale-catalog-dialog"
      aria-labelledby={titleId}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          onClose()
        }
      }}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      <div className="sale-catalog-dialog__header">
        <div className="flex items-center justify-between gap-2">
          <h2 id={titleId} className="text-base font-bold text-dark">
            {selectedId ? 'Cambiar producto o servicio' : 'Agregar producto o servicio'}
          </h2>
          <button
            className="sale-catalog-dialog__close"
            type="button"
            aria-label="Cerrar catálogo"
            onClick={onClose}
          >
            <FaTimes aria-hidden="true" />
          </button>
        </div>
        <div className="relative">
          <FaSearch
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-500"
          />
          <input
            ref={searchInput}
            type="search"
            aria-label="Buscar en el catálogo"
            placeholder="Buscar por nombre o SKU"
            value={search}
            onChange={(event) => setSearch(event.currentTarget.value)}
            className="sale-catalog-dialog__search"
          />
        </div>
      </div>
      <ul className="sale-catalog-dialog__results" aria-label="Resultados del catálogo">
        {results.map(({ id, name, sku, stock }) => (
          <li key={id}>
            <button
              type="button"
              onClick={() => onSelect(id)}
              className="sale-catalog-dialog__result"
              aria-current={id === selectedId ? 'true' : undefined}
            >
              <span className="min-w-0">
                <span className="sale-catalog-dialog__name">{name}</span>
                <span className="sale-catalog-dialog__meta">
                  {stock === undefined ? 'Servicio' : `Producto · Stock ${stock}`}
                  {sku && ` · SKU ${sku}`}
                </span>
              </span>
              {id === selectedId && <FaCheck aria-hidden="true" className="text-primary" />}
            </button>
          </li>
        ))}
      </ul>
      {!results.length && (
        <p role="status" className="px-4 py-6 text-sm text-slate-600">
          {query ? 'No se encontraron productos ni servicios.' : 'El catálogo está vacío.'}
        </p>
      )}
    </dialog>
  )
}
