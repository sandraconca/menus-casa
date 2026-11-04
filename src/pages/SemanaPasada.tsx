import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import CategoryTag from '../components/CategoryTag'
import PageHeader from '../components/PageHeader'
import RepeatWeekSheet from '../components/RepeatWeekSheet'
import { CopyIcon } from '../components/icons'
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
      <PageHeader title={valid ? `Semana del ${weekRange(weekStart!)}` : 'Semana'} backTo="/historial" backLabel="Volver al historial" />
      {(error || !valid) && (
        <p role="alert" className="mx-4 rounded-[14px] bg-[#F8E1E1] px-3.5 py-3 text-sm text-[#A3132A]">
          {error ?? 'Semana no válida.'} <Link to="/historial" className="font-semibold underline">Volver</Link>
        </p>
      )}
      {valid && !data && !error && <p className="px-4 py-10 text-center text-sm text-ink-soft">Cargando…</p>}
      {data && (
        <>
          <div className="flex flex-col gap-2.5 px-4">
            {days.map((date) => (
              <section key={date} className="flex gap-3 rounded-2xl border border-[#EFE7DB] bg-surface py-2.5 pr-3 pl-3.5">
                <div className="flex w-10 shrink-0 flex-col items-center pt-1">
                  <span className="text-xs font-semibold tracking-[0.4px] text-ink-soft uppercase">{dayShort(date)}</span>
                  <span className="text-[22px] leading-[1.2] font-bold">{dayNumberOfMonth(date)}</span>
                </div>
                <div className="flex min-w-0 flex-1 flex-col divide-y divide-[#EFE7DB]">
                  {data.slots
                    .filter((s) => s.date === date)
                    .sort((a, b) => (a.meal === b.meal ? 0 : a.meal === 'comida' ? -1 : 1))
                    .map((s) => {
                      const dish = s.status === 'planificado' && s.dishId ? byId.get(s.dishId) : undefined
                      const side = dish && s.sideDishId ? byId.get(s.sideDishId) : undefined
                      return (
                        <div key={s.meal} className="flex min-h-12 flex-col justify-center gap-0.5 py-1.5">
                          <span className="text-[11px] font-semibold tracking-[0.4px] text-ink-soft uppercase">{s.meal}</span>
                          {dish ? (
                            <span className="flex items-center justify-between gap-2">
                              <span className="text-[15px] font-semibold">
                                {dish.name}
                                {side && <span className="font-medium text-ink-soft"> + {side.name}</span>}
                              </span>
                              <CategoryTag protein={dish.protein} vegLevel={dish.veg_level} small />
                            </span>
                          ) : (
                            <span className="text-[15px] text-ink-soft">{s.status === 'fuera' ? 'Fuera' : 'Libre'}</span>
                          )}
                        </div>
                      )
                    })}
                </div>
              </section>
            ))}
          </div>
          <button
            onClick={() => setRepeating(true)}
            className="mx-auto mt-4 flex h-12 items-center gap-2 rounded-full border border-[#E2D8CA] bg-surface px-5 text-[15px] font-semibold text-[#4A3F37]"
          >
            <CopyIcon size={16} />
            Repetir esta semana
          </button>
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
