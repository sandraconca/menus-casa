// Ajustes → «Gustos para la IA» (docs/mockup/ia/IA_Gustos.dc.html): lo que no os gusta, alergias, cómo
// cocináis y notas. Se envían a la IA con cada petición; las alergias además se comprueban en la app.
import { useEffect, useState } from 'react'
import { DEFAULT_PREFERENCES, type AiPreferences } from '../ai/ideas'
import { CloseIcon } from '../components/icons'
import PageHeader from '../components/PageHeader'
import { InfoButton, SwitchTrack, primaryButtonClass } from '../components/Cuaderno'
import { useHouseholdId } from '../lib/auth'
import { getPreferences, savePreferences } from '../lib/ideas'

const label = 'pl-1 font-display text-[18px] font-semibold text-ink'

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
          <p role="alert" className="mt-3 mb-0 rounded-[14px] bg-tomato-tint px-3.5 py-3 text-[14px] font-bold text-tomato-ink">
            {error}
          </p>
        )}
        {!prefs ? (
          <p className="py-10 text-center font-hand text-[22px] font-semibold text-pencil">Cargando…</p>
        ) : (
          <>
            <ChipList
              title="No nos gusta"
              items={prefs.dislikes}
              onChange={(dislikes) => set({ dislikes })}
              chipClass="bg-rail text-ink"
              hint="La IA no los propondrá."
            />
            <ChipList
              title="Alergias e intolerancias"
              items={prefs.allergies}
              onChange={(allergies) => set({ allergies })}
              chipClass="bg-tomato-tint text-tomato-ink"
              hint="Además de avisar a la IA, la app revisa los ingredientes y avisa si se cuela alguno."
            />

            <section className="mt-5 flex flex-col gap-2">
              <h2 className={`${label} m-0`}>Cómo cocináis</h2>
              <ul className="m-0 list-none overflow-hidden rounded-note bg-note p-0 pl-4 shadow-note">
                {(
                  [
                    ['cooking_for_two', 'Cocinamos para 2'],
                    ['tupper', 'Que se pueda llevar en tupper'],
                    ['air_fryer', 'Tenemos freidora de aire'],
                  ] as const
                ).map(([key, text], i) => (
                  <li key={key} className={`flex min-h-[54px] items-center gap-2.5 pr-2 ${i ? 'border-t-[1.5px] border-dashed border-rule' : ''}`}>
                    <span className="flex-1 text-[15px] font-extrabold">{text}</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={prefs[key]}
                      aria-label={text}
                      onClick={() => set({ [key]: !prefs[key] })}
                      className="flex h-11 w-[52px] shrink-0 items-center justify-center"
                    >
                      <SwitchTrack on={prefs[key]} />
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
                rows={4}
                maxLength={500}
                value={prefs.notes ?? ''}
                onChange={(e) => set({ notes: e.target.value })}
                placeholder="Entre semana, mejor sin horno."
                className="ruled resize-none rounded-note border-[1.5px] border-chip-line px-4 text-[15px] font-semibold text-ink outline-none focus:border-tomato"
              />
            </section>
          </>
        )}
      </main>
      <footer className="paper sticky bottom-0 z-10 mt-auto border-t-2 border-dashed border-nav-line px-4 pt-3 pb-[max(16px,env(safe-area-inset-bottom))]">
        <button
          type="button"
          onClick={save}
          disabled={!prefs || status === 'saving'}
          className={`${primaryButtonClass} w-full disabled:opacity-60`}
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
      <div className="flex items-center justify-between">
        <h2 className={`${label} m-0`}>{title}</h2>
        <InfoButton label={`Más sobre ${title.toLowerCase()}`} title={title} className="-my-2.5">
          {hint}
        </InfoButton>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 rounded-note bg-note p-3 shadow-note">
        {items.map((it) => (
          <span key={it} className={`flex min-h-9 items-center rounded-full pr-0.5 pl-3 text-[13.5px] font-extrabold ${chipClass}`}>
            {it}
            <button
              type="button"
              aria-label={`Quitar ${it}`}
              onClick={() => onChange(items.filter((x) => x !== it))}
              className="flex h-9 w-9 items-center justify-center"
            >
              <CloseIcon size={13} />
            </button>
          </span>
        ))}
        {items.length === 0 && !adding && <span className="px-1.5 font-hand text-[19px] font-bold text-ink-faint">ninguna apuntada</span>}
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
            className="min-h-9 min-w-[140px] flex-1 rounded-full border-[1.5px] border-chip-line bg-white px-3 text-[15px] font-bold outline-none focus:border-tomato"
          />
        ) : (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="min-h-9 rounded-full border-[1.5px] border-dashed border-ink-line px-3 text-[13.5px] font-extrabold text-pencil"
          >
            + Añadir
          </button>
        )}
      </div>
    </section>
  )
}
