import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import CategoryTag from '../components/CategoryTag'
import { PlusIcon, SearchIcon, UploadIcon } from '../components/icons'
import { useHouseholdId } from '../lib/auth'
import {
  CARB_LABEL,
  CATEGORIES,
  CATEGORY_CLASS,
  CATEGORY_LABEL,
  ROLE_LABEL,
  SLOT_FIT_LABEL,
  dishCategory,
  searchKey,
  type Category,
  type Dish,
} from '../lib/catalog'
import { listDishes } from '../lib/dishes'

type SlotFilter = 'comida' | 'cena' | null

export default function Platos() {
  const householdId = useHouseholdId()
  const [dishes, setDishes] = useState<Dish[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [slot, setSlot] = useState<SlotFilter>(null)
  const [category, setCategory] = useState<Category | null>(null)
  const [showInactive, setShowInactive] = useState(false)
  // Platos con la receta sin revisar (?pendientes=1 viene del importador de recetas).
  const [params] = useSearchParams()
  const [pending, setPending] = useState(params.get('pendientes') === '1')

  useEffect(() => {
    listDishes(householdId).then(setDishes, (e: Error) => setError(e.message))
  }, [householdId])

  const active = useMemo(() => (dishes ?? []).filter((d) => d.active), [dishes])
  const inactive = useMemo(() => (dishes ?? []).filter((d) => !d.active), [dishes])

  const visible = useMemo(() => {
    const q = searchKey(query)
    return active.filter(
      (d) =>
        (!q || searchKey(d.name).includes(q)) &&
        (!slot || d.slot_fit === slot || d.slot_fit === 'ambas') &&
        (!category || dishCategory(d.protein, d.veg_level) === category) &&
        (!pending || d.ingredients_status === 'pendiente'),
    )
  }, [active, query, slot, category, pending])
  const pendingCount = active.filter((d) => d.ingredients_status === 'pendiente').length

  const counts = {
    comida: active.filter((d) => d.slot_fit === 'comida').length,
    cena: active.filter((d) => d.slot_fit === 'cena').length,
    ambas: active.filter((d) => d.slot_fit === 'ambas').length,
  }
  const filtered = Boolean(query || slot || category || pending)

  return (
    <main className="flex-1 pb-6">
      <header className="flex items-center justify-between gap-2 px-4 pt-5 pb-3">
        <div className="flex flex-col">
          <h1 className="m-0 text-2xl font-bold tracking-[-0.3px]">Platos</h1>
          {dishes && (
            <span className="text-[13px] text-ink-soft">
              {active.length} platos · {counts.comida} comidas · {counts.cena} cenas
              {counts.ambas > 0 && ` · ${counts.ambas} las dos`}
            </span>
          )}
        </div>
        <Link
          to="/platos/nuevo"
          className="flex h-11 items-center gap-1.5 rounded-full bg-accent px-4 text-sm font-semibold text-white"
        >
          <PlusIcon size={18} />
          Añadir
        </Link>
      </header>

      <div className="mx-4 flex h-12 items-center gap-2.5 rounded-[14px] border border-[#E3E6EB] bg-surface px-3.5 text-ink-soft">
        <SearchIcon size={18} className="shrink-0" />
        <input
          type="search"
          aria-label="Buscar plato"
          placeholder="Buscar plato"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="min-w-0 flex-1 bg-transparent text-base text-ink outline-none"
        />
      </div>

      <div
        role="group"
        aria-label="Filtros"
        className="mt-3 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <FilterChip
          on={!slot && !category && !pending}
          onClick={() => {
            setSlot(null)
            setCategory(null)
            setPending(false)
          }}
          className="border border-[#E3E6EB] bg-surface text-ink"
          onClassName="bg-ink text-white"
        >
          Todos
        </FilterChip>
        {(['comida', 'cena'] as const).map((s) => (
          <FilterChip
            key={s}
            on={slot === s}
            onClick={() => setSlot(slot === s ? null : s)}
            className="border border-[#E3E6EB] bg-surface text-ink"
            onClassName="bg-ink text-white"
          >
            {s === 'comida' ? 'Comidas' : 'Cenas'}
          </FilterChip>
        ))}
        {pendingCount > 0 && (
          <FilterChip
            on={pending}
            onClick={() => setPending(!pending)}
            className="flex items-center gap-1.5 bg-[#FFF4D6] font-bold text-[#6E4B00]"
            onClassName="flex items-center gap-1.5 bg-[#FFF4D6] font-bold text-[#6E4B00] ring-[1.5px] ring-current ring-inset"
          >
            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[#F2B33D]" />
            {`Pendientes · ${pendingCount}`}
          </FilterChip>
        )}
        {CATEGORIES.map((c) => (
          <FilterChip
            key={c}
            on={category === c}
            onClick={() => setCategory(category === c ? null : c)}
            className={CATEGORY_CLASS[c]}
            onClassName={`${CATEGORY_CLASS[c]} ring-[1.5px] ring-current ring-inset`}
          >
            {CATEGORY_LABEL[c]}
          </FilterChip>
        ))}
      </div>

      {error && <p className="mx-4 mt-4 text-sm font-medium text-[#B23A22]">{error}</p>}

      {dishes && dishes.length === 0 && <EmptyState />}

      {dishes && active.length > 0 && (
        <>
          {visible.length > 0 ? (
            <DishList dishes={visible} />
          ) : (
            <p className="mx-4 mt-4 text-sm text-ink-soft">
              {filtered ? 'Ningún plato coincide con la búsqueda.' : 'No hay platos activos.'}
            </p>
          )}
        </>
      )}

      {inactive.length > 0 && (
        <div className="mx-4 mt-4">
          <button
            type="button"
            onClick={() => setShowInactive(!showInactive)}
            className="min-h-11 text-sm font-semibold text-ink-soft"
          >
            {showInactive ? 'Ocultar desactivados' : `Ver desactivados (${inactive.length})`}
          </button>
          {showInactive && <DishList dishes={inactive} muted />}
        </div>
      )}

      {dishes && dishes.length > 0 && (
        <Link
          to="/platos/importar"
          className="mx-4 mt-2 flex min-h-11 items-center gap-2 text-sm font-semibold text-ink-soft"
        >
          <UploadIcon size={16} />
          Importar desde CSV
        </Link>
      )}
    </main>
  )
}

function FilterChip({
  on,
  onClick,
  className,
  onClassName,
  children,
}: {
  on: boolean
  onClick: () => void
  className: string
  onClassName: string
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`h-9 shrink-0 rounded-full px-3.5 text-[13px] font-semibold ${on ? onClassName : className}`}
    >
      {children}
    </button>
  )
}

function DishList({ dishes, muted = false }: { dishes: Dish[]; muted?: boolean }) {
  return (
    <ul
      className={`m-0 mt-3.5 list-none rounded-2xl border border-[#ECEEF2] bg-surface px-3.5 ${
        muted ? 'opacity-60' : 'mx-4'
      }`}
    >
      {dishes.map((d) => {
        return (
          <li key={d.id} className="border-t border-[#EEF0F3] first:border-t-0">
            <Link to={`/platos/${d.id}`} className="flex min-h-[60px] items-center gap-2.5 py-2.5">
              <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
                <span className="flex items-center gap-[7px] text-[15px] leading-[1.3] font-semibold">
                  {d.ingredients_status === 'pendiente' && (
                    <span role="img" aria-label="Receta pendiente" className="h-2 w-2 shrink-0 rounded-full bg-[#F2B33D]" />
                  )}
                  {d.name}
                </span>
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-ink-soft">
                  {SLOT_FIT_LABEL[d.slot_fit]} · {CARB_LABEL[d.carb]}
                  {d.role === 'acompanamiento' && (
                    <span className="inline-flex h-5 items-center rounded-full border border-[#DDE1E7] px-2 text-[11.5px] font-semibold text-ink-muted">
                      {ROLE_LABEL.acompanamiento}
                    </span>
                  )}
                </span>
              </div>
              <CategoryTag protein={d.protein} vegLevel={d.veg_level} />
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

function EmptyState() {
  return (
    <div className="mx-4 mt-4 flex flex-col items-start gap-3 rounded-[22px] bg-surface p-5">
      <h2 className="m-0 text-[17px] font-bold">Todavía no hay platos</h2>
      <p className="m-0 text-sm leading-relaxed text-ink-muted">
        Importa la lista de platos desde un archivo CSV (por ejemplo, datos/platos.csv) o añádelos uno a uno.
      </p>
      <Link
        to="/platos/importar"
        className="flex h-12 items-center gap-2 rounded-2xl bg-accent px-5 text-[15px] font-bold text-white"
      >
        <UploadIcon size={18} />
        Importar desde CSV
      </Link>
    </div>
  )
}
