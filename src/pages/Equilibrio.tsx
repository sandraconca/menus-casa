import { useMemo } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router'
import { AlertIcon, CheckCircleIcon, ChevronLeftIcon, SlidersIcon } from '../components/icons'
import { balanceRows, findFix, hardIssues, mainIssue } from '../lib/balance'
import { useWeek } from '../lib/useWeek'
import { dayLong, isMonday, isoDate, mondayOf, weekRange } from '../lib/week'

export default function Equilibrio() {
  const [params] = useSearchParams()
  // Cambio recién hecho desde «Proponer» del Historial.
  const change = (useLocation().state as { change?: string } | null)?.change
  const today = isoDate(new Date())
  const w = params.get('w')
  const weekStart = isMonday(w) ? w : mondayOf(today)
  const week = useWeek(weekStart)
  const { input, score, dishes } = week
  const back = `/semana?w=${weekStart}`

  const rows = useMemo(() => (input && score ? balanceRows(input, score) : []), [input, score])
  const issue = score ? mainIssue(rows, score) : null
  const hard = score ? hardIssues(score) : []
  const fix = useMemo(() => (input && issue ? findFix(input, issue.key, today) : null), [input, issue, today])
  const fixDish = fix && dishes.find((d) => d.id === fix.dishId)
  const okCount = rows.filter((r) => r.ok).length

  return (
    <main className="flex flex-1 flex-col pb-8">
      <header className="flex items-center gap-1 px-4 pt-5 pb-2">
        <Link to={back} aria-label="Volver a la semana" className="flex h-11 w-11 items-center justify-center rounded-xl text-ink-soft">
          <ChevronLeftIcon size={22} />
        </Link>
        <div className="flex flex-col">
          <h1 className="m-0 font-display text-[31px] font-semibold tracking-[0.2px] text-red">Equilibrio</h1>
          <span className="text-xs font-medium text-ink-soft">Semana del {weekRange(weekStart)}</span>
        </div>
      </header>

      {week.error && (
        <p role="alert" className="mx-4 mt-2 rounded-[14px] bg-[#F8E1E1] px-3.5 py-3 text-sm text-[#A3132A]">
          {week.error}
        </p>
      )}

      {change && (
        <p role="status" className="mx-4 mt-2 rounded-[14px] bg-[#E3E9F8] px-3.5 py-3 text-sm leading-[1.45] text-[#2448B8]">
          {change}
        </p>
      )}

      {week.loading ? (
        <p className="px-4 py-10 text-center text-sm text-ink-soft">Cargando…</p>
      ) : !score ? (
        <div className="mx-4 mt-2 flex flex-col items-center gap-3 rounded-2xl border border-[#EFE7DB] bg-surface p-6 text-center">
          <p className="m-0 text-sm text-ink-soft">Esta semana aún no tiene platos.</p>
          <Link to={back} className="flex h-12 items-center rounded-full bg-accent px-6 text-[15px] font-semibold text-white">
            Ir a la semana
          </Link>
        </div>
      ) : (
        <>
          <div className="mx-4 mt-2 flex items-center justify-between gap-3 rounded-2xl border border-[#EFE7DB] bg-surface p-4">
            <div className="flex flex-col gap-0.5">
              <span className="text-[28px] font-bold tracking-[-0.4px]">
                {okCount} de {rows.length}
              </span>
              <span className="text-[13px] text-ink-soft">reglas cumplidas</span>
            </div>
            <div aria-hidden="true" className="flex flex-wrap justify-end gap-[5px]">
              {rows.map((r) => (
                <span key={r.key} className={`h-7 w-2.5 rounded-[5px] ${r.ok ? 'bg-[#2448B8]' : 'bg-[#E4BE1A]'}`} />
              ))}
            </div>
          </div>

          {hard.length > 0 && (
            <div className="mx-4 mt-3 flex gap-2.5 rounded-2xl bg-[#F8E1E1] p-3.5 text-[#A3132A]">
              <AlertIcon size={20} className="mt-px shrink-0" />
              <div className="flex flex-col gap-1.5 text-sm leading-[1.45]">
                <strong>Reglas obligatorias que no se cumplen</strong>
                <ul className="m-0 flex list-none flex-col gap-1 p-0">
                  {hard.map((h, i) => (
                    <li key={i}>{h.text}</li>
                  ))}
                </ul>
                <span className="text-[13px]">Se respetan tal como están, pero conviene revisarlos.</span>
              </div>
            </div>
          )}

          {issue && (
            <div className="mx-4 mt-3 flex flex-col gap-2.5 rounded-2xl bg-[#FCF2CC] p-3.5 text-[#6B5210]">
              <div className="flex gap-2.5">
                <AlertIcon size={20} className="mt-px shrink-0" />
                <span className="text-sm leading-[1.45]">
                  <strong>{issue.issue![0].toUpperCase() + issue.issue!.slice(1)}.</strong>{' '}
                  {fix && fixDish
                    ? `Cambiar la ${fix.slotKey.split('|')[1]} del ${dayLong(fix.slotKey.split('|')[0])} por ${fixDish.name} lo resuelve.`
                    : 'Ningún cambio de un solo plato lo resuelve sin empeorar el resto.'}
                </span>
              </div>
              {fix && (
                <Link
                  to={`/semana?w=${weekStart}&hueco=${encodeURIComponent(fix.slotKey)}`}
                  className="flex h-10 items-center self-start rounded-full bg-surface px-3.5 text-[13px] font-bold text-[#6B5210]"
                >
                  Ver sugerencias
                </Link>
              )}
            </div>
          )}

          <ul className="mx-4 mt-3 list-none rounded-2xl border border-[#EFE7DB] bg-surface px-4 py-1">
            {rows.map((r) => (
              <li key={r.key} className="flex flex-col gap-2 border-t border-[#EFE7DB] py-3 first:border-t-0">
                <div className="flex items-center gap-2.5">
                  {r.ok ? (
                    <CheckCircleIcon size={20} strokeWidth={2.2} className="shrink-0 text-[#2448B8]" />
                  ) : (
                    <AlertIcon size={20} strokeWidth={2.2} className="shrink-0 text-[#6B5210]" />
                  )}
                  <span className="sr-only">{r.ok ? 'Cumple:' : 'No cumple:'}</span>
                  <span className="flex-1 text-[15px] font-semibold">{r.name}</span>
                  <span className="shrink-0 text-sm font-semibold text-[#4A3F37]">{r.value}</span>
                </div>
                <div aria-hidden="true" className="ml-[30px] h-1.5 overflow-hidden rounded-[3px] bg-[#EFE7DB]">
                  <div
                    className={`h-1.5 rounded-[3px] ${r.ok ? 'bg-[#2448B8]' : 'bg-[#E4BE1A]'}`}
                    style={{ width: `${Math.round(r.pct * 100)}%` }}
                  />
                </div>
                {r.detail && <span className="ml-[30px] text-[12.5px] leading-[1.4] text-ink-soft">{r.detail}</span>}
              </li>
            ))}
          </ul>

          <Link to="/ajustes" className="mx-4 mt-2 flex min-h-11 items-center gap-2 text-sm font-semibold text-accent">
            <SlidersIcon size={18} />
            Ajustar reglas
          </Link>
        </>
      )}
    </main>
  )
}
