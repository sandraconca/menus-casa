import { useCallback, useMemo } from 'react'
import { Link, useSearchParams } from 'react-router'
import ChooseDishSheet from '../components/ChooseDishSheet'
import Icon, { type IconName } from '../components/Icon'
import { PillNotice, PrimaryButton, ScreenTitle, Washi, primaryButtonClass, secondaryButtonClass } from '../components/Cuaderno'
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon, LockIcon } from '../components/icons'
import { slotKey, suggestAlternatives, type Slot } from '../generator'
import { balanceBanner, balanceRows } from '../lib/balance'
import { dishCategory, type Dish } from '../lib/catalog'
import { useWeek } from '../lib/useWeek'
import { addDays, dayNumberOfMonth, dayShort, isMonday, isoDate, mondayOf, weekRange } from '../lib/week'

export default function Semana() {
  const [params, setParams] = useSearchParams()
  const today = isoDate(new Date())
  const w = params.get('w')
  const weekStart = isMonday(w) ? w : mondayOf(today)
  const openKey = params.get('hueco')
  const week = useWeek(weekStart)
  const { input, slots, score, dishes } = week

  const setParam = useCallback(
    (key: string, value: string | null) =>
      setParams(
        (p) => {
          const next = new URLSearchParams(p)
          if (value === null) next.delete(key)
          else next.set(key, value)
          return next
        },
        { replace: true },
      ),
    [setParams],
  )
  const closeSheet = useCallback(() => setParam('hueco', null), [setParam])

  const byId = useMemo(() => new Map(dishes.map((d) => [d.id, d])), [dishes])
  const days = useMemo(() => {
    const out = new Map<string, Slot[]>()
    for (const s of [...slots].sort((a, b) => a.date.localeCompare(b.date) || (a.meal === 'comida' ? -1 : 1))) {
      out.set(s.date, [...(out.get(s.date) ?? []), s])
    }
    return [...out]
  }, [slots])
  const banner = useMemo(() => (input && score ? balanceBanner(balanceRows(input, score), score) : null), [input, score])

  const openSlot = openKey ? slots.find((s) => slotKey(s) === openKey) : undefined
  const alternatives = useMemo(
    () => (input && openSlot ? suggestAlternatives(input, slotKey(openSlot), { limit: 5 }) : []),
    [input, openSlot],
  )
  const canRegenerate = slots.some((s) => s.status === 'planificado' && !s.locked && s.date >= today)
  const isCurrent = weekStart === mondayOf(today)

  const act = (change: Partial<Slot>) => {
    if (!openSlot) return
    void week.updateSlot(slotKey(openSlot), change)
    closeSheet()
  }

  return (
    <main className="flex-1 pb-6">
      <ScreenTitle
        kicker={weekRange(weekStart)}
        title="Semana"
        right={
          <div className="-mr-2.5 flex gap-1">
            <button
              aria-label="Semana anterior"
              onClick={() => setParams({ w: addDays(weekStart, -7) }, { replace: true })}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-note text-ink shadow-soft"
            >
              <ChevronLeftIcon size={20} />
            </button>
            <button
              aria-label="Semana siguiente"
              onClick={() => setParams({ w: addDays(weekStart, 7) }, { replace: true })}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-note text-ink shadow-soft"
            >
              <ChevronRightIcon size={20} />
            </button>
          </div>
        }
      />

      {!isCurrent && (
        <button
          onClick={() => setParams({}, { replace: true })}
          className="mx-auto mb-1 flex min-h-11 items-center px-4 text-[14px] font-extrabold text-tomato"
        >
          Ir a esta semana
        </button>
      )}

      {week.error && (
        <p role="alert" className="mx-4 mb-3 rounded-[14px] bg-tomato-tint px-3.5 py-2.5 text-[13.5px] font-bold text-tomato-ink">
          {week.error}
        </p>
      )}
      {week.notice && (
        <div role="status" className="mx-4 mb-3 flex items-center gap-2 rounded-[14px] bg-rail py-0.5 pr-0.5 pl-3.5 text-[13.5px] font-bold text-chip-ink">
          <span className="flex-1 py-2">{week.notice}</span>
          <button onClick={week.dismissNotice} aria-label="Cerrar aviso" className="flex h-11 w-11 shrink-0 items-center justify-center">
            <CloseIcon size={18} />
          </button>
        </div>
      )}

      {week.loading ? (
        <p className="px-4 py-10 text-center font-hand text-[22px] font-semibold text-pencil">Cargando la semana…</p>
      ) : !input ? null : !slots.length ? (
        <EmptyWeek
          weekStart={weekStart}
          today={today}
          hasDishes={dishes.some((d) => d.active)}
          busy={week.busy}
          onGenerate={week.generate}
        />
      ) : (
        <>
          {banner && (
            <PillNotice tone={banner.ok ? 'ok' : 'warn'} to={`/equilibrio?w=${weekStart}`} className="mb-3.5">
              {banner.text}
            </PillNotice>
          )}

          <div className="mt-1.5 flex flex-col gap-3 px-4">
            {days.map(([date, daySlots]) => {
              const isToday = date === today
              return (
                <section
                  key={date}
                  aria-label={`${dayShort(date)} ${dayNumberOfMonth(date)}`}
                  className={`relative flex gap-1.5 rounded-note bg-note py-1.5 pr-1.5 pl-2 shadow-note ${date < today ? 'opacity-55' : ''}`}
                >
                  {isToday && <Washi width={70} rotate={4} right={34} className="-top-[10px] h-[22px]" />}
                  <div className="flex w-[52px] shrink-0 flex-col items-center pt-2">
                    <span className={`font-hand text-[19px] leading-none font-bold ${isToday ? 'text-tomato' : 'text-pencil'}`}>
                      {isToday ? 'hoy' : dayShort(date).slice(0, 3).toLowerCase()}
                    </span>
                    <span
                      className={`relative flex h-10 w-11 items-center justify-center font-display text-[25px] font-semibold ${isToday ? 'text-tomato' : 'text-ink'}`}
                    >
                      {isToday && <TodayCircle />}
                      {dayNumberOfMonth(date)}
                    </span>
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col">
                    {daySlots.map((s) => (
                      <SlotRow
                        key={s.meal}
                        slot={s}
                        dish={s.dishId ? byId.get(s.dishId) : undefined}
                        side={s.sideDishId ? byId.get(s.sideDishId) : undefined}
                        busy={week.busy}
                        onOpen={() => setParam('hueco', slotKey(s))}
                        onSuggest={() => week.suggest(slotKey(s))}
                      />
                    ))}
                  </div>
                </section>
              )
            })}
          </div>

          {canRegenerate && (
            <div className="mt-3.5 flex justify-center">
              <button onClick={week.generate} disabled={week.busy} className={`${secondaryButtonClass} pr-[18px] pl-2.5 disabled:opacity-50`}>
                <Icon name="sugerencia" size={30} />
                Regenerar los huecos sin bloquear
              </button>
            </div>
          )}
        </>
      )}

      {openSlot && (
        <ChooseDishSheet
          slot={openSlot}
          dishes={dishes}
          alternatives={alternatives}
          onClose={closeSheet}
          onPick={(dishId) => act({ status: 'planificado', dishId, locked: true })}
          onSide={(sideDishId) => act({ sideDishId, locked: true })}
          onToggleLock={() => act({ locked: !openSlot.locked })}
          onOut={() => act({ status: 'fuera', dishId: null, sideDishId: null, locked: false })}
          onFree={() => act({ status: 'libre', dishId: null, sideDishId: null, locked: false })}
        />
      )}
    </main>
  )
}

