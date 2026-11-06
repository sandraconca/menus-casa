// Editor del plato (docs/mockup/EditarPlato.dc.html): /platos/:id/editar. Nombre, ingredientes y pasos;
// nada se guarda hasta pulsar «Guardar». Con ?foco=pasos se abre con el cursor en «Cómo se hace».
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import AddIngredientSheet from '../components/AddIngredientSheet'
import { CheckIcon, ChevronDownIcon, ChevronRightIcon, CloseIcon, PlusIcon } from '../components/icons'
import { useHouseholdId } from '../lib/auth'
import { CARB_LABEL, CATEGORY_LABEL, HEAVINESS_LABEL, SLOT_FIT_LABEL, dishCategory, normalizeName, type Dish } from '../lib/catalog'
import { getDish, listDishes, updateDishRecipe } from '../lib/dishes'
import {
  addDishIngredient,
  listDishIngredients,
  listIngredientUses,
  listIngredients,
  removeDishIngredient,
  updateDishIngredient,
} from '../lib/ingredients'
import {
  UNITS,
  draftRow,
  recipeChanges,
  usageCounts,
  type DishIngredient,
  type DraftRow,
  type Ingredient,
  type Unit,
} from '../lib/recipes'

const box = 'h-11 rounded-xl border border-[#E2D8CA]'

/** Desplegable de unidad con «al gusto» (valor vacío). */
function UnitSelect({ name, value, onChange, className }: { name: string; value: Unit | null; onChange: (u: Unit | null) => void; className: string }) {
  return (
    <span className={`relative flex items-center justify-center gap-0.5 text-[14px] font-bold text-[#4A3F37] ${className}`}>
      {value ?? 'Al gusto'}
      <ChevronDownIcon size={12} />
      <select
        aria-label={`Unidad de ${name}`}
        value={value ?? ''}
        onChange={(e) => onChange((e.target.value || null) as Unit | null)}
        className="absolute inset-0 opacity-0"
      >
        {UNITS.map((u) => (
          <option key={u} value={u}>
            {u}
          </option>
        ))}
        <option value="">al gusto</option>
      </select>
    </span>
  )
}

