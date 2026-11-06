// «Añadir ingrediente» del editor del plato (docs/mockup/AnadirIngrediente.dc.html): busca entre los
// ingredientes del hogar o crea uno nuevo, y pide la cantidad para las raciones del plato.
import { useEffect, useMemo, useState } from 'react'
import { createIngredient } from '../lib/ingredients'
import { SECTIONS, UNITS, ingredientKey, parseQuantity, type Ingredient, type Section, type Unit } from '../lib/recipes'
import { CheckIcon, CloseIcon, PlusIcon, SearchIcon } from './icons'

type Props = {
  householdId: string
  ingredients: Ingredient[]
  /** Ingredientes que ya están en el plato: no se ofrecen. */
  exclude: Set<string>
  uses: Map<string, number>
  servings: number
  onAdd: (ingredient: Ingredient, qty: string, unit: Unit | null) => void
  onClose: () => void
}

const UNIT_CHOICES: { value: Unit | null; label: string }[] = [...UNITS.map((u) => ({ value: u, label: u })), { value: null, label: 'al gusto' }]

export default function AddIngredientSheet({ householdId, ingredients, exclude, uses, servings, onAdd, onClose }: Props) {
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<Ingredient | null>(null)
  const [creating, setCreating] = useState(false)
  const [section, setSection] = useState<Section>('Otros')
  const [basic, setBasic] = useState(false)
  const [qty, setQty] = useState('')
  const [unit, setUnit] = useState<Unit | null>('g')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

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

  const key = ingredientKey(query)
  const results = useMemo(
    () => (key ? ingredients.filter((i) => !exclude.has(i.id) && i.name_norm.includes(key)).slice(0, 6) : []),
    [ingredients, exclude, key],
  )
  const exact = ingredients.find((i) => i.name_norm === key)
  const name = selected?.name ?? (creating ? query.trim() : '')

  function pick(i: Ingredient) {
    setSelected(i)
    setCreating(false)
    setError(null)
    if (i.is_basic) setUnit(null)
  }

  async function add() {
    if (!selected && !creating) return setError('Elige un ingrediente o créalo.')
    if (unit !== null && parseQuantity(qty) === null) return setError('Escribe la cantidad (mayor que 0, con coma decimal) o elige «al gusto».')
    setBusy(true)
    try {
      const ingredient = selected ?? (await createIngredient(householdId, { name: query, section, is_basic: basic }))
      onAdd(ingredient, unit === null ? '' : qty, unit)
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50">
      <button aria-label="Cerrar" onClick={onClose} className="absolute inset-0 bg-[rgba(17,24,39,0.42)]" />
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Añadir ingrediente"
        className="absolute inset-x-0 bottom-0 mx-auto flex h-[680px] max-h-[92dvh] max-w-[600px] flex-col rounded-t-3xl bg-surface px-4 pt-2.5 pb-[max(24px,env(safe-area-inset-bottom))]"
      >
        <div className="h-[5px] w-10 self-center rounded-[3px] bg-[#CFC5B8]" />
        <div className="mt-2 flex items-center justify-between">
          <h1 className="m-0 text-[22px] font-bold tracking-[-0.2px]">Añadir ingrediente</h1>
          <button onClick={onClose} aria-label="Cerrar" className="-mr-2 flex h-11 w-11 items-center justify-center rounded-xl text-ink-soft">
            <CloseIcon size={22} />
          </button>
        </div>

        <div className="mt-2 flex h-12 shrink-0 items-center gap-2.5 rounded-[14px] border-[1.5px] border-accent px-3.5 text-ink-soft">
          <SearchIcon size={18} className="shrink-0" />
          <input
            type="search"
            aria-label="Buscar ingrediente"
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setSelected(null)
              setCreating(false)
              setError(null)
            }}
            placeholder="Tomate, arroz, salmón…"
            autoComplete="off"
            className="min-w-0 flex-1 border-none bg-transparent text-base text-ink outline-none"
          />
        </div>

        <div className="-mx-4 flex min-h-0 flex-1 flex-col overflow-y-auto px-4">
          {results.length > 0 && (
            <>
              <h2 className="mt-[18px] mb-1 text-[13px] font-semibold text-ink-soft">Ingredientes que ya tenéis</h2>
              <ul className="m-0 list-none p-0">
                {results.map((i, n) => {
                  const on = selected?.id === i.id
                  const count = uses.get(i.id) ?? 0
                  return (
                    <li key={i.id} className={n ? 'border-t border-[#EFE7DB]' : ''}>
                      <button
                        type="button"
                        aria-pressed={on}
                        onClick={() => pick(i)}
                        className={`flex min-h-14 w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left ${on ? 'bg-[#FDF0EC]' : ''}`}
                      >
                        <span className="flex flex-1 flex-col gap-0.5">
                          <span className="text-[15px] font-semibold">{i.name}</span>
                          <span className="text-[12.5px] text-ink-soft">
                            {i.is_basic ? 'Básico de casa' : i.section} · {count === 1 ? 'en 1 plato' : `en ${count} platos`}
                          </span>
                        </span>
                        {on && <CheckIcon size={20} className="text-accent" />}
                      </button>
                    </li>
                  )
                })}
              </ul>
            </>
          )}
          {key && results.length === 0 && exact && (
            <p className="mt-4 text-sm text-ink-soft">«{exact.name}» ya está en el plato.</p>
          )}

          {key && !exact && (
            <button
              type="button"
              aria-pressed={creating}
              onClick={() => {
                setCreating(true)
                setSelected(null)
                setError(null)
              }}
              className={`mt-1.5 flex min-h-[52px] shrink-0 items-center gap-2 rounded-xl border-[1.5px] border-dashed px-3 text-left text-sm font-semibold ${
                creating ? 'border-accent bg-[#FDF0EC] text-ink' : 'border-[#CFC5B8] text-[#4A3F37]'
              }`}
            >
              <PlusIcon size={16} className="shrink-0" />
              Crear «{query.trim()}» como ingrediente nuevo
            </button>
          )}
          {creating && (
            <div className="mt-3 flex flex-col gap-2.5">
              <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-[#4A3F37]">
                Sección del súper
                <select
                  value={section}
                  onChange={(e) => setSection(e.target.value as Section)}
                  className="h-11 rounded-xl border border-[#E2D8CA] bg-surface px-3 text-[15px] font-semibold text-ink"
                >
                  {SECTIONS.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              <label className="flex min-h-11 items-center gap-2.5 text-sm font-semibold text-[#4A3F37]">
                <input
                  type="checkbox"
                  checked={basic}
                  onChange={(e) => {
                    setBasic(e.target.checked)
                    if (e.target.checked) setUnit(null)
                  }}
                  className="h-5 w-5 accent-accent"
                />
                Básico de casa (sal, aceite, especias…)
              </label>
            </div>
          )}
        </div>

        <div className="flex shrink-0 flex-col gap-2.5 border-t border-[#EFE7DB] pt-3.5">
          <span className="text-[13px] font-semibold text-[#4A3F37]">
            {name ? `Cantidad de ${name.toLowerCase()} para ${servings}` : `Cantidad para ${servings}`}
          </span>
          <div className="flex gap-2">
            <input
              aria-label="Cantidad"
              inputMode="decimal"
              value={unit === null ? '' : qty}
              disabled={unit === null}
              onChange={(e) => setQty(e.target.value)}
              placeholder={unit === null ? '—' : ''}
              className="h-12 min-w-0 flex-1 rounded-xl border border-[#E2D8CA] px-3 text-base font-bold text-ink outline-none disabled:bg-[#FBF4E4]"
            />
            <div role="group" aria-label="Unidad" className="grid w-[200px] grid-cols-4 gap-0.5 rounded-xl bg-[#F3EDE4] p-[3px]">
              {UNIT_CHOICES.map((u) => {
                const on = unit === u.value
                return (
                  <button
                    key={u.label}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setUnit(u.value)}
                    className={`h-[42px] rounded-[9px] p-0 ${u.value ? 'text-[13px]' : 'text-[11.5px]'} ${
                      on ? 'bg-surface font-bold text-ink shadow-sm' : 'font-semibold text-ink-soft'
                    }`}
                  >
                    {u.label}
                  </button>
                )
              })}
            </div>
          </div>
          {error && (
            <p role="alert" className="m-0 text-[13px] font-medium text-[#A3132A]">
              {error}
            </p>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => void add()}
            className="h-[52px] rounded-2xl bg-accent text-[15px] font-bold text-white disabled:opacity-60"
          >
            {busy ? 'Añadiendo…' : 'Añadir al plato'}
          </button>
        </div>
      </section>
    </div>
  )
}
