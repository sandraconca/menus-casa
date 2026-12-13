// Nuevo plato (/platos/nuevo) y clasificación de uno existente (/platos/:id/clasificacion, desde el editor),
// como docs/mockup/NuevoPlato.dc.html. Ingredientes y pasos van en EditarPlato.
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Chip, Field, Segmented, inputClass } from '../components/controls'
import { primaryButtonClass } from '../components/Cuaderno'
import { ChevronDownIcon, CloseIcon } from '../components/icons'
import { useHouseholdId } from '../lib/auth'
import {
  CARBS,
  CARB_LABEL,
  CATEGORIES,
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
      },
      (e: Error) => {
        setLoading(false)
        setErrors([e.message])
      },
    )
  }, [id])

  const dessert = form.role === 'postre'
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
      if (id) {
        await updateDish(id, result.dish)
        navigate(`/platos/${id}/editar`)
      } else navigate(`/platos/${await createDish(householdId, result.dish)}`)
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
    <div className="flex flex-1 flex-col">
      <header className="flex items-center gap-2.5 px-4 pt-[max(20px,env(safe-area-inset-top))]">
        <Link
          to={id ? `/platos/${id}/editar` : '/platos'}
          aria-label="Cerrar"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-note text-ink shadow-soft"
        >
          <CloseIcon size={20} />
        </Link>
        <h1 className="m-0 font-display text-[30px] leading-[1.15] font-semibold text-tomato">{id ? 'Clasificación' : dessert ? 'Nuevo postre' : 'Nuevo plato'}</h1>
      </header>

      {loading ? null : (
        <form onSubmit={save} noValidate className="flex flex-1 flex-col gap-5 px-4 pt-[18px] pb-6">
          <Field label="Nombre" htmlFor="nombre">
            <input
              id="nombre"
              value={form.name}
              onChange={(e) => set({ name: e.target.value })}
              autoComplete="off"
              className={inputClass}
            />
          </Field>

          <Field
            label="Tipo"
            info="Un acompañamiento no ocupa una comida solo: se añade a un plato desde «Elegir plato». Un postre solo se guarda en el recetario: nunca entra en el menú."
          >
            <Segmented options={ROLE_OPTIONS} value={form.role} onChange={(role) => set({ role })} />
          </Field>

          {!dessert && (
            <>
              <Field label="¿Cuándo?">
                <Segmented options={SLOT_OPTIONS} value={form.slot_fit} onChange={(slot_fit) => set({ slot_fit })} />
              </Field>

              <Field label="Proteína principal">
                <div className="flex flex-wrap gap-2">
                  {CATEGORIES.filter((c) => c !== 'postre').map((c) => (
                    <Chip
                      key={c}
                      on={form.category === c}
                      icon={c}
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

              <Field
                label="Ingrediente principal"
                htmlFor="ingrediente"
                info="Cada ingrediente sale como mucho una vez por semana (pollo y atún, sin límite)."
              >
                <input
                  id="ingrediente"
                  value={form.main_ingredient}
                  onChange={(e) => set({ main_ingredient: e.target.value })}
                  autoComplete="off"
                  autoCapitalize="none"
                  className={inputClass}
                />
              </Field>
            </>
          )}

          <button
            type="button"
            aria-expanded={more}
            onClick={() => setMore(!more)}
            className="flex min-h-11 items-center gap-2 self-start text-[14px] font-extrabold text-pencil"
          >
            <ChevronDownIcon size={18} className={`transition-[rotate] duration-200 ${more ? 'rotate-180' : ''}`} />
            Más opciones
          </button>

          {more && (
            <>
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
            <ul role="alert" className="m-0 list-none rounded-[14px] bg-tomato-tint p-3.5 text-[14px] font-bold text-tomato-ink">
              {errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )}

          <div className="mt-auto flex flex-col gap-2">
            <button type="submit" disabled={busy} className={`${primaryButtonClass} min-h-12 text-[15px] disabled:opacity-60`}>
              {busy ? 'Guardando…' : dessert ? 'Guardar postre' : 'Guardar plato'}
            </button>
            {original && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void toggleActive()}
                className={`min-h-11 rounded-full text-[14px] font-extrabold disabled:opacity-60 ${
                  original.active ? 'text-tomato' : 'text-ink'
                }`}
              >
                {original.active ? 'Desactivar' : 'Reactivar'} {dessert ? 'postre' : 'plato'}
              </button>
            )}
          </div>
        </form>
      )}
    </div>
  )
}
