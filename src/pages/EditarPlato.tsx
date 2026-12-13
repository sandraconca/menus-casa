// Editor del plato (docs/mockup/EditarPlato.dc.html): /platos/:id/editar. Nombre, ingredientes y pasos;
// nada se guarda hasta pulsar «Guardar». Con ?foco=pasos se abre con el cursor en «Cómo se hace».
// «Completar con IA» rellena el borrador (pasos e ingredientes que faltan) para revisarlo antes de guardar.
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import AddIngredientSheet from '../components/AddIngredientSheet'
import { matchIngredient } from '../ai/ideas'
import type { Completion } from '../ai/completeRecipe'
import { ChevronDownIcon, ChevronRightIcon, CloseIcon, PlusIcon } from '../components/icons'
import { HandBox, PrimaryButton, Washi, secondaryButtonClass } from '../components/Cuaderno'
import Icon from '../components/Icon'
import { useHouseholdId } from '../lib/auth'
import { CARB_LABEL, CATEGORY_LABEL, HEAVINESS_LABEL, SLOT_FIT_LABEL, dishCategory, normalizeName, type Dish } from '../lib/catalog'
import { showDemoNote } from '../demo/DemoUi'
import { IS_DEMO } from '../demo/flag'
import { requestCompletion } from '../lib/completeRecipe'
import { getDish, listDishes, updateDishRecipe } from '../lib/dishes'
import {
  addDishIngredient,
  createIngredient,
  listDishIngredients,
  listIngredientUses,
  listIngredients,
  removeDishIngredient,
  updateDishIngredient,
} from '../lib/ingredients'
import {
  UNITS,
  draftRow,
  parseQuantity,
  recipeChanges,
  usageCounts,
  type DishIngredient,
  type DraftRow,
  type Ingredient,
  type Unit,
} from '../lib/recipes'


type AiResult = { added: string[]; checks: Completion['check']; before: { rows: DraftRow[]; steps: string } }

