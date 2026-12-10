import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { InfoButton, SwitchTrack, primaryButtonClass, secondaryButtonClass } from '../components/Cuaderno'
import Icon, { type IconName } from '../components/Icon'
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon, PlusIcon, RefreshIcon, UploadIcon } from '../components/icons'
import { DEFAULT_RULES, type Meal, type Rule } from '../generator'
import { IS_DEMO } from '../demo/flag'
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
  type RuleGroup,
  type RuleItem,
} from '../lib/settings'
import { isoDate, type DefaultSlot } from '../lib/week'

type Data = { rules: Rule[]; defaults: DefaultSlot[]; dishes: Dish[] }

const DAYS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo']
// Amplía la zona táctil a 44 px sin cambiar el tamaño que se ve.
const hit = "relative after:absolute after:-inset-1.5 after:content-['']"
const card = 'rounded-note bg-note shadow-note'
const dashed = 'border-t-[1.5px] border-dashed border-rule'
const h2 = 'm-0 pl-1 font-display text-[22px] font-semibold'
const GROUP_ICON: Record<RuleGroup, IconName> = {
  Proteínas: 'pescado',
  Variedad: 'platos',
  'Verdura y ligereza': 'verdura',
  Premios: 'historial',
  Otras: 'equilibrio',
}

/** Título de sección con su botón (i) a la derecha. */
function Heading({ title, info, infoLabel, big }: { title: string; info: string; infoLabel: string; big?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <h2 className={big ? 'm-0 pl-1 font-display text-[24px] font-semibold' : h2}>{title}</h2>
      <InfoButton label={infoLabel} title={title}>
        {info}
      </InfoButton>
    </div>
  )
}

