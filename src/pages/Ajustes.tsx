import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import PageHeader from '../components/PageHeader'
import { BulbIcon, ChevronRightIcon, CloseIcon, LockIcon, PlusIcon, RefreshIcon, UploadIcon } from '../components/icons'
import { DEFAULT_RULES, type Meal, type Rule } from '../generator'
import { signOut, useAuth, useHouseholdId } from '../lib/auth'
import type { Dish } from '../lib/catalog'
import { dishesToCsv } from '../lib/csv'
import { listDishes } from '../lib/dishes'
import { listDefaultSlots, listRules, restoreRules, setDefaultSlot, updateRule } from '../lib/menus'
import {
  IMPORTANCE,
  LIMIT_OPTIONS,
  addLimit,
  capitalize,
  defaultGrid,
  groupRules,
  limitLabel,
  limitSuggestions,
  nextDefault,
  readLimits,
  restorePlan,
  stepValue,
  writeLimits,
  type DefaultState,
  type Limits,
  type RuleItem,
} from '../lib/settings'
import { isoDate, type DefaultSlot } from '../lib/week'

type Data = { rules: Rule[]; defaults: DefaultSlot[]; dishes: Dish[] }

const DAYS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo']
// Amplía la zona táctil a 44 px sin cambiar el tamaño que se ve.
const hit = "relative after:absolute after:-inset-1.5 after:content-['']"
const card = 'rounded-2xl border border-[#EFE7DB] bg-surface'
const h2 = 'm-0 mx-1 text-lg font-bold'
const hint = 'mx-1 text-[13px] leading-[1.45] text-ink-soft'

