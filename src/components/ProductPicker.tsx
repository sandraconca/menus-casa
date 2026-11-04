// «Elegir producto» (paso C2): busca en el catálogo guardado y deja elegir a mano. Nunca asigna
// el primer resultado: hasta que se toca uno, no hay nada elegido.
import { useEffect, useState } from 'react'
import { offerText, shortDate } from '../mercadona/format'
import { searchProducts, type CatalogInfo, type CatalogRow } from '../lib/products'
import { SearchIcon } from './icons'
import ProductPhoto from './ProductPhoto'
import Sheet from './Sheet'

type Props = {
  ingredientName: string
  currentId: string | null
  habitualId: string | null
  catalog: CatalogInfo | null
  onUse: (product: CatalogRow, asHabitual: boolean) => void
  onClose: () => void
}

/** «Pavo 92% (lonchas)» → «pavo lonchas»: primera búsqueda a partir del nombre del ingrediente. */
const firstSearch = (name: string) => name.replace(/[()]/g, ' ').replace(/\d+\s*%/g, ' ').replace(/\s+/g, ' ').trim()

export default function ProductPicker({ ingredientName, currentId, habitualId, catalog, onUse, onClose }: Props) {
  const [term, setTerm] = useState(firstSearch(ingredientName))
  const [results, setResults] = useState<CatalogRow[] | null>(null)
  const [error, setError] = useState(false)
  const [chosen, setChosen] = useState<CatalogRow | null>(null)

  useEffect(() => {
    let alive = true
    const t = setTimeout(() => {
      searchProducts(term)
        .then((rows) => alive && (setResults(rows), setError(false)))
        .catch(() => alive && (setResults([]), setError(true)))
    }, 300)
    return () => {
      alive = false
      clearTimeout(t)
    }
  }, [term])

  const empty = !catalog
  return (
    <Sheet label="Elegir producto" subtitle={ingredientName} title="Elegir producto" onClose={onClose}>
      <label className="flex h-12 items-center gap-2 rounded-[14px] border-[1.5px] border-accent px-3.5">
        <SearchIcon size={18} className="shrink-0 text-ink-soft" />
        <input
          aria-label="Buscar producto"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          placeholder="Macarrones, tomate triturado…"
          autoComplete="off"
          enterKeyHint="search"
          className="min-w-0 flex-1 text-base outline-none"
        />
      </label>
      {catalog && (
        <p className="mt-2 mb-0 text-[12px] leading-[1.4] text-ink-soft">
          Precios de referencia del {shortDate(catalog.source_date)}
          {catalog.warehouse ? '' : ', almacén sin determinar'}: pueden no coincidir con vuestra tienda.
        </p>
      )}

      <div aria-live="polite" className="mt-2 flex flex-col">
        {error && (
          <p className="m-0 rounded-[14px] bg-[#FFF4D6] p-3 text-[13px] text-[#5C3F00]">
            No se puede consultar el catálogo ahora. La lista sigue funcionando sin producto.
          </p>
        )}
        {!error && empty && results?.length === 0 && (
          <p className="m-0 rounded-[14px] bg-[#FFF4D6] p-3 text-[13px] text-[#5C3F00]">El catálogo aún no está importado.</p>
        )}
        {!error && !empty && results?.length === 0 && term.trim().length >= 2 && (
          <p className="m-0 p-3 text-center text-sm text-ink-soft">Nada con «{term.trim()}». Prueba con otra palabra.</p>
        )}
        {results === null && <p className="m-0 p-3 text-center text-sm text-ink-soft">Buscando…</p>}
        <ul className="m-0 list-none p-0">
          {results?.map((p) => {
            const selected = chosen?.id === p.id
            return (
              <li key={p.id}>
                <button
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setChosen(selected ? null : p)}
                  className={`my-1 flex w-full items-center gap-3 rounded-2xl border-[1.5px] p-2 text-left ${selected ? 'border-accent bg-[#FFF5F2]' : 'border-transparent'}`}
                >
                  <ProductPhoto url={p.thumbnail_url} alt={p.name} size={56} />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-[14.5px] leading-tight font-bold">{p.name}</span>
                    <span className="text-[12.5px] leading-snug text-[#3E4757]">{offerText(p)}</span>
                    <span className="truncate text-[11.5px] text-ink-soft">
                      {p.id === currentId ? 'Elegido esta semana · ' : p.id === habitualId ? 'Vuestro habitual · ' : ''}
                      {p.category}
                    </span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </div>

      <div className="sticky bottom-0 -mx-4 mt-2 flex gap-2.5 bg-surface px-4 pt-3">
        <button
          type="button"
          disabled={!chosen}
          onClick={() => chosen && onUse(chosen, false)}
          className="h-[52px] flex-1 rounded-2xl border border-[#DDE1E7] bg-surface text-[14px] font-bold text-[#3E4757] disabled:opacity-50"
        >
          Usar esta semana
        </button>
        <button
          type="button"
          disabled={!chosen}
          onClick={() => chosen && onUse(chosen, true)}
          className="h-[52px] flex-1 rounded-2xl bg-accent px-2 text-[14px] leading-tight font-bold text-white disabled:opacity-50"
        >
          Usar y guardar como habitual
        </button>
      </div>
    </Sheet>
  )
}
