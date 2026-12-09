import type { CSSProperties } from 'react'
import type { Cell } from '../lib/history'

const LETTERS = ['l', 'm', 'x', 'j', 'v', 's', 'd']
const BLOB = 'M8.3 1.8c3.4-.2 6 2.4 5.8 5.9-.2 3.4-2.9 6-6.2 5.9C4.6 13.5 2 10.9 2.1 7.6 2.2 4.3 4.9 2 8.3 1.8z'

/** Punto de acuarela de una comida: color de su categoría; fuera, contorno discontinuo; libre, papel. */
export function Dot({ cell, size = 22 }: { cell: Cell; size?: number }) {
  const style: CSSProperties =
    cell.kind === 'plato'
      ? { fill: `var(--color-dot-${cell.category})`, stroke: 'var(--color-dot-line)' }
      : cell.kind === 'fuera'
        ? { fill: 'transparent', stroke: 'var(--color-ink-line)', strokeDasharray: '2.5 2' }
        : { fill: 'var(--color-rail)', stroke: 'transparent' }
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0">
      <path d={BLOB} strokeWidth={1.3} style={style} />
    </svg>
  )
}

/** Cuadrícula 2 × 7 de una semana como puntos de acuarela (docs/mockup/cuaderno/Historial.dc.html). */
export default function WeekGrid({ rows }: { rows: [Cell[], Cell[]] }) {
  return (
    <div aria-hidden="true" className="grid grid-cols-[48px_repeat(7,minmax(0,1fr))] items-center gap-y-1.5">
      <span />
      {LETTERS.map((l) => (
        <span key={l} className="text-center font-hand text-[17px] leading-none font-bold text-pencil">
          {l}
        </span>
      ))}
      {rows.map((cells, i) => [
        <span key={`l${i}`} className="font-hand text-[17px] leading-none font-bold text-pencil">
          {i === 0 ? 'comida' : 'cena'}
        </span>,
        ...cells.map((c, j) => (
          <span key={`${i}-${j}`} className="flex justify-center">
            <Dot cell={c} />
          </span>
        )),
      ])}
    </div>
  )
}
