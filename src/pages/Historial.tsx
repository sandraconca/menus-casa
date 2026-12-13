import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { Washi, primaryButtonClass } from '../components/Cuaderno'
import Icon from '../components/Icon'
import ProposeSheet from '../components/ProposeSheet'
import RepeatWeekSheet from '../components/RepeatWeekSheet'
import WeekGrid, { Dot } from '../components/WeekGrid'
import { ChevronLeftIcon } from '../components/icons'
import { useHouseholdId } from '../lib/auth'
import { CATEGORIES, CATEGORY_FILL, CATEGORY_LABEL, dishCategory, type Category, type Dish } from '../lib/catalog'
import { listDishes } from '../lib/dishes'
import {
  SUMMARY_WEEKS,
  forgottenDishes,
  forgottenTitle,
  splitWeeks,
  summarize,
  weekCounts,
  weekGrid,
  type WeekRecord,
} from '../lib/history'
import { listWeeks } from '../lib/menus'
import { isoDate, mondayOf, weekRange } from '../lib/week'

const FORGOTTEN_SHOWN = 5

const card = 'mx-4 rounded-note bg-note shadow-note'

// Historial (docs/mockup/cuaderno/Historial.dc.html): resumen de las últimas semanas y semana a semana.
export default function Historial() {
  const householdId = useHouseholdId()
  const [data, setData] = useState<{ weeks: WeekRecord[]; dishes: Dish[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [proposing, setProposing] = useState<Dish | null>(null)
  const [repeating, setRepeating] = useState<WeekRecord | null>(null)
  const [allForgotten, setAllForgotten] = useState(false)
  const today = isoDate(new Date())
  const currentMonday = mondayOf(today)

  useEffect(() => {
    Promise.all([listWeeks(householdId), listDishes(householdId)]).then(
      ([weeks, dishes]) => setData({ weeks, dishes }),
      (e: Error) => setError(e.message),
    )
  }, [householdId])

  const view = useMemo(() => {
    if (!data) return null
    const { current, past } = splitWeeks(data.weeks, currentMonday)
    const recent = past.slice(0, SUMMARY_WEEKS)
    const upcoming = data.weeks.filter((w) => w.weekStart >= currentMonday)
    return {
      current,
      past,
      recent,
      summary: summarize(recent, data.dishes),
      forgotten: forgottenDishes(data.dishes, recent, upcoming),
    }
  }, [data, currentMonday])

  const closePropose = useCallback(() => setProposing(null), [])
  const closeRepeat = useCallback(() => setRepeating(null), [])

  const listed = view ? [...(view.current ? [view.current] : []), ...view.past] : []
  const saved = data?.weeks.length ?? 0
  // Leyenda: solo las categorías que salen en las cuadrículas.
  const used = new Set<Category>()
  for (const w of listed) for (const c of weekGrid(w, data!.dishes).flat()) if (c.kind === 'plato') used.add(c.category)
  const legend = CATEGORIES.filter((c) => used.has(c))

  return (
    <main className="flex flex-1 flex-col pb-6">
      <header className="flex flex-col px-4 pt-[max(16px,env(safe-area-inset-top))]">
        <Link to="/" className="-ml-1.5 flex min-h-11 items-center gap-0.5 self-start px-2 text-[14px] font-extrabold text-pencil">
          <ChevronLeftIcon size={20} />
          Inicio
        </Link>
        {saved > 0 && (
          <span className="pl-1 font-hand text-[22px] leading-[1.05] font-semibold text-pencil">
            {saved === 1 ? '1 semana guardada' : `${saved} semanas guardadas`}
          </span>
        )}
        <h1 className="m-0 pl-1 font-display text-[34px] leading-[1.15] font-semibold text-tomato">Historial</h1>
      </header>

      {error && (
        <p role="alert" className="mx-4 mt-3 rounded-[14px] bg-tomato-tint px-3.5 py-3 text-[14px] font-bold text-tomato-ink">
          {error}
        </p>
      )}

      {!view ? (
        !error && <p className="px-4 py-10 text-center font-hand text-[22px] font-semibold text-pencil">Cargando…</p>
      ) : !listed.length ? (
        <div className={`${card} relative mt-5 flex flex-col items-center gap-3 px-5 pt-7 pb-6 text-center`}>
          <Washi />
          <Icon name="historial" size={64} />
          <p className="m-0 font-display text-[19px] font-semibold">Aún no hay semanas guardadas</p>
          <Link to="/semana" className={primaryButtonClass}>
            Ir a la semana
          </Link>
        </div>
      ) : (
        <>
          {view.recent.length ? (
            <>
              <section className={`${card} relative mt-5 px-4 pt-[18px] pb-3.5`}>
                <Washi width={66} rotate={-4} className="-top-[10px] h-[22px]" />
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="m-0 font-display text-[20px] font-semibold">
                    {view.recent.length === 1 ? 'Última semana' : `Últimas ${view.recent.length} semanas`}
                  </h2>
                  <span className="font-hand text-[19px] font-bold text-pencil">{view.summary.homeMeals} en casa</span>
                </div>
                <div className="mt-2.5 flex flex-col gap-1">
                  {view.summary.bars.map((b) => (
                    <div key={b.category} className="flex min-h-[34px] items-center gap-2">
                      <Icon name={b.category} size={30} />
                      <span className="w-[74px] shrink-0 text-[13.5px] font-extrabold">{CATEGORY_LABEL[b.category]}</span>
                      <div className="h-3.5 flex-1 rounded-[7px] bg-bar-track">
                        <div
                          className={`h-3.5 rounded-[7px_9px_6px_8px] ${CATEGORY_FILL[b.category]}`}
                          style={{ width: `${(b.n / view.summary.bars[0].n) * 100}%` }}
                        />
                      </div>
                      <span className="w-6 text-right font-hand text-[20px] font-bold">{b.n}</span>
                    </div>
                  ))}
                </div>
              </section>

              {view.summary.top.length > 0 && (
                <section className={`${card} mt-4 px-4 pt-4 pb-2`}>
                  <h2 className="m-0 font-display text-[18px] font-semibold">Lo que más repetís</h2>
                  {view.summary.top.map((t) => (
                    <div key={t.dish.id} className="flex min-h-12 items-center gap-2.5 border-t-[1.5px] border-dashed border-rule first-of-type:border-t-0">
                      <Icon name={dishCategory(t.dish.protein, t.dish.veg_level, t.dish.role)} size={34} />
                      <span className="flex-1 text-[15px] leading-tight font-extrabold">{t.dish.name}</span>
                      <span className="font-hand text-[20px] font-bold whitespace-nowrap text-pencil">{t.times}</span>
                    </div>
                  ))}
                </section>
              )}

              {view.forgotten.length > 0 && (
                <section className={`${card} mt-4 px-4 pt-4 pb-2`}>
                  <h2 className="m-0 font-display text-[18px] font-semibold">{forgottenTitle(view.recent.length)}</h2>
                  {(allForgotten ? view.forgotten : view.forgotten.slice(0, FORGOTTEN_SHOWN)).map((d) => (
                    <div key={d.id} className="flex min-h-[54px] items-center gap-2.5 border-t-[1.5px] border-dashed border-rule first-of-type:border-t-0">
                      <Icon name={dishCategory(d.protein, d.veg_level, d.role)} size={34} />
                      <span className="flex-1 text-[15px] leading-tight font-extrabold">{d.name}</span>
                      <button
                        onClick={() => setProposing(d)}
                        className="min-h-11 shrink-0 rounded-full border-[1.5px] border-tomato px-3.5 text-[13.5px] font-extrabold text-tomato"
                      >
                        Proponer
                      </button>
                    </div>
                  ))}
                  {view.forgotten.length > FORGOTTEN_SHOWN && (
                    <button
                      onClick={() => setAllForgotten((v) => !v)}
                      className="min-h-11 self-start text-[14px] font-extrabold text-pencil"
                    >
                      {allForgotten ? 'Ver menos' : `Ver todos (${view.forgotten.length})`}
                    </button>
                  )}
                </section>
              )}
            </>
          ) : (
            <p className={`${card} m-0 mt-5 p-4 text-center text-[14px] font-bold text-ink-soft`}>
              El resumen aparecerá cuando termine la primera semana.
            </p>
          )}

          <div className="mx-5 mt-[26px] mb-2.5 flex flex-col gap-2">
            <h2 className="m-0 font-display text-[20px] font-semibold">Semana a semana</h2>
            <div className="flex flex-wrap gap-x-3 gap-y-1">
              {legend.map((c) => (
                <span key={c} className="flex items-center gap-1 text-[12.5px] font-bold text-chip-ink">
                  <Dot cell={{ kind: 'plato', category: c, name: '' }} size={14} />
                  {CATEGORY_LABEL[c]}
                </span>
              ))}
              <span className="flex items-center gap-1 text-[12.5px] font-bold text-chip-ink">
                <Dot cell={{ kind: 'fuera' }} size={14} />
                Fuera
              </span>
            </div>
          </div>

          <div className="mx-4 flex flex-col gap-3.5">
            {listed.map((w) => {
              const isCurrent = w.weekStart === currentMonday
              return (
                <article key={w.menuId} className="rounded-note bg-note px-3.5 pt-3 pb-3.5 shadow-note">
                  <div className="flex items-center justify-between gap-2">
                    <Link
                      to={isCurrent ? `/semana?w=${w.weekStart}` : `/historial/${w.weekStart}`}
                      className="flex min-h-11 items-center gap-2 font-display text-[17px] font-semibold"
                    >
                      {weekRange(w.weekStart)}
                      {isCurrent && <span className="font-hand text-[19px] font-bold text-tomato">en curso</span>}
                    </Link>
                    <button
                      onClick={() => setRepeating(w)}
                      className="flex min-h-11 shrink-0 items-center gap-1 rounded-full bg-rail pr-3 pl-1.5 text-[13px] font-extrabold text-ink"
                    >
                      <Icon name="sugerencia" size={26} wash={false} />
                      Repetir
                    </button>
                  </div>
                  <div className="mt-1.5">
                    <WeekGrid rows={weekGrid(w, data!.dishes)} />
                  </div>
                  <span className="mt-2 block text-[12.5px] font-bold text-ink-soft">{weekCounts(w, data!.dishes)}</span>
                </article>
              )
            })}
          </div>
        </>
      )}

      {proposing && <ProposeSheet dish={proposing} onClose={closePropose} />}
      {repeating && data && <RepeatWeekSheet source={repeating} dishes={data.dishes} onClose={closeRepeat} />}
    </main>
  )
}
