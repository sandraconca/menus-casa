import { useEffect, useState, type ReactNode } from 'react'
import { Washi } from './Cuaderno'
import { CloseIcon } from './icons'

type Props = {
  label: string
  title: string
  subtitle?: string
  /** Icono grande junto al título (p. ej. el de la sección). */
  icon?: ReactNode
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
}

// Hoja inferior del cuaderno: papel, radio 28 arriba, cinta washi como asa y la pantalla de detrás atenuada.
export default function Sheet({ label, title, subtitle, icon, onClose, children, footer }: Props) {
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
      <button aria-label="Cerrar" onClick={onClose} className="no-press anim-fade absolute inset-0 bg-scrim" />
      <section
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className="anim-sheet paper absolute inset-x-0 bottom-0 mx-auto flex max-h-[88%] max-w-[600px] flex-col rounded-t-sheet px-4 pt-4 pb-[max(24px,env(safe-area-inset-bottom))] sm:top-1/2 sm:bottom-auto sm:-translate-y-1/2 sm:rounded-sheet"
      >
        <Washi width={80} rotate={-2} className="-top-[10px] h-[22px]" />
        <div className="flex items-center justify-between gap-2">
          {icon}
          <div className="mt-1 flex min-w-0 flex-1 flex-col px-1">
            {subtitle && <span className="font-hand text-[22px] leading-[1.05] font-semibold text-pencil">{subtitle}</span>}
            <h1 className="m-0 font-display text-[30px] leading-[1.15] font-semibold text-tomato">{title}</h1>
          </div>
          <button onClick={onClose} aria-label="Cerrar" className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-pencil">
            <CloseIcon size={22} />
          </button>
        </div>
        <div className={`-mx-4 mt-3 flex min-h-0 flex-col overflow-y-auto overscroll-contain px-4 ${footer ? 'flex-1' : ''}`}>
          {children}
        </div>
        {footer && (
          <div className="-mx-4 mt-3 shrink-0 border-t-[1.5px] border-dashed border-rule px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
            {footer}
          </div>
        )}
      </section>
    </div>
  )
}
