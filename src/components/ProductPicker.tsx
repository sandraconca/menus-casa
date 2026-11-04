// «Elegir producto» (paso C2): busca en el catálogo guardado y deja elegir a mano. Nunca asigna
// el primer resultado: separa coincidencias adecuadas de alternativas que hay que revisar.
import { useEffect, useState } from 'react'
import { offerText, shortDate } from '../mercadona/format'
import type { SearchHit, SearchResults } from '../mercadona/search'
import { searchProducts, type CatalogInfo, type CatalogRow } from '../lib/products'
import { visibleChoice } from '../shopping/products'
import { SearchIcon } from './icons'
import ProductPhoto from './ProductPhoto'
import Sheet from './Sheet'

type Props = {
  ingredientName: string
  /** Términos del campo ingredients.aliases (0010), si los hay. */
  aliases?: string[]
  /** Sección del ingrediente, para no confundir frescos con congelados o preparados. */
  section?: string | null
  currentId: string | null
  habitualId: string | null
  catalog: CatalogInfo | null
  onUse: (product: CatalogRow, asHabitual: boolean) => void
  onClose: () => void
}

/** «Pavo 92% (lonchas)» → «pavo lonchas»: primera búsqueda a partir del nombre del ingrediente. */
const firstSearch = (name: string) => name.replace(/[()]/g, ' ').replace(/\d+\s*%/g, ' ').replace(/\s+/g, ' ').trim()

const EMPTY: SearchResults<CatalogRow> = { adequate: [], alternatives: [], terms: [], broadened: false }