type SlotRowProps = { slot: Slot; dish?: Dish; side?: Dish; busy: boolean; onOpen: () => void; onSuggest: () => void }

/** Círculo rojo dibujado a mano alrededor del número de hoy. */
function TodayCircle() {
  return (
    <svg width="48" height="42" viewBox="0 0 48 42" fill="none" aria-hidden="true" className="absolute -top-px -left-0.5">
      <path
        d="M30 5C18 2 5 9 5 21c0 11 11 17 22 16 12-1 18-9 17-18C43 10 35 4 24 4.5"
        strokeWidth="2.2"
        strokeLinecap="round"
        style={{ stroke: 'var(--color-tomato)' }}
      />
    </svg>
  )
}

function SlotRow({ slot, dish, side, busy, onOpen, onSuggest }: SlotRowProps) {
  const planned = slot.status === 'planificado'
  const name = dish?.name
  const cat = dish ? dishCategory(dish.protein, dish.veg_level, dish.role) : 'otro'
  const away = slot.status === 'fuera' ? 'comemos fuera' : slot.status === 'libre' ? 'libre' : 'sin plato'
  const aria = `${slot.meal === 'comida' ? 'Comida' : 'Cena'}: ${name && planned ? `${name}${side ? ` + ${side.name}` : ''}` : away}. Elegir plato`
  return (
    <div className="flex min-h-[62px] items-center gap-1 border-t-[1.5px] border-dashed border-rule first:border-t-0">
      {planned && dish ? (
        <button onClick={onOpen} aria-label={aria} className="flex min-w-0 flex-1 items-center gap-2.5 py-1.5 text-left">
          <Icon name={cat as IconName} size={38} />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="font-hand text-[17px] leading-none font-bold text-pencil">{slot.meal}</span>
            <span className="text-[15px] leading-[1.25] font-extrabold">{name}</span>
            {side && <span className="truncate text-[12.5px] font-semibold text-ink-soft">+ {side.name}</span>}
          </span>
        </button>
      ) : (
        <button
          onClick={onOpen}
          aria-label={aria}
          className="my-1.5 mr-1.5 flex min-h-[46px] min-w-0 flex-1 items-center gap-2 rounded-[14px] border-[1.5px] border-dashed border-chip-line px-3 text-left"
        >
          <span className="font-hand text-[17px] font-bold text-pencil">{slot.meal}</span>
          <span className="text-[14px] font-bold text-ink-soft">{away}</span>
        </button>
      )}
      {planned && slot.locked && (
        <span role="img" aria-label="Elegido a mano" className="flex h-11 w-11 shrink-0 items-center justify-center text-pencil">
          <LockIcon size={18} />
        </span>
      )}
      {planned && !slot.locked && (
        <button
          onClick={onSuggest}
          disabled={busy}
          aria-label={`Otra sugerencia para la ${slot.meal}`}
          title="Otra sugerencia"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-pencil disabled:opacity-50"
        >
          <Icon name="sugerencia" size={26} wash={false} />
        </button>
      )}
    </div>
  )
}

