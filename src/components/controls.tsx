// Controles de formulario de los mockups: selector segmentado y chips de opción.
import type { ReactNode } from 'react'
import { CheckIcon } from './icons'

type Option<T> = { value: T; label: string }

/** Selector de 3 opciones sobre fondo gris (¿Cuándo?, Verdura, ¿Cuánto llena?…). */
export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
}: {
  options: readonly Option<T>[]
  value: T | null
  onChange: (v: T) => void
}) {
  return (
    <div
      className="grid gap-1 rounded-[14px] bg-[#EFE7DB] p-1"
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((o) => {
        const on = o.value === value
        return (
          <button
            key={String(o.value)}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.value)}
            className={`h-10 rounded-[10px] text-sm ${
              on ? 'bg-surface font-bold text-ink shadow-[0_1px_2px_rgba(29,36,51,0.08)]' : 'font-semibold text-ink-muted'
            }`}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

/** Chip de opción: blanco con borde; al elegirlo, con color, borde del color y ✓. */
export function Chip({
  on,
  onClick,
  colorClass = 'bg-[#EFE7DB] text-ink',
  children,
}: {
  on: boolean
  onClick: () => void
  colorClass?: string
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`flex h-10 items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold ${
        on ? `${colorClass} border-[1.5px] border-current` : 'border border-[#E2D8CA] bg-surface text-ink'
      }`}
    >
      {on && <CheckIcon size={16} />}
      {children}
    </button>
  )
}

export function Field({ label, htmlFor, children }: { label: string; htmlFor?: string; children: ReactNode }) {
  const cls = 'text-[13px] font-semibold text-[#4A3F37]'
  if (htmlFor) {
    return (
      <div className="flex flex-col gap-2">
        <label htmlFor={htmlFor} className={cls}>
          {label}
        </label>
        {children}
      </div>
    )
  }
  return (
    <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
      <legend className={`mb-2 p-0 ${cls}`}>{label}</legend>
      {children}
    </fieldset>
  )
}

export const inputClass =
  'h-12 w-full rounded-[14px] border border-[#E2D8CA] bg-surface px-3.5 text-base text-ink outline-none focus:border-[1.5px] focus:border-accent'
