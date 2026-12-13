// «Importar receta» (/platos/importar-receta): pegas un enlace de TikTok o de una web, o el texto de una
// receta; la IA la ordena y se revisa en la misma hoja que las ideas antes de guardarla como plato.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import type { AiPreferences, Idea } from '../ai/ideas'
import Icon from '../components/Icon'
import { InfoButton } from '../components/Cuaderno'
import IdeaDetail from '../components/IdeaDetail'
import { ClipboardIcon, ClockIcon, CoinIcon, LinkIcon, PhotoIcon, SwapIcon, WifiOffIcon } from '../components/icons'
import { useHouseholdId } from '../lib/auth'
import type { Dish } from '../lib/catalog'
import { listDishes } from '../lib/dishes'
import { getPreferences } from '../lib/ideas'
import { IS_DEMO } from '../demo/flag'
import { showDemoNote } from '../demo/DemoUi'
import { ImportError, importRecipe, type ImportErrorKind } from '../lib/importRecipe'
import { listIngredients } from '../lib/ingredients'
import type { Ingredient } from '../lib/recipes'
import { Footer, IdeaCard, IdeasHeader, sectionLabel } from './Ideas'

type Step = 'pegar' | 'leyendo' | 'receta' | 'error'

export default function ImportarReceta() {
  const householdId = useHouseholdId()
  const navigate = useNavigate()
  const [input, setInput] = useState('')
  const [step, setStep] = useState<Step>('pegar')
  const [recipe, setRecipe] = useState<Idea | null>(null)
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<{ kind: ImportErrorKind; message: string } | null>(null)
  const [dishes, setDishes] = useState<Dish[]>([])
  const [ingredients, setIngredients] = useState<Ingredient[]>([])
  const [prefs, setPrefs] = useState<AiPreferences | null>(null)
  const abort = useRef<AbortController | null>(null)

  useEffect(() => {
    listDishes(householdId).then(setDishes, () => {})
    listIngredients(householdId).then(setIngredients, () => {})
    getPreferences(householdId).then(setPrefs, () => {})
  }, [householdId])
  useEffect(() => () => abort.current?.abort(), [])

  async function read() {
    if (!input.trim()) return
    if (IS_DEMO) return showDemoNote('importar')
    abort.current?.abort()
    const controller = new AbortController()
    abort.current = controller
    setError(null)
    setStep('leyendo')
    window.scrollTo(0, 0)
    try {
      const got = await importRecipe(input, controller.signal)
      if (controller.signal.aborted) return
      setRecipe(got)
      setStep('receta')
      setOpen(true)
    } catch (e) {
      if (controller.signal.aborted) return
      const err = e instanceof ImportError ? e : new ImportError('other', (e as Error).message)
      setError({ kind: err.kind, message: err.message })
      setStep('error')
    }
  }

  async function paste() {
    try {
      const text = await navigator.clipboard.readText()
      if (text) setInput(text)
    } catch {
      document.getElementById('importar')?.focus()
    }
  }

  const restart = (keep: boolean) => {
    abort.current?.abort()
    if (!keep) setInput('')
    setRecipe(null)
    setStep('pegar')
  }

  if (step === 'leyendo') {
    return (
      <>
        <IdeasHeader title="Importar receta" back={() => restart(true)} backLabel="Volver" />
        <main className="flex flex-1 flex-col px-4 pb-6">
          <section role="status" aria-live="polite" className="mt-4 flex flex-col items-center gap-3 rounded-[20px] bg-note px-5 pt-6 pb-5 text-center shadow-note">
            <span className="anim-bob">
              <Icon name="platos" size={64} />
            </span>
            <h2 className="m-0 font-display text-[22px] font-semibold">Leyendo la receta…</h2>
            <p className="m-0 text-[13.5px] leading-snug text-chip-ink">Miro la descripción y lo que se dice en el vídeo. Tarda unos segundos.</p>
          </section>
        </main>
        <footer className="sticky bottom-0 flex justify-center px-4 pt-3 pb-[max(20px,env(safe-area-inset-bottom))]">
          <button type="button" onClick={() => restart(true)} className="h-12 rounded-full border-[1.5px] border-chip-line bg-note px-[22px] text-[14.5px] font-semibold text-chip-ink">
            Cancelar
          </button>
        </footer>
      </>
    )
  }

  if (step === 'error' && error) {
    return (
      <>
        <IdeasHeader title="Importar receta" back={() => restart(true)} backLabel="Volver" />
        <main className="flex flex-1 flex-col px-4 pt-4 pb-6">
          <ImportErrorCard kind={error.kind} message={error.message} onRetry={read} onPasteText={() => restart(false)} />
        </main>
      </>
    )
  }

  if (step === 'receta' && recipe) {
    return (
      <>
        <IdeasHeader title="Receta importada" back={() => restart(false)} backLabel="Importar otra" />
        <main className="flex flex-1 flex-col gap-3 px-4 pt-4 pb-6">
          <IdeaCard idea={recipe} onOpen={() => setOpen(true)} />
          <p className="m-0 px-1 font-hand text-[20px] leading-tight font-bold text-pencil">revísala antes de guardarla: la IA puede equivocarse con las cantidades o los pasos</p>
        </main>
        <Footer>
          <button type="button" onClick={() => setOpen(true)} className="h-[52px] rounded-full bg-tomato shadow-tomato text-[15px] font-extrabold text-white">
            Revisar y guardar
          </button>
          <button type="button" onClick={() => restart(false)} className="min-h-11 text-[14px] font-extrabold text-pencil">
            Importar otra
          </button>
        </Footer>
        {open && (
          <IdeaDetail
            allowDessert
            householdId={householdId}
            idea={recipe}
            dishes={dishes}
            ingredients={ingredients}
            allergies={prefs?.allergies ?? []}
            onClose={() => setOpen(false)}
            onDiscard={() => restart(false)}
            onSaved={(id) => navigate(`/platos/${id}`, { replace: true })}
          />
        )}
      </>
    )
  }

  return (
    <>
      <IdeasHeader title="Importar receta" back={() => navigate('/platos')} backLabel="Volver a Platos" />
      <form
        className="flex flex-1 flex-col px-4 pb-6"
        onSubmit={(e) => {
          e.preventDefault()
          void read()
        }}
      >
        <div className="mt-4 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="importar" className={`${sectionLabel} flex-1`}>
              Enlace o texto
            </label>
            <InfoButton label="Qué se puede importar" title="Qué se puede importar">
            <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
              {[
                { icon: <LinkIcon size={18} />, text: 'Vídeos de TikTok: leo la descripción y lo que se dice en el vídeo.' },
                { icon: <LinkIcon size={18} />, text: 'Webs de recetas: casi todas traen la receta lista para leer.' },
                { icon: <ClipboardIcon size={18} />, text: 'También puedes pegar el texto de una receta (de Instagram, una nota…).' },
                { icon: <PhotoIcon size={18} />, text: 'Los carruseles de fotos aún no: pega la descripción o los ingredientes.' },
              ].map((r) => (
                <li key={r.text} className="flex items-start gap-2.5 text-[14px] leading-snug font-semibold text-ink">
                  <span className="mt-0.5 shrink-0 text-ink-soft">{r.icon}</span>
                  {r.text}
                </li>
              ))}
            </ul>
            </InfoButton>
            <button type="button" onClick={paste} className="flex min-h-11 items-center gap-1.5 rounded-full bg-note px-3.5 text-[14px] font-extrabold text-ink shadow-soft">
              <ClipboardIcon size={16} />
              Pegar
            </button>
          </div>
          <textarea
            id="importar"
            rows={6}
            maxLength={8000}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="https://www.tiktok.com/@…/video/…"
            className="ruled resize-none rounded-note border-[1.5px] border-chip-line px-4 text-[15px] font-semibold text-ink outline-none focus:border-tomato"
          />
        </div>

      </form>
      <Footer>
        <button
          type="button"
          onClick={() => void read()}
          disabled={!input.trim()}
          className="h-[52px] rounded-full bg-tomato shadow-tomato text-[15px] font-extrabold text-white disabled:opacity-50"
        >
          Leer receta
        </button>
      </Footer>
    </>
  )
}

