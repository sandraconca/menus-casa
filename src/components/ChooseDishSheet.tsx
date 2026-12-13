import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Alternative, Slot } from '../generator'
import { dishCategory, searchKey, type Dish } from '../lib/catalog'
import { slotTitle } from '../lib/week'
import { Washi } from './Cuaderno'
import Icon from './Icon'
import { ChevronLeftIcon, CloseIcon, FreeIcon, LockIcon, OutIcon, PlusIcon, SearchIcon, UnlockIcon } from './icons'

type Props = {
  slot: Slot
  dishes: Dish[]
  alternatives: Alternative[]
  onPick: (dishId: string) => void
  /** Pone (id) o quita (null) el acompañamiento. */
  onSide: (dishId: string | null) => void
  onToggleLock: () => void
  onOut: () => void
  onFree: () => void
  onClose: () => void
}

const capital = (s: string) => s[0].toUpperCase() + s.slice(1)

/** Motivo de una sugerencia: "Añade legumbres: 1 → 2 · vuestro favorito". */
function why(alt: Alternative): string {
  const text = alt.reasons.length ? capital(alt.reasons.slice(0, 2).join(' · ')) : 'Mantiene el equilibrio'
  return alt.relaxed ? `${text} · se salta alguna regla` : text
}

// Hoja inferior «Elegir plato» (docs/mockup/cuaderno/Cambiar.dc.html).
export default function ChooseDishSheet({
  slot,
  dishes,
  alternatives,
  onPick,
  onSide,
  onToggleLock,
  onOut,
  onFree,
  onClose,
}: Props) {
  const [query, setQuery] = useState('')
  const [choosingSide, setChoosingSide] = useState(false)
  const byId = useMemo(() => new Map(dishes.map((d) => [d.id, d])), [dishes])
  const current = slot.status === 'planificado' && slot.dishId ? byId.get(slot.dishId) : undefined
  const side = current && slot.sideDishId ? byId.get(slot.sideDishId) : undefined
  const fits = (d: Dish) => d.active && (d.slot_fit === slot.meal || d.slot_fit === 'ambas')
  const sides = dishes.filter((d) => d.role === 'acompanamiento' && fits(d))

  // Buscador: todos los platos activos que encajan en la toma (los acompañamientos no van solos; los postres no entran en el menú).
  const matches = useMemo(() => {
    const q = searchKey(query)
    if (!q) return []
    return dishes.filter(
      (d) => fits(d) && d.role === 'plato' && searchKey(d.name).includes(q),
    )
  }, [dishes, query, slot.meal])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = overflow
      window.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  return (
    <div className="fixed inset-0 z-50">
      <button aria-label="Cerrar" onClick={onClose} className="no-press anim-fade absolute inset-0 bg-scrim" />
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Elegir plato"
        className="anim-sheet paper absolute inset-x-0 bottom-0 mx-auto flex max-h-[88dvh] max-w-[600px] flex-col rounded-t-sheet px-4 pt-4 pb-[max(24px,env(safe-area-inset-bottom))]"
      >
        <Washi width={80} rotate={-2} className="-top-[10px] h-[22px]" />

        <div className="flex items-start justify-between gap-2">
          <div className="mt-1 flex flex-col px-1">
            <span className="font-hand text-[22px] leading-[1.05] font-semibold text-pencil">{slotTitle(slot.date, slot.meal)}</span>
            <h1 className="m-0 font-display text-[30px] leading-[1.15] font-semibold text-tomato">Elegir plato</h1>
          </div>
          <button
            onClick={onClose}
            aria-label="Cerrar"
            className="-mr-2 flex h-11 w-11 items-center justify-center rounded-full text-pencil"
          >
            <CloseIcon size={22} />
          </button>
        </div>

        <div className="mt-3 flex items-center gap-2.5 rounded-note bg-note py-2.5 pr-3.5 pl-2.5 shadow-note">
          {current ? (
            <Icon name={dishCategory(current.protein, current.veg_level, current.role)} size={42} />
          ) : (
            <span className="h-[42px] w-1" aria-hidden="true" />
          )}
          <div className="flex min-w-0 flex-col">
            <span className="font-hand text-[18px] leading-none font-bold text-pencil">
              ahora{slot.locked && current ? ' · bloqueado' : ''}
            </span>
            <span className="text-[16px] leading-[1.25] font-extrabold">
              {current?.name ?? (slot.status === 'fuera' ? 'Comemos fuera' : slot.status === 'libre' ? 'Libre' : 'Sin plato')}
              {side && <span className="font-bold text-ink-soft"> + {side.name}</span>}
            </span>
          </div>
        </div>

        {current && !choosingSide && (
          <div className="mt-1 flex shrink-0 items-center gap-2">
            {side ? (
              <button
                onClick={() => onSide(null)}
                className="flex min-h-11 items-center gap-1.5 px-1 text-[14px] font-extrabold text-ink-soft"
              >
                <CloseIcon size={16} />
                Quitar acompañamiento
              </button>
            ) : sides.length ? (
              <button
                onClick={() => setChoosingSide(true)}
                className="flex min-h-11 items-center gap-1.5 px-1 text-[14px] font-extrabold text-tomato"
              >
                <PlusIcon size={16} />
                Acompañamiento
              </button>
            ) : null}
          </div>
        )}

        {choosingSide ? (
          <>
            <button
              onClick={() => setChoosingSide(false)}
              className="mt-1 flex min-h-11 shrink-0 items-center gap-1 self-start text-[14px] font-extrabold text-ink-soft"
            >
              <ChevronLeftIcon size={18} />
              Volver
            </button>
            <h2 className="m-0 mt-1 mb-2 px-1 font-display text-[18px] font-semibold text-ink">Añadir a {current?.name}</h2>
            <div className="-mx-4 min-h-0 flex-1 overflow-y-auto px-4 pb-2">
              <OptionList>
                {sides.map((d) => (
                  <Option key={d.id} dish={d} onClick={() => onSide(d.id)}>
                    {d.name}
                  </Option>
                ))}
              </OptionList>
            </div>
          </>
        ) : (
          <>

            <label className="mt-3 flex min-h-[50px] shrink-0 items-center gap-2.5 rounded-[14px] border-[1.5px] border-chip-line bg-white px-3.5 text-pencil focus-within:border-tomato">
              <SearchIcon size={20} className="shrink-0" />
              <input
                type="search"
                aria-label="Buscar cualquier plato"
                placeholder="Busca cualquier plato"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="min-w-0 flex-1 border-none bg-transparent text-base font-semibold text-ink outline-none placeholder:text-ink-soft"
              />
            </label>

            <div className="-mx-4 mt-1 min-h-0 flex-1 overflow-y-auto px-4 pb-2">
              {query.trim() ? (
                <>
                  <h2 className="m-0 mt-3.5 mb-2 px-1 font-display text-[18px] font-semibold text-ink">
                    {matches.length ? `${matches.length} ${matches.length === 1 ? 'plato' : 'platos'} para la ${slot.meal}` : 'Ningún plato con ese nombre para esta toma'}
                  </h2>
                  {matches.length > 0 && (
                    <OptionList>
                      {matches.map((d) => (
                        <Option key={d.id} dish={d} onClick={() => onPick(d.id)}>
                          {d.name}
                          {d.id === current?.id && <span className="text-[12.5px] font-bold text-ink-soft">Es el plato actual</span>}
                        </Option>
                      ))}
                    </OptionList>
                  )}
                </>
              ) : (
                <>
                  <h2 className="m-0 mt-3.5 mb-2 px-1 font-display text-[18px] font-semibold text-ink">
                    {alternatives.length ? 'O una sugerencia que mantiene el equilibrio' : 'No hay sugerencias para esta toma'}
                  </h2>
                  {alternatives.length > 0 && (
                    <OptionList>
                      {alternatives.map((alt) => {
                        const d = byId.get(alt.dishId)!
                        return (
                          <Option key={alt.dishId} dish={d} onClick={() => onPick(alt.dishId)}>
                            {d.name}
                            <span className="text-[12.5px] font-bold text-ink-soft">{why(alt)}</span>
                          </Option>
                        )
                      })}
                    </OptionList>
                  )}
                </>
              )}
            </div>
          </>
        )}

        <div className="mt-3 grid shrink-0 grid-cols-3 gap-2">
          <Action onClick={onToggleLock} disabled={!current} pressed={slot.locked && !!current}>
            {slot.locked && current ? <UnlockIcon size={16} /> : <LockIcon size={16} />}
            {slot.locked && current ? 'Desbloquear' : 'Bloquear'}
          </Action>
          <Action onClick={onOut} pressed={slot.status === 'fuera'}>
            <OutIcon size={16} />
            Fuera
          </Action>
          <Action onClick={onFree} pressed={slot.status === 'libre'}>
            <FreeIcon size={16} />
            Libre
          </Action>
        </div>
      </section>
    </div>
  )
}