export default function EditarPlato() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const householdId = useHouseholdId()
  const navigate = useNavigate()
  const stepsRef = useRef<HTMLTextAreaElement>(null)

  const [dish, setDish] = useState<Dish | null>(null)
  const [saved, setSaved] = useState<DishIngredient[]>([])
  const [catalog, setCatalog] = useState<Ingredient[]>([])
  const [uses, setUses] = useState<Map<string, number>>(new Map())
  const [name, setName] = useState('')
  const [rows, setRows] = useState<DraftRow[]>([])
  const [steps, setSteps] = useState('')
  const [reviewed, setReviewed] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [adding, setAdding] = useState(false)
  const [invalid, setInvalid] = useState<Set<string>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!id) return
    Promise.all([getDish(id), listDishIngredients(id), listIngredients(householdId), listIngredientUses(householdId)]).then(
      ([d, links, all, used]) => {
        if (!d) return setError('Este plato no existe.')
        const byId = new Map(all.map((i) => [i.id, i]))
        setDish(d)
        setSaved(links)
        setCatalog(all)
        setUses(usageCounts(used))
        setName(d.name)
        setRows(links.map(draftRow).sort((a, b) => (byId.get(a.ingredientId)?.name ?? '').localeCompare(byId.get(b.ingredientId)?.name ?? '', 'es')))
        setSteps(d.recipe_steps ?? '')
        setReviewed(d.ingredients_status === 'revisado')
      },
      (e: Error) => setError(e.message),
    )
  }, [id, householdId])

  // Desde «Cómo se hace» de la ficha: cursor al final de los pasos.
  const focusSteps = params.get('foco') === 'pasos'
  useEffect(() => {
    const el = stepsRef.current
    if (!dish || !focusSteps || !el) return
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
    el.scrollIntoView({ block: 'center' })
  }, [dish, focusSteps])

  const byId = useMemo(() => new Map(catalog.map((i) => [i.id, i])), [catalog])
  const edit = <T,>(set: (v: T) => void) => (v: T) => {
    set(v)
    setDirty(true)
  }
  const patchRow = (ingredientId: string, patch: Partial<DraftRow>) => {
    setRows((rs) => rs.map((r) => (r.ingredientId === ingredientId ? { ...r, ...patch } : r)))
    setInvalid((s) => {
      const next = new Set(s)
      next.delete(ingredientId)
      return next
    })
    setDirty(true)
  }

  /** Guarda el borrador; devuelve false si hay algo que corregir. */
  async function save(): Promise<boolean> {
    if (!dish) return false
    const clean = name.trim().replace(/\s+/g, ' ')
    if (!clean) {
      setError('Escribe el nombre del plato.')
      return false
    }
    const changes = recipeChanges(saved, rows)
    if (changes.invalid.length) {
      setInvalid(new Set(changes.invalid))
      const names = changes.invalid.map((i) => byId.get(i)?.name ?? '').join(', ')
      setError(`Revisa la cantidad de: ${names} (mayor que 0, con coma decimal) o elige «al gusto».`)
      return false
    }
    setBusy(true)
    setError(null)
    try {
      const others = (await listDishes(householdId)).filter((d) => d.id !== dish.id)
      if (others.some((d) => normalizeName(d.name) === normalizeName(clean))) throw new Error('Ya hay un plato con ese nombre.')
      await updateDishRecipe(dish.id, {
        name: clean,
        recipe_steps: steps.trim() || null,
        ingredients_status: reviewed ? 'revisado' : 'pendiente',
      })
      for (const d of changes.deletes) await removeDishIngredient(d)
      for (const u of changes.updates) await updateDishIngredient(u.id, { quantity: u.quantity, unit: u.unit })
      for (const i of changes.inserts) await addDishIngredient(householdId, dish.id, i.ingredientId, i.quantity, i.unit, i.note)
      return true
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
      return false
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (await save()) navigate(`/platos/${id}`)
  }

  async function toClassification() {
    if (!dirty || (await save())) navigate(`/platos/${id}/clasificacion`)
  }

  const summary = dish
    ? [
        SLOT_FIT_LABEL[dish.slot_fit],
        CATEGORY_LABEL[dishCategory(dish.protein, dish.veg_level)],
        CARB_LABEL[dish.carb],
        `Llena ${HEAVINESS_LABEL[dish.heaviness].toLowerCase()}`,
      ].join(' · ')
    : ''

  return (
    <div className="flex flex-1 flex-col bg-surface">
      <header className="flex items-center gap-1 pt-5 pr-3 pb-2 pl-4">
        <Link to={`/platos/${id}`} aria-label="Cerrar" className="flex h-11 w-11 items-center justify-center rounded-xl text-ink-soft">
          <CloseIcon size={22} />
        </Link>
        <h1 className="m-0 flex-1 font-display text-[31px] font-semibold tracking-[0.2px] text-red">Editar plato</h1>
      </header>

      {!dish && !error && <p className="px-4 py-10 text-center text-sm text-ink-soft">Cargando…</p>}
      {!dish && error && (
        <p role="alert" className="mx-4 rounded-[14px] bg-[#F8E1E1] p-3.5 text-sm font-medium text-[#A3132A]">
          {error}
        </p>
      )}

      {dish && (
        <form onSubmit={submit} noValidate className="flex flex-1 flex-col gap-[22px] px-4 pt-2 pb-6">
          <div className="flex flex-col gap-2">
            <label htmlFor="nombre" className="text-[13px] font-semibold text-[#4A3F37]">
              Nombre
            </label>
            <input
              id="nombre"
              value={name}
              onChange={(e) => edit(setName)(e.target.value)}
              autoComplete="off"
              className="h-12 rounded-[14px] border border-[#E2D8CA] px-3.5 text-[15px] text-ink outline-none focus:border-accent"
            />
          </div>

          <button
            type="button"
            onClick={() => void toClassification()}
            className="flex min-h-14 items-center gap-3 rounded-[14px] bg-[#FBF4E4] px-3.5 py-2.5 text-left"
          >
            <span className="flex flex-1 flex-col gap-0.5">
              <span className="text-[13px] font-semibold text-[#4A3F37]">Clasificación</span>
              <span className="text-sm font-semibold">{summary}</span>
            </span>
            <ChevronRightIcon size={18} className="shrink-0 text-ink-soft" />
          </button>

          <section className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between">
              <h2 className="m-0 text-[17px] font-bold">Ingredientes</h2>
              <span className="text-[13px] font-semibold text-ink-soft">para {dish.servings_base}</span>
            </div>
            <ul className="m-0 mt-1 list-none p-0">
              {rows.map((r) => {
                const ing = byId.get(r.ingredientId)
                const label = ing?.name ?? '¿?'
                const sub = ing?.is_basic ? 'Básico de casa' : [ing?.section, r.note].filter(Boolean).join(' · ')
                const bad = invalid.has(r.ingredientId)
                return (
                  <li key={r.ingredientId} className="flex items-center gap-2 border-t border-[#EFE7DB] py-2">
                    <div className="flex min-w-0 flex-1 flex-col gap-px">
                      <span className="text-[15px] leading-[1.3] font-semibold">{label}</span>
                      <span className="truncate text-xs text-ink-soft">{sub}</span>
                    </div>
                    {r.unit === null ? (
                      <UnitSelect name={label} value={null} onChange={(unit) => patchRow(r.ingredientId, { unit })} className={`w-32 ${box} border-transparent bg-[#F3EDE4] text-[13px] text-[#4A3F37]`} />
                    ) : (
                      <>
                        <input
                          aria-label={`Cantidad de ${label}`}
                          aria-invalid={bad}
                          inputMode="decimal"
                          value={r.qty}
                          onChange={(e) => patchRow(r.ingredientId, { qty: e.target.value })}
                          className={`w-16 ${box} px-2 text-right text-[15px] font-bold text-ink outline-none focus:border-accent ${bad ? 'border-[#A3132A] bg-[#F8E1E1]' : ''}`}
                        />
                        <UnitSelect name={label} value={r.unit} onChange={(unit) => patchRow(r.ingredientId, { unit })} className={`w-14 ${box} bg-[#FBF4E4]`} />
                      </>
                    )}
                    <button
                      type="button"
                      aria-label={`Quitar ${label}`}
                      onClick={() => {
                        setRows((rs) => rs.filter((x) => x.ingredientId !== r.ingredientId))
                        setDirty(true)
                      }}
                      className="flex h-11 w-9 shrink-0 items-center justify-center text-[#9A8E85]"
                    >
                      <CloseIcon size={18} />
                    </button>
                  </li>
                )
              })}
            </ul>
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="mt-1 flex min-h-12 items-center justify-center gap-2 rounded-[14px] border-[1.5px] border-dashed border-[#CFC5B8] text-sm font-bold text-accent"
            >
              <PlusIcon size={16} />
              Ingrediente
            </button>
          </section>

          <section className="flex flex-col gap-2">
            <label htmlFor="pasos" className="text-[17px] font-bold">
              Cómo se hace <span className="text-[13px] font-medium text-ink-soft">· opcional</span>
            </label>
            <textarea
              id="pasos"
              ref={stepsRef}
              rows={6}
              value={steps}
              onChange={(e) => edit(setSteps)(e.target.value)}
              placeholder={'Precalienta el horno a 200 °C.\nCorta las patatas…'}
              className="resize-none rounded-[14px] border border-[#E2D8CA] px-3.5 py-3 text-[14.5px] leading-normal text-ink outline-none focus:border-accent"
            />
            <span className="text-[12.5px] text-ink-soft">Un paso por línea; se numeran solos en la ficha.</span>
          </section>

          <label
            className={`relative flex min-h-[52px] items-center gap-3 rounded-[14px] px-3.5 text-[14.5px] font-semibold ${
              reviewed ? 'bg-[#E3E9F8] text-[#22562B]' : 'bg-[#FBF4E4] text-[#4A3F37]'
            }`}
          >
            <span
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-[7px] ${
                reviewed ? 'bg-[#2448B8] text-white' : 'border-2 border-[#CFC5B8] bg-surface'
              }`}
            >
              {reviewed && <CheckIcon size={16} />}
            </span>
            <input
              type="checkbox"
              checked={reviewed}
              onChange={(e) => edit(setReviewed)(e.target.checked)}
              className="absolute h-px w-px opacity-0"
            />
            Receta revisada
          </label>

          {error && (
            <p role="alert" className="m-0 rounded-[14px] bg-[#F8E1E1] p-3.5 text-sm font-medium text-[#A3132A]">
              {error}
            </p>
          )}

          <button type="submit" disabled={busy} className="mt-auto h-[54px] rounded-2xl bg-accent text-base font-bold text-white disabled:opacity-60">
            {busy ? 'Guardando…' : 'Guardar'}
          </button>
        </form>
      )}

      {adding && dish && (
        <AddIngredientSheet
          householdId={householdId}
          ingredients={catalog}
          exclude={new Set(rows.map((r) => r.ingredientId))}
          uses={uses}
          servings={dish.servings_base}
          onClose={() => setAdding(false)}
          onAdd={(ingredient, qty, unit) => {
            setCatalog((c) => (c.some((i) => i.id === ingredient.id) ? c : [...c, ingredient]))
            setRows((rs) => [...rs, { ingredientId: ingredient.id, qty, unit, note: null }])
            setDirty(true)
            setAdding(false)
          }}
        />
      )}
    </div>
  )
}