// Ajustes (docs/mockup/Ajustes.dc.html). Cada cambio se guarda al momento.
export default function Ajustes() {
  const householdId = useHouseholdId()
  const { session } = useAuth()
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [confirmRestore, setConfirmRestore] = useState(false)
  // Los guardados van en fila, para que dos toques seguidos no lleguen desordenados.
  const queue = useRef(Promise.resolve())

  const load = useCallback(
    () =>
      Promise.all([listRules(householdId), listDefaultSlots(householdId), listDishes(householdId)]).then(
        ([rules, defaults, dishes]) => setData({ rules, defaults, dishes }),
        (e: Error) => setError(e.message),
      ),
    [householdId],
  )
  useEffect(() => void load(), [load])

  /** Cambia lo que se ve ya y guarda detrás; si falla, avisa y recarga lo guardado. */
  const save = useCallback(
    (change: (d: Data) => Data, task: () => Promise<void>) => {
      setError(null)
      setData((d) => (d ? change(d) : d))
      queue.current = queue.current.then(task).catch((e: Error) => {
        setError(e.message)
        void load()
      })
    },
    [load],
  )

  const patchRule = (rule: Rule, patch: Partial<Rule>) =>
    save(
      (d) => ({ ...d, rules: d.rules.map((r) => (r.id === rule.id ? { ...r, ...patch } : r)) }),
      () => updateRule(rule.id!, patch),
    )

  const restore = () => {
    if (!data) return
    const plan = restorePlan(data.rules, DEFAULT_RULES)
    setConfirmRestore(false)
    queue.current = queue.current
      .then(() => restoreRules(householdId, plan))
      .catch((e: Error) => setError(e.message))
      .then(() => load())
  }

  const setDefault = (weekday: number, meal: Meal, state: DefaultState) =>
    save(
      (d) => ({
        ...d,
        defaults: [
          ...d.defaults.filter((x) => !(x.weekday === weekday && x.meal === meal)),
          ...(state === 'casa' ? [] : [{ weekday, meal, status: state }]),
        ],
      }),
      () => setDefaultSlot(householdId, weekday, meal, state),
    )

  const groups = useMemo(() => (data ? groupRules(data.rules) : []), [data])
  const mainRule = data?.rules.find((r) => r.code === 'max_main_per_week')

  function exportCsv() {
    if (!data) return
    const blob = new Blob([dishesToCsv(data.dishes)], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `platos-${isoDate(new Date())}.csv`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <main className="flex flex-1 flex-col pb-8">
      <PageHeader title="Ajustes" backTo="/" backLabel="Volver al inicio" />

      {error && (
        <p role="alert" className="mx-4 mt-1 rounded-[14px] bg-[#F8E1E1] px-3.5 py-3 text-sm text-[#A3132A]">
          {error}
        </p>
      )}

      {!data ? (
        !error && <p className="px-4 py-10 text-center text-sm text-ink-soft">Cargando…</p>
      ) : (
        <>
          <section className="flex flex-col gap-1.5 px-4 pt-2">
            <h2 className="m-0 text-lg font-bold">Reglas del menú</h2>
            <span className="text-[13px] leading-[1.45] text-ink-soft">
              Lo que la app tiene en cuenta al proponer la semana. Las obligatorias nunca se saltan; las demás pesan
              según su importancia.
            </span>
          </section>

          {groups.map((g) => (
            <section key={g.title} className="mx-4 mt-4 flex flex-col gap-2">
              <h3 className="m-0 mx-1 text-xs font-bold tracking-[0.7px] text-ink-soft uppercase">{g.title}</h3>
              <div className={`${card} px-3.5`}>
                {g.items.map((item, i) => (
                  <RuleRow key={item.rule.id} item={item} first={i === 0} onPatch={(p) => patchRule(item.rule, p)} />
                ))}
              </div>
            </section>
          ))}

          {confirmRestore ? (
            <div className={`${card} mx-4 mt-3 flex flex-col gap-3 p-4`}>
              <p className="m-0 text-sm leading-[1.45]">
                Las reglas y el límite por ingrediente vuelven a los valores con los que empezó la app. Vuestros cambios
                se pierden.
              </p>
              <div className="flex gap-2">
                <button onClick={restore} className="h-11 flex-1 rounded-full bg-accent text-sm font-semibold text-white">
                  Restaurar
                </button>
                <button
                  onClick={() => setConfirmRestore(false)}
                  className="h-11 flex-1 rounded-full border border-[#E2D8CA] bg-surface text-sm font-semibold"
                >
                  Cancelar
                </button>
              </div>
            </div>
          ) : (
            <button
              onClick={() => setConfirmRestore(true)}
              className="mx-4 mt-3 flex min-h-11 items-center gap-2 self-start px-1 text-sm font-semibold text-ink-soft"
            >
              <RefreshIcon size={18} />
              Restaurar valores por defecto
            </button>
          )}

          {mainRule && (
            <IngredientLimits
              rule={mainRule}
              mains={data.dishes.filter((d) => d.role !== 'acompanamiento').map((d) => d.main_ingredient)}
              onChange={(limits) => patchRule(mainRule, { params: writeLimits(mainRule.params, limits) })}
            />
          )}

          <section className="mx-4 mt-6 flex flex-col gap-2">
            <h2 className={h2}>Comidas fuera fijas</h2>
            <span className={hint}>
              Se aplican a cada semana nueva (las que ya están creadas no cambian). Toca un hueco para cambiarlo: en
              casa → fuera → libre.
            </span>
            <DefaultsGrid defaults={data.defaults} onChange={setDefault} />
          </section>

          <section className="mx-4 mt-6 flex flex-col gap-2">
            <h2 className={h2}>Ideas con IA</h2>
            <div className={`${card} px-3.5`}>
              <Link to="/ajustes/gustos-ia" className="flex min-h-14 items-center gap-3">
                <BulbIcon size={20} className="shrink-0 text-ink-soft" />
                <span className="flex flex-1 flex-col">
                  <span className="text-[15px] font-semibold">Gustos para la IA</span>
                  <span className="text-[12.5px] text-ink-soft">Lo que no os gusta, alergias y cómo cocináis</span>
                </span>
                <ChevronRightIcon size={18} className="text-ink-soft" />
              </Link>
            </div>
          </section>

          <section className="mx-4 mt-6 flex flex-col gap-2">
            <h2 className={h2}>Datos</h2>
            <div className={`${card} px-3.5`}>
              <Link to="/platos/importar" className="flex min-h-14 items-center gap-3">
                <UploadIcon size={20} className="shrink-0 text-ink-soft" />
                <span className="flex flex-1 flex-col">
                  <span className="text-[15px] font-semibold">Importar platos desde CSV</span>
                  <span className="text-[12.5px] text-ink-soft">Añade o actualiza platos por nombre</span>
                </span>
                <ChevronRightIcon size={18} className="text-ink-soft" />
              </Link>
              <Link to="/ajustes/importar-recetas" className="flex min-h-14 items-center gap-3 border-t border-[#EFE7DB]">
                <UploadIcon size={20} className="shrink-0 text-ink-soft" />
                <span className="flex flex-1 flex-col">
                  <span className="text-[15px] font-semibold">Importar recetas desde CSV</span>
                  <span className="text-[12.5px] text-ink-soft">Ingredientes y cantidades de cada plato</span>
                </span>
                <ChevronRightIcon size={18} className="text-ink-soft" />
              </Link>
              <button onClick={exportCsv} className="flex min-h-14 w-full items-center gap-3 border-t border-[#EFE7DB] text-left">
                <UploadIcon size={20} className="shrink-0 rotate-180 text-ink-soft" />
                <span className="flex flex-1 flex-col">
                  <span className="text-[15px] font-semibold">Exportar platos a CSV</span>
                  <span className="text-[12.5px] text-ink-soft">Copia de seguridad de vuestra lista</span>
                </span>
              </button>
            </div>
          </section>

          <section className="mx-4 mt-6 flex flex-col gap-2">
            <h2 className={h2}>Cuenta</h2>
            <div className={`${card} px-3.5 py-1`}>
              <div className="flex min-h-12 items-center justify-between gap-2">
                <span className="text-sm text-ink-soft">Has entrado como</span>
                <span className="truncate text-sm font-semibold">{session?.user.email}</span>
              </div>
              <button
                onClick={() => void signOut()}
                className="min-h-12 w-full border-t border-[#EFE7DB] text-left text-[15px] font-bold text-[#A3132A]"
              >
                Cerrar sesión
              </button>
            </div>
          </section>
        </>
      )}
    </main>
  )
}

function RuleRow({ item, first, onPatch }: { item: RuleItem; first: boolean; onPatch: (p: Partial<Rule>) => void }) {
  const { rule, value } = item
  return (
    <div
      className={`flex flex-col gap-2.5 py-3 ${first ? '' : 'border-t border-[#EFE7DB]'} ${rule.active ? '' : 'opacity-55'}`}
    >
      <div className="flex items-center gap-2.5">
        <button
          role="switch"
          aria-checked={rule.active}
          aria-label={item.name}
          onClick={() => onPatch({ active: !rule.active })}
          className={`${hit} flex h-[26px] w-11 shrink-0 rounded-full p-[3px] ${rule.active ? 'justify-end bg-accent' : 'justify-start bg-[#CFC5B8]'}`}
        >
          <span className="block h-5 w-5 rounded-full bg-white" />
        </button>
        <span className="min-w-0 flex-1 text-[15px] leading-[1.3] font-semibold">{item.name}</span>
        {value && (
          <div className="flex shrink-0 items-center gap-1">
            <StepButton label={`Bajar ${item.name}`} disabled={value.n <= value.min} onClick={() => onPatch({ params: stepValue(item, -1)! })}>
              −
            </StepButton>
            <span className="min-w-11 text-center text-sm leading-[1.15] font-bold">
              {value.n}
              <span className="block text-[10.5px] font-semibold text-ink-soft">{value.unit}</span>
            </span>
            <StepButton label={`Subir ${item.name}`} disabled={value.n >= value.max} onClick={() => onPatch({ params: stepValue(item, 1)! })}>
              +
            </StepButton>
          </div>
        )}
      </div>
      {item.hard ? (
        <div className="ml-[54px] flex items-center gap-1.5 text-xs font-semibold text-ink-soft">
          <LockIcon size={14} />
          {rule.code === 'max_main_per_week' ? 'Obligatoria · se ajusta más abajo' : 'Obligatoria'}
        </div>
      ) : (
        <div className="ml-[54px] flex items-center gap-2">
          <span className="text-xs text-ink-soft">Importancia</span>
          <div role="group" aria-label={`Importancia de ${item.name}`} className="grid w-[186px] grid-cols-3 gap-0.5 rounded-[10px] bg-[#F3EDE4] p-[3px]">
            {IMPORTANCE.map((imp) => {
              const on = imp.label === item.importance
              return (
                <button
                  key={imp.label}
                  aria-pressed={on}
                  onClick={() => rule.weight !== imp.weight && onPatch({ weight: imp.weight })}
                  className={`${hit} h-7 rounded-lg text-xs ${on ? 'bg-white font-bold text-ink' : 'font-semibold text-ink-soft'}`}
                >
                  {imp.label}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

function StepButton({ label, disabled, onClick, children }: { label: string; disabled: boolean; onClick: () => void; children: string }) {
  return (
    <button
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`${hit} h-8 w-8 rounded-[10px] border border-[#E2D8CA] bg-surface text-lg font-semibold text-[#4A3F37] disabled:opacity-40`}
    >
      {children}
    </button>
  )
}

function LimitSelect({ value, label, onChange, muted }: { value: number | null; label: string; onChange: (v: number | null) => void; muted?: boolean }) {
  const options = LIMIT_OPTIONS.includes(value) ? LIMIT_OPTIONS : [...LIMIT_OPTIONS, value]
  return (
    <select
      aria-label={label}
      value={value === null ? 'null' : String(value)}
      onChange={(e) => onChange(e.target.value === 'null' ? null : Number(e.target.value))}
      className={`h-11 rounded-[10px] border border-[#E2D8CA] px-3 text-base font-bold text-ink ${muted ? 'bg-bg' : 'bg-surface'}`}
    >
      {options.map((o) => (
        <option key={String(o)} value={o === null ? 'null' : String(o)}>
          {limitLabel(o)}
        </option>
      ))}
    </select>
  )
}

function IngredientLimits({ rule, mains, onChange }: { rule: Rule; mains: string[]; onChange: (l: Limits) => void }) {
  const limits = readLimits(rule.params)
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const listId = useId()
  const suggestions = limitSuggestions(mains, limits)

  function add() {
    const next = addLimit(limits, name)
    if (!next) {
      setProblem(name.trim() ? 'Ese ingrediente ya está en la lista.' : 'Escribe un ingrediente.')
      return
    }
    onChange(next)
    setName('')
    setProblem(null)
    setAdding(false)
  }

  return (
    <section id="ingredientes" className="mx-4 mt-6 flex flex-col gap-2">
      <h2 className={h2}>Límite por ingrediente</h2>
      <span className={hint}>Veces por semana que puede salir cada ingrediente principal.</span>
      <div className={`${card} mt-1 px-3.5 py-1`}>
        <div className="flex items-center gap-2.5 py-2">
          <span className="flex-1 text-[15px] font-semibold">Cualquier otro</span>
          <LimitSelect
            muted
            label="Límite de cualquier otro ingrediente"
            value={limits.fallback}
            onChange={(v) => onChange({ ...limits, fallback: v })}
          />
          <span className="w-11" />
        </div>
        {limits.rows.map((row) => (
          <div key={row.name} className="flex items-center gap-2.5 border-t border-[#EFE7DB] py-1.5">
            <span className="min-w-0 flex-1 text-[15px] font-semibold">{capitalize(row.name)}</span>
            <LimitSelect
              label={`Límite de ${row.name}`}
              value={row.max}
              onChange={(v) => onChange({ ...limits, rows: limits.rows.map((r) => (r.name === row.name ? { ...r, max: v } : r)) })}
            />
            <button
              aria-label={`Quitar ${row.name}`}
              onClick={() => onChange({ ...limits, rows: limits.rows.filter((r) => r.name !== row.name) })}
              className="flex h-11 w-11 items-center justify-center rounded-[10px] text-[#9A8E85]"
            >
              <CloseIcon size={18} />
            </button>
          </div>
        ))}
        {adding ? (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              add()
            }}
            className="flex flex-col gap-2 border-t border-[#EFE7DB] py-2.5"
          >
            <div className="flex gap-2">
              <input
                autoFocus
                list={listId}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ingrediente principal"
                aria-label="Ingrediente principal"
                className="h-11 min-w-0 flex-1 rounded-[10px] border border-[#E2D8CA] bg-surface px-3 text-base outline-none focus:border-accent"
              />
              <datalist id={listId}>
                {suggestions.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
              <button type="submit" className="h-11 rounded-[10px] bg-accent px-4 text-sm font-semibold text-white">
                Añadir
              </button>
            </div>
            {problem && <span className="text-[13px] text-[#A3132A]">{problem}</span>}
            <span className="text-[12.5px] text-ink-soft">Empieza con 2 veces por semana; luego lo cambias en su fila.</span>
            <button type="button" onClick={() => setAdding(false)} className="min-h-11 self-start text-sm font-semibold text-ink-soft">
              Cancelar
            </button>
          </form>
        ) : (
          <button
            onClick={() => setAdding(true)}
            className="mt-1 mb-1.5 flex min-h-11 items-center gap-2 text-sm font-bold text-accent"
          >
            <PlusIcon size={18} />
            Añadir ingrediente
          </button>
        )}
      </div>
    </section>
  )
}

const CELL: Record<DefaultState, { text: string; cls: string; name: string }> = {
  casa: { text: '', cls: 'border border-[#E2D8CA] bg-white', name: 'en casa' },
  fuera: { text: 'Fuera', cls: 'border-[1.5px] border-dashed border-[#CFC5B8] bg-white', name: 'fuera' },
  libre: { text: '—', cls: 'border border-[#EFE7DB] bg-[#EFE7DB]', name: 'libre' },
}

function DefaultsGrid({ defaults, onChange }: { defaults: DefaultSlot[]; onChange: (weekday: number, meal: Meal, s: DefaultState) => void }) {
  const rows = defaultGrid(defaults)
  const cols = 'grid grid-cols-[58px_repeat(7,minmax(0,1fr))] items-center gap-1.5'
  return (
    <div className={`${card} mt-1 flex flex-col gap-2 px-3.5 py-4`}>
      <div className={cols}>
        <span />
        {['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((d) => (
          <span key={d} className="text-center text-xs font-bold text-ink-soft">
            {d}
          </span>
        ))}
      </div>
      {rows.map((cells, r) => {
        const meal: Meal = r === 0 ? 'comida' : 'cena'
        return (
          <div key={meal} className={cols}>
            <span className="text-[11px] font-bold tracking-[0.5px] text-ink-soft uppercase">{meal}</span>
            {cells.map((s, i) => (
              <button
                key={i}
                aria-label={`${capitalize(meal)} del ${DAYS[i]}: ${CELL[s].name}`}
                onClick={() => onChange(i + 1, meal, nextDefault(s))}
                className={`box-border h-11 rounded-[10px] p-0 text-[10.5px] font-bold text-ink-soft ${CELL[s].cls}`}
              >
                {CELL[s].text}
              </button>
            ))}
          </div>
        )
      })}
      <div className="mt-1.5 flex gap-3.5 text-xs text-[#4A3F37]">
        {(['casa', 'fuera', 'libre'] as const).map((s) => (
          <span key={s} className="flex items-center gap-1.5">
            <span className={`box-border h-3.5 w-3.5 rounded ${CELL[s].cls}`} />
            {capitalize(CELL[s].name)}
          </span>
        ))}
      </div>
    </div>
  )
}
