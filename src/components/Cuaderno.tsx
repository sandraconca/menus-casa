// Componentes del estilo «cuaderno ilustrado» (docs/diseno-cuaderno.md, docs/mockup/cuaderno/Sistema.dc.html).
import { useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { Link } from 'react-router'
import { CloseIcon } from './icons'

/** Nota a mano (Caveat): fechas, «comida / cena», «hoy», cantidades y contadores. Nunca textos largos. */
export function Hand({ className = '', children }: { className?: string; children: ReactNode }) {
  return <span className={`font-hand text-[20px] leading-none font-bold text-pencil ${className}`}>{children}</span>
}

/** Cabecera de pantalla: nota a mano encima y título Fredoka 34 en tomate. Fija, sobre papel. */
export function ScreenTitle({
  title,
  kicker,
  right,
  className = '',
}: {
  title: string
  kicker?: ReactNode
  right?: ReactNode
  className?: string
}) {
  return (
    <header className={`paper sticky top-0 z-20 flex flex-col px-5 pt-[max(18px,env(safe-area-inset-top))] pb-2 ${className}`}>
      {kicker && <span className="truncate font-hand text-[22px] leading-[1.05] font-semibold text-pencil">{kicker}</span>}
      <div className="flex items-center justify-between gap-3">
        <h1 className="m-0 min-w-0 truncate font-display text-[34px] leading-[1.15] font-semibold text-tomato">{title}</h1>
        {right && <div className="shrink-0">{right}</div>}
      </div>
    </header>
  )
}

/** Tarjeta nota: papel claro, radio 20 y sombra suave. */
export function Card({ className = '', children, ...rest }: ComponentProps<'div'>) {
  return (
    <div className={`rounded-note bg-note shadow-note ${className}`} {...rest}>
      {children}
    </div>
  )
}

/** Tarjeta con filas separadas por una raya discontinua. */
export function GroupedList({ className = '', children }: { className?: string; children: ReactNode }) {
  return <div className={`overflow-hidden rounded-note bg-note shadow-note ${className}`}>{children}</div>
}

export function GroupedRow({
  className = '',
  first = false,
  children,
  ...rest
}: ComponentProps<'div'> & { first?: boolean }) {
  return (
    <div className={`${first ? '' : 'border-t-[1.5px] border-dashed border-rule'} ${className}`} {...rest}>
      {children}
    </div>
  )
}

/** Cinta washi: solo para lo de hoy y alguna tarjeta destacada. Se coloca centrada sobre el borde superior. */
export function Washi({
  width = 86,
  rotate = -3,
  right,
  className = '',
}: {
  width?: number
  rotate?: number
  /** Distancia al borde derecho; sin ella, la cinta va centrada. */
  right?: number
  className?: string
}) {
  const place = right === undefined ? { left: '50%', marginLeft: -width / 2 } : { right }
  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute -top-[11px] h-6 border-x-2 border-dotted border-washi-edge bg-washi ${className}`}
      style={{ width, ...place, transform: `rotate(${rotate}deg)` }}
    />
  )
}

/** Aviso de una línea que lleva a donde se arregla. */
export function PillNotice({
  tone = 'warn',
  to,
  children,
  className = '',
}: {
  tone?: 'warn' | 'ok'
  to?: string
  children: ReactNode
  className?: string
}) {
  const styles = tone === 'ok' ? 'bg-ok-tint text-ok' : 'bg-notice text-notice-ink'
  const dot = tone === 'ok' ? 'bg-ok' : 'bg-notice-dot'
  const inner = (
    <>
      <span className={`h-2 w-2 shrink-0 rounded-full ${dot}`} aria-hidden="true" />
      <span className="min-w-0 flex-1 text-[13.5px] font-bold">{children}</span>
      {to && <span aria-hidden="true" className="text-[15px] font-extrabold">›</span>}
    </>
  )
  const common = `mx-4 mt-2 flex min-h-11 items-center gap-2 rounded-[14px] px-3.5 ${styles} ${className}`
  return to ? (
    <Link to={to} className={common}>
      {inner}
    </Link>
  ) : (
    <div className={common}>{inner}</div>
  )
}

const buttonBase =
  'inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-full px-5 text-[14.5px] font-extrabold disabled:opacity-50'

/** Botón principal: tomate con sombra inferior. */
export function PrimaryButton({ className = '', ...rest }: ComponentProps<'button'>) {
  return <button {...rest} className={`${buttonBase} bg-tomato text-white shadow-tomato ${className}`} />
}

/** Botón secundario: nota con sombra suave. */
export function SecondaryButton({ className = '', ...rest }: ComponentProps<'button'>) {
  return <button {...rest} className={`${buttonBase} bg-note text-ink shadow-soft ${className}`} />
}

/** Clases de botón para usar en enlaces (Link) con el mismo aspecto. */
export const primaryButtonClass = `${buttonBase} bg-tomato text-white shadow-tomato`
export const secondaryButtonClass = `${buttonBase} bg-note text-ink shadow-soft`

/** Cuadrado dibujado a mano (26 px). Marcado: tic rojo. */
export function HandBox({ checked }: { checked: boolean }) {
  // Solo se anima cuando cambia al marcarla, no al aparecer ya marcada.
  const [animate, setAnimate] = useState(false)
  const previous = useRef(checked)
  useEffect(() => {
    if (checked && !previous.current) setAnimate(true)
    if (!checked) setAnimate(false)
    previous.current = checked
  }, [checked])
  return (
    <svg width="26" height="26" viewBox="0 0 26 26" fill="none" aria-hidden="true" className={`shrink-0 ${animate ? 'anim-pop' : ''}`}>
      <path
        d="M5 4.5c5.5-.6 11-.5 16.4.3.8 5.6.7 11.2-.2 16.8-5.4.7-11 .6-16.4-.2C4 15.8 4.2 10.1 5 4.5z"
        strokeWidth="1.6"
        style={{ fill: checked ? 'var(--color-tomato-wash)' : 'var(--color-white)', stroke: 'var(--color-ink-line)' }}
      />
      {checked && (
        <path
          d="M7.5 13.5l4 4.2L22 5.5"
          className={animate ? 'anim-draw' : undefined}
          pathLength={1}
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{ stroke: 'var(--color-tomato)' }}
        />
      )}
    </svg>
  )
}

/** Clases del texto que acompaña a una casilla marcada: tachado en rojo al 50 %. */
export const checkedTextClass = 'opacity-50 line-through decoration-tomato decoration-2'

/** Casilla de la compra (zona táctil 44 px). */
export function RoundCheck({
  checked,
  onChange,
  label,
  disabled = false,
}: {
  checked: boolean
  onChange: () => void
  label: string
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className="flex h-11 w-11 shrink-0 items-center justify-center disabled:opacity-40"
    >
      <HandBox checked={checked} />
    </button>
  )
}

/** Botón (i): la información extra va en un popup, nunca como texto fijo en pantalla. */
/** Nota pegada en el centro de la pantalla (popup de InfoButton y avisos de la demo). */
export function NoteDialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const id = useId()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-6">
      <button aria-label="Cerrar" onClick={onClose} className="no-press anim-fade absolute inset-0 bg-scrim" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        className="anim-note relative w-full max-w-[340px] rounded-note bg-note px-5 pt-6 pb-4 shadow-pop"
      >
        <Washi width={70} rotate={2} />
        <div className="flex items-start justify-between gap-2">
          <h2 id={id} className="m-0 font-display text-[19px] leading-tight font-semibold text-ink">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="-mt-2.5 -mr-3 flex h-11 w-11 shrink-0 items-center justify-center text-ink-soft"
          >
            <CloseIcon size={20} />
          </button>
        </div>
        <div className="mt-1 text-[14.5px] leading-normal font-semibold text-chip-ink">{children}</div>
      </div>
    </div>
  )
}

export function InfoButton({ label, title, children, className = '' }: { label: string; title?: string; children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-pencil ${className}`}
      >
        <span className="flex h-[22px] w-[22px] items-center justify-center rounded-full border-[1.6px] border-current font-display text-[13px] leading-none">
          i
        </span>
      </button>
      {open && (
        <NoteDialog title={title ?? label} onClose={() => setOpen(false)}>
          {children}
        </NoteDialog>
      )}
    </>
  )
}

/** Interruptor dibujado (solo la pista); el botón con role="switch" lo pone quien lo usa. */
export function SwitchTrack({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`switch-track box-border flex h-7 w-12 shrink-0 items-center rounded-[15px_13px_14px_15px] border-[1.5px] px-[3px] ${
        on ? 'border-tomato bg-progress' : 'border-switch-line bg-switch-off'
      }`}
    >
      <span className={`switch-knob block h-5 w-5 rounded-full bg-note shadow-knob ${on ? 'translate-x-[19px]' : ''}`} />
    </span>
  )
}
