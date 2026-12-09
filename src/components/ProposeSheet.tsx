import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { scoreWeek, slotKey, type Slot } from '../generator'
import { balanceRows } from '../lib/balance'
import type { Dish } from '../lib/catalog'
import { proposalSlots, proposalWeek } from '../lib/history'
import { saveMenuScore, saveSlots } from '../lib/menus'
import { useWeek } from '../lib/useWeek'
import { dayLong, dayNumberOfMonth, isoDate, mondayOf, slotTitle, weekRange } from '../lib/week'
import CategoryTag from './CategoryTag'
import Sheet from './Sheet'
import { InfoButton, primaryButtonClass } from './Cuaderno'

type Props = { dish: Dish; onClose: () => void }

const okCount = (rows: { ok: boolean }[]) => rows.filter((r) => r.ok).length

// «Proponer» un plato olvidado: se elige un hueco sin bloquear de la semana actual (o la siguiente)
// y se enseña el cambio en Equilibrio.
export default function ProposeSheet({ dish, onClose }: Props) {
  const navigate = useNavigate()
  const today = isoDate(new Date())
  const weekStart = proposalWeek(today, mondayOf(today))
  const week = useWeek(weekStart)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const byId = new Map(week.dishes.map((d) => [d.id, d]))
  const { input, score: scoreBefore } = week
  const before = input && scoreBefore ? okCount(balanceRows(input, scoreBefore)) : 0

  // Cada hueco posible con cómo quedarían las reglas, para elegir sabiendo lo que cambia.
  const options = useMemo(() => {
    if (!week.menu || !input) return []
    return proposalSlots(input.slots, dish, week.today).map((slot) => {
      const changed: Slot = { ...slot, status: 'planificado', dishId: dish.id, sideDishId: null, locked: true }
      const after = { ...input, slots: input.slots.map((s) => (slotKey(s) === slotKey(slot) ? changed : s)) }
      const score = scoreWeek(after)
      const rows = balanceRows(after, score)
      return { slot, changed, score, ok: okCount(rows), total: rows.length }
    })
  }, [week.menu, input, dish, week.today])

  async function choose({ slot, changed, score, ok, total }: (typeof options)[number]) {
    if (!week.menu) return
    setSaving(true)
    setError(null)
    try {
      await saveSlots(week.menu.id, [changed])
      await saveMenuScore(week.menu.id, score.total)
      const old = slot.dishId ? byId.get(slot.dishId)?.name : undefined
      const where = `la ${slot.meal} del ${dayLong(slot.date)} ${dayNumberOfMonth(slot.date)}`
      const change =
        `Has puesto «${dish.name}» en ${where}${old ? ` (antes: ${old})` : ''}. ` +
        `Reglas cumplidas: ${before} → ${ok} de ${total}.`
      navigate(`/equilibrio?w=${weekStart}`, { state: { change } })
    } catch (e) {
      setError((e as Error).message)
      setSaving(false)
    }
  }

  return (
    <Sheet label="Proponer plato" title={dish.name} subtitle={`Proponer para la semana del ${weekRange(weekStart)}`} onClose={onClose}>
      {(error ?? week.error) && (
        <p role="alert" className="m-0 mb-3 rounded-[14px] bg-tomato-tint px-3.5 py-3 text-[14px] font-bold text-tomato-ink">
          {error ?? week.error}
        </p>
      )}
      {week.loading ? (
        <p className="py-6 text-center font-hand text-[22px] font-semibold text-pencil">Cargando…</p>
      ) : !week.menu || !week.score ? (
        <div className="flex flex-col items-center gap-3 py-4 text-center">
          <p className="m-0 text-[14.5px] font-bold text-ink-soft">Esa semana aún no está generada. Genérala y vuelve a proponerlo.</p>
          <Link
            to={`/semana?w=${weekStart}`}
            className={primaryButtonClass}
          >
            Ir a la semana
          </Link>
        </div>
      ) : !options.length ? (
        <p className="py-6 text-center text-[14.5px] font-bold text-ink-soft">
          No quedan huecos sin bloquear donde encaje este plato. Desbloquea alguno en Semana.
        </p>
      ) : (
        <>
          <div className="mb-2 flex items-center justify-between px-1">
            <h2 className="m-0 font-display text-[18px] font-semibold">Elige el hueco</h2>
            <InfoButton label="Cómo funciona proponer" title="Elige el hueco">
              El plato quedará bloqueado en ese hueco. En cada opción ves cuántas reglas se cumplirían con el cambio.
            </InfoButton>
          </div>
          <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
            {options.map((o) => {
              const s = o.slot
              const current = s.dishId ? byId.get(s.dishId) : undefined
              return (
                <li key={slotKey(s)}>
                  <button
                    onClick={() => choose(o)}
                    disabled={saving}
                    className="flex min-h-14 w-full items-center justify-between gap-3 rounded-note bg-note py-2.5 pr-3 pl-4 text-left shadow-note disabled:opacity-50"
                  >
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="font-hand text-[19px] leading-none font-bold text-pencil">{slotTitle(s.date, s.meal).toLowerCase()}</span>
                      <span className="truncate text-[15px] font-extrabold">{current?.name ?? 'Sin plato'}</span>
                      <span className={`text-[12.5px] font-bold ${o.ok < before ? 'text-pending' : 'text-ok'}`}>
                        Reglas: {before} → {o.ok} de {o.total}
                      </span>
                    </span>
                    {current && <CategoryTag protein={current.protein} vegLevel={current.veg_level} small />}
                  </button>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </Sheet>
  )
}
