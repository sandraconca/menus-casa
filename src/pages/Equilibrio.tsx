import { useMemo } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router'
import Icon, { type IconName } from '../components/Icon'
import { primaryButtonClass, secondaryButtonClass } from '../components/Cuaderno'
import { AlertIcon, ChevronLeftIcon } from '../components/icons'
import { balanceRows, findFix, hardIssues, mainIssue, type BalanceRow } from '../lib/balance'
import { useWeek } from '../lib/useWeek'
import { dayLong, isMonday, isoDate, mondayOf, weekRange } from '../lib/week'

/** Icono de cada regla, según de qué trata. */
function ruleIcon(r: BalanceRow): IconName {
  const n = r.name.toLowerCase()
  if (n.includes('pescado')) return 'pescado'
  if (n.includes('legumbre')) return 'legumbre'
  if (n.includes('procesad')) return 'embutido'
  if (n.includes('carne')) return 'carne'
  if (n.includes('huevo')) return 'huevo'
  if (r.code.startsWith('veg')) return 'verdura'
  if (r.code.startsWith('carb')) return 'platos'
  if (r.code === 'protein_same_day') return 'ave'
  return 'equilibrio'
}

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
      <header className="flex flex-col px-5 pt-[max(16px,env(safe-area-inset-top))]">
        <Link to={back} className="-ml-2.5 flex min-h-11 items-center gap-0.5 self-start px-2.5 text-[14px] font-extrabold text-pencil">
          <ChevronLeftIcon size={18} />
          Semana
        </Link>
        <h1 className="m-0 font-display text-[34px] leading-[1.15] font-semibold text-tomato">Equilibrio</h1>
        <span className="font-hand text-[22px] leading-[1.1] font-semibold text-pencil">
          {score ? `${okCount} de ${rows.length} reglas van bien` : `semana del ${weekRange(weekStart)}`}
        </span>
      </header>

      {week.error && (
        <p role="alert" className="mx-4 mt-3 rounded-[14px] bg-tomato-tint px-3.5 py-3 text-[14px] font-bold text-tomato-ink">
          {week.error}
        </p>
      )}

      {change && (
        <p role="status" className="mx-4 mt-3 rounded-[14px] bg-ok-tint px-3.5 py-3 text-[14px] leading-[1.45] font-bold text-ok">
          {change}
        </p>
      )}

      {week.loading ? (
        <p className="px-4 py-10 text-center font-hand text-[22px] font-semibold text-pencil">Cargando…</p>
      ) : !score ? (
        <div className="mx-4 mt-4 flex flex-col items-center gap-3 rounded-note bg-note p-6 text-center shadow-note">
          <Icon name="equilibrio" size={64} />
          <p className="m-0 text-[15px] font-bold text-ink-soft">Esta semana aún no tiene platos.</p>
          <Link to={back} className={primaryButtonClass}>
            Ir a la semana
          </Link>
        </div>
      ) : (
        <>
          {hard.length > 0 && (
            <div className="mx-4 mt-4 flex gap-2.5 rounded-note bg-tomato-tint p-3.5 text-tomato-ink">
              <AlertIcon size={20} className="mt-px shrink-0" />
              <div className="flex flex-col gap-1.5 text-[14px] leading-[1.45] font-semibold">
                <strong className="font-extrabold">Reglas obligatorias que no se cumplen</strong>
                <ul className="m-0 flex list-none flex-col gap-1 p-0">
                  {hard.map((h, i) => (
                    <li key={i}>{h.text}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {issue && (
            <div className="mx-4 mt-4 flex flex-col gap-2 rounded-note bg-notice p-3.5 text-notice-ink">
              <div className="flex gap-2.5">
                <AlertIcon size={20} className="mt-px shrink-0" />
                <span className="text-[14px] leading-[1.45] font-semibold">
                  <strong className="font-extrabold">{issue.issue![0].toUpperCase() + issue.issue!.slice(1)}.</strong>{' '}
                  {fix && fixDish
                    ? `Cambiar la ${fix.slotKey.split('|')[1]} del ${dayLong(fix.slotKey.split('|')[0])} por ${fixDish.name} lo resuelve.`
                    : 'Ningún cambio de un solo plato lo resuelve sin empeorar el resto.'}
                </span>
              </div>
              {fix && (
                <Link
                  to={`/semana?w=${weekStart}&hueco=${encodeURIComponent(fix.slotKey)}`}
                  className="flex min-h-11 items-center self-start rounded-full bg-note px-4 text-[14px] font-extrabold text-notice-ink"
                >
                  Ver sugerencias
                </Link>
              )}
            </div>
          )}

          <ul className="mx-4 mt-[18px] list-none overflow-hidden rounded-note bg-note p-0 shadow-note">
            {rows.map((r) => (
              <li key={r.key} className="flex items-center gap-2.5 border-t-[1.5px] border-dashed border-rule py-3 pr-4 pl-2.5 first:border-t-0">
                <Icon name={ruleIcon(r)} size={44} />
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <div className="flex items-baseline gap-2">
                    <span className="sr-only">{r.ok ? 'Cumple:' : 'No cumple:'}</span>
                    <span className="flex-1 text-[15.5px] leading-tight font-extrabold">{r.name}</span>
                    <span className={`shrink-0 font-hand text-[19px] font-bold ${r.ok ? 'text-ok' : 'text-pending'}`}>
                      {r.ok ? 'bien' : 'ojo'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <div aria-hidden="true" className="h-2 w-20 shrink-0 overflow-hidden rounded-[4px] bg-progress-track">
                      <div className={`h-2 rounded-[4px] ${r.ok ? 'bg-wash-legumbre' : 'bg-progress'}`} style={{ width: `${Math.round(r.pct * 100)}%` }} />
                    </div>
                    <span className="text-[13px] font-bold text-ink-soft">{r.value}</span>
                  </div>
                  {r.detail && <span className="text-[12.5px] leading-[1.4] font-semibold text-ink-soft">{r.detail}</span>}
                </div>
              </li>
            ))}
          </ul>

          <div className="mt-4 flex justify-center">
            <Link to="/ajustes" className={`${secondaryButtonClass} pr-[18px] pl-2.5`}>
              <Icon name="ajustes" size={30} />
              Ajustar reglas
            </Link>
          </div>
        </>
      )}
    </main>
  )
}