const RECHARGE_URL = 'https://platform.deepseek.com/top_up'

function ImportErrorCard({ kind, message, onRetry, onPasteText }: { kind: ImportErrorKind; message: string; onRetry: () => void; onPasteText: () => void }) {
  const pasteText = { label: 'Pegar el texto', run: onPasteText }
  const retry = { label: 'Reintentar', run: onRetry }
  const spec: Record<ImportErrorKind, { icon: ReactNode; title: string; text: string; action?: { label: string; run: () => void } }> = {
    offline: { icon: <WifiOffIcon size={22} />, title: 'Sin conexión', text: '', action: retry },
    bad_input: { icon: <SwapIcon size={22} />, title: 'Eso no se puede leer', text: message, action: pasteText },
    unreadable: {
      icon: <SwapIcon size={22} />,
      title: 'No he podido abrir el enlace',
      text: `${message} Puedes copiar la descripción o la receta y pegarla aquí.`,
      action: pasteText,
    },
    no_recipe: { icon: <SwapIcon size={22} />, title: 'No he encontrado ninguna receta', text: 'Si la receta está en el vídeo o en la imagen, pega el texto con los ingredientes y los pasos.', action: pasteText },
    carousel: {
      icon: <PhotoIcon size={22} />,
      title: 'La receta está en las fotos',
      text: 'De momento no sé leer los carruseles de fotos. Copia los ingredientes y los pasos y pégalos aquí.',
      action: pasteText,
    },
    bad_output: { icon: <SwapIcon size={22} />, title: 'No se ha podido leer la receta', text: '', action: retry },
    daily_limit: { icon: <ClockIcon size={22} />, title: 'Límite de hoy alcanzado', text: 'Mañana podréis importar más recetas.' },
    no_balance: { icon: <CoinIcon size={22} />, title: 'Sin saldo en DeepSeek', text: '' },
    other: { icon: <SwapIcon size={22} />, title: 'No se ha podido importar', text: message, action: retry },
  }
  const s = spec[kind]
  const btn = 'mt-1.5 flex h-10 items-center self-start rounded-full bg-ok-tint px-4 text-[13.5px] font-bold text-ok'
  return (
    <article role="alert" className="flex items-start gap-3 rounded-note bg-note px-4 py-3.5 shadow-note">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-rail text-chip-ink">{s.icon}</span>
      <div className="flex flex-1 flex-col gap-1">
        <h2 className="m-0 text-[15px] font-semibold">{s.title}</h2>
        {s.text && <p className="m-0 text-[13px] leading-[1.45] text-chip-ink">{s.text}</p>}
        {kind === 'no_balance' ? (
          <a href={RECHARGE_URL} target="_blank" rel="noreferrer" className={btn}>
            Cómo recargar
          </a>
        ) : (
          s.action && (
            <button type="button" onClick={s.action.run} className={btn}>
              {s.action.label}
            </button>
          )
        )}
      </div>
    </article>
  )
}
