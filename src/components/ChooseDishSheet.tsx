import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Alternative, Slot } from '../generator'
import { searchKey, type Dish } from '../lib/catalog'
import { slotTitle } from '../lib/week'
import CategoryTag from './CategoryTag'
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

// Hoja inferior «Elegir plato» (docs/mockup/ElegirPlato.dc.html).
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

  // Buscador: todos los platos activos que encajan en la toma (los acompañamientos no van solos).
  const matches = useMemo(() => {
    const q = searchKey(query)
    if (!q) return []
    return dishes.filter(
      (d) => fits(d) && d.role !== 'acompanamiento' && searchKey(d.name).includes(q),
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
      <button aria-label="Cerrar" onClick={onClose} className="absolute inset-0 bg-[rgba(17,24,39,0.42)]" />
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Elegir plato"
        className="absolute inset-x-0 bottom-0 mx-auto flex max-h-[88dvh] max-w-[600px] flex-col rounded-t-3xl bg-surface px-4 pt-2.5 pb-[max(24px,env(safe-area-inset-bottom))]"
      >
        <div className="h-[5px] w-10 self-center rounded-[3px] bg-[#D9DDE4]" />

        <div className="mt-2 flex items-start justify-between gap-2">
          <div className="mt-2 flex flex-col gap-0.5">
            <span className="text-[13px] font-semibold text-ink-soft">{slotTitle(slot.date, slot.meal)}</span>
            <h1 className="m-0 text-[22px] font-bold tracking-[-0.2px]">Elegir plato</h1>
          </div>
          <button
            onClick={onClose}
            aria-label="Cerrar"
            className="-mr-2 flex h-11 w-11 items-center justify-center rounded-xl text-ink-soft"
          >
            <CloseIcon size={22} />
          </button>
        </div>

        <div className="mt-3 flex items-center justify-between gap-2.5 rounded-[14px] bg-bg px-3.5 py-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-[11px] font-semibold tracking-[0.6px] text-ink-soft uppercase">
              Ahora{slot.locked && current ? ' · bloqueado' : ''}
            </span>
            <span className="text-[15px] font-semibold">
              {current?.name ?? (slot.status === 'fuera' ? 'Comemos fuera' : slot.status === 'libre' ? 'Libre' : 'Sin plato')}
              {side && <span className="font-medium text-ink-soft"> + {side.name}</span>}
            </span>
          </div>
          {current && <CategoryTag protein={current.protein} vegLevel={current.veg_level} />}
        </div>

        {current && !choosingSide && (
          <div className="mt-1 flex shrink-0 items-center gap-2">
            {side ? (
              <button
                onClick={() => onSide(null)}
                className="flex min-h-11 items-center gap-1.5 text-[13.5px] font-semibold text-ink-soft"
              >
                <CloseIcon size={16} />
                Quitar acompañamiento
              </button>
            ) : sides.length ? (
              <button
                onClick={() => setChoosingSide(true)}
                className="flex min-h-11 items-center gap-1.5 text-[13.5px] font-semibold text-accent"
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
              className="mt-1 flex min-h-11 shrink-0 items-center gap-1 self-start text-[13.5px] font-semibold text-ink-soft"
            >
              <ChevronLeftIcon size={18} />
              Volver
            </button>
            <h2 className="mt-1 mb-1.5 text-[13px] font-semibold text-ink-soft">Añadir a {current?.name}</h2>
            <div className="-mx-4 min-h-0 flex-1 overflow-y-auto px-4">
              {sides.map((d) => (
                <Option key={d.id} onClick={() => onSide(d.id)} tag={<CategoryTag protein={d.protein} vegLevel={d.veg_level} />}>
                  {d.name}
                </Option>
              ))}
            </div>
          </>
        ) : (
          <>

            <label className="mt-3 flex h-12 shrink-0 items-center gap-2.5 rounded-[14px] border-[1.5px] border-accent bg-surface px-3.5 text-ink-soft">
              <SearchIcon size={18} className="shrink-0" />
              <input
                type="search"
                aria-label="Buscar cualquier plato"
                placeholder="Escribe para elegir cualquier plato"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="min-w-0 flex-1 border-none bg-transparent text-[15px] text-ink outline-none"
              />
            </label>

            <div className="-mx-4 mt-1 min-h-0 flex-1 overflow-y-auto px-4">
              {query.trim() ? (
                <>
                  <h2 className="mt-4 mb-1.5 text-[13px] font-semibold text-ink-soft">
                    {matches.length ? `${matches.length} ${matches.length === 1 ? 'plato' : 'platos'} para la ${slot.meal}` : 'Ningún plato con ese nombre para esta toma'}
                  </h2>
                  {matches.map((d) => (
                    <Option key={d.id} onClick={() => onPick(d.id)} tag={<CategoryTag protein={d.protein} vegLevel={d.veg_level} />}>
                      {d.name}
                      {d.id === current?.id && <span className="text-[13px] font-normal text-ink-soft">Es el plato actual</span>}
                    </Option>
                  ))}
                </>
              ) : (
                <>
                  <h2 className="mt-4 mb-1.5 text-[13px] font-semibold text-ink-soft">
                    {alternatives.length ? 'O elige una sugerencia que mantiene el equilibrio' : 'No hay sugerencias para esta toma'}
                  </h2>
                  {alternatives.map((alt) => {
                    const d = byId.get(alt.dishId)!
                    return (
                      <Option key={alt.dishId} onClick={() => onPick(alt.dishId)} tag={<CategoryTag protein={d.protein} vegLevel={d.veg_level} />}>
                        {d.name}
                        <span className="text-[13px] font-normal text-ink-soft">{why(alt)}</span>
                      </Option>
                    )
                  })}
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

function Option({ children, tag, onClick }: { children: ReactNode; tag: ReactNode; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="flex min-h-16 w-full items-center gap-3 border-b border-[#EEF0F3] py-2.5 text-left active:bg-bg"
    >
      <span className="flex min-w-0 flex-1 flex-col gap-1 text-[15px] leading-[1.3] font-semibold">{children}</span>
      {tag}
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
      className={`flex h-[52px] items-center justify-center gap-1.5 rounded-[14px] border px-1.5 text-[13px] font-semibold disabled:opacity-40 ${
        pressed ? 'border-ink bg-ink text-white' : 'border-[#DDE1E7] bg-surface text-ink'
      }`}
    >
      {children}
    </button>
  )
}
