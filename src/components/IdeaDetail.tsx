// Detalle de una propuesta de la IA (docs/mockup/ia/IA_Detalle.dc.html): todo se puede corregir antes de
// «Guardar como plato». Si el nombre ya existe, se avisa como en IA_Avisos.dc.html.
import { useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { allergyHits, ideaCategory, matchIngredient, type Idea } from '../ai/ideas'
import {
  CARBS,
  CARB_LABEL,
  PROTEINS,
  normalizeName,
  type Carb,
  type Dish,
  type Effort,
  type Heaviness,
  type Preference,
  type Protein,
  type SlotFit,
  type VegLevel,
} from '../lib/catalog'
import { DuplicateNameError, saveIdea } from '../lib/ideas'
import { UNITS, parseQuantity, type Ingredient, type Unit } from '../lib/recipes'
import Icon, { type IconName } from './Icon'
import { CloseIcon, PlusIcon } from './icons'

const WASH: Record<string, string> = {
  pescado: 'var(--color-wash-pescado)', carne: 'var(--color-wash-carne)', ave: 'var(--color-wash-ave)', embutido: 'var(--color-wash-embutido)', huevo: 'var(--color-wash-huevo)',
  legumbre: 'var(--color-wash-legumbre)', verdura: 'var(--color-wash-verdura)', queso: 'var(--color-wash-queso)', otro: 'var(--color-wash-otro)',
  postre: 'var(--color-wash-postre)',
}

const PROTEIN_TEXT: Record<Protein, string> = {
  carne_blanca: 'Ave',
  carne_roja: 'Carne roja',
  procesada: 'Embutido',
  pescado_blanco: 'Pescado blanco',
  pescado_azul: 'Pescado azul',
  marisco: 'Marisco',
  huevo: 'Huevo',
  legumbre: 'Legumbre',
  lacteo: 'Queso',
  vegetal: 'Vegetal',
  ninguna: 'Ninguna',
}

type Row = { name: string; qty: string; unit: Unit | null; known: boolean }

const label = 'mx-5 mt-[18px] mb-2 font-display text-[18px] font-semibold text-ink'
const box = 'mx-4 list-none rounded-note bg-note p-0 pl-3.5 shadow-note'

type Props = {
  householdId: string
  idea: Idea
  dishes: Dish[]
  ingredients: Ingredient[]
  allergies: string[]
  onClose: () => void
  onDiscard: () => void
  /** Solo en «Importar receta»: se puede guardar como postre (fuera del menú). */
  allowDessert?: boolean
  /** Solo en «Ideas con IA»: pide más propuestas parecidas. */
  onSimilar?: () => void
  onSaved: (dishId: string) => void
}

export default function IdeaDetail({ householdId, idea, dishes, ingredients, allergies, allowDessert = false, onClose, onDiscard, onSimilar, onSaved }: Props) {
  const [draft, setDraft] = useState(idea)
  const [rows, setRows] = useState<Row[]>(() =>
    idea.ingredients.map((i) => ({
      name: i.name,
      qty: i.quantity === null ? '' : i.quantity.toLocaleString('es-ES', { maximumFractionDigits: 3, useGrouping: false }),
      unit: i.unit,
      known: matchIngredient(i.name, ingredients) !== null,
    })),
  )
  const [error, setError] = useState<string | null>(null)
  const [duplicate, setDuplicate] = useState<Dish | null>(null)
  const [busy, setBusy] = useState(false)
  const nameRef = useRef<HTMLTextAreaElement>(null)
  // Tras «Añadir paso», el cursor va al paso nuevo.
  const focusLast = useRef(false)
  const grow = (el: HTMLTextAreaElement | null) => {
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
    if (focusLast.current && el.value === '' && el === el.closest('ol')?.querySelector('li:nth-last-child(2) textarea')) {
      focusLast.current = false
      el.focus()
    }
  }
  const set = (patch: Partial<Idea>) => {
    setDraft((d) => ({ ...d, ...patch }))
    if ('name' in patch) setDuplicate(null)
  }
  const cat = ideaCategory(draft)
  const dessert = draft.role === 'postre'
  // Lo que solo sirve para el menú no se pregunta en un postre.
  const menuOnly = new Set(['Momento', 'Cuánto llena', 'Hidrato', 'Proteína', 'Verdura'])
  const hits = allergyHits({ name: draft.name, ingredients: draft.ingredients }, allergies)

  async function save() {
    setError(null)
    const name = draft.name.trim().replace(/\s+/g, ' ')
    if (name.length < 3) return setError(dessert ? 'Escribe un nombre para el postre.' : 'Escribe un nombre para el plato.')
    const existing = dishes.find((d) => normalizeName(d.name) === normalizeName(name))
    if (existing) return setDuplicate(existing)
    const parsed = rows.map((r, i) => ({
      ...draft.ingredients[i],
      quantity: r.unit === null ? null : parseQuantity(r.qty),
      unit: r.unit,
    }))
    const bad = parsed.findIndex((p, i) => rows[i].unit !== null && p.quantity === null)
    if (bad >= 0) return setError(`Revisa la cantidad de «${rows[bad].name}».`)
    setBusy(true)
    try {
      const id = await saveIdea(householdId, { ...draft, name, ingredients: parsed }, ingredients)
      onSaved(id)
    } catch (e) {
      setBusy(false)
      if (e instanceof DuplicateNameError) {
        setDuplicate({ id: '', name } as Dish)
        return
      }
      setError((e as Error).message)
    }
  }

  const classification: { label: string; options: { label: string; on: boolean; pick: () => void }[]; more?: ReactNode }[] = [
    ...(allowDessert
      ? [
          {
            label: 'Tipo',
            options: (['plato', 'postre'] as const).map((v) => ({
              label: v === 'plato' ? 'Plato' : 'Postre',
              on: draft.role === v,
              pick: () => set({ role: v }),
            })),
          },
        ]
      : []),
    {
      label: 'Momento',
      options: (['comida', 'cena', 'ambas'] as SlotFit[]).map((v) => ({
        label: { comida: 'Comida', cena: 'Cena', ambas: 'Ambas' }[v],
        on: draft.slot_fit === v,
        pick: () => set({ slot_fit: v }),
      })),
    },
    {
      label: 'Esfuerzo',
      options: (['rapido', 'normal', 'elaborado'] as Effort[]).map((v) => ({
        label: { rapido: 'Rápido', normal: 'Normal', elaborado: 'Elaborado' }[v],
        on: draft.effort === v,
        pick: () => set({ effort: v }),
      })),
    },
    {
      label: 'Cuánto llena',
      options: ([1, 2, 3] as Heaviness[]).map((v) => ({
        label: { 1: 'Ligero', 2: 'Normal', 3: 'Contundente' }[v],
        on: draft.heaviness === v,
        pick: () => set({ heaviness: v }),
      })),
    },
    { label: 'Hidrato', options: [], more: <Expandable value={draft.carb} values={CARBS} text={CARB_LABEL} onPick={(v: Carb) => set({ carb: v })} name="hidrato" /> },
    { label: 'Proteína', options: [], more: <Expandable value={draft.protein} values={PROTEINS} text={PROTEIN_TEXT} onPick={(v: Protein) => set({ protein: v })} name="proteína" /> },
    {
      label: 'Verdura',
      options: ([0, 1, 2] as VegLevel[]).map((v) => ({
        label: { 0: 'Poca', 1: 'Algo', 2: 'Mucha' }[v],
        on: draft.veg_level === v,
        pick: () => set({ veg_level: v }),
      })),
    },
    {
      label: 'Os gustará',
      options: ([1, 2, 3] as Preference[]).map((v) => ({
        label: { 1: 'Normal', 2: 'Mucho', 3: 'Favorito' }[v],
        on: draft.preference === v,
        pick: () => set({ preference: v }),
      })),
    },
  ]

  return (
    <div className="fixed inset-0 z-50">
      <button type="button" aria-label="Cerrar" onClick={onClose} className="no-press anim-fade absolute inset-0 bg-scrim" />
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="ideaNombre"
        className="anim-sheet absolute inset-x-0 top-12 bottom-0 mx-auto flex max-w-[600px] flex-col overflow-hidden rounded-t-[22px] bg-paper"
      >
        <span aria-hidden="true" className="mt-2 h-[5px] w-10 shrink-0 self-center rounded-[3px] bg-ink-line" />
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-6">
          <div className="flex items-start gap-2.5 pt-2.5 pr-2 pl-4">
            <Icon name={cat as IconName} size={48} washColor={WASH[cat]} />
            <div className="flex flex-1 flex-col gap-1 pt-2">
              <textarea
                id="ideaNombre"
                ref={nameRef}
                aria-label="Nombre del plato"
                rows={2}
                value={draft.name}
                maxLength={80}
                onChange={(e) => set({ name: e.target.value.replace(/\s+/g, ' ') })}
                className="w-full resize-none border-0 border-b border-dashed border-ink-line bg-transparent py-1 font-display text-[21px] leading-[1.2] font-semibold text-ink outline-none"
              />
            </div>
            <button type="button" onClick={onClose} aria-label="Cerrar" className="flex h-11 w-11 shrink-0 items-center justify-center text-ink-soft">
              <CloseIcon size={20} />
            </button>
          </div>

          {hits.length > 0 && (
            <p role="alert" className="mx-4 mt-3 mb-0 rounded-[14px] bg-tomato-tint px-3.5 py-2.5 text-[13px] leading-snug font-semibold text-tomato">
              Ojo: lleva {hits.join(', ').toLowerCase()}, que está en vuestras alergias. Cambiadlo antes de guardar.
            </p>
          )}

          <h2 className={label}>Clasificación</h2>
          <ul className={box}>
            {classification.filter((r) => !dessert || !menuOnly.has(r.label)).map((r, i) => (
              <li key={r.label} className={`flex min-h-[52px] items-center gap-2 py-[7px] pr-2.5 ${i ? 'border-t border-rule' : ''}`}>
                <span className="w-[92px] shrink-0 text-[14px] text-chip-ink">{r.label}</span>
                <span className="flex flex-1 flex-wrap justify-end gap-[5px]">
                  {r.more ??
                    r.options.map((o) => (
                      <OptionChip key={o.label} on={o.on} onClick={o.pick}>
                        {o.label}
                      </OptionChip>
                    ))}
                </span>
              </li>
            ))}
          </ul>

          <h2 className={label}>Ingredientes</h2>
          <ul className={box}>
            {rows.map((r, i) => (
              <li key={r.name} className={`flex min-h-12 items-center gap-2 py-1.5 pr-1.5 ${i ? 'border-t border-rule' : ''}`}>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-[14.5px] font-semibold">{r.name}</span>
                  {!r.known && <span className="text-[12.5px] text-notice-ink">Ingrediente nuevo · se creará al guardar</span>}
                </span>
                <input
                  aria-label={`Cantidad de ${r.name}`}
                  inputMode="decimal"
                  value={r.unit === null ? '' : r.qty}
                  disabled={r.unit === null}
                  placeholder={r.unit === null ? '—' : ''}
                  onChange={(e) => setRows((list) => list.map((x, k) => (k === i ? { ...x, qty: e.target.value } : x)))}
                  className="h-[34px] w-[56px] rounded-[10px] border-[1.5px] border-chip-line bg-white px-2 text-right text-[14px] text-ink tabular-nums disabled:bg-transparent"
                />
                <select
                  aria-label={`Unidad de ${r.name}`}
                  value={r.unit ?? ''}
                  onChange={(e) =>
                    setRows((list) => list.map((x, k) => (k === i ? { ...x, unit: (e.target.value || null) as Unit | null } : x)))
                  }
                  className="h-[34px] w-[72px] rounded-[10px] border-[1.5px] border-chip-line bg-white px-1.5 text-[13px] text-chip-ink"
                >
                  {UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                  <option value="">al gusto</option>
                </select>
              </li>
            ))}
          </ul>
          <p className="mx-5 mt-1.5 mb-0 text-[12.5px] text-ink-soft">Cantidades para 2 raciones.</p>

          <h2 className={label}>Cómo se hace</h2>
          <ol className="mx-4 my-0 list-none rounded-note bg-note py-1 pr-1 pl-3.5 shadow-note">
            {draft.steps.map((s, i) => (
              <li key={i} className={`flex items-start gap-2 py-1.5 ${i ? 'border-t border-rule' : ''}`}>
                <span className="mt-2.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-tomato-tint text-[12.5px] font-bold text-tomato">{i + 1}</span>
                <textarea
                  aria-label={`Paso ${i + 1}`}
                  rows={1}
                  value={s}
                  maxLength={1000}
                  ref={grow}
                  onChange={(e) => {
                    grow(e.target)
                    set({ steps: draft.steps.map((x, k) => (k === i ? e.target.value : x)) })
                  }}
                  className="min-h-11 flex-1 resize-none overflow-hidden rounded-[10px] border-[1.5px] border-transparent bg-transparent px-1.5 py-2 text-[14px] leading-[1.45] text-ink outline-none focus:border-chip-line focus:bg-white"
                />
                <button
                  type="button"
                  aria-label={`Quitar el paso ${i + 1}`}
                  onClick={() => set({ steps: draft.steps.filter((_, k) => k !== i) })}
                  className="flex h-11 w-11 shrink-0 items-center justify-center text-ink-soft"
                >
                  <CloseIcon size={16} />
                </button>
              </li>
            ))}
            <li className={draft.steps.length ? 'border-t border-rule' : ''}>
              <button
                type="button"
                onClick={() => {
                  set({ steps: [...draft.steps, ''] })
                  focusLast.current = true
                }}
                className="flex min-h-11 items-center gap-2 py-1.5 text-[14px] font-bold text-ok"
              >
                <PlusIcon size={16} />
                Añadir paso
              </button>
            </li>
          </ol>
          <p className="mx-5 mt-1.5 mb-0 font-hand text-[18px] leading-tight font-bold text-pencil">toca un paso para corregirlo</p>
        </div>

        <footer className="flex shrink-0 flex-col gap-2 border-t border-rule paper px-4 pt-3 pb-[max(16px,env(safe-area-inset-bottom))]">
          {duplicate && (
            <div className="flex flex-col gap-2.5 rounded-note bg-note p-3.5 shadow-note">
              <div className="flex min-h-10 items-center gap-2 rounded-full bg-notice px-3.5 text-notice-ink">
                <span className="h-2 w-2 shrink-0 rounded-full bg-notice-dot" />
                <span className="text-[13px] font-semibold">Ya existe «{duplicate.name}»</span>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setDuplicate(null)
                    nameRef.current?.focus()
                    nameRef.current?.select()
                  }}
                  className="h-11 flex-1 rounded-full border-[1.5px] border-chip-line bg-note text-[13.5px] font-semibold"
                >
                  Cambiar nombre
                </button>
                {duplicate.id && (
                  <Link to={`/platos/${duplicate.id}`} className="flex h-11 flex-1 items-center justify-center rounded-full bg-ok-tint text-[13.5px] font-bold text-ok">
                    Ver el que tenéis
                  </Link>
                )}
              </div>
            </div>
          )}
          {error && (
            <p role="alert" className="m-0 text-[13px] font-semibold text-tomato">
              {error}
            </p>
          )}
          <button
            type="button"
            onClick={save}
            disabled={busy}
            className="flex h-[52px] items-center justify-center gap-2 rounded-full bg-tomato shadow-tomato text-[15px] font-extrabold text-white disabled:opacity-60"
          >
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
            {busy ? 'Guardando…' : dessert ? 'Guardar como postre' : 'Guardar como plato'}
          </button>
          <div className="flex gap-2">
            <button type="button" onClick={onDiscard} disabled={busy} className="h-[46px] flex-1 rounded-full border-[1.5px] border-chip-line bg-note text-[14px] font-semibold text-chip-ink">
              Descartar
            </button>
            {onSimilar && (
              <button type="button" onClick={onSimilar} disabled={busy} className="h-[46px] flex-[1.3] rounded-full bg-ok-tint text-[14px] font-bold text-ok">
                Más ideas parecidas
              </button>
            )}
          </div>
        </footer>
      </section>
    </div>
  )
}

function OptionChip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`h-8 rounded-note border px-2.5 text-[12.5px] font-semibold ${on ? 'border-ok bg-ok text-white' : 'border-chip-line bg-white text-chip-ink'}`}
    >
      {children}
    </button>
  )
}

/** Valor elegido y «Cambiar…», que despliega todas las opciones (hidrato y proteína). */
function Expandable<T extends string>({ value, values, text, onPick, name }: { value: T; values: readonly T[]; text: Record<T, string>; onPick: (v: T) => void; name: string }) {
  const [open, setOpen] = useState(false)
  if (!open) {
    return (
      <>
        <OptionChip on onClick={() => setOpen(true)}>
          {text[value]}
        </OptionChip>
        <OptionChip on={false} onClick={() => setOpen(true)}>
          <span aria-label={`Cambiar ${name}`}>Cambiar…</span>
        </OptionChip>
      </>
    )
  }
  return (
    <>
      {values.map((v) => (
        <OptionChip
          key={v}
          on={v === value}
          onClick={() => {
            onPick(v)
            setOpen(false)
          }}
        >
          {text[v]}
        </OptionChip>
      ))}
    </>
  )
}
