import { useEffect, useState, type ReactNode } from 'react'
import { CloseIcon } from './icons'

type Props = { label: string; title: string; subtitle?: string; onClose: () => void; children: ReactNode; footer?: ReactNode }

// Hoja inferior genérica (mismo marco que «Elegir plato»): Proponer y Repetir del Historial.
export default function Sheet({ label, title, subtitle, onClose, children, footer }: Props) {
  const [viewport, setViewport] = useState<{ height: number; top: number } | null>(null)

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

  // iOS y Android no reducen el viewport de layout al abrir el teclado. visualViewport sí
  // representa el área realmente visible, así que la hoja queda por encima del teclado.
  useEffect(() => {
    const vv = window.visualViewport
    const update = () => {
      setViewport({
        height: vv?.height ?? window.innerHeight,
        top: vv?.offsetTop ?? 0,
      })
    }
    update()
    vv?.addEventListener('resize', update)
    vv?.addEventListener('scroll', update)
    window.addEventListener('orientationchange', update)
    return () => {
      vv?.removeEventListener('resize', update)
      vv?.removeEventListener('scroll', update)
      window.removeEventListener('orientationchange', update)
    }
  }, [])

  return (
    <div
      className="fixed inset-x-0 top-0 z-50"
      style={{
        height: viewport ? `${viewport.height}px` : '100dvh',
        transform: viewport ? `translateY(${viewport.top}px)` : undefined,
      }}
    >
      <button aria-label="Cerrar" onClick={onClose} className="absolute inset-0 bg-[rgba(17,24,39,0.42)]" />
      <section
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className="absolute inset-x-0 bottom-0 mx-auto flex max-h-[88%] max-w-[600px] flex-col rounded-t-3xl bg-card px-4 pt-2.5 pb-[max(24px,env(safe-area-inset-bottom))] sm:top-1/2 sm:bottom-auto sm:-translate-y-1/2 sm:rounded-3xl"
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
        <div className={`-mx-4 mt-3 flex min-h-0 flex-col overflow-y-auto overscroll-contain px-4 ${footer ? 'flex-1' : ''}`}>
          {children}
        </div>
        {footer && (
          <div className="-mx-4 mt-3 shrink-0 border-t border-hairline bg-card px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
            {footer}
          </div>
        )}
      </section>
    </div>
  )
}
