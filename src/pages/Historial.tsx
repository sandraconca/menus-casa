import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import PageHeader from '../components/PageHeader'
import ProposeSheet from '../components/ProposeSheet'
import RepeatWeekSheet from '../components/RepeatWeekSheet'
import WeekGrid, { Swatch } from '../components/WeekGrid'
import { CopyIcon } from '../components/icons'
import { useHouseholdId } from '../lib/auth'
import { CATEGORIES, CATEGORY_FILL, CATEGORY_LABEL, type Category, type Dish } from '../lib/catalog'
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

const pillClass =
  'flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-[#E2D8CA] bg-surface px-3 text-[12.5px] font-semibold'

// Historial (docs/mockup/Historial.dc.html): resumen de las últimas semanas y semana a semana.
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
      <PageHeader title="Historial" backTo="/" backLabel="Volver a Inicio" />
      {saved > 0 && (
        <span className="-mt-1 pb-3 pl-[64px] text-[13px] text-ink-soft">
          {saved === 1 ? '1 semana guardada' : `${saved} semanas guardadas`}
        </span>
      )}

      {error && (
        <p role="alert" className="mx-4 rounded-[14px] bg-[#F8E1E1] px-3.5 py-3 text-sm text-[#A3132A]">
          {error}
        </p>
      )}

      {!view ? (
        !error && <p className="px-4 py-10 text-center text-sm text-ink-soft">Cargando…</p>
      ) : !listed.length ? (
        <div className="mx-4 flex flex-col items-center gap-3 rounded-2xl border border-[#EFE7DB] bg-surface p-6 text-center">
          <p className="m-0 text-[15px] font-semibold">Aún no hay semanas guardadas</p>
          <p className="m-0 text-sm text-ink-soft">Cuando generéis la primera semana, aparecerá aquí.</p>
          <Link to="/semana" className="flex h-12 items-center rounded-full bg-accent px-6 text-[15px] font-semibold text-white">
            Ir a la semana
          </Link>
        </div>
      ) : (
        <>
          {view.recent.length ? (
            <section className="mx-4 flex flex-col gap-3 rounded-2xl border border-[#EFE7DB] bg-surface p-4">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="m-0 text-base font-bold">
                  {view.recent.length === 1 ? 'Última semana' : `Últimas ${view.recent.length} semanas`}
                </h2>
                <span className="text-[12.5px] text-ink-soft">{view.summary.homeMeals} comidas en casa</span>
              </div>
              <div className="flex flex-col gap-2">
                {view.summary.bars.map((b) => (
                  <div key={b.category} className="flex items-center gap-2.5">
                    <span className="w-[76px] shrink-0 text-[13px] font-semibold text-[#4A3F37]">
                      {CATEGORY_LABEL[b.category]}
                    </span>
                    <div className="h-3 flex-1 overflow-hidden rounded-md bg-[#F3EDE4]">
                      <div
                        className={`h-3 rounded-md ${CATEGORY_FILL[b.category]}`}
                        style={{ width: `${(b.n / view.summary.bars[0].n) * 100}%` }}
                      />
                    </div>
                    <span className="w-[22px] text-right text-[13px] font-bold">{b.n}</span>
                  </div>
                ))}
              </div>
              {view.summary.top.length > 0 && (
                <div className="flex flex-col gap-1.5 border-t border-[#EFE7DB] pt-3">
                  <h3 className="m-0 mb-0.5 text-[13px] font-semibold text-ink-soft">Lo que más repetís</h3>
                  {view.summary.top.map((t) => (
                    <div key={t.dish.id} className="flex items-center justify-between gap-2 text-sm">
                      <span className="font-semibold">{t.dish.name}</span>
                      <span className="font-semibold text-ink-soft">{t.times}</span>
                    </div>
                  ))}
                </div>
              )}
              {view.forgotten.length > 0 && (
                <div className="flex flex-col gap-1.5 border-t border-[#EFE7DB] pt-3">
                  <h3 className="m-0 mb-0.5 text-[13px] font-semibold text-ink-soft">
                    {forgottenTitle(view.recent.length)}
                  </h3>
                  {(allForgotten ? view.forgotten : view.forgotten.slice(0, FORGOTTEN_SHOWN)).map((d) => (
                    <div key={d.id} className="flex min-h-11 items-center justify-between gap-2 text-sm">
                      <span className="font-semibold">{d.name}</span>
                      <button onClick={() => setProposing(d)} className={`${pillClass} text-accent`}>
                        Proponer
                      </button>
                    </div>
                  ))}
                  {view.forgotten.length > FORGOTTEN_SHOWN && (
                    <button
                      onClick={() => setAllForgotten((v) => !v)}
                      className="min-h-11 self-start text-[13px] font-semibold text-ink-soft"
                    >
                      {allForgotten ? 'Ver menos' : `Ver todos (${view.forgotten.length})`}
                    </button>
                  )}
                </div>
              )}
            </section>
          ) : (
            <p className="mx-4 m-0 rounded-2xl border border-[#EFE7DB] bg-surface p-4 text-sm text-ink-soft">
              El resumen aparecerá cuando termine la primera semana.
            </p>
          )}

          <div className="mx-4 mt-5 mb-2 flex flex-col gap-2.5">
            <h2 className="m-0 text-base font-bold">Semana a semana</h2>
            <div className="flex flex-wrap gap-x-3 gap-y-1.5">
              {legend.map((c) => (
                <span key={c} className="flex items-center gap-[5px] text-xs text-[#4A3F37]">
                  <Swatch cell={{ kind: 'plato', category: c, name: '' }} />
                  {CATEGORY_LABEL[c]}
                </span>
              ))}
              <span className="flex items-center gap-[5px] text-xs text-[#4A3F37]">
                <Swatch cell={{ kind: 'fuera' }} />
                Fuera
              </span>
            </div>
          </div>

          <div className="mx-4 flex flex-col gap-2.5">
            {listed.map((w) => {
              const isCurrent = w.weekStart === currentMonday
              return (
                <article key={w.menuId} className="flex flex-col gap-2.5 rounded-2xl border border-[#EFE7DB] bg-surface p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <Link
                      to={isCurrent ? `/semana?w=${w.weekStart}` : `/historial/${w.weekStart}`}
                      className="flex min-h-11 items-center gap-2 text-[15px] font-bold"
                    >
                      {weekRange(w.weekStart)}
                      {isCurrent && (
                        <span className="rounded-full bg-[#F8E1E1] px-2 py-0.5 text-[11px] font-semibold text-accent">
                          en curso
                        </span>
                      )}
                    </Link>
                    <button onClick={() => setRepeating(w)} className={`${pillClass} text-[#4A3F37]`}>
                      <CopyIcon size={14} />
                      Repetir
                    </button>
                  </div>
                  <WeekGrid rows={weekGrid(w, data!.dishes)} />
                  <span className="text-[12.5px] text-ink-soft">{weekCounts(w, data!.dishes)}</span>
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
