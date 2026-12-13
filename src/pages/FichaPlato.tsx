// Ficha del plato en modo lectura (docs/mockup/cuaderno/FichaPlato.dc.html): /platos/:id.
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { Washi, primaryButtonClass, secondaryButtonClass } from '../components/Cuaderno'
import Icon from '../components/Icon'
import ProposeSheet from '../components/ProposeSheet'
import { AlertIcon, ChevronLeftIcon, PlusIcon } from '../components/icons'
import { useHouseholdId } from '../lib/auth'
import {
  CARB_LABEL,
  CATEGORY_CLASS,
  CATEGORY_LABEL,
  HEAVINESS_LABEL,
  ROLE_LABEL,
  SLOT_FIT_LABEL,
  dishCategory,
  type Dish,
} from '../lib/catalog'
import { getDish } from '../lib/dishes'
import { listDishIngredients, listIngredients, setIngredientsStatus } from '../lib/ingredients'
import { formatQuantity, recipeSteps, type DishIngredient, type Ingredient } from '../lib/recipes'

type Item = { link: DishIngredient; ingredient: Ingredient }

const chip = 'inline-flex min-h-8 items-center rounded-full border-[1.5px] border-chip-line px-3 text-[13px] font-extrabold text-chip-ink'
const card = 'relative mx-4 flex flex-col rounded-note bg-note shadow-note'

