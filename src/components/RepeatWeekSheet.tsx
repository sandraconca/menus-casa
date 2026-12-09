import { useState } from 'react'
import { useNavigate } from 'react-router'
import { scoreWeek, type Slot } from '../generator'
import { useHouseholdId } from '../lib/auth'
import type { Dish } from '../lib/catalog'
import { copyWeek, overwritten, type WeekRecord } from '../lib/history'
import { ensureMenu, listDefaultSlots, listRules, loadHistory, loadWeek, saveMenuScore, saveSlots } from '../lib/menus'
import { addDays, isoDate, mondayOf, weekRange } from '../lib/week'
import Sheet from './Sheet'
import { InfoButton, primaryButtonClass } from './Cuaderno'

type Props = { source: WeekRecord; dishes: Dish[]; onClose: () => void }
type Pending = { weekStart: string; slots: Slot[]; changes: number }

// «Repetir» una semana del Historial en esta semana (desde hoy), la siguiente o la de después.
export default function RepeatWeekSheet({ source, dishes, onClose }: Props) {
  const householdId = useHouseholdId()
  const navigate = useNavigate()
  const today = isoDate(new Date())
  const monday = mondayOf(today)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState<Pending | null>(null)

  const targets = [
    { weekStart: monday, label: 'Esta semana', hint: 'desde hoy' },
    { weekStart: addDays(monday, 7), label: 'La semana que viene', hint: '' },
    { weekStart: addDays(monday, 14), label: 'Dentro de dos semanas', hint: '' },
  ].filter((t) => t.weekStart !== source.weekStart)

  const run = async (task: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await task()
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  /** Prepara la copia; si pisa platos ya puestos, pide confirmación antes de guardar. */
  const pick = (weekStart: string) =>
    run(async () => {
      const [saved, defaults] = await Promise.all([loadWeek(householdId, weekStart), listDefaultSlots(householdId)])
      const slots = copyWeek(source, weekStart, saved?.slots ?? null, defaults, today)
      const changes = saved ? overwritten(saved.slots, slots) : 0
      if (changes) {
        setPending({ weekStart, slots, changes })
        setBusy(false)
      } else await save({ weekStart, slots, changes })
    })

  async function save({ weekStart, slots }: Pending) {
    const [rules, history] = await Promise.all([listRules(householdId), loadHistory(weekStart)])
    const score = scoreWeek({ dishes, rules, history, slots }).total
    const menu = await ensureMenu(householdId, weekStart, score)
    await saveSlots(menu.id, slots)
    await saveMenuScore(menu.id, score)
    navigate(`/semana?w=${weekStart}`)
  }

  return (
    <Sheet label="Repetir semana" title="Repetir semana" subtitle={`la del ${weekRange(source.weekStart)}`} onClose={onClose}>
      {error && (
        <p role="alert" className="m-0 mb-3 rounded-[14px] bg-tomato-tint px-3.5 py-3 text-[14px] font-bold text-tomato-ink">
          {error}
        </p>
      )}
      {pending ? (
        <div className="flex flex-col gap-3">
          <p className="m-0 rounded-note bg-notice p-3.5 text-[14.5px] leading-[1.45] font-semibold text-notice-ink">
            La semana del {weekRange(pending.weekStart)} ya tiene platos:{' '}
            <strong>{pending.changes === 1 ? 'se cambiará 1 hueco' : `se cambiarán ${pending.changes} huecos`}</strong>.
            Los platos copiados quedarán bloqueados.
          </p>
          <button
            onClick={() => run(() => save(pending))}
            disabled={busy}
            className={`${primaryButtonClass} disabled:opacity-50`}
          >
            Repetir igualmente
          </button>
          <button onClick={() => setPending(null)} disabled={busy} className="min-h-11 text-[14px] font-extrabold text-pencil">
            Cancelar
          </button>
        </div>
      ) : (
        <>
          <div className="mb-2 flex items-center justify-between px-1">
            <h2 className="m-0 font-display text-[18px] font-semibold">¿A qué semana?</h2>
            <InfoButton label="Cómo funciona repetir" title="Repetir semana">
              Se copian los mismos platos el mismo día de la semana, y quedan bloqueados. Los días que ya han pasado no se tocan.
            </InfoButton>
          </div>
          <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
            {targets.map((t) => (
              <li key={t.weekStart}>
                <button
                  onClick={() => pick(t.weekStart)}
                  disabled={busy}
                  className="flex min-h-14 w-full flex-col justify-center gap-0.5 rounded-note bg-note py-2.5 pr-3 pl-4 text-left shadow-note disabled:opacity-50"
                >
                  <span className="text-[15px] font-extrabold">{t.label}</span>
                  <span className="text-[13px] font-bold text-ink-soft">
                    {weekRange(t.weekStart)}
                    {t.hint && ` · ${t.hint}`}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </Sheet>
  )
}