export default function ProductPicker({ ingredientName, aliases = [], section = null, currentId, habitualId, catalog, onUse, onClose }: Props) {
  const [term, setTerm] = useState(firstSearch(ingredientName))
  const [results, setResults] = useState<SearchResults<CatalogRow> | null>(null)
  const [error, setError] = useState(false)
  const [chosen, setChosen] = useState<CatalogRow | null>(null)
  const [broadened, setBroadened] = useState(false)
  const aliasKey = aliases.join('|')

  useEffect(() => {
    let alive = true
    const t = setTimeout(() => {
      searchProducts(term, { aliases, section, broaden: broadened })
        .then((r) => alive && (setResults(r), setError(false)))
        .catch(() => alive && (setResults(EMPTY), setError(true)))
    }, 300)
    return () => {
      alive = false
      clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- aliasKey resume el contenido de aliases
  }, [term, aliasKey, section, broadened])

  // Solo se puede confirmar lo que sigue visible en los resultados actuales.
  const all = results ? [...results.adequate, ...results.alternatives].map((h) => h.product) : []
  const confirmable = visibleChoice(chosen, all)
  const empty = !catalog

  const choose = (hit: SearchHit<CatalogRow>) => {
    const selected = confirmable?.id === hit.product.id
    setChosen(selected ? null : hit.product)
  }

  return (
    <Sheet label="Elegir producto" subtitle={ingredientName} title="Elegir producto" onClose={onClose}>
      <label className="flex h-12 items-center gap-2 rounded-[14px] border-[1.5px] border-accent px-3.5">
        <SearchIcon size={18} className="shrink-0 text-ink-soft" />
        <input
          aria-label="Buscar producto"
          value={term}
          onChange={(e) => {
            setTerm(e.target.value)
            setChosen(null)
            setBroadened(false)
            setResults(null)
          }}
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
        {!error && empty && results?.adequate.length === 0 && results?.alternatives.length === 0 && (
          <p className="m-0 rounded-[14px] bg-[#FFF4D6] p-3 text-[13px] text-[#5C3F00]">El catálogo aún no está importado.</p>
        )}
        {!error && !empty && results && results.adequate.length === 0 && results.alternatives.length === 0 && term.trim().length === 0 && (
          <p className="m-0 rounded-[14px] bg-[#FFF4D6] p-3 text-[13px] text-[#5C3F00]">
            Escribe un nombre para buscar en Mercadona.
          </p>
        )}
        {!error && !empty && results && results.adequate.length === 0 && results.alternatives.length === 0 && term.trim().length > 0 && (
          <p className="m-0 rounded-[14px] bg-[#FFF4D6] p-3 text-[13px] text-[#5C3F00]">
            Nada con «{term.trim()}». Prueba con otra palabra o amplía la búsqueda.
          </p>
        )}
        {results === null && !error && <p className="m-0 p-3 text-center text-sm text-ink-soft">Buscando…</p>}

        {results && results.adequate.length > 0 && (
          <section className="mt-3">
            <h2 className="m-0 px-1 pb-1 text-[13px] font-semibold text-ink-soft">Coincidencias</h2>
            <ul className="m-0 list-none p-0">
              {results.adequate.map((hit) => (
                <HitRow key={`ok-${hit.product.id}`} hit={hit} selected={confirmable?.id === hit.product.id} currentId={currentId} habitualId={habitualId} onChoose={() => choose(hit)} />
              ))}
            </ul>
          </section>
        )}

        {results && results.alternatives.length > 0 && (
          <section className="mt-3">
            <h2 className="m-0 px-1 pb-1 text-[13px] font-semibold text-ink-soft">Alternativas para revisar</h2>
            <p className="m-0 px-1 pb-1 text-[12px] leading-[1.4] text-ink-soft">
              Pueden no ser el mismo alimento, corte o formato. Revisad antes de elegir.
            </p>
            <ul className="m-0 list-none p-0">
              {results.alternatives.map((hit) => (
                <HitRow key={`rev-${hit.product.id}`} hit={hit} selected={confirmable?.id === hit.product.id} currentId={currentId} habitualId={habitualId} onChoose={() => choose(hit)} />
              ))}
            </ul>
          </section>
        )}

        {results && !results.broadened && (results.adequate.length > 0 || results.alternatives.length > 0) && (
          <button
            type="button"
            onClick={() => setBroadened(true)}
            className="mt-3 min-h-11 rounded-xl border border-[#DDE1E7] bg-surface px-3 text-[13.5px] font-bold text-accent"
          >
            Ver más resultados
          </button>
        )}
        {results?.broadened && (
          <p className="m-0 px-1 pt-2 text-[12px] text-ink-soft">Resultados ampliados con sinónimos y términos relacionados.</p>
        )}
      </div>

      <div className="sticky bottom-0 -mx-4 mt-2 flex gap-2.5 bg-surface px-4 pt-3">
        <button
          type="button"
          disabled={!confirmable}
          onClick={() => confirmable && onUse(confirmable, false)}
          className="h-[52px] flex-1 rounded-2xl border border-[#DDE1E7] bg-surface text-[14px] font-bold text-[#3E4757] disabled:opacity-50"
        >
          Usar esta semana
        </button>
        <button
          type="button"
          disabled={!confirmable}
          onClick={() => confirmable && onUse(confirmable, true)}
          className="h-[52px] flex-1 rounded-2xl bg-accent px-2 text-[14px] leading-tight font-bold text-white disabled:opacity-50"
        >
          Usar y guardar como habitual
        </button>
      </div>
    </Sheet>
  )
}

function HitRow({
  hit,
  selected,
  currentId,
  habitualId,
  onChoose,
}: {
  hit: SearchHit<CatalogRow>
  selected: boolean
  currentId: string | null
  habitualId: string | null
  onChoose: () => void
}) {
  const p = hit.product
  const review = hit.fit === 'review'
  return (
    <li>
      <button
        type="button"
        aria-pressed={selected}
        onClick={onChoose}
        className={`my-1 flex w-full items-center gap-3 rounded-2xl border-[1.5px] p-2 text-left ${selected ? 'border-accent bg-[#FFF5F2]' : 'border-transparent'}`}
      >
        <ProductPhoto url={p.thumbnail_url} alt={p.name} size={56} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-start justify-between gap-2">
            <span className="text-[14.5px] leading-tight font-bold">{p.name}</span>
            <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-bold ${review ? 'bg-[#FFF3D6] text-[#7A5200]' : 'bg-[#E8F5EA] text-[#22562B]'}`}>
              {review ? 'Revisar' : 'Coincide'}
            </span>
          </span>
          <span className="text-[12.5px] leading-snug text-[#3E4757]">{offerText(p)}</span>
          <span className="truncate text-[11.5px] text-ink-soft">
            {p.id === currentId ? 'Elegido esta semana · ' : p.id === habitualId ? 'Vuestro habitual · ' : ''}
            {p.category}
          </span>
          {hit.reasons.length > 0 && <span className="text-[11.5px] leading-snug text-[#8A5A00]">{hit.reasons.join(' · ')}</span>}
        </span>
      </button>
    </li>
  )
}