/** Desplegable de unidad con «al gusto» (valor vacío). */
function UnitSelect({ name, value, onChange, className }: { name: string; value: Unit | null; onChange: (u: Unit | null) => void; className: string }) {
  return (
    <span className={`relative flex items-center justify-center gap-0.5 ${className}`}>
      {value ?? 'al gusto'}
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
  const [next, setNext] = useState<Dish | null>(null)
  const [ai, setAi] = useState<{ busy: boolean; error: string | null; result: AiResult | null }>({ busy: false, error: null, result: null })

  useEffect(() => {
    if (!id) return
    // Al pasar al siguiente pendiente se reutiliza la pantalla: se empieza de cero.
    setDish(null)
    setDirty(false)
    setInvalid(new Set())
    setError(null)
    setBusy(false)
    setAi({ busy: false, error: null, result: null })
    listDishes(householdId).then(
      (all) =>
        setNext(
          all
            .filter((d) => d.id !== id && d.active && d.ingredients_status === 'pendiente')
            .sort((a, b) => a.name.localeCompare(b.name, 'es'))[0] ?? null,
        ),
      () => setNext(null),
    )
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

  async function saveAndNext() {
    if (next && (await save())) {
      navigate(`/platos/${next.id}/editar`)
      window.scrollTo(0, 0)
    }
  }

  async function complete() {
    if (!dish) return
    if (IS_DEMO) return showDemoNote('ia')
    setAi({ busy: true, error: null, result: null })
    try {
      const got = await requestCompletion({
        name: name.trim() || dish.name,
        notes: dish.notes,
        servings: dish.servings_base,
        ingredients: rows.map((r) => {
          const quantity = r.unit === null ? null : parseQuantity(r.qty)
          return { name: byId.get(r.ingredientId)?.name ?? '', quantity, unit: quantity === null ? null : r.unit, note: r.note }
        }),
        steps,
      })
      await applyCompletion(got)
    } catch (e) {
      setAi({ busy: false, error: (e as Error).message, result: null })
    }
  }

  /** Pone la propuesta en el borrador: pasos y filas nuevas (creando el ingrediente si no existe). */
  async function applyCompletion(got: Completion) {
    const before = { rows, steps }
    const added: string[] = []
    const newRows: DraftRow[] = []
    let known = catalog
    for (const a of got.add) {
      let ingredientId = matchIngredient(a.name, known)
      if (!ingredientId) {
        const created = await createIngredient(householdId, { name: a.name, section: a.section, is_basic: false })
        known = [...known, created]
        ingredientId = created.id
      }
      if (rows.some((r) => r.ingredientId === ingredientId) || newRows.some((r) => r.ingredientId === ingredientId)) continue
      newRows.push({
        ingredientId,
        qty: a.quantity === null ? '' : a.quantity.toLocaleString('es-ES', { maximumFractionDigits: 3, useGrouping: false }),
        unit: a.quantity === null ? null : a.unit,
        note: null,
      })
      added.push(ingredientId)
    }
    setCatalog(known)
    setRows((rs) => [...rs, ...newRows])
    setSteps(got.steps.join('\n'))
    setDirty(true)
    setAi({ busy: false, error: null, result: { added, checks: got.check, before } })
  }

  function undoCompletion() {
    if (!ai.result) return
    setRows(ai.result.before.rows)
    setSteps(ai.result.before.steps)
    setAi({ busy: false, error: null, result: null })
  }

  async function toClassification() {
    if (!dirty || (await save())) navigate(`/platos/${id}/clasificacion`)
  }

  const summary = dish
    ? [
        SLOT_FIT_LABEL[dish.slot_fit],
        CATEGORY_LABEL[dishCategory(dish.protein, dish.veg_level, dish.role)],
        CARB_LABEL[dish.carb],
        `Llena ${HEAVINESS_LABEL[dish.heaviness].toLowerCase()}`,
      ].join(' · ')
    : ''

  return (
    <div className="flex flex-1 flex-col">
      <header className="flex items-center gap-2.5 px-4 pt-[max(20px,env(safe-area-inset-top))]">
        <Link to={`/platos/${id}`} aria-label="Cerrar" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-note text-ink shadow-soft">
          <CloseIcon size={20} />
        </Link>
        <h1 className="m-0 flex-1 font-display text-[30px] leading-[1.15] font-semibold text-tomato">Editar plato</h1>
      </header>

      {!dish && !error && <p className="px-4 py-10 text-center font-hand text-[22px] font-semibold text-pencil">Cargando…</p>}
      {!dish && error && (
        <p role="alert" className="mx-4 mt-3 rounded-[14px] bg-tomato-tint p-3.5 text-[14px] font-bold text-tomato-ink">
          {error}
        </p>
      )}

      {dish && (
        <form onSubmit={submit} noValidate className="flex flex-1 flex-col gap-4 px-4 pt-[18px] pb-6">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="nombre" className="pl-1 font-display text-[17px] font-semibold text-ink">
              Nombre
            </label>
            <input
              id="nombre"
              value={name}
              onChange={(e) => edit(setName)(e.target.value)}
              autoComplete="off"
              className="min-h-[50px] rounded-[14px] border-[1.5px] border-chip-line bg-white px-3.5 text-base font-bold text-ink outline-none focus:border-tomato"
            />
          </div>

          <button
            type="button"
            onClick={() => void toClassification()}
            className="flex min-h-16 items-center gap-2.5 rounded-note bg-note py-2 pr-3.5 pl-2.5 text-left shadow-note"
          >
            <Icon name={dishCategory(dish.protein, dish.veg_level, dish.role)} size={42} />
            <span className="flex flex-1 flex-col">
              <span className="text-[15px] font-extrabold">Clasificación</span>
              <span className="text-[12.5px] font-bold text-ink-soft">{summary}</span>
            </span>
            <ChevronRightIcon size={16} className="shrink-0 text-pencil" />
          </button>

          {ai.result ? (
            <div role="status" className="flex flex-col gap-2 rounded-note bg-ok-tint px-4 py-3 text-ok">
              <p className="m-0 text-[14px] leading-snug font-bold">
                He rellenado los pasos
                {ai.result.added.length > 0 &&
                  ` y añadido ${ai.result.added.length === 1 ? '1 ingrediente' : `${ai.result.added.length} ingredientes`} (marcados «nuevo»)`}
                . Revísalo antes de guardar.
              </p>
              {ai.result.checks.length > 0 && (
                <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[13.5px] leading-snug font-semibold">
                  {ai.result.checks.map((c) => (
                    <li key={c.name}>
                      <strong>{c.name}:</strong> {c.reason}
                    </li>
                  ))}
                </ul>
              )}
              <button type="button" onClick={undoCompletion} className="min-h-11 self-start rounded-full bg-note px-4 text-[14px] font-extrabold text-ok shadow-soft">
                Deshacer
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void complete()}
              disabled={ai.busy}
              className="flex min-h-16 items-center gap-2.5 rounded-note bg-note py-2 pr-3.5 pl-2.5 text-left shadow-note disabled:opacity-70"
            >
              <Icon name="sugerencia" size={42} washColor="var(--color-wash-equilibrio)" className={ai.busy ? 'anim-pulse-soft' : ''} />
              <span className="flex flex-1 flex-col">
                <span className="text-[15px] font-extrabold">{ai.busy ? 'Pensando la receta…' : 'Completar con IA'}</span>
                <span className="text-[12.5px] font-bold text-ink-soft">Pasos y lo que falte; tú lo revisas</span>
              </span>
            </button>
          )}
          {ai.error && (
            <p role="alert" className="-mt-2 mb-0 rounded-[14px] bg-tomato-tint px-3.5 py-2.5 text-[14px] font-bold text-tomato-ink">
              {ai.error}
            </p>
          )}

          <section className="relative mt-1.5 flex flex-col rounded-note bg-note pt-[18px] pr-3 pb-3 pl-4 shadow-note">
            <Washi width={64} rotate={3} right={28} className="-top-[10px] h-[22px]" />
            <div className="flex items-baseline justify-between pr-1">
              <h2 className="m-0 font-display text-[20px] font-semibold">Ingredientes</h2>
              <span className="font-hand text-[20px] font-bold text-pencil">para {dish.servings_base}</span>
            </div>
            <ul className="m-0 mt-1.5 mb-2.5 list-none p-0">
              {rows.map((r) => {
                const ing = byId.get(r.ingredientId)
                const label = ing?.name ?? '¿?'
                const sub = ing?.is_basic ? 'Básico de casa' : [ing?.section, r.note].filter(Boolean).join(' · ')
                const bad = invalid.has(r.ingredientId)
                return (
                  <li key={r.ingredientId} className="flex min-h-[60px] items-center gap-1.5 border-t-[1.5px] border-dashed border-rule py-1.5 first:border-t-0">
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="text-[15px] leading-[1.3] font-extrabold">
                        {label}
                        {ai.result?.added.includes(r.ingredientId) && (
                          <span className="ml-1.5 font-hand text-[17px] font-bold text-ok">nuevo</span>
                        )}
                      </span>
                      <span className="truncate text-[12.5px] font-bold text-ink-soft">{sub}</span>
                    </div>
                    {r.unit === null ? (
                      <UnitSelect name={label} value={null} onChange={(unit) => patchRow(r.ingredientId, { unit })} className="min-h-11 rounded-[12px] px-2 font-hand text-[19px] text-pencil" />
                    ) : (
                      <>
                        <input
                          aria-label={`Cantidad de ${label}`}
                          aria-invalid={bad}
                          inputMode="decimal"
                          value={r.qty}
                          onChange={(e) => patchRow(r.ingredientId, { qty: e.target.value })}
                          className={`min-h-11 w-[58px] rounded-[12px] border-[1.5px] border-chip-line bg-white px-1 text-center font-hand text-[21px] font-bold text-ink outline-none focus:border-tomato ${bad ? 'border-tomato bg-tomato-tint' : ''}`}
                        />
                        <UnitSelect name={label} value={r.unit} onChange={(unit) => patchRow(r.ingredientId, { unit })} className="min-h-11 min-w-12 rounded-[12px] bg-rail px-1.5 text-[13.5px] font-extrabold text-ink" />
                      </>
                    )}
                    <button
                      type="button"
                      aria-label={`Quitar ${label}`}
                      onClick={() => {
                        setRows((rs) => rs.filter((x) => x.ingredientId !== r.ingredientId))
                        setDirty(true)
                      }}
                      className="flex h-11 w-10 shrink-0 items-center justify-center text-ink-faint"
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
              className="mr-1 flex min-h-[46px] items-center justify-center gap-1.5 rounded-[14px] border-[1.5px] border-dashed border-ink-line text-[14px] font-extrabold text-pencil"
            >
              <PlusIcon size={16} />
              Ingrediente
            </button>
          </section>

          <section className="flex flex-col gap-1.5">
            <label htmlFor="pasos" className="pl-1 font-display text-[17px] font-semibold text-ink">
              Cómo se hace
            </label>
            <textarea
              id="pasos"
              ref={stepsRef}
              rows={7}
              value={steps}
              onChange={(e) => edit(setSteps)(e.target.value)}
              placeholder={'Precalienta el horno a 200 °C.\nCorta las patatas…'}
              className="ruled resize-none rounded-[16px] border-[1.5px] border-chip-line px-3.5 py-1.5 text-[15px] font-semibold text-ink outline-none focus:border-tomato"
            />
            <span className="pl-1.5 font-hand text-[18px] font-bold text-pencil">un paso por línea</span>
          </section>

          <label className="relative flex min-h-[52px] items-center gap-2 rounded-note bg-note pr-3.5 pl-2 text-[15px] font-extrabold shadow-note has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-tomato">
            <span className="flex h-11 w-11 items-center justify-center">
              <HandBox checked={reviewed} />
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
            <p role="alert" className="m-0 rounded-[14px] bg-tomato-tint p-3.5 text-[14px] font-bold text-tomato-ink">
              {error}
            </p>
          )}

          <div className="mt-auto flex flex-col gap-2.5">
            <PrimaryButton type="submit" disabled={busy} className="min-h-12 text-[15px]">
              {busy ? 'Guardando…' : 'Guardar'}
            </PrimaryButton>
            {next && (
              <button
                type="button"
                onClick={() => void saveAndNext()}
                disabled={busy}
                className={`${secondaryButtonClass} flex-col gap-0 py-1.5 disabled:opacity-60`}
              >
                Guardar y siguiente pendiente
                <span className="max-w-full truncate text-[12.5px] font-bold text-ink-soft">{next.name}</span>
              </button>
            )}
          </div>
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
