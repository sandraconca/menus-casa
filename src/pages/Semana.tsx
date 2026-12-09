import { useCallback, useMemo } from 'react'
import { Link, useSearchParams } from 'react-router'
import ChooseDishSheet from '../components/ChooseDishSheet'
import Icon, { type IconName } from '../components/Icon'
import { PillNotice, PrimaryButton, ScreenTitle } from '../components/Cuaderno'
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon, FreeIcon, LockIcon, OutIcon, RefreshIcon } from '../components/icons'
import { slotKey, suggestAlternatives, type Slot } from '../generator'
import { balanceBanner, balanceRows } from '../lib/balance'
import { CATEGORY_LABEL, dishCategory, type Category, type Dish } from '../lib/catalog'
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
          <div className="flex h-9 items-center rounded-full bg-card shadow-[var(--shadow-card)]">
            <button
              aria-label="Semana anterior"
              onClick={() => setParams({ w: addDays(weekStart, -7) }, { replace: true })}
              className="flex h-9 w-10 items-center justify-center text-ink-soft"
            >
              <ChevronLeftIcon size={18} />
            </button>
            <span className="h-4 w-px bg-[#E6DDD0]" aria-hidden="true" />
            <button
              aria-label="Semana siguiente"
              onClick={() => setParams({ w: addDays(weekStart, 7) }, { replace: true })}
              className="flex h-9 w-10 items-center justify-center text-ink-soft"
            >
              <ChevronRightIcon size={18} />
            </button>
          </div>
        }
      />

      {!isCurrent && (
        <button
          onClick={() => setParams({}, { replace: true })}
          className="mx-auto -mt-2 mb-2 flex min-h-11 items-center px-4 text-[13px] font-semibold text-accent"
        >
          Ir a esta semana
        </button>
      )}

      {week.error && (
        <p role="alert" className="mx-4 mb-3 rounded-full bg-[#F8E1E1] px-3.5 py-2.5 text-[13px] font-semibold text-[#7A1F2A]">
          {week.error}
        </p>
      )}
      {week.notice && (
        <div role="status" className="mx-4 mb-3 flex items-center gap-2 rounded-full bg-[#EFE7DB] py-1 pr-1 pl-3.5 text-[13px] text-ink-soft">
          <span className="flex-1 py-2">{week.notice}</span>
          <button onClick={week.dismissNotice} aria-label="Cerrar aviso" className="flex h-9 w-9 shrink-0 items-center justify-center">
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
            <PillNotice tone={banner.ok ? 'ok' : 'warn'} to={`/equilibrio?w=${weekStart}`} className="mb-3.5">
              {banner.text}
            </PillNotice>
          )}

          <div className="flex flex-col gap-2.5 px-4">
            {days.map(([date, daySlots]) => (
              <section
                key={date}
                aria-label={`${dayShort(date)} ${dayNumberOfMonth(date)}`}
                className={`flex gap-2 rounded-[18px] bg-card py-1 pr-1.5 pl-2.5 ${
                  date === today ? 'shadow-[0_0_0_1.5px_#A3132A,var(--shadow-card-lg)]' : 'shadow-[var(--shadow-card)]'
                } ${date < today ? 'opacity-60' : ''}`}
              >
                <div className="flex w-[38px] shrink-0 flex-col items-center pt-3">
                  <span
                    className={`text-[10.5px] font-bold tracking-[0.6px] uppercase ${date === today ? 'text-red' : 'text-ink-soft'}`}
                  >
                    {date === today ? 'Hoy' : dayShort(date)}
                  </span>
                  <span className={`font-display text-[21px] leading-[1.2] font-semibold ${date === today ? 'text-red' : 'text-ink'}`}>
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

const WASH: Record<Category, string> = {
  pescado: '#E5EDF1',
  carne: '#F4E3E1',
  ave: '#F6E6CF',
  embutido: '#F1E1E6',
  huevo: '#FBF0CF',
  legumbre: '#E3ECDF',
  verdura: '#E1EEE7',
  queso: '#F7EDD2',
  otro: '#EEE8DF',
}

function SlotRow({ slot, dish, side, busy, onOpen, onSuggest }: SlotRowProps) {
  const planned = slot.status === 'planificado'
  const name = dish && (side ? `${dish.name} + ${side.name}` : dish.name)
  const label = slot.meal === 'comida' ? 'Comida' : 'Cena'
  const cat = dish ? dishCategory(dish.protein, dish.veg_level) : 'otro'
  const detail = dish ? `${label} · ${CATEGORY_LABEL[cat]}${side ? ` · + ${side.name}` : ''}` : label
  return (
    <div className="flex min-h-[52px] items-center gap-2 border-t border-hairline first:border-t-0">
      <button
        onClick={onOpen}
        aria-label={`${label}: ${name && planned ? name : slot.status === 'fuera' ? 'comemos fuera' : slot.status === 'libre' ? 'libre' : 'sin plato'}. Elegir plato`}
        className="flex min-h-[52px] min-w-0 flex-1 items-center gap-2.5 text-left"
      >
        {planned && dish ? (
          <Icon name={cat as IconName} size={30} washColor={WASH[cat]} />
        ) : (
          <span className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full bg-[#F3EDE4] text-ink-muted">
            {slot.status === 'fuera' ? <OutIcon size={17} /> : <FreeIcon size={17} />}
          </span>
        )}
        <span className="flex min-w-0 flex-1 flex-col gap-px">
          <span className={`truncate text-[14.5px] leading-tight font-semibold ${planned && dish ? '' : 'text-ink-muted'}`}>
            {planned && dish ? name : planned ? 'Sin plato' : slot.status === 'fuera' ? 'Comemos fuera' : 'Libre'}
          </span>
          <span className="truncate text-[12px] text-ink-soft">{detail}</span>
        </span>
      </button>
      {planned && slot.locked && (
        <span className="flex h-9 w-9 shrink-0 items-center justify-center text-ink-muted" title="Bloqueado">
          <LockIcon size={16} />
        </span>
      )}
      {planned && !slot.locked && (
        <button
          onClick={onSuggest}
          disabled={busy}
          aria-label={`Otra sugerencia para la ${slot.meal}`}
          title="Otra sugerencia"
          className="flex h-11 w-9 shrink-0 items-center justify-center disabled:opacity-50"
        >
          <span className="flex h-[34px] w-[34px] items-center justify-center rounded-full bg-[#F3EDE4]">
            <Icon name="sugerencia" size={22} wash={false} />
          </span>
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
    <section className="mx-4 flex flex-col items-center gap-3 rounded-[18px] bg-card px-5 py-7 text-center shadow-[var(--shadow-card)]">
      <Icon name="semana" size={56} washColor="#F4E3E1" />
      <h2 className="m-0 font-display text-[22px] font-semibold text-red">Aún no hay menú para esta semana</h2>
      {!hasDishes ? (
        <>
          <p className="m-0 text-sm text-ink-soft">Para generar el menú primero hacen falta platos.</p>
          <Link to="/platos" className="flex h-11 items-center rounded-full bg-red px-6 text-[14.5px] font-semibold text-white">
            Ir a Platos
          </Link>
        </>
      ) : (
        <>
          <p className="m-0 text-[13px] leading-[1.45] text-ink-soft">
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