type EmptyProps = { weekStart: string; today: string; hasDishes: boolean; busy: boolean; onGenerate: () => void }

function EmptyWeek({ weekStart, today, hasDishes, busy, onGenerate }: EmptyProps) {
  const past = addDays(weekStart, 6) < today
  const midWeek = !past && weekStart < today
  return (
    <section className="relative mx-4 mt-3 flex flex-col items-center gap-3 rounded-note bg-note px-5 pt-8 pb-7 text-center shadow-note">
      <Washi />
      <Icon name="semana" size={64} />
      <h2 className="m-0 font-display text-[22px] font-semibold text-ink">Aún no hay menú para esta semana</h2>
      {!hasDishes ? (
        <>
          <p className="m-0 text-[14px] font-semibold text-ink-soft">Para generar el menú primero hacen falta platos.</p>
          <Link to="/platos" className={primaryButtonClass}>
            Ir a Platos
          </Link>
        </>
      ) : (
        <>
          <p className="m-0 text-[14px] leading-[1.45] font-semibold text-ink-soft">
            {past
              ? 'Esta semana ya ha pasado: se crea con todos los huecos libres para que apuntéis lo que comisteis.'
              : midWeek
                ? 'Se rellena desde hoy. Los días anteriores quedan libres para apuntarlos a mano.'
                : 'Se rellena con vuestros platos respetando las reglas y las comidas fuera fijas.'}
          </p>
          <PrimaryButton onClick={onGenerate} disabled={busy}>
            {busy ? 'Generando…' : past ? 'Crear para apuntarla' : 'Generar semana'}
          </PrimaryButton>
        </>
      )}
    </section>
  )
}
