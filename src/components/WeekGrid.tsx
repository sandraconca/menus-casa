import { CATEGORY_FILL } from '../lib/catalog'
import type { Cell } from '../lib/history'

const LETTERS = ['L', 'M', 'X', 'J', 'V', 'S', 'D']

const cellClass = (c: Cell) =>
  c.kind === 'plato'
    ? CATEGORY_FILL[c.category]
    : c.kind === 'fuera'
      ? 'border-[1.5px] border-dashed border-[#C9CED6] bg-white'
      : 'bg-[#F2F4F7]'

/** Cuadrícula 2 × 7 de una semana coloreada por categoría (docs/mockup/Historial.dc.html). */
export default function WeekGrid({ rows }: { rows: [Cell[], Cell[]] }) {
  return (
    <div aria-hidden="true" className="flex flex-col gap-[5px]">
      <div className="flex gap-1.5 pl-[58px]">
        {LETTERS.map((l) => (
          <span key={l} className="w-8 text-center text-[11px] font-semibold text-ink-soft">
            {l}
          </span>
        ))}
      </div>
      {rows.map((cells, i) => (
        <div key={i} className="flex items-center gap-1.5">
          <span className="w-[52px] text-[11px] font-semibold tracking-[0.4px] text-ink-soft uppercase">
            {i === 0 ? 'Comida' : 'Cena'}
          </span>
          {cells.map((c, j) => (
            <span key={j} className={`box-border h-[22px] w-8 rounded-md ${cellClass(c)}`} />
          ))}
        </div>
      ))}
    </div>
  )
}

/** Muestra de color para la leyenda. */
export function Swatch({ cell }: { cell: Cell }) {
  return <span className={`box-border h-2.5 w-2.5 rounded-[3px] ${cellClass(cell)}`} />
}
