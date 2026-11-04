// Ficha del plato en modo lectura (docs/mockup/FichaPlato.dc.html): /platos/:id.
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import CategoryTag from '../components/CategoryTag'
import ProposeSheet from '../components/ProposeSheet'
import { AlertIcon, ChevronLeftIcon, PlusIcon } from '../components/icons'
import { useHouseholdId } from '../lib/auth'
import { CARB_LABEL, HEAVINESS_LABEL, ROLE_LABEL, SLOT_FIT_LABEL, type Dish } from '../lib/catalog'
import { getDish } from '../lib/dishes'
import { listDishIngredients, listIngredients, setIngredientsStatus } from '../lib/ingredients'
import { formatQuantity, recipeSteps, type DishIngredient, type Ingredient } from '../lib/recipes'

type Item = { link: DishIngredient; ingredient: Ingredient }

const chip = 'inline-flex h-[26px] items-center rounded-full bg-[#EFE7DB] px-2.5 text-[12.5px] font-semibold text-[#4A3F37]'
const card = 'mx-4 mt-4 flex flex-col rounded-[18px] bg-card p-4 shadow-[var(--shadow-card)]'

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
      <header className="flex items-center justify-between pt-5 pr-3 pb-1 pl-4">
        <Link to="/platos" aria-label="Volver a Platos" className="flex h-11 w-11 items-center justify-center rounded-xl text-ink-soft">
          <ChevronLeftIcon size={22} />
        </Link>
        {dish && (
          <Link to={edit} className="flex min-h-11 items-center px-3 text-[15px] font-bold text-accent">
            Editar
          </Link>
        )}
      </header>

      {error && (
        <p role="alert" className="mx-4 rounded-[14px] bg-[#F8E1E1] px-3.5 py-3 text-sm text-[#A3132A]">
          {error}
        </p>
      )}
      {!dish && !error && <p className="px-4 py-10 text-center text-sm text-ink-soft">Cargando…</p>}

      {dish && items && (
        <>
          <section className="flex flex-col gap-3 px-4 pt-1">
            <h1 className="m-0 font-display text-[28px] leading-[1.15] font-semibold tracking-[0.1px] text-red">{dish.name}</h1>
            <div className="flex flex-wrap gap-1.5">
              <CategoryTag protein={dish.protein} vegLevel={dish.veg_level} />
              <span className={chip}>{SLOT_FIT_LABEL[dish.slot_fit]}</span>
              <span className={chip}>{CARB_LABEL[dish.carb]}</span>
              <span className={chip}>Llena: {HEAVINESS_LABEL[dish.heaviness].toLowerCase()}</span>
              {dish.role === 'acompanamiento' && <span className={chip}>{ROLE_LABEL.acompanamiento}</span>}
              {!dish.active && <span className={chip}>Desactivado</span>}
            </div>
          </section>

          {dish.ingredients_status === 'pendiente' && (
            <div className="mx-4 mt-4 flex items-center gap-3 rounded-2xl bg-[#FCF2CC] px-3.5 py-3 text-[#6B5210]">
              <AlertIcon size={20} className="shrink-0" />
              <span className="flex-1 text-[13.5px] leading-[1.4]">
                <strong>Receta pendiente de revisar.</strong> Comprueba las cantidades.
              </span>
              <button onClick={() => void approve()} className="h-10 shrink-0 rounded-full bg-white px-3.5 text-[13px] font-bold">
                Está bien
              </button>
            </div>
          )}

          <section className={card}>
            <div className="mb-1.5 flex items-baseline justify-between">
              <h2 className="m-0 text-[17px] font-bold">Ingredientes</h2>
              <span className="text-[13px] font-semibold text-ink-soft">para {dish.servings_base}</span>
            </div>
            {items.length === 0 ? (
              <p className="m-0 py-2 text-sm text-ink-soft">
                Aún no hay ingredientes ·{' '}
                <Link to={edit} className="font-bold text-accent">
                  Añadirlos
                </Link>
              </p>
            ) : (
              <ul className="m-0 list-none p-0">
                {main.map(({ link, ingredient }) => (
                  <li key={link.id} className="flex items-baseline gap-3 border-t border-[#EFE7DB] py-[11px] first:border-t-0">
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="text-[15px] font-semibold">{ingredient.name}</span>
                      {link.note && <span className="text-[12.5px] text-ink-soft">{link.note}</span>}
                    </div>
                    <span className="text-[15px] font-bold whitespace-nowrap">{formatQuantity(link.quantity, link.unit)}</span>
                  </li>
                ))}
              </ul>
            )}
            {basics.length > 0 && (
              <div className={`text-[13px] text-ink-soft ${main.length ? 'mt-1 border-t border-dashed border-[#E2D8CA] pt-3' : ''}`}>
                <strong className="font-semibold text-[#4A3F37]">Además, de casa:</strong>{' '}
                {basics.map((b) => `${b.ingredient.name.toLowerCase()} ${formatQuantity(b.link.quantity, b.link.unit)}`).join(', ')}
              </div>
            )}
          </section>

          <section className={`${card} gap-3`}>
            <div className="flex items-center justify-between">
              <h2 className="m-0 text-[17px] font-bold">Cómo se hace</h2>
              <Link to={`${edit}?foco=pasos`} className="-mr-2 flex min-h-11 items-center px-2 text-sm font-bold text-accent">
                Editar
              </Link>
            </div>
            {steps.length ? (
              <ol className="m-0 flex list-none flex-col gap-3 p-0">
                {steps.map((s, i) => (
                  <li key={i} className="flex items-start gap-3">
                    <span className="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full bg-[#F6E6CF] text-[13px] font-bold text-[#7A5320]">
                      {i + 1}
                    </span>
                    <span className="pt-0.5 text-[14.5px] leading-normal">{s}</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="m-0 text-sm text-ink-soft">
                Aún no hay receta ·{' '}
                <Link to={`${edit}?foco=pasos`} className="font-bold text-accent">
                  Escribirla
                </Link>
              </p>
            )}
          </section>

          <div className="mx-4 mt-5 flex flex-col gap-2.5">
            {dish.active && dish.role !== 'acompanamiento' && (
              <button
                onClick={() => setProposing(true)}
                className="flex h-[52px] items-center justify-center gap-2 rounded-2xl bg-accent text-[15px] font-bold text-white"
              >
                <PlusIcon size={18} />
                Ponerlo en la semana
              </button>
            )}
            <Link
              to={edit}
              className="flex h-[52px] items-center justify-center rounded-2xl border border-[#E2D8CA] bg-surface text-[15px] font-bold"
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
