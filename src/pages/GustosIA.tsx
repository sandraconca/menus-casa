// Ajustes → «Gustos para la IA» (docs/mockup/ia/IA_Gustos.dc.html): lo que no os gusta, alergias, cómo
// cocináis y notas. Se envían a la IA con cada petición; las alergias además se comprueban en la app.
import { useEffect, useState } from 'react'
import { DEFAULT_PREFERENCES, type AiPreferences } from '../ai/ideas'
import { CloseIcon } from '../components/icons'
import PageHeader from '../components/PageHeader'
import { useHouseholdId } from '../lib/auth'
import { getPreferences, savePreferences } from '../lib/ideas'

const label = 'mx-1 text-[11px] font-bold tracking-[0.9px] text-ink-soft uppercase'

export default function GustosIA() {
  const householdId = useHouseholdId()
  const [prefs, setPrefs] = useState<AiPreferences | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved'>('idle')

  useEffect(() => {
    getPreferences(householdId).then(setPrefs, (e: Error) => {
      setError(e.message)
      setPrefs(DEFAULT_PREFERENCES)
    })
  }, [householdId])

  const set = (patch: Partial<AiPreferences>) => {
    setPrefs((p) => ({ ...(p ?? DEFAULT_PREFERENCES), ...patch }))
    setStatus('idle')
  }

  async function save() {
    if (!prefs) return
    setStatus('saving')
    setError(null)
    try {
      await savePreferences(householdId, { ...prefs, notes: prefs.notes?.trim() || null })
      setStatus('saved')
    } catch (e) {
      setError((e as Error).message)
      setStatus('idle')
    }
  }

  return (
    <>
      <PageHeader title="Gustos para la IA" kicker="Ajustes" backTo="/ajustes" backLabel="Volver a Ajustes" />
      <main className="flex flex-1 flex-col px-4 pb-6">
        {error && (
          <p role="alert" className="mt-2 mb-0 rounded-[14px] bg-red-tint px-3.5 py-3 text-sm text-red">
            {error}
          </p>
        )}
        {!prefs ? (
          <p className="py-10 text-center text-sm text-ink-soft">Cargando…</p>
        ) : (
          <>
            <ChipList
              title="No nos gusta"
              items={prefs.dislikes}
              onChange={(dislikes) => set({ dislikes })}
              chipClass="bg-[#F3EDE4] text-ink"
              hint="La IA no los propondrá."
            />
            <ChipList
              title="Alergias e intolerancias"
              items={prefs.allergies}
              onChange={(allergies) => set({ allergies })}
              chipClass="bg-red-tint text-red"
              hint="Además de avisar a la IA, la app revisa los ingredientes y avisa si se cuela alguno."
            />

            <section className="mt-5 flex flex-col gap-2">
              <h2 className={`${label} m-0`}>Cómo cocináis</h2>
              <ul className="m-0 list-none rounded-2xl bg-card p-0 pl-3.5 shadow-[var(--shadow-card)]">
                {(
                  [
                    ['cooking_for_two', 'Cocinamos para 2'],
                    ['tupper', 'Que se pueda llevar en tupper'],
                    ['air_fryer', 'Tenemos freidora de aire'],
                  ] as const
                ).map(([key, text], i) => (
                  <li key={key} className={`flex min-h-[52px] items-center gap-2.5 pr-3.5 ${i ? 'border-t border-hairline' : ''}`}>
                    <span className="flex-1 text-[15px]">{text}</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={prefs[key]}
                      aria-label={text}
                      onClick={() => set({ [key]: !prefs[key] })}
                      className={`flex h-[31px] w-[51px] shrink-0 rounded-full p-0.5 ${prefs[key] ? 'justify-end bg-blue' : 'justify-start bg-[#E2D8CA]'}`}
                    >
                      <span className="h-[27px] w-[27px] rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.2)]" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>

            <section className="mt-5 flex flex-col gap-2">
              <label htmlFor="notasIA" className={label}>
                Notas para la IA
              </label>
              <textarea
                id="notasIA"
                rows={3}
                maxLength={500}
                value={prefs.notes ?? ''}
                onChange={(e) => set({ notes: e.target.value })}
                placeholder="Entre semana, mejor sin horno."
                className="resize-none rounded-2xl border border-[#E2D8CA] bg-card px-3.5 py-3 text-[14.5px] leading-[1.45] text-ink outline-none focus:border-accent"
              />
            </section>
          </>
        )}
      </main>
      <footer className="sticky bottom-0 z-10 mt-auto border-t border-hairline bg-[rgba(251,244,228,0.94)] px-4 pt-3 pb-[max(16px,env(safe-area-inset-bottom))] backdrop-blur-[16px]">
        <button
          type="button"
          onClick={save}
          disabled={!prefs || status === 'saving'}
          className="h-[52px] w-full rounded-full bg-red text-[15.5px] font-bold text-white disabled:opacity-60"
        >
          {status === 'saving' ? 'Guardando…' : status === 'saved' ? 'Gustos guardados ✓' : 'Guardar gustos'}
        </button>
      </footer>
    </>
  )
}

function ChipList({
  title,
  items,
  onChange,
  chipClass,
  hint,
}: {
  title: string
  items: string[]
  onChange: (items: string[]) => void
  chipClass: string
  hint: string
}) {
  const [adding, setAdding] = useState(false)
  const [text, setText] = useState('')
  const add = () => {
    const parts = text.split(',').map((s) => s.trim().replace(/\s+/g, ' ')).filter(Boolean)
    const lower = items.map((i) => i.toLowerCase())
    const fresh = parts.filter((p) => !lower.includes(p.toLowerCase()))
    if (fresh.length) onChange([...items, ...fresh].slice(0, 30))
    setText('')
    setAdding(false)
  }
  return (
    <section className="mt-5 flex flex-col gap-2">
      <h2 className={`${label} m-0`}>{title}</h2>
      <div className="flex flex-wrap items-center gap-1.5 rounded-2xl bg-card p-2.5 shadow-[var(--shadow-card)]">
        {items.map((it) => (
          <span key={it} className={`flex h-[34px] items-center rounded-full pr-1 pl-3 text-[13.5px] font-semibold ${chipClass}`}>
            {it}
            <button
              type="button"
              aria-label={`Quitar ${it}`}
              onClick={() => onChange(items.filter((x) => x !== it))}
              className="flex h-[30px] w-[30px] items-center justify-center"
            >
              <CloseIcon size={13} />
            </button>
          </span>
        ))}
        {items.length === 0 && !adding && <span className="px-1.5 text-[13.5px] text-ink-muted">Ninguna apuntada</span>}
        {adding ? (
          <input
            autoFocus
            aria-label={`Añadir a ${title.toLowerCase()}`}
            value={text}
            maxLength={60}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                add()
              }
              if (e.key === 'Escape') setAdding(false)
            }}
            onBlur={add}
            enterKeyHint="done"
            className="h-[34px] min-w-[140px] flex-1 rounded-full border border-[#E2D8CA] bg-white px-3 text-sm outline-none focus:border-accent"
          />
        ) : (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="h-[34px] rounded-full border border-dashed border-[#CFC5B8] px-3 text-[13.5px] font-semibold text-red"
          >
            + Añadir
          </button>
        )}
      </div>
      <p className="mx-1 my-0 text-[12px] leading-snug text-ink-soft">{hint}</p>
    </section>
  )
}
