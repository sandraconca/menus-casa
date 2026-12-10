// «Añadir ingrediente» del editor del plato (docs/mockup/cuaderno/AnadirIngrediente.dc.html): busca entre los
// ingredientes del hogar o crea uno nuevo, y pide la cantidad para las raciones del plato.
import { useEffect, useMemo, useState } from 'react'
import { createIngredient } from '../lib/ingredients'
import { SECTIONS, UNITS, ingredientKey, parseQuantity, type Ingredient, type Section, type Unit } from '../lib/recipes'
import { HandBox, Washi, primaryButtonClass } from './Cuaderno'
import { CloseIcon, PlusIcon, SearchIcon } from './icons'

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
      <button aria-label="Cerrar" onClick={onClose} className="no-press anim-fade absolute inset-0 bg-scrim" />
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Añadir ingrediente"
        className="anim-sheet paper absolute inset-x-0 bottom-0 mx-auto flex h-[680px] max-h-[92dvh] max-w-[600px] flex-col rounded-t-sheet px-4 pt-4 pb-[max(24px,env(safe-area-inset-bottom))]"
      >
        <Washi width={80} rotate={-2} className="-top-[10px] h-[22px]" />
        <div className="flex items-center justify-between">
          <h1 className="m-0 px-1 font-display text-[30px] leading-[1.15] font-semibold text-tomato">Añadir ingrediente</h1>
          <button onClick={onClose} aria-label="Cerrar" className="-mr-2 flex h-11 w-11 items-center justify-center rounded-full text-pencil">
            <CloseIcon size={22} />
          </button>
        </div>

        <label className="mt-2.5 flex min-h-[50px] shrink-0 items-center gap-2.5 rounded-[14px] border-[1.5px] border-chip-line bg-white px-3.5 text-pencil focus-within:border-tomato">
          <SearchIcon size={20} className="shrink-0" />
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
            className="min-w-0 flex-1 border-none bg-transparent text-base font-semibold text-ink outline-none placeholder:text-ink-soft"
          />
        </label>

        <div className="-mx-4 flex min-h-0 flex-1 flex-col overflow-y-auto px-4">
          {results.length > 0 && (
            <>
              <h2 className="m-0 mt-3.5 mb-2 px-1 font-display text-[17px] font-semibold text-ink">Ingredientes que ya tenéis</h2>
              <ul className="m-0 list-none overflow-hidden rounded-note bg-note p-0 shadow-note">
                {results.map((i, n) => {
                  const on = selected?.id === i.id
                  const count = uses.get(i.id) ?? 0
                  return (
                    <li key={i.id} className={n ? 'border-t-[1.5px] border-dashed border-rule' : ''}>
                      <button
                        type="button"
                        aria-pressed={on}
                        onClick={() => pick(i)}
                        className={`flex min-h-[58px] w-full items-center gap-2.5 py-2 pr-3 pl-4 text-left ${on ? 'bg-tomato-wash' : ''}`}
                      >
                        <span className="flex flex-1 flex-col">
                          <span className="text-[15px] font-extrabold">{i.name}</span>
                          <span className="text-[12.5px] font-bold text-ink-soft">
                            {i.is_basic ? 'Básico de casa' : i.section} · {count === 1 ? 'en 1 plato' : `en ${count} platos`}
                          </span>
                        </span>
                        {on && <HandBox checked />}
                      </button>
                    </li>
                  )
                })}
              </ul>
            </>
          )}
          {key && results.length === 0 && exact && (
            <p className="mt-4 text-center text-[14px] font-bold text-ink-soft">«{exact.name}» ya está en el plato.</p>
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
              className={`mt-3 flex min-h-12 shrink-0 items-center justify-center gap-1.5 rounded-[16px] border-[1.5px] border-dashed px-3 text-left text-[14px] font-extrabold ${
                creating ? 'border-tomato bg-tomato-wash text-tomato-ink' : 'border-ink-line text-pencil'
              }`}
            >
              <PlusIcon size={16} className="shrink-0" />
              Crear «{query.trim()}» como ingrediente nuevo
            </button>
          )}
          {creating && (
            <div className="mt-3 flex flex-col gap-2.5">
              <label className="flex flex-col gap-1.5 px-1 font-display text-[15px] font-semibold text-ink">
                Sección del súper
                <select
                  value={section}
                  onChange={(e) => setSection(e.target.value as Section)}
                  className="min-h-[50px] rounded-[14px] border-[1.5px] border-chip-line bg-white px-3 font-sans text-base font-bold text-ink"
                >
                  {SECTIONS.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              <label className="relative flex min-h-11 items-center gap-1 text-[14.5px] font-extrabold text-ink has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-tomato">
                <span className="flex h-11 w-11 items-center justify-center">
                  <HandBox checked={basic} />
                </span>
                <input
                  type="checkbox"
                  checked={basic}
                  onChange={(e) => {
                    setBasic(e.target.checked)
                    if (e.target.checked) setUnit(null)
                  }}
                  className="absolute h-px w-px opacity-0"
                />
                Básico de casa (sal, aceite, especias…)
              </label>
            </div>
          )}
        </div>

        <div className="mt-3 flex shrink-0 flex-col gap-2.5 rounded-note bg-note p-3.5 shadow-note">
          <span className="font-hand text-[20px] leading-none font-bold text-pencil">
            {name ? `${name.toLowerCase()}, para ${servings}` : `cantidad para ${servings}`}
          </span>
          <div className="flex gap-2">
            <input
              aria-label="Cantidad"
              inputMode="decimal"
              value={unit === null ? '' : qty}
              disabled={unit === null}
              onChange={(e) => setQty(e.target.value)}
              placeholder={unit === null ? '—' : ''}
              className="min-h-[50px] w-[88px] min-w-0 rounded-[14px] border-[1.5px] border-chip-line bg-white px-3 text-base font-bold text-ink outline-none focus:border-tomato disabled:bg-rail"
            />
            <div role="group" aria-label="Unidad" className="grid flex-1 grid-cols-4 gap-1 rounded-[14px] bg-rail p-[3px]">
              {UNIT_CHOICES.map((u) => {
                const on = unit === u.value
                return (
                  <button
                    key={u.label}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setUnit(u.value)}
                    className={`min-h-11 rounded-[11px] p-0 text-[13.5px] font-extrabold ${on ? 'bg-note text-ink shadow-soft' : 'text-chip-ink'}`}
                  >
                    {u.label}
                  </button>
                )
              })}
            </div>
          </div>
          {error && (
            <p role="alert" className="m-0 text-[13.5px] font-bold text-tomato-ink">
              {error}
            </p>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => void add()}
            className={`${primaryButtonClass} min-h-12 text-[15px] disabled:opacity-60`}
          >
            {busy ? 'Añadiendo…' : 'Añadir al plato'}
          </button>
        </div>
      </section>
    </div>
  )
}
