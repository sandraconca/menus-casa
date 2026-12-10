// Controles de formulario del cuaderno: control segmentado, chips, etiquetas y campos.
import type { ReactNode } from 'react'
import { InfoButton } from './Cuaderno'
import Icon, { type IconName } from './Icon'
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
  const n = options.length
  const index = options.findIndex((o) => o.value === value)
  return (
    <div className="relative grid gap-1 rounded-[16px] bg-rail p-1" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
      {/* Pastilla que se desliza hasta la opción elegida. */}
      {index >= 0 && (
        <span
          aria-hidden="true"
          className="slide-pill absolute top-1 bottom-1 left-1 rounded-[12px] bg-note shadow-soft"
          style={{ width: `calc((100% - 8px - ${(n - 1) * 4}px) / ${n})`, transform: `translateX(calc(${index} * (100% + 4px)))` }}
        />
      )}
      {options.map((o) => {
        const on = o.value === value
        return (
          <button
            key={String(o.value)}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.value)}
            className={`relative min-h-11 rounded-[12px] px-1 text-[14px] ${on ? 'font-extrabold text-ink' : 'font-bold text-ink-soft'}`}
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

/** Chip de opción (con ✓ al elegirlo, o con su icono de 30 px si lo tiene). */
export function Chip({ on, onClick, icon, children }: { on: boolean; onClick: () => void; icon?: IconName; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`${chipClass(on)} ${icon ? 'pl-1.5' : ''}`}
    >
      {icon ? <Icon name={icon} size={30} wash={on} /> : on && <CheckIcon size={16} />}
      {children}
    </button>
  )
}

/** Campo con etiqueta Fredoka; la explicación, si la hay, va detrás de un botón (i). */
export function Field({ label, htmlFor, info, children }: { label: string; htmlFor?: string; info?: ReactNode; children: ReactNode }) {
  const cls = 'pl-1 font-display text-[17px] font-semibold text-ink'
  const infoButton = info && (
    <InfoButton label={`Más sobre ${label.toLowerCase()}`} title={label} className="-my-2.5">
      {info}
    </InfoButton>
  )
  if (htmlFor) {
    return (
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <label htmlFor={htmlFor} className={cls}>
            {label}
          </label>
          {infoButton}
        </div>
        {children}
      </div>
    )
  }
  return (
    <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
      <legend className={`mb-2 flex w-full items-center justify-between p-0 ${cls}`}>
        {label}
        {infoButton}
      </legend>
      {children}
    </fieldset>
  )
}

export const inputClass =
  'min-h-[50px] w-full rounded-[14px] border-[1.5px] border-chip-line bg-white px-3.5 text-base font-semibold text-ink outline-none placeholder:text-ink-soft focus:border-tomato'
