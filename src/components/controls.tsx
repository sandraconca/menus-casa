// Controles de formulario del cuaderno: control segmentado, chips, etiquetas y campos.
import type { ReactNode } from 'react'
import { CheckIcon } from './icons'

type Option<T> = { value: T; label: string }

/** Control segmentado: carril de papel y opción activa en nota con sombra suave. */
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
      className="grid gap-1 rounded-[16px] bg-rail p-1"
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
            className={`min-h-11 rounded-[12px] px-1 text-[14px] ${
              on ? 'bg-note font-extrabold text-ink shadow-soft' : 'font-bold text-ink-soft'
            }`}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

/** Clases de chip: activo en tomate claro con borde tomate; inactivo en nota con borde de papel. */
export const chipClass = (on: boolean) =>
  `flex min-h-11 items-center gap-1.5 rounded-full border-[1.5px] px-3.5 text-[14px] font-bold ${
    on ? 'border-tomato bg-tomato-tint text-tomato-ink' : 'border-chip-line bg-note text-chip-ink'
  }`

/** Chip de opción (con ✓ al elegirlo). */
export function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={chipClass(on)}
    >
      {on && <CheckIcon size={16} />}
      {children}
    </button>
  )
}

export function Field({ label, htmlFor, children }: { label: string; htmlFor?: string; children: ReactNode }) {
  const cls = 'font-display text-[15px] font-semibold text-ink'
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
  'min-h-[50px] w-full rounded-[14px] border-[1.5px] border-chip-line bg-white px-3.5 text-base font-semibold text-ink outline-none placeholder:text-ink-soft focus:border-tomato'
