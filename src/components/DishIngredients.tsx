import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useHouseholdId } from '../lib/auth'
import {
  addDishIngredient,
  createIngredient,
  listDishIngredients,
  listIngredients,
  removeDishIngredient,
  setIngredientsStatus,
  updateDishIngredient,
} from '../lib/ingredients'
import {
  SECTIONS,
  UNITS,
  ingredientKey,
  parseQuantity,
  type DishIngredient,
  type Ingredient,
  type IngredientsStatus,
  type Section,
  type Unit,
} from '../lib/recipes'
import { AlertIcon, CheckCircleIcon, CloseIcon, PlusIcon } from './icons'

type Props = {
  dishId: string
  servings: number
  status: IngredientsStatus
  onStatus: (s: IngredientsStatus) => void
}

const small = 'h-11 rounded-[10px] border border-[#DDE1E7] bg-surface px-2.5 text-base text-ink outline-none focus:border-accent'
// Dentro del formulario del plato: Intro no debe enviarlo.
const noSubmit = (e: KeyboardEvent<HTMLInputElement>) => e.key === 'Enter' && e.preventDefault()
const showQty = (q: number | null) => (q === null ? '' : q.toLocaleString('es-ES', { maximumFractionDigits: 3, useGrouping: false }))

// Bloque «Ingredientes (para 2)» de la ficha del plato. Cada cambio se guarda al momento.
export default function DishIngredients({ dishId, servings, status, onStatus }: Props) {
  const householdId = useHouseholdId()
  const [catalog, setCatalog] = useState<Ingredient[]>([])
  const [links, setLinks] = useState<DishIngredient[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [creating, setCreating] = useState<{ section: Section; is_basic: boolean } | null>(null)
  const queue = useRef(Promise.resolve())

  useEffect(() => {
    Promise.all([listIngredients(householdId), listDishIngredients(dishId)]).then(
      ([all, mine]) => {
        setCatalog(all)
        setLinks(mine)
      },
      (e: Error) => setError(e.message),
    )
  }, [householdId, dishId])

  const byId = useMemo(() => new Map(catalog.map((i) => [i.id, i])), [catalog])
  const rows = (links ?? [])
    .map((l) => ({ link: l, ingredient: byId.get(l.ingredient_id) }))
    .sort((a, b) => (a.ingredient?.name ?? '').localeCompare(b.ingredient?.name ?? '', 'es'))

  const key = ingredientKey(query)
  const used = new Set(links?.map((l) => l.ingredient_id))
  const matches = key ? catalog.filter((i) => !used.has(i.id) && i.name_norm.includes(key)).slice(0, 6) : []
  const exact = catalog.find((i) => i.name_norm === key)

  /** Guarda en fila; si falla, enseña el error y recarga. */
  const save = (task: () => Promise<void>) => {
    setError(null)
    queue.current = queue.current.then(task).catch((e: Error) => {
      setError(e.message)
      void listDishIngredients(dishId).then(setLinks, () => {})
    })
  }

  const patch = (link: DishIngredient, change: Partial<DishIngredient>) => {
    setLinks((ls) => ls?.map((l) => (l.id === link.id ? { ...l, ...change } : l)) ?? null)
    save(() => updateDishIngredient(link.id, change))
  }

  function add(ingredient: Ingredient) {
    setQuery('')
    setCreating(null)
    save(async () => {
      const link = await addDishIngredient(householdId, dishId, ingredient.id, null, 'g')
      setLinks((ls) => [...(ls ?? []), link])
    })
  }

  function create() {
    if (!creating || !key) return
    const fields = { name: query, ...creating }
    save(async () => {
      const ingredient = await createIngredient(householdId, fields)
      setCatalog((c) => [...c, ingredient])
      add(ingredient)
    })
  }

  function changeStatus(next: IngredientsStatus) {
    onStatus(next)
    save(() => setIngredientsStatus(dishId, next))
  }

  return (
    <section className="flex flex-col gap-3" aria-label="Ingredientes">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="m-0 text-[13px] font-semibold text-[#3E4757]">Ingredientes (para {servings})</h2>
        {status === 'revisado' && (
          <span className="flex items-center gap-1 text-xs font-semibold text-[#2C6A27]">
            <CheckCircleIcon size={14} /> Revisados
          </span>
        )}
      </div>

      {status === 'pendiente' && (
        <p className="m-0 flex gap-2 rounded-[14px] bg-[#FFF4D6] px-3.5 py-3 text-[13.5px] leading-[1.45] text-[#7A5600]">
          <AlertIcon size={18} className="mt-px shrink-0" />
          <span>Pendientes de revisar: comprueba ingredientes y cantidades para {servings} y márcalos como revisados.</span>
        </p>
      )}

      {error && (
        <p role="alert" className="m-0 rounded-[14px] bg-[#FFE3DD] px-3.5 py-3 text-sm text-[#B23A22]">
          {error}
        </p>
      )}

      {links === null ? (
        !error && <p className="m-0 text-sm text-ink-soft">Cargando…</p>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {rows.length === 0 && <li className="py-2 text-sm text-ink-soft">Aún no tiene ingredientes.</li>}
          {rows.map(({ link, ingredient }) => (
            <IngredientRow
              key={link.id}
              link={link}
              name={ingredient?.name ?? '¿?'}
              basic={ingredient?.is_basic ?? false}
              onPatch={(c) => patch(link, c)}
              onRemove={() => {
                setLinks((ls) => ls?.filter((l) => l.id !== link.id) ?? null)
                save(() => removeDishIngredient(link.id))
              }}
            />
          ))}
        </ul>
      )}

      {links !== null && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2 rounded-[14px] border border-[#DDE1E7] bg-surface px-3 focus-within:border-accent">
            <PlusIcon size={18} className="shrink-0 text-ink-soft" />
            <input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setCreating(null)
              }}
              onKeyDown={noSubmit}
              placeholder="Añadir ingrediente"
              aria-label="Añadir ingrediente"
              autoComplete="off"
              className="h-12 min-w-0 flex-1 bg-transparent text-base outline-none"
            />
          </div>
          {matches.map((i) => (
            <button
              key={i.id}
              type="button"
              onClick={() => add(i)}
              className="flex min-h-11 items-center justify-between gap-2 rounded-[12px] bg-bg px-3.5 text-left text-[15px] font-semibold"
            >
              {i.name}
              <span className="text-xs font-medium text-ink-soft">{i.section}</span>
            </button>
          ))}
          {key && !exact && !creating && (
            <button
              type="button"
              onClick={() => setCreating({ section: 'Otros', is_basic: false })}
              className="flex min-h-11 items-center gap-2 self-start text-sm font-bold text-accent"
            >
              <PlusIcon size={16} /> Crear «{query.trim()}»
            </button>
          )}
          {key && exact && used.has(exact.id) && <span className="text-[13px] text-ink-soft">Ya está en el plato.</span>}
          {creating && (
            <div className="flex flex-col gap-2.5 rounded-[14px] bg-bg p-3">
              <span className="text-sm font-semibold">Nuevo ingrediente: {query.trim()}</span>
              <label className="flex items-center gap-2 text-[13px] text-ink-soft">
                Sección
                <select
                  value={creating.section}
                  onChange={(e) => setCreating({ ...creating, section: e.target.value as Section })}
                  className={`${small} flex-1`}
                >
                  {SECTIONS.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              <label className="flex min-h-11 items-center gap-2.5 text-sm">
                <input
                  type="checkbox"
                  checked={creating.is_basic}
                  onChange={(e) => setCreating({ ...creating, is_basic: e.target.checked })}
                  className="h-5 w-5 accent-[#D9472B]"
                />
                Básico (especias, ajo, salsas…): no entra en la lista salvo que lo pidas
              </label>
              <button type="button" onClick={create} className="h-11 rounded-full bg-accent text-sm font-semibold text-white">
                Crear y añadir
              </button>
            </div>
          )}
        </div>
      )}

      {links !== null &&
        (status === 'pendiente' ? (
          <button
            type="button"
            onClick={() => changeStatus('revisado')}
            className="flex h-11 items-center justify-center gap-2 rounded-xl border border-[#DDE1E7] text-sm font-semibold"
          >
            <CheckCircleIcon size={18} /> Marcar como revisado
          </button>
        ) : (
          <button type="button" onClick={() => changeStatus('pendiente')} className="min-h-11 self-start text-[13px] font-semibold text-ink-soft">
            Volver a marcar como pendiente
          </button>
        ))}
    </section>
  )
}

