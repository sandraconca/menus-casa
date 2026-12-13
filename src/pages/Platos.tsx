import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import { PlusIcon, SearchIcon, UploadIcon } from '../components/icons'
import { ScreenTitle, Washi, primaryButtonClass } from '../components/Cuaderno'
import { chipClass } from '../components/controls'
import Icon from '../components/Icon'
import { useHouseholdId } from '../lib/auth'
import {
  CARB_LABEL,
  CATEGORIES,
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
  const [fromAi, setFromAi] = useState(params.get('ia') === '1')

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
        (!slot || (d.role !== 'postre' && (d.slot_fit === slot || d.slot_fit === 'ambas'))) &&
        (!category || dishCategory(d.protein, d.veg_level, d.role) === category) &&
        (!pending || d.ingredients_status === 'pendiente') &&
        (!fromAi || Boolean(d.ai_created_at)),
    )
  }, [active, query, slot, category, pending, fromAi])
  const pendingCount = active.filter((d) => d.ingredients_status === 'pendiente').length
  const aiCount = active.filter((d) => d.ai_created_at).length

  // Los postres se cuentan aparte: no son ni comidas ni cenas.
  const meals = active.filter((d) => d.role !== 'postre')
  const desserts = active.length - meals.length
  const counts = {
    comida: meals.filter((d) => d.slot_fit === 'comida').length,
    cena: meals.filter((d) => d.slot_fit === 'cena').length,
    ambas: meals.filter((d) => d.slot_fit === 'ambas').length,
  }
  const filtered = Boolean(query || slot || category || pending || fromAi)

  return (
    <main className="flex-1 pb-6">
      <ScreenTitle
        title="Platos"
        kicker={
          dishes
            ? `${meals.length} platos: ${counts.comida} comidas y ${counts.cena} cenas${counts.ambas > 0 ? ` (+${counts.ambas})` : ''}${
                desserts > 0 ? ` · ${desserts} ${desserts === 1 ? 'postre' : 'postres'}` : ''
              }`
            : undefined
        }
        right={
          <Link to="/platos/nuevo" className={`${primaryButtonClass} pr-4 pl-3`}>
            <PlusIcon size={16} />
            Añadir
          </Link>
        }
      />

      <label className="mx-4 mt-2 flex min-h-[50px] items-center gap-2.5 rounded-[14px] border-[1.5px] border-chip-line bg-white px-3.5 text-pencil focus-within:border-tomato">
        <SearchIcon size={20} className="shrink-0" />
        <input
          type="search"
          aria-label="Buscar plato"
          placeholder="Buscar plato"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="min-w-0 flex-1 bg-transparent text-base font-semibold text-ink outline-none placeholder:text-ink-soft"
        />
      </label>

      <div className="mx-4 mt-3 grid grid-cols-2 gap-2.5">
        <Link to="/platos/ideas" className="flex min-h-[60px] items-center gap-2 rounded-note bg-note py-2 pr-2 pl-2.5 shadow-note">
          <Icon name="sugerencia" size={38} washColor="var(--color-wash-equilibrio)" />
          <span className="flex-1 font-display text-[15px] leading-tight font-semibold">Ideas con IA</span>
        </Link>
        <Link to="/platos/importar-receta" className="flex min-h-[60px] items-center gap-2 rounded-note bg-note py-2 pr-2 pl-2.5 shadow-note">
          <Icon name="nuevo" size={38} />
          <span className="flex-1 font-display text-[15px] leading-tight font-semibold">Importar receta</span>
        </Link>
      </div>

      <div
        role="group"
        aria-label="Filtros"
        className="mt-3 flex gap-2 overflow-x-auto px-4 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <FilterChip
          on={!slot && !category && !pending && !fromAi}
          onClick={() => {
            setSlot(null)
            setCategory(null)
            setPending(false)
            setFromAi(false)
          }}
        >
          Todos
        </FilterChip>
        {(['comida', 'cena'] as const).map((s) => (
          <FilterChip
            key={s}
            on={slot === s}
            onClick={() => setSlot(slot === s ? null : s)}
          >
            {s === 'comida' ? 'Comidas' : 'Cenas'}
          </FilterChip>
        ))}
        <FilterChip on={category === 'postre'} onClick={() => setCategory(category === 'postre' ? null : 'postre')} icon="postre">
          Postres
        </FilterChip>
        {aiCount > 0 && (
          <FilterChip
            on={fromAi}
            onClick={() => setFromAi(!fromAi)}
          >
            Nuevos de la IA
            <span className="font-hand text-[18px] leading-none font-bold text-tomato">{aiCount}</span>
          </FilterChip>
        )}
        {pendingCount > 0 && (
          <FilterChip
            on={pending}
            onClick={() => setPending(!pending)}
          >
            Por revisar
            <span className="font-hand text-[18px] leading-none font-bold text-pending">{pendingCount}</span>
          </FilterChip>
        )}
        {CATEGORIES.filter((c) => c !== 'postre').map((c) => (
          <FilterChip
            key={c}
            on={category === c}
            onClick={() => setCategory(category === c ? null : c)}
            icon={c}
          >
            {CATEGORY_LABEL[c]}
          </FilterChip>
        ))}
      </div>

      {error && <p role="alert" className="mx-4 mt-4 rounded-[14px] bg-tomato-tint px-3.5 py-2.5 text-[13.5px] font-bold text-tomato-ink">{error}</p>}

      {dishes && dishes.length === 0 && <EmptyState />}

      {dishes && active.length > 0 && (
        <>
          {visible.length > 0 ? (
            <DishList dishes={visible} />
          ) : (
            <p className="mx-4 mt-4 text-center text-[15px] font-bold text-ink-soft">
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
            className="min-h-11 text-[14px] font-extrabold text-ink-soft"
          >
            {showInactive ? 'Ocultar desactivados' : `Ver desactivados (${inactive.length})`}
          </button>
          {showInactive && <DishList dishes={inactive} muted />}
        </div>
      )}

      {dishes && dishes.length > 0 && (
        <Link
          to="/platos/importar"
          className="mx-4 mt-2 flex min-h-11 items-center gap-2 text-[14px] font-extrabold text-ink-soft"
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
  icon,
  children,
}: {
  on: boolean
  onClick: () => void
  icon?: Category
  children: ReactNode
}) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={`${chipClass(on)} shrink-0 whitespace-nowrap ${icon ? 'pl-1.5' : ''}`}>
      {icon && <Icon name={icon} size={26} wash={false} />}
      {children}
    </button>
  )
}

function DishList({ dishes, muted = false }: { dishes: Dish[]; muted?: boolean }) {
  return (
    <ul className={`m-0 mt-3 list-none overflow-hidden rounded-note bg-note p-0 shadow-note ${muted ? 'opacity-60' : 'mx-4'}`}>
      {dishes.map((d) => (
        <li key={d.id} className="border-t-[1.5px] border-dashed border-rule first:border-t-0">
          <Link to={`/platos/${d.id}`} className="flex min-h-[62px] items-center gap-2.5 py-2 pr-3.5 pl-2.5">
            <Icon name={dishCategory(d.protein, d.veg_level, d.role)} size={40} />
            <div className="flex min-w-0 flex-1 flex-col gap-px">
              <span className="text-[15px] leading-[1.25] font-extrabold">{d.name}</span>
              <span className="flex flex-wrap items-baseline gap-x-2 text-[12.5px] font-bold text-ink-soft">
                {d.role === 'postre' ? ROLE_LABEL.postre : `${SLOT_FIT_LABEL[d.slot_fit]} · ${CARB_LABEL[d.carb]}`}
                {d.role === 'acompanamiento' && ` · ${ROLE_LABEL.acompanamiento}`}
                {isNewFromAi(d) && <span className="font-hand text-[16px] font-bold text-tomato">nuevo</span>}
                {d.ingredients_status === 'pendiente' && (
                  <span className="font-hand text-[16px] font-bold text-pending">por revisar</span>
                )}
              </span>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  )
}

/** Guardado desde «Ideas con IA» hace menos de 30 días. */
function isNewFromAi(d: Dish) {
  return Boolean(d.ai_created_at) && Date.now() - new Date(d.ai_created_at!).getTime() < 30 * 24 * 3600 * 1000
}

function EmptyState() {
  return (
    <div className="relative mx-4 mt-5 flex flex-col items-center gap-3 rounded-note bg-note px-5 pt-7 pb-6 text-center shadow-note">
      <Washi />
      <Icon name="platos" size={64} />
      <h2 className="m-0 font-display text-[20px] font-semibold">Todavía no hay platos</h2>
      <Link to="/platos/importar" className={primaryButtonClass}>
        <UploadIcon size={18} />
        Importar desde CSV
      </Link>
    </div>
  )
}
