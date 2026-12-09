import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import CategoryTag from '../components/CategoryTag'
import PageHeader from '../components/PageHeader'
import RepeatWeekSheet from '../components/RepeatWeekSheet'
import Icon from '../components/Icon'
import { secondaryButtonClass } from '../components/Cuaderno'
import type { Slot } from '../generator'
import { useHouseholdId } from '../lib/auth'
import type { Dish } from '../lib/catalog'
import { listDishes } from '../lib/dishes'
import { loadWeek } from '../lib/menus'
import { dayShort, dayNumberOfMonth, isMonday, weekRange } from '../lib/week'

// Una semana del Historial, en solo lectura.
export default function SemanaPasada() {
  const { week: weekStart } = useParams()
  const householdId = useHouseholdId()
  const [data, setData] = useState<{ menuId: string; slots: Slot[]; dishes: Dish[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [repeating, setRepeating] = useState(false)
  const valid = isMonday(weekStart ?? null)

  useEffect(() => {
    if (!valid) return
    Promise.all([loadWeek(householdId, weekStart!), listDishes(householdId)]).then(
      ([saved, dishes]) => (saved ? setData({ menuId: saved.menu.id, slots: saved.slots, dishes }) : setError('Esa semana no está guardada.')),
      (e: Error) => setError(e.message),
    )
  }, [householdId, weekStart, valid])

  const byId = new Map(data?.dishes.map((d) => [d.id, d]))
  const days = data ? [...new Set(data.slots.map((s) => s.date))].sort() : []

  return (
    <main className="flex flex-1 flex-col pb-8">
      <PageHeader kicker={valid ? 'semana del' : undefined} title={valid ? weekRange(weekStart!) : 'Semana'} backTo="/historial" backLabel="Volver al historial" />
      {(error || !valid) && (
        <p role="alert" className="mx-4 rounded-[14px] bg-tomato-tint px-3.5 py-3 text-[14px] font-bold text-tomato-ink">
          {error ?? 'Semana no válida.'} <Link to="/historial" className="font-semibold underline">Volver</Link>
        </p>
      )}
      {valid && !data && !error && <p className="px-4 py-10 text-center font-hand text-[22px] font-semibold text-pencil">Cargando…</p>}
      {data && (
        <>
          <div className="flex flex-col gap-3 px-4">
            {days.map((date) => (
              <section key={date} className="flex gap-3 rounded-note bg-note py-2.5 pr-3 pl-3 shadow-note">
                <div className="flex w-10 shrink-0 flex-col items-center pt-1">
                  <span className="font-hand text-[19px] leading-none font-bold text-pencil">{dayShort(date).toLowerCase()}</span>
                  <span className="font-display text-[24px] leading-[1.2] font-semibold">{dayNumberOfMonth(date)}</span>
                </div>
                <div className="flex min-w-0 flex-1 flex-col divide-y-[1.5px] divide-dashed divide-rule">
                  {data.slots
                    .filter((s) => s.date === date)
                    .sort((a, b) => (a.meal === b.meal ? 0 : a.meal === 'comida' ? -1 : 1))
                    .map((s) => {
                      const dish = s.status === 'planificado' && s.dishId ? byId.get(s.dishId) : undefined
                      const side = dish && s.sideDishId ? byId.get(s.sideDishId) : undefined
                      return (
                        <div key={s.meal} className="flex min-h-12 flex-col justify-center gap-0.5 py-1.5">
                          <span className="font-hand text-[18px] leading-none font-bold text-pencil">{s.meal}</span>
                          {dish ? (
                            <span className="flex items-center justify-between gap-2">
                              <span className="text-[15px] leading-tight font-extrabold">
                                {dish.name}
                                {side && <span className="font-bold text-ink-soft"> + {side.name}</span>}
                              </span>
                              <CategoryTag protein={dish.protein} vegLevel={dish.veg_level} small />
                            </span>
                          ) : (
                            <span className="font-hand text-[20px] font-bold text-ink-faint">{s.status === 'fuera' ? 'comemos fuera' : 'libre'}</span>
                          )}
                        </div>
                      )
                    })}
                </div>
              </section>
            ))}
          </div>
          <div className="mt-5 flex justify-center">
            <button onClick={() => setRepeating(true)} className={`${secondaryButtonClass} pr-[18px] pl-2.5`}>
              <Icon name="sugerencia" size={30} wash={false} />
              Repetir esta semana
            </button>
          </div>
          {repeating && (
            <RepeatWeekSheet
              source={{ menuId: data.menuId, weekStart: weekStart!, slots: data.slots }}
              dishes={data.dishes}
              onClose={() => setRepeating(false)}
            />
          )}
        </>
      )}
    </main>
  )
}