export default function FichaPlato() {
  const { id } = useParams()
  const householdId = useHouseholdId()
  const [dish, setDish] = useState<Dish | null>(null)
  const [items, setItems] = useState<Item[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [proposing, setProposing] = useState(false)

  useEffect(() => {
    if (!id) return
    Promise.all([getDish(id), listDishIngredients(id), listIngredients(householdId)]).then(
      ([d, links, all]) => {
        if (!d) return setError('Este plato no existe.')
        const byId = new Map(all.map((i) => [i.id, i]))
        setDish(d)
        setItems(
          links
            .flatMap((link) => {
              const ingredient = byId.get(link.ingredient_id)
              return ingredient ? [{ link, ingredient }] : []
            })
            .sort((a, b) => a.ingredient.name.localeCompare(b.ingredient.name, 'es')),
        )
      },
      (e: Error) => setError(e.message),
    )
  }, [id, householdId])

  async function approve() {
    if (!dish) return
    setDish({ ...dish, ingredients_status: 'revisado' })
    try {
      await setIngredientsStatus(dish.id, 'revisado')
    } catch (e) {
      setError((e as Error).message)
      setDish({ ...dish, ingredients_status: 'pendiente' })
    }
  }

  const edit = `/platos/${id}/editar`
  const main = items?.filter((i) => !i.ingredient.is_basic) ?? []
  const basics = items?.filter((i) => i.ingredient.is_basic) ?? []
  const steps = recipeSteps(dish?.recipe_steps ?? null)

  return (
    <main className="flex flex-1 flex-col pb-6">
      <header className="flex items-center justify-between px-4 pt-[max(20px,env(safe-area-inset-top))]">
        <Link to="/platos" aria-label="Volver a Platos" className="flex h-11 w-11 items-center justify-center rounded-full bg-note text-ink shadow-soft">
          <ChevronLeftIcon size={22} />
        </Link>
        {dish && (
          <Link to={edit} className="flex min-h-11 items-center px-3 text-[15px] font-extrabold text-tomato">
            Editar
          </Link>
        )}
      </header>

      {error && (
        <p role="alert" className="mx-4 mt-3 rounded-[14px] bg-tomato-tint px-3.5 py-3 text-[14px] font-bold text-tomato-ink">
          {error}
        </p>
      )}
      {!dish && !error && <p className="px-4 py-10 text-center font-hand text-[22px] font-semibold text-pencil">Cargando…</p>}

      {dish && items && (
        <>
          <section className="flex flex-col items-start gap-2.5 px-5 pt-2">
            <Icon name={dishCategory(dish.protein, dish.veg_level, dish.role)} size={76} />
            <h1 className="m-0 font-display text-[30px] leading-[1.15] font-semibold text-ink">{dish.name}</h1>
            <div className="flex flex-wrap gap-1.5">
              <span className={`inline-flex min-h-8 items-center rounded-full px-3 text-[13px] font-extrabold ${CATEGORY_CLASS[dishCategory(dish.protein, dish.veg_level, dish.role)]}`}>
                {CATEGORY_LABEL[dishCategory(dish.protein, dish.veg_level, dish.role)]}
              </span>
              {dish.role !== 'postre' && (
                <>
                  <span className={chip}>{SLOT_FIT_LABEL[dish.slot_fit]}</span>
                  <span className={chip}>{CARB_LABEL[dish.carb]}</span>
                  <span className={chip}>Llena: {HEAVINESS_LABEL[dish.heaviness].toLowerCase()}</span>
                </>
              )}
              {dish.role === 'acompanamiento' && <span className={chip}>{ROLE_LABEL.acompanamiento}</span>}
              {!dish.active && <span className={chip}>Desactivado</span>}
            </div>
          </section>

          {dish.ingredients_status === 'pendiente' && (
            <div className="mx-4 mt-4 flex min-h-12 items-center gap-2 rounded-[16px] bg-notice py-1.5 pr-1.5 pl-3 text-notice-ink">
              <AlertIcon size={20} className="shrink-0" />
              <span className="flex-1 text-[14px] font-bold">Receta sin revisar</span>
              <button onClick={() => void approve()} className="min-h-11 shrink-0 rounded-full bg-note px-3.5 text-[13.5px] font-extrabold">
                Está bien
              </button>
            </div>
          )}

          <section className={`${card} mt-[22px] px-4 pt-[18px] pb-2.5`}>
            <Washi width={64} rotate={-4} className="-top-[10px] h-[22px]" />
            <div className="flex items-baseline justify-between">
              <h2 className="m-0 font-display text-[20px] font-semibold">Ingredientes</h2>
              <span className="font-hand text-[20px] font-bold text-pencil">para {dish.servings_base}</span>
            </div>
            {items.length === 0 ? (
              <p className="m-0 py-2 text-[14px] font-semibold text-ink-soft">
                Aún no hay ingredientes ·{' '}
                <Link to={edit} className="font-extrabold text-tomato">
                  Añadirlos
                </Link>
              </p>
            ) : (
              <ul className="m-0 mt-1.5 list-none p-0">
                {main.map(({ link, ingredient }) => (
                  <li key={link.id} className="flex min-h-[50px] items-center gap-2.5 border-t-[1.5px] border-dashed border-rule py-1.5 first:border-t-0">
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="text-[15px] font-extrabold">{ingredient.name}</span>
                      {link.note && <span className="text-[12.5px] font-bold text-ink-soft">{link.note}</span>}
                    </div>
                    <span className="font-hand text-[21px] font-bold whitespace-nowrap">{formatQuantity(link.quantity, link.unit)}</span>
                  </li>
                ))}
              </ul>
            )}
            {basics.length > 0 && (
              <div className={`mb-1.5 text-[13.5px] font-bold text-ink-soft ${main.length ? 'mt-1 border-t-[1.5px] border-dashed border-rule pt-2.5' : ''}`}>
                Además, de casa:{' '}
                {basics.map((b) => `${b.ingredient.name.toLowerCase()} ${formatQuantity(b.link.quantity, b.link.unit)}`).join(', ')}
              </div>
            )}
          </section>

          <section className={`${card} mt-4 px-4 pt-3 pb-2`}>
            <div className="flex items-center justify-between">
              <h2 className="m-0 font-display text-[20px] font-semibold">Cómo se hace</h2>
              <Link to={`${edit}?foco=pasos`} className="-mr-1 flex min-h-11 items-center px-1 text-[14px] font-extrabold text-tomato">
                Editar
              </Link>
            </div>
            {steps.length ? (
              <ol className="m-0 mt-1 flex list-none flex-col p-0">
                {steps.map((s, i) => (
                  <li key={i} className="flex gap-3 border-t-[1.5px] border-dashed border-rule py-2.5 first:border-t-0">
                    <span className="relative flex h-8 w-8 shrink-0 items-center justify-center">
                      <span className="absolute inset-0">
                        <Icon name="otro" size={32} washColor="var(--color-wash-nuevo)" className="text-transparent" />
                      </span>
                      <span className="relative font-hand text-[22px] leading-none font-bold text-tomato">{i + 1}</span>
                    </span>
                    <span className="flex-1 text-[15px] leading-normal font-semibold">{s}</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="m-0 pb-2 text-[14px] font-semibold text-ink-soft">
                Aún no hay receta ·{' '}
                <Link to={`${edit}?foco=pasos`} className="font-extrabold text-tomato">
                  Escribirla
                </Link>
              </p>
            )}
          </section>

          <div className="mx-4 mt-5 flex flex-col gap-2.5">
            {dish.active && dish.role === 'plato' && (
              <button
                onClick={() => setProposing(true)}
                className={`${primaryButtonClass} min-h-12 text-[15px]`}
              >
                <PlusIcon size={18} />
                Ponerlo en la semana
              </button>
            )}
            <Link
              to={edit}
              className={secondaryButtonClass}
            >
              Editar plato
            </Link>
          </div>

          {proposing && <ProposeSheet dish={dish} onClose={() => setProposing(false)} />}
        </>
      )}
    </main>
  )
}
