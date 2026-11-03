// Nuevo plato (/platos/nuevo) y editar plato (/platos/:id), como docs/mockup/NuevoPlato.dc.html.
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import DishIngredients from '../components/DishIngredients'
import { Chip, Field, Segmented, inputClass } from '../components/controls'
import { ChevronDownIcon, CloseIcon } from '../components/icons'
import { useHouseholdId } from '../lib/auth'
import {
  CARBS,
  CARB_LABEL,
  CATEGORIES,
  CATEGORY_CLASS,
  CATEGORY_LABEL,
  DISH_ROLES,
  EFFORTS,
  EFFORT_LABEL,
  ROLE_LABEL,
  HEAVINESS_LABEL,
  PREFERENCE_LABEL,
  SLOT_FIT_LABEL,
  SLOT_FITS,
  VEG_LABEL,
  normalizeName,
  type Dish,
  type Heaviness,
  type Preference,
  type VegLevel,
} from '../lib/catalog'
import { createDish, getDish, listDishes, setDishActive, updateDish } from '../lib/dishes'
import {
  FISH_OPTIONS,
  OTHER_OPTIONS,
  dishFromForm,
  emptyForm,
  formFromDish,
  selectCategory,
  selectVegLevel,
  type DishForm,
} from '../lib/dishForm'

const options = <T extends string | number>(values: readonly T[], labels: Record<T, string>) =>
  values.map((value) => ({ value, label: labels[value] }))

const SLOT_OPTIONS = options(SLOT_FITS, SLOT_FIT_LABEL)
const VEG_OPTIONS = options([0, 1, 2] as VegLevel[], VEG_LABEL)
const HEAVINESS_OPTIONS = options([1, 2, 3] as Heaviness[], HEAVINESS_LABEL)
const EFFORT_OPTIONS = options(EFFORTS, EFFORT_LABEL)
const PREFERENCE_OPTIONS = options([1, 2, 3] as Preference[], PREFERENCE_LABEL)
const ROLE_OPTIONS = options(DISH_ROLES, ROLE_LABEL)

