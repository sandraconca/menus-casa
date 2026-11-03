import { useCallback, useMemo } from 'react'
import { Link, useSearchParams } from 'react-router'
import ChooseDishSheet from '../components/ChooseDishSheet'
import CategoryTag from '../components/CategoryTag'
import Icon from '../components/Icon'
import {
  AlertIcon,
  CheckCircleIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  FreeIcon,
  LockIcon,
  OutIcon,
  RefreshIcon,
} from '../components/icons'
import { slotKey, suggestAlternatives, type Slot } from '../generator'
import { balanceBanner, balanceRows } from '../lib/balance'
import type { Dish } from '../lib/catalog'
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
      <header className="flex items-center justify-center gap-2 px-4 pt-5 pb-3">
        <button
          aria-label="Semana anterior"
          onClick={() => setParams({ w: addDays(weekStart, -7) }, { replace: true })}
          className="flex h-11 w-11 items-center justify-center rounded-xl text-ink-soft"
        >
          <ChevronLeftIcon size={22} />
        </button>
        <div className="flex min-w-[150px] flex-col items-center">
          <span className="text-xs font-medium text-ink-soft">{isCurrent ? 'Esta semana' : 'Semana del'}</span>
          <h1 className="m-0 text-xl font-bold tracking-[-0.2px]">{weekRange(weekStart)}</h1>
        </div>
        <button
          aria-label="Semana siguiente"
          onClick={() => setParams({ w: addDays(weekStart, 7) }, { replace: true })}
          className="flex h-11 w-11 items-center justify-center rounded-xl text-ink-soft"
        >
          <ChevronRightIcon size={22} />
        </button>
      </header>

      {!isCurrent && (
        <button
          onClick={() => setParams({}, { replace: true })}
          className="mx-auto -mt-2 mb-2 flex min-h-11 items-center px-4 text-[13px] font-semibold text-accent"
        >
          Ir a esta semana
        </button>
      )}

      {week.error && (
        <p role="alert" className="mx-4 mb-3 rounded-[14px] bg-[#FDECEA] px-3.5 py-3 text-sm text-[#8A1C12]">
          {week.error}
        </p>
      )}
      {week.notice && (
        <div role="status" className="mx-4 mb-3 flex items-start gap-2 rounded-[14px] bg-[#EEF0F3] py-1 pr-1 pl-3.5 text-sm text-ink-muted">
          <span className="flex-1 py-2.5">{week.notice}</span>
          <button onClick={week.dismissNotice} aria-label="Cerrar aviso" className="flex h-11 w-11 shrink-0 items-center justify-center">
            <CloseIcon size={18} />
          </button>
        </div>
      )}

      {week.loading ? (
        <p className="px-4 py-10 text-center text-sm text-ink-soft">Cargando la semana…</p>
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
            <Link
              to={`/equilibrio?w=${weekStart}`}
              className={`mx-4 mb-3.5 flex min-h-12 items-center gap-2.5 rounded-[14px] px-3.5 py-2.5 ${
                banner.ok ? 'bg-[#E3F4E1] text-[#2C6A27]' : 'bg-[#FFF4D6] text-[#6E4B00]'
              }`}
            >
              {banner.ok ? <CheckCircleIcon size={20} className="shrink-0" /> : <AlertIcon size={20} className="shrink-0" />}
              <span className="flex-1 text-sm font-semibold">{banner.text}</span>
              <ChevronRightIcon size={18} />
            </Link>
          )}

          <div className="flex flex-col gap-2.5 px-4">
            {days.map(([date, daySlots]) => (
              <section
                key={date}
                aria-label={`${dayShort(date)} ${dayNumberOfMonth(date)}`}
                className="flex gap-3 rounded-2xl border border-[#ECEEF2] bg-surface py-2.5 pr-1 pl-3.5"
              >
                <div className="flex w-10 shrink-0 flex-col items-center pt-2.5">
                  <span
                    className={`text-xs font-semibold tracking-[0.4px] uppercase ${date === today ? 'text-accent' : 'text-ink-soft'}`}
                  >
                    {date === today ? 'Hoy' : dayShort(date)}
                  </span>
                  <span className={`text-[22px] leading-[1.2] font-bold ${date === today ? 'text-accent' : ''}`}>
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
            ))}
          </div>

          <Link
            to={`/compra?w=${weekStart}`}
            className="mx-4 mt-3 flex min-h-14 items-center gap-3 rounded-2xl border border-[#ECEEF2] bg-surface px-3.5 py-2"
          >
            <Icon name="compra" size={36} className="text-icon-ink" />
            <span className="flex-1 text-[15px] font-bold">Lista de la compra</span>
            <ChevronRightIcon size={18} className="text-ink-soft" />
          </Link>

          {canRegenerate && (
            <button
              onClick={week.generate}
              disabled={week.busy}
              className="mx-auto mt-1.5 flex min-h-11 items-center gap-2 px-4 text-[13.5px] font-semibold text-ink-soft disabled:opacity-50"
            >
              <RefreshIcon size={16} />
              Regenerar los huecos sin bloquear
            </button>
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

function SlotRow({ slot, dish, side, busy, onOpen, onSuggest }: SlotRowProps) {
  const planned = slot.status === 'planificado'
  // «Sándwich + Verduritas en tempura»
  const name = dish && (side ? `${dish.name} + ${side.name}` : dish.name)
  const label = slot.meal === 'comida' ? 'Comida' : 'Cena'
  return (
    <div className="flex items-center gap-1.5 border-t border-[#EEF0F3] first:border-t-0">
      <button
        onClick={onOpen}
        aria-label={`${label}: ${name && planned ? name : slot.status === 'fuera' ? 'comemos fuera' : slot.status === 'libre' ? 'libre' : 'sin plato'}. Elegir plato`}
        className="flex min-h-11 min-w-0 flex-1 flex-col gap-1 py-2 text-left"
      >
        <span className="flex items-center gap-2">
          <span className="text-[11px] font-semibold tracking-[0.6px] text-ink-soft uppercase">{label}</span>
          {planned && dish && <CategoryTag protein={dish.protein} vegLevel={dish.veg_level} small />}
          {planned && slot.locked && (
            <span className="text-ink-soft" title="Bloqueado">
              <LockIcon size={14} />
            </span>
          )}
        </span>
        {planned && dish ? (
          <span className="text-[15px] leading-[1.35] font-semibold">{name}</span>
        ) : planned ? (
          <span className="text-[15px] font-medium text-[#6B7385]">Sin plato · toca para elegir</span>
        ) : (
          <span className="flex items-center gap-1.5 text-[15px] font-medium text-[#6B7385]">
            {slot.status === 'fuera' ? <OutIcon size={16} /> : <FreeIcon size={16} />}
            {slot.status === 'fuera' ? 'Comemos fuera' : 'Libre'}
          </span>
        )}
      </button>
      {planned && !slot.locked && (
        <button
          onClick={onSuggest}
          disabled={busy}
          aria-label={`Otra sugerencia para la ${slot.meal}`}
          title="Otra sugerencia"
          className="flex h-11 w-11 shrink-0 items-center justify-center text-icon-ink disabled:opacity-50"
        >
          <Icon name="sugerencia" size={36} />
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
    <section className="mx-4 flex flex-col items-center gap-3 rounded-2xl border border-[#ECEEF2] bg-surface px-5 py-7 text-center">
      <Icon name="semana" size={56} className="text-icon-ink" />
      <h2 className="m-0 text-lg font-bold">Aún no hay menú para esta semana</h2>
      {!hasDishes ? (
        <>
          <p className="m-0 text-sm text-ink-soft">Para generar el menú primero hacen falta platos.</p>
          <Link to="/platos" className="flex h-12 items-center rounded-full bg-accent px-6 text-[15px] font-semibold text-white">
            Ir a Platos
          </Link>
        </>
      ) : (
        <>
          <p className="m-0 text-sm leading-[1.45] text-ink-soft">
            {past
              ? 'Esta semana ya ha pasado: se crea con todos los huecos libres para que apuntéis lo que comisteis.'
              : midWeek
                ? 'Se rellena desde hoy. Los días anteriores quedan libres para apuntarlos a mano.'
                : 'Se rellena con vuestros platos respetando las reglas y las comidas fuera fijas.'}
          </p>
          <button
            onClick={onGenerate}
            disabled={busy}
            className="flex h-12 items-center rounded-full bg-accent px-6 text-[15px] font-semibold text-white disabled:opacity-60"
          >
            {busy ? 'Generando…' : past ? 'Crear para apuntarla' : 'Generar semana'}
          </button>
        </>
      )}
    </section>
  )
}