// Ajustes (docs/mockup/cuaderno/Ajustes.dc.html). Cada cambio se guarda al momento.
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
      <header className="flex items-center gap-2.5 px-4 pt-[max(20px,env(safe-area-inset-top))]">
        <Link to="/" aria-label="Volver al inicio" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-note text-ink shadow-soft">
          <ChevronLeftIcon size={20} />
        </Link>
        <h1 className="m-0 font-display text-[32px] leading-[1.15] font-semibold text-tomato">Ajustes</h1>
      </header>

      {error && (
        <p role="alert" className="mx-4 mt-3 rounded-[14px] bg-tomato-tint px-3.5 py-3 text-[14px] font-bold text-tomato-ink">
          {error}
        </p>
      )}

      {!data ? (
        !error && <p className="px-4 py-10 text-center font-hand text-[22px] font-semibold text-pencil">Cargando…</p>
      ) : (
        <>
          <div className="mx-5 mt-[22px]">
            <Heading
              big
              title="Reglas del menú"
              infoLabel="Cómo funcionan las reglas"
              info="Lo que la app tiene en cuenta al proponer la semana. Las obligatorias nunca se saltan; las demás pesan según su importancia."
            />
          </div>

          {groups.map((g) => (
            <section key={g.title} className="mx-4 mt-2 mb-2.5">
              <h3 className="m-0 mb-2 ml-1 flex items-center gap-1.5 font-display text-[18px] font-semibold">
                <Icon name={GROUP_ICON[g.title]} size={34} />
                {g.title}
              </h3>
              <div className={`${card} overflow-hidden`}>
                {g.items.map((item, i) => (
                  <RuleRow key={item.rule.id} item={item} first={i === 0} onPatch={(p) => patchRule(item.rule, p)} />
                ))}
              </div>
            </section>
          ))}

          {confirmRestore ? (
            <div className="mx-4 mt-3 flex flex-col gap-3 rounded-note bg-notice p-4 text-notice-ink">
              <p className="m-0 text-[14.5px] leading-[1.45] font-semibold">
                Las reglas y el límite por ingrediente vuelven a los valores con los que empezó la app. Vuestros cambios
                se pierden.
              </p>
              <div className="flex gap-2">
                <button onClick={restore} className={`${primaryButtonClass} flex-1`}>
                  Restaurar
                </button>
                <button
                  onClick={() => setConfirmRestore(false)}
                  className={`${secondaryButtonClass} flex-1`}
                >
                  Cancelar
                </button>
              </div>
            </div>
          ) : (
            <div className="mx-4 mt-1 flex justify-center">
              <button onClick={() => setConfirmRestore(true)} className={secondaryButtonClass}>
                <RefreshIcon size={18} />
                Restaurar valores por defecto
              </button>
            </div>
          )}

          {mainRule && (
            <IngredientLimits
              rule={mainRule}
              mains={data.dishes.filter((d) => d.role !== 'acompanamiento').map((d) => d.main_ingredient)}
              onChange={(limits) => patchRule(mainRule, { params: writeLimits(mainRule.params, limits) })}
            />
          )}

          <section className="mx-4 mt-7 flex flex-col">
            <Heading
              title="Comidas fuera fijas"
              infoLabel="Cómo se usan las comidas fuera"
              info="Se aplican a cada semana nueva (las que ya están creadas no cambian). Toca un hueco para cambiarlo: en casa → fuera → libre."
            />
            <DefaultsGrid defaults={data.defaults} onChange={setDefault} />
          </section>

          <section className="mx-4 mt-7 flex flex-col gap-2.5">
            <h2 className={h2}>Ideas con IA</h2>
            <div className={`${card} overflow-hidden`}>
              <Link to="/ajustes/gustos-ia" className="flex min-h-[60px] items-center gap-2.5 pr-4 pl-2.5">
                <Icon name="sugerencia" size={40} />
                <span className="flex-1 text-[15px] font-extrabold">Gustos para la IA</span>
                <ChevronRightIcon size={18} className="text-pencil" />
              </Link>
            </div>
          </section>

          <section className="mx-4 mt-7 flex flex-col gap-2.5">
            <h2 className={h2}>Datos</h2>
            <div className={`${card} overflow-hidden`}>
              <Link to="/platos/importar" className="flex min-h-[60px] w-full items-center gap-3 px-4 text-left">
                <UploadIcon size={18} className="shrink-0 text-pencil" />
                <span className="flex-1 text-[15px] font-extrabold">Importar platos (CSV)</span>
                <ChevronRightIcon size={18} className="text-pencil" />
              </Link>
              <Link to="/ajustes/importar-recetas" className={`flex min-h-[60px] w-full items-center gap-3 px-4 text-left ${dashed}`}>
                <UploadIcon size={18} className="shrink-0 text-pencil" />
                <span className="flex-1 text-[15px] font-extrabold">Importar recetas (CSV)</span>
                <ChevronRightIcon size={18} className="text-pencil" />
              </Link>
              <button onClick={exportCsv} className={`flex min-h-[60px] w-full items-center gap-3 px-4 text-left ${dashed}`}>
                <UploadIcon size={18} className="shrink-0 rotate-180 text-pencil" />
                <span className="flex-1 text-[15px] font-extrabold">Exportar platos (CSV)</span>
              </button>
            </div>
          </section>

          <section className="mx-4 mt-7 flex flex-col gap-2.5">
            <h2 className={h2}>Cuenta</h2>
            <div className={`${card} flex items-center gap-2.5 px-4 py-3.5`}>
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="font-hand text-[18px] leading-none font-bold text-pencil">has entrado como</span>
                <span className="truncate text-[15px] font-extrabold">{session?.user.email}</span>
              </div>
              <button
                onClick={() => void signOut()}
                className="min-h-11 shrink-0 rounded-full border-[1.5px] border-chip-line px-3.5 text-[13.5px] font-extrabold text-chip-ink"
              >
                {IS_DEMO ? 'Restablecer la demo' : 'Cerrar sesión'}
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
      className={`flex flex-col gap-2 pt-2.5 pr-3 pb-3 pl-3.5 ${first ? '' : dashed} ${rule.active ? '' : 'opacity-55'}`}
    >
      <div className="flex min-h-11 items-center gap-2.5">
        <button
          role="switch"
          aria-checked={rule.active}
          aria-label={item.name}
          onClick={() => onPatch({ active: !rule.active })}
          className="flex h-11 w-[50px] shrink-0 items-center"
        >
          <SwitchTrack on={rule.active} />
        </button>
        <span className="min-w-0 flex-1 text-[15px] leading-[1.25] font-extrabold">{item.name}</span>
        {value && (
          <div className="flex shrink-0 items-center">
            <StepButton label={`Bajar ${item.name}`} disabled={value.n <= value.min} onClick={() => onPatch({ params: stepValue(item, -1)! })}>
              −
            </StepButton>
            <span className="flex min-w-11 flex-col items-center leading-none">
              <span className="font-hand text-[24px] font-bold text-ink">{value.n}</span>
              <span className="text-[12.5px] font-bold text-ink-soft">{value.unit}</span>
            </span>
            <StepButton label={`Subir ${item.name}`} disabled={value.n >= value.max} onClick={() => onPatch({ params: stepValue(item, 1)! })}>
              +
            </StepButton>
          </div>
        )}
      </div>
      {item.hard ? (
        <span className="pl-[60px] font-hand text-[18px] font-bold text-tomato">
          {rule.code === 'max_main_per_week' ? 'siempre se cumple · se ajusta más abajo' : 'siempre se cumple'}
        </span>
      ) : (
        <div className="flex items-center gap-2.5 pl-[60px]">
          <span className="font-hand text-[18px] font-bold text-pencil">importa</span>
          <div role="group" aria-label={`Importancia de ${item.name}`} className="grid flex-1 grid-cols-3 gap-[3px] rounded-[14px] bg-rail p-[3px]">
            {IMPORTANCE.map((imp) => {
              const on = imp.label === item.importance
              return (
                <button
                  key={imp.label}
                  aria-pressed={on}
                  onClick={() => rule.weight !== imp.weight && onPatch({ weight: imp.weight })}
                  className={`${hit} min-h-9 rounded-[11px] text-[13px] font-extrabold ${on ? 'bg-note text-ink shadow-soft' : 'text-ink-soft'}`}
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
      className="h-11 w-9 p-0 text-[20px] font-extrabold text-pencil disabled:opacity-40"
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
      className={`min-h-10 rounded-[12px] border-0 bg-rail px-3 text-base font-extrabold text-ink ${muted ? 'text-ink-soft' : ''}`}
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
    <section id="ingredientes" className="mx-4 mt-7 flex flex-col">
      <Heading
        title="Límite por ingrediente"
        infoLabel="Qué es el límite por ingrediente"
        info="Veces por semana que puede salir cada ingrediente principal. Uno nuevo empieza con 2 veces por semana; luego lo cambias en su fila."
      />
      <div className={`${card} mt-1.5 overflow-hidden`}>
        <div className="flex min-h-[54px] items-center gap-2 pr-1.5 pl-4">
          <span className="flex-1 text-[15px] font-extrabold">Cualquier otro</span>
          <LimitSelect
            muted
            label="Límite de cualquier otro ingrediente"
            value={limits.fallback}
            onChange={(v) => onChange({ ...limits, fallback: v })}
          />
          <span className="w-10" />
        </div>
        {limits.rows.map((row) => (
          <div key={row.name} className={`flex min-h-[54px] items-center gap-2 pr-1.5 pl-4 ${dashed}`}>
            <span className="min-w-0 flex-1 text-[15px] font-extrabold">{capitalize(row.name)}</span>
            <LimitSelect
              label={`Límite de ${row.name}`}
              value={row.max}
              onChange={(v) => onChange({ ...limits, rows: limits.rows.map((r) => (r.name === row.name ? { ...r, max: v } : r)) })}
            />
            <button
              aria-label={`Quitar ${row.name}`}
              onClick={() => onChange({ ...limits, rows: limits.rows.filter((r) => r.name !== row.name) })}
              className="flex h-11 w-10 items-center justify-center text-ink-faint"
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
            className={`flex flex-col gap-2 px-4 py-3 ${dashed}`}
          >
            <div className="flex gap-2">
              <input
                autoFocus
                list={listId}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ingrediente principal"
                aria-label="Ingrediente principal"
                className="min-h-11 min-w-0 flex-1 rounded-[14px] border-[1.5px] border-chip-line bg-white px-3 text-base font-bold text-ink outline-none focus:border-tomato"
              />
              <datalist id={listId}>
                {suggestions.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
              <button type="submit" className={`${primaryButtonClass} min-h-11 px-4`}>
                Añadir
              </button>
            </div>
            {problem && <span className="text-[13.5px] font-bold text-tomato-ink">{problem}</span>}
            <button type="button" onClick={() => setAdding(false)} className="min-h-11 self-start text-[14px] font-extrabold text-pencil">
              Cancelar
            </button>
          </form>
        ) : (
          <button
            onClick={() => setAdding(true)}
            className={`flex min-h-[52px] w-full items-center justify-center gap-1.5 text-[14px] font-extrabold text-pencil ${dashed}`}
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
  casa: { text: '', cls: 'border-[1.5px] border-chip-line bg-white', name: 'en casa' },
  fuera: { text: 'fuera', cls: 'border-[1.5px] border-dashed border-notice-dot bg-notice', name: 'fuera' },
  libre: { text: '—', cls: 'border-[1.5px] border-rail bg-rail', name: 'libre' },
}

function DefaultsGrid({ defaults, onChange }: { defaults: DefaultSlot[]; onChange: (weekday: number, meal: Meal, s: DefaultState) => void }) {
  const rows = defaultGrid(defaults)
  const cols = 'grid grid-cols-[54px_repeat(7,minmax(0,1fr))] items-center gap-[5px]'
  return (
    <div className={`${card} mt-1.5 flex flex-col gap-[5px] px-3 py-3.5`}>
      <div className={cols}>
        <span />
        {['l', 'm', 'x', 'j', 'v', 's', 'd'].map((d) => (
          <span key={d} className="text-center font-hand text-[18px] font-bold text-pencil">
            {d}
          </span>
        ))}
      </div>
      {rows.map((cells, r) => {
        const meal: Meal = r === 0 ? 'comida' : 'cena'
        return (
          <div key={meal} className={cols}>
            <span className="font-hand text-[18px] font-bold text-pencil">{meal}</span>
            {cells.map((s, i) => (
              <button
                key={i}
                aria-label={`${capitalize(meal)} del ${DAYS[i]}: ${CELL[s].name}`}
                onClick={() => onChange(i + 1, meal, nextDefault(s))}
                className={`box-border h-11 rounded-[12px] p-0 font-hand text-[16px] font-bold text-notice-ink ${CELL[s].cls}`}
              >
                {CELL[s].text}
              </button>
            ))}
          </div>
        )
      })}
      <div className="mt-2 flex gap-3.5 text-[12.5px] font-bold text-chip-ink">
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