export default function PlatoForm() {
  const { id } = useParams()
  const householdId = useHouseholdId()
  const navigate = useNavigate()
  const [form, setForm] = useState<DishForm>(emptyForm)
  const [original, setOriginal] = useState<Dish | null>(null)
  const [loading, setLoading] = useState(Boolean(id))
  const [more, setMore] = useState(false)
  const [errors, setErrors] = useState<string[]>([])
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!id) return
    getDish(id).then(
      (dish) => {
        setLoading(false)
        if (!dish) return setErrors(['Este plato no existe.'])
        setOriginal(dish)
        setForm(formFromDish(dish))
        if (dish.role === 'acompanamiento') setMore(true)
      },
      (e: Error) => {
        setLoading(false)
        setErrors([e.message])
      },
    )
  }, [id])

  const set = (patch: Partial<DishForm>) => setForm((f) => ({ ...f, ...patch }))

  async function save(e: FormEvent) {
    e.preventDefault()
    const result = dishFromForm(form)
    if (!result.ok) return setErrors(result.errors)
    setBusy(true)
    setErrors([])
    try {
      const others = (await listDishes(householdId)).filter((d) => d.id !== id)
      if (others.some((d) => normalizeName(d.name) === normalizeName(result.dish.name))) {
        throw new Error('Ya hay un plato con ese nombre.')
      }
      if (id) await updateDish(id, result.dish)
      else await createDish(householdId, result.dish)
      navigate('/platos')
    } catch (err) {
      setErrors([(err as Error).message])
      setBusy(false)
    }
  }

  async function toggleActive() {
    if (!original) return
    setBusy(true)
    try {
      await setDishActive(original.id, !original.active)
      navigate('/platos')
    } catch (err) {
      setErrors([(err as Error).message])
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-1 flex-col bg-surface">
      <header className="flex items-center gap-1 px-4 pt-5 pb-2">
        <Link
          to="/platos"
          aria-label="Cerrar"
          className="flex h-11 w-11 items-center justify-center rounded-xl text-ink-soft"
        >
          <CloseIcon size={22} />
        </Link>
        <h1 className="m-0 text-xl font-bold tracking-[-0.2px]">{id ? 'Editar plato' : 'Nuevo plato'}</h1>
      </header>

      {loading ? null : (
        <form onSubmit={save} noValidate className="flex flex-1 flex-col gap-[22px] px-4 pt-2 pb-6">
          <Field label="Nombre" htmlFor="nombre">
            <input
              id="nombre"
              value={form.name}
              onChange={(e) => set({ name: e.target.value })}
              autoComplete="off"
              className={inputClass}
            />
          </Field>

          <Field label="¿Cuándo?">
            <Segmented options={SLOT_OPTIONS} value={form.slot_fit} onChange={(slot_fit) => set({ slot_fit })} />
          </Field>

          <Field label="Proteína principal">
            <div className="flex flex-wrap gap-2">
              {CATEGORIES.map((c) => (
                <Chip
                  key={c}
                  on={form.category === c}
                  colorClass={CATEGORY_CLASS[c]}
                  onClick={() => setForm(selectCategory(form, c))}
                >
                  {CATEGORY_LABEL[c]}
                </Chip>
              ))}
            </div>
            {form.category === 'pescado' && (
              <Segmented options={FISH_OPTIONS} value={form.protein} onChange={(protein) => set({ protein })} />
            )}
            {form.category === 'otro' && (
              <Segmented options={OTHER_OPTIONS} value={form.protein} onChange={(protein) => set({ protein })} />
            )}
          </Field>

          <Field label="Hidrato">
            <div className="flex flex-wrap gap-2">
              {CARBS.map((c) => (
                <Chip
                  key={c}
                  on={form.carb === c}
                  colorClass={c === 'legumbre' ? CATEGORY_CLASS.legumbre : undefined}
                  onClick={() => set({ carb: c })}
                >
                  {CARB_LABEL[c]}
                </Chip>
              ))}
            </div>
          </Field>

          <Field label="Verdura">
            <Segmented
              options={VEG_OPTIONS}
              value={form.veg_level}
              onChange={(v) => setForm(selectVegLevel(form, v))}
            />
          </Field>

          <Field label="¿Cuánto llena?">
            <Segmented options={HEAVINESS_OPTIONS} value={form.heaviness} onChange={(heaviness) => set({ heaviness })} />
          </Field>

          <Field label="Ingrediente principal" htmlFor="ingrediente">
            <input
              id="ingrediente"
              value={form.main_ingredient}
              onChange={(e) => set({ main_ingredient: e.target.value })}
              autoComplete="off"
              autoCapitalize="none"
              className={inputClass}
            />
            <span className="text-[12.5px] text-ink-soft">Cada ingrediente sale como mucho una vez por semana (pollo y atún, sin límite).</span>
          </Field>

          {original ? (
            <DishIngredients
              dishId={original.id}
              servings={original.servings_base}
              status={original.ingredients_status}
              onStatus={(ingredients_status) => setOriginal({ ...original, ingredients_status })}
            />
          ) : (
            <p className="m-0 rounded-[14px] bg-bg px-3.5 py-3 text-[13.5px] text-ink-soft">
              Guarda el plato y vuelve a abrirlo para añadir sus ingredientes.
            </p>
          )}

          <button
            type="button"
            aria-expanded={more}
            onClick={() => setMore(!more)}
            className="flex min-h-11 items-center gap-2 self-start text-sm font-semibold text-[#3E4757]"
          >
            <ChevronDownIcon size={18} className={more ? 'rotate-180' : undefined} />
            Más opciones: tipo, esfuerzo, etiquetas, favorito
          </button>

          {more && (
            <>
              <Field label="Tipo">
                <Segmented options={ROLE_OPTIONS} value={form.role} onChange={(role) => set({ role })} />
                {form.role === 'acompanamiento' && (
                  <span className="text-[12.5px] text-ink-soft">
                    No ocupa una comida solo: se añade a un plato desde «Elegir plato».
                  </span>
                )}
              </Field>
              <Field label="Esfuerzo">
                <Segmented options={EFFORT_OPTIONS} value={form.effort} onChange={(effort) => set({ effort })} />
              </Field>
              <Field label="Etiquetas" htmlFor="etiquetas">
                <input
                  id="etiquetas"
                  value={form.tags}
                  onChange={(e) => set({ tags: e.target.value })}
                  placeholder="invierno, horno, tupper"
                  autoComplete="off"
                  autoCapitalize="none"
                  className={inputClass}
                />
                <span className="text-[12.5px] text-ink-soft">Separadas por comas.</span>
              </Field>
              <Field label="¿Cuánto os gusta?">
                <Segmented
                  options={PREFERENCE_OPTIONS}
                  value={form.preference}
                  onChange={(preference) => set({ preference })}
                />
              </Field>
              <Field label="Notas" htmlFor="notas">
                <textarea
                  id="notas"
                  value={form.notes}
                  onChange={(e) => set({ notes: e.target.value })}
                  rows={3}
                  className={`${inputClass} h-auto py-3`}
                />
              </Field>
            </>
          )}

          {errors.length > 0 && (
            <ul role="alert" className="m-0 list-none rounded-[14px] bg-[#FFE3DD] p-3.5 text-sm font-medium text-[#B23A22]">
              {errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )}

          <div className="mt-auto flex flex-col gap-2">
            <button
              type="submit"
              disabled={busy}
              className="h-[54px] rounded-2xl bg-accent text-base font-bold text-white disabled:opacity-60"
            >
              {busy ? 'Guardando…' : 'Guardar plato'}
            </button>
            {original && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void toggleActive()}
                className={`h-11 rounded-xl text-sm font-semibold disabled:opacity-60 ${
                  original.active ? 'text-[#B23A22]' : 'text-ink'
                }`}
              >
                {original.active ? 'Desactivar plato' : 'Reactivar plato'}
              </button>
            )}
          </div>
        </form>
      )}
    </div>
  )
}
