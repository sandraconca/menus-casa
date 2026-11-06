import { useEffect, type ReactNode } from 'react'
import { CloseIcon } from './icons'

type Props = { label: string; title: string; subtitle?: string; onClose: () => void; children: ReactNode }

// Hoja inferior genérica (mismo marco que «Elegir plato»): Proponer y Repetir del Historial.
export default function Sheet({ label, title, subtitle, onClose, children }: Props) {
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
        aria-label={label}
        className="absolute inset-x-0 bottom-0 mx-auto flex max-h-[88dvh] max-w-[600px] flex-col rounded-t-3xl bg-card px-4 pt-2.5 pb-[max(24px,env(safe-area-inset-bottom))] sm:top-1/2 sm:bottom-auto sm:-translate-y-1/2 sm:rounded-3xl"
      >
        <div className="h-[5px] w-10 self-center rounded-[3px] bg-[#CFC5B8]" />
        <div className="mt-2 flex items-start justify-between gap-2">
          <div className="mt-2 flex min-w-0 flex-col gap-0.5">
            {subtitle && <span className="text-[13px] font-semibold text-ink-soft">{subtitle}</span>}
            <h1 className="m-0 font-display text-[24px] leading-[1.1] font-semibold text-red">{title}</h1>
          </div>
          <button onClick={onClose} aria-label="Cerrar" className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-ink-soft">
            <CloseIcon size={22} />
          </button>
        </div>
        <div className="-mx-4 mt-3 flex flex-col overflow-y-auto px-4">{children}</div>
      </section>
    </div>
  )
}