function OptionList({ children }: { children: ReactNode }) {
  return <div className="overflow-hidden rounded-note bg-note shadow-note">{children}</div>
}

function Option({ children, dish, onClick }: { children: ReactNode; dish: Dish; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="flex min-h-16 w-full items-center gap-2.5 border-t-[1.5px] border-dashed border-rule py-2 pr-3.5 pl-2.5 text-left first:border-t-0 active:bg-rail"
    >
      <Icon name={dishCategory(dish.protein, dish.veg_level, dish.role)} size={40} />
      <span className="flex min-w-0 flex-1 flex-col gap-px text-[15px] leading-[1.25] font-extrabold">{children}</span>
    </button>
  )
}

function Action({
  children,
  onClick,
  disabled = false,
  pressed = false,
}: {
  children: ReactNode
  onClick: () => void
  disabled?: boolean
  pressed?: boolean
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-pressed={pressed}
      className={`flex min-h-[46px] items-center justify-center gap-1.5 rounded-full px-2 text-[14px] font-extrabold disabled:opacity-40 ${
        pressed ? 'bg-tomato-tint text-tomato-ink shadow-[inset_0_0_0_1.5px_var(--color-tomato)]' : 'bg-note text-ink shadow-soft'
      }`}
    >
      {children}
    </button>
  )
}