function IngredientRow({
  link,
  name,
  basic,
  onPatch,
  onRemove,
}: {
  link: DishIngredient
  name: string
  basic: boolean
  onPatch: (c: Partial<DishIngredient>) => void
  onRemove: () => void
}) {
  const [qty, setQty] = useState(showQty(link.quantity))
  const [note, setNote] = useState(link.note ?? '')
  const [problem, setProblem] = useState<string | null>(null)

  function saveQty() {
    if (!qty.trim()) {
      setProblem(null)
      if (link.quantity !== null) onPatch({ quantity: null })
      return
    }
    const q = parseQuantity(qty)
    if (q === null) return setProblem('Cantidad no válida: un número mayor que 0 (con coma decimal).')
    setProblem(null)
    const change: Partial<DishIngredient> = { quantity: q }
    if (!link.unit) change.unit = 'g'
    if (q !== link.quantity || change.unit) onPatch(change)
  }

  return (
    <li className="flex flex-col gap-1.5 border-b border-[#EEF0F3] py-2.5">
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 text-[15px] font-semibold">
          {name}
          {basic && <span className="ml-1.5 rounded-full bg-[#EEF0F3] px-2 py-0.5 text-[11px] font-semibold text-ink-soft">básico</span>}
        </span>
        <button
          type="button"
          aria-label={`Quitar ${name}`}
          onClick={onRemove}
          className="-mr-2 flex h-11 w-11 items-center justify-center rounded-[10px] text-[#6B7385]"
        >
          <CloseIcon size={18} />
        </button>
      </div>
      <div className="flex items-center gap-2">
        <input
          value={qty}
          onChange={(e) => setQty(e.target.value)}
          onBlur={saveQty}
          onKeyDown={noSubmit}
          inputMode="decimal"
          placeholder="al gusto"
          aria-label={`Cantidad de ${name}`}
          className={`${small} w-[92px]`}
        />
        <select
          value={link.unit ?? ''}
          onChange={(e) => onPatch({ unit: (e.target.value || null) as Unit | null })}
          aria-label={`Unidad de ${name}`}
          className={`${small} w-[72px]`}
        >
          {link.quantity === null && <option value="">—</option>}
          {UNITS.map((u) => (
            <option key={u}>{u}</option>
          ))}
        </select>
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onBlur={() => note.trim() !== (link.note ?? '') && onPatch({ note: note.trim() || null })}
          onKeyDown={noSubmit}
          placeholder="Nota"
          aria-label={`Nota de ${name}`}
          className={`${small} min-w-0 flex-1`}
        />
      </div>
      {problem && <span className="text-[13px] text-[#B23A22]">{problem}</span>}
    </li>
  )
}
