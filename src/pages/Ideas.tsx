// «Ideas con IA» (/platos/ideas), como docs/mockup/ia/: pedir → esperando → propuestas, con el detalle de
// cada propuesta en una hoja y los avisos de error. Lo pedido y las propuestas se guardan en la sesión del
// navegador, para no perderlas al volver de otra pantalla.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import {
  EMPTY_REQUEST,
  PROTEIN_GROUPS,
  PROTEIN_GROUP_LABEL,
  askedChips,
  ideaCategory,
  minutesLabel,
  type AiPreferences,
  type Idea,
  type IdeaRequest,
  type ProteinGroup,
} from '../ai/ideas'
import Icon, { type IconName } from '../components/Icon'
import IdeaDetail from '../components/IdeaDetail'
import {
  BulbIcon,
  ChevronLeftIcon,
  ClockIcon,
  CloseIcon,
  CoinIcon,
  InfoIcon,
  SearchIcon,
  SwapIcon,
  ThumbDownIcon,
  WifiOffIcon,
} from '../components/icons'
import Sheet from '../components/Sheet'
import { useHouseholdId } from '../lib/auth'
import { searchKey, type Category, type Dish } from '../lib/catalog'
import { listDishes } from '../lib/dishes'
import { IS_DEMO } from '../demo/flag'
import { showDemoNote } from '../demo/DemoUi'
import { IdeasError, getPreferences, requestIdeas, type IdeasErrorKind } from '../lib/ideas'
import { listIngredients } from '../lib/ingredients'
import type { Ingredient } from '../lib/recipes'

export const WASH: Record<Category, string> = {
  pescado: 'var(--color-wash-pescado)',
  carne: 'var(--color-wash-carne)',
  ave: 'var(--color-wash-ave)',
  embutido: 'var(--color-wash-embutido)',
  huevo: 'var(--color-wash-huevo)',
  legumbre: 'var(--color-wash-legumbre)',
  verdura: 'var(--color-wash-verdura)',
  queso: 'var(--color-wash-queso)',
  otro: 'var(--color-wash-otro)',
  postre: 'var(--color-wash-postre)',
}

const STORE = 'gordi.ideas.v1'
type Step = 'pedir' | 'cargando' | 'propuestas' | 'error'
type Saved = { req: IdeaRequest; ideas: Idea[]; shown: string[]; step: 'pedir' | 'propuestas' }

function load(): Saved {
  try {
    const s = JSON.parse(sessionStorage.getItem(STORE) ?? 'null') as Saved | null
    if (s && s.req && Array.isArray(s.ideas)) return { ...s, req: { ...EMPTY_REQUEST, ...s.req } }
  } catch {
    // Sesión vacía o de otra versión: se empieza de cero.
  }
  return { req: EMPTY_REQUEST, ideas: [], shown: [], step: 'pedir' }
}

export const sectionLabel = 'pl-1 font-display text-[17px] font-semibold text-ink'

export default function Ideas() {
  const householdId = useHouseholdId()
  const navigate = useNavigate()
  const initial = useMemo(load, [])
  const [req, setReq] = useState<IdeaRequest>(initial.req)
  const [ideas, setIdeas] = useState<Idea[]>(initial.ideas)
  const [shown, setShown] = useState<string[]>(initial.shown)
  const [step, setStep] = useState<Step>(initial.step === 'propuestas' && initial.ideas.length ? 'propuestas' : 'pedir')
  const [asked, setAsked] = useState<IdeaRequest>(initial.req)
  const [error, setError] = useState<{ kind: IdeasErrorKind; message: string } | null>(null)
  const [open, setOpen] = useState<number | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const [dishes, setDishes] = useState<Dish[]>([])
  const [ingredients, setIngredients] = useState<Ingredient[]>([])
  const [prefs, setPrefs] = useState<AiPreferences | null>(null)
  const abort = useRef<AbortController | null>(null)

  useEffect(() => {
    listDishes(householdId).then(setDishes, () => {})
    listIngredients(householdId).then(setIngredients, () => {})
    getPreferences(householdId).then(setPrefs, () => {})
  }, [householdId])

  useEffect(() => {
    const s: Saved = { req, ideas, shown, step: step === 'propuestas' ? 'propuestas' : 'pedir' }
    sessionStorage.setItem(STORE, JSON.stringify(s))
  }, [req, ideas, shown, step])

  useEffect(() => () => abort.current?.abort(), [])

  const plates = useMemo(() => dishes.filter((d) => d.active && d.role === 'plato'), [dishes])
  const dishName = (id: string) => dishes.find((d) => d.id === id)?.name

  async function ask(r: IdeaRequest) {
    if (IS_DEMO) return showDemoNote('ia')
    abort.current?.abort()
    const controller = new AbortController()
    abort.current = controller
    setAsked(r)
    setError(null)
    setOpen(null)
    setStep('cargando')
    window.scrollTo(0, 0)
    try {
      const got = await requestIdeas(r, controller.signal)
      if (controller.signal.aborted) return
      setIdeas(got)
      setShown((s) => [...new Set([...s, ...got.map((i) => i.name)])].slice(-40))
      setStep('propuestas')
    } catch (e) {
      if (controller.signal.aborted) return
      const err = e instanceof IdeasError ? e : new IdeasError('other', (e as Error).message)
      setError({ kind: err.kind, message: err.message })
      setStep('error')
    }
  }

  const propose = () => ask({ ...req, avoid: [], similarTo: null })
  const more = () => ask({ ...asked, avoid: shown })
  const similar = (idea: Idea) => ask({ ...asked, similarTo: idea.name, avoid: shown })
  const cancel = () => {
    abort.current?.abort()
    setStep('pedir')
  }
  const discard = (i: number) => {
    setIdeas((list) => list.filter((_, k) => k !== i))
    setOpen(null)
  }

  if (step === 'cargando') {
    return (
      <>
        <IdeasHeader title="Ideas con IA" back={cancel} backLabel="Volver a pedir ideas" />
        <main className="flex flex-1 flex-col px-4 pb-6">
          <div className="mt-3 flex flex-wrap gap-1.5">
            {askedChips(asked, dishName).map((c) => (
              <span key={c} className="flex h-7 items-center rounded-full bg-rail px-2.5 text-[12.5px] font-semibold text-chip-ink">
                {c}
              </span>
            ))}
          </div>
          <section role="status" aria-live="polite" className="mt-6 flex flex-col items-center gap-3.5 rounded-[20px] bg-note px-5 pt-6 pb-5 text-center shadow-note">
            <span className="anim-bob">
              <Icon name="platos" size={64} />
            </span>
            <h2 className="m-0 font-display text-[22px] font-semibold">Pensando platos…</h2>
          </section>
          <div aria-hidden="true" className="mt-[18px] flex flex-col gap-2.5">
            {['0s', '0.3s'].map((d) => (
              <div key={d} className="anim-pulse-soft flex h-[92px] flex-col gap-2.5 rounded-note bg-note p-4 shadow-note" style={{ animationDelay: d }}>
                <span className="h-3.5 w-[62%] rounded-[7px] bg-rule" />
                <span className="flex gap-1.5">
                  <span className="h-5 w-[58px] rounded-[10px] bg-rail" />
                  <span className="h-5 w-[74px] rounded-[10px] bg-rail" />
                  <span className="h-5 w-[50px] rounded-[10px] bg-rail" />
                </span>
                <span className="h-2.5 w-[84%] rounded-[5px] bg-rail" />
              </div>
            ))}
          </div>
        </main>
        <footer className="sticky bottom-0 flex justify-center px-4 pt-3 pb-[max(20px,env(safe-area-inset-bottom))]">
          <button type="button" onClick={cancel} className="h-12 rounded-full border-[1.5px] border-chip-line bg-note px-[22px] text-[14.5px] font-semibold text-chip-ink">
            Cancelar
          </button>
        </footer>
      </>
    )
  }

  if (step === 'error' && error) {
    return (
      <>
        <IdeasHeader title="Ideas con IA" back={() => setStep('pedir')} backLabel="Volver a pedir ideas" />
        <main className="flex flex-1 flex-col px-4 pt-4 pb-6">
          <ErrorCard kind={error.kind} message={error.message} onRetry={() => ask(asked)} onBack={() => setStep('pedir')} />
        </main>
      </>
    )
  }

  if (step === 'propuestas') {
    const title = ideas.length === 1 ? '1 idea para vosotros' : `${ideas.length} ideas para vosotros`
    return (
      <>
        <IdeasHeader title={ideas.length ? title : 'Ideas con IA'} back={() => setStep('pedir')} backLabel="Volver a pedir ideas" />
        <main className="flex flex-1 flex-col gap-3 px-4 pt-4 pb-6">
          {ideas.length === 0 && (
            <p className="m-0 rounded-note bg-note p-4 text-[14px] leading-relaxed text-chip-ink shadow-note">
              No queda ninguna propuesta. Pide otras ideas o cambia lo que pediste.
            </p>
          )}
          {ideas.map((idea, i) => (
            <IdeaCard key={idea.name} idea={idea} onOpen={() => setOpen(i)} onDiscard={() => discard(i)} />
          ))}
        </main>
        <Footer>
          <div className="flex gap-2.5">
            <button type="button" onClick={() => setStep('pedir')} className="h-[50px] flex-1 rounded-full border-[1.5px] border-chip-line bg-note text-[14.5px] font-semibold">
              Cambiar lo que pedí
            </button>
            <button type="button" onClick={more} className="flex h-[50px] flex-1 items-center justify-center gap-1.5 rounded-full bg-tomato shadow-tomato text-[15px] font-extrabold text-white">
              <SwapIcon size={18} />
              Otras ideas
            </button>
          </div>
        </Footer>
        {open !== null && ideas[open] && (
          <IdeaDetail
            key={ideas[open].name}
            householdId={householdId}
            idea={ideas[open]}
            dishes={dishes}
            ingredients={ingredients}
            allergies={prefs?.allergies ?? []}
            onClose={() => setOpen(null)}
            onDiscard={() => discard(open)}
            onSimilar={() => similar(ideas[open])}
            onSaved={(id) => {
              discard(open)
              setSaved(id)
              listDishes(householdId).then(setDishes, () => {})
              listIngredients(householdId).then(setIngredients, () => {})
            }}
          />
        )}
        {saved && <SavedToast onClose={() => setSaved(null)} onWeek={() => navigate('/semana')} />}
      </>
    )
  }

  return (
    <Pedir
      req={req}
      setReq={setReq}
      plates={plates}
      prefs={prefs}
      onPropose={propose}
      onBack={() => navigate('/platos')}
      hasIdeas={ideas.length > 0}
      onShowIdeas={() => setStep('propuestas')}
    />
  )
}

// ── Piezas comunes ─────────────────────────────────────────────────────────────

export function IdeasHeader({
  title,
  back,
  backLabel,
  right,
  kicker = 'Platos',
}: {
  title: string
  back: () => void
  backLabel: string
  right?: ReactNode
  kicker?: string
}) {
  return (
    <header className="paper sticky top-0 z-20 flex items-end gap-2.5 px-4 pt-[max(20px,env(safe-area-inset-top))] pb-1.5">
      <button
        type="button"
        onClick={back}
        aria-label={backLabel}
        className="mb-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-note text-ink shadow-soft"
      >
        <ChevronLeftIcon size={20} />
      </button>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-hand text-[22px] leading-[1.05] font-semibold text-pencil">{kicker.toLowerCase()}</span>
        <h1 className="m-0 truncate font-display text-[30px] leading-[1.15] font-semibold text-tomato">{title}</h1>
      </div>
      {right}
    </header>
  )
}

export function Footer({ children }: { children: ReactNode }) {
  return (
    <footer className="paper sticky bottom-0 z-10 mt-auto flex flex-col gap-2 border-t-2 border-dashed border-nav-line px-4 pt-3 pb-[max(16px,env(safe-area-inset-bottom))]">
      {children}
    </footer>
  )
}

function ChoiceChip({ on, onClick, children, className = '' }: { on: boolean; onClick: () => void; children: ReactNode; className?: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`flex min-h-11 items-center rounded-full border-[1.5px] px-3.5 text-[14px] font-extrabold ${
        on ? 'border-tomato bg-tomato-tint text-tomato-ink' : 'border-chip-line bg-note text-chip-ink'
      } ${className}`}
    >
      {children}
    </button>
  )
}

// ── Pedir ideas ────────────────────────────────────────────────────────────────

function Pedir({
  req,
  setReq,
  plates,
  prefs,
  onPropose,
  onBack,
  hasIdeas,
  onShowIdeas,
}: {
  req: IdeaRequest
  setReq: (f: (r: IdeaRequest) => IdeaRequest) => void
  plates: Dish[]
  prefs: AiPreferences | null
  onPropose: () => void
  onBack: () => void
  hasIdeas: boolean
  onShowIdeas: () => void
}) {
  const [info, setInfo] = useState(false)
  const [home, setHome] = useState('')
  const [picking, setPicking] = useState(false)
  const set = (patch: Partial<IdeaRequest>) => setReq((r) => ({ ...r, ...patch }))

  const addHome = () => {
    const parts = home.split(',').map((s) => s.trim().replace(/\s+/g, ' ')).filter(Boolean)
    if (parts.length) set({ atHome: [...new Set([...req.atHome, ...parts])].slice(0, 10) })
    setHome('')
  }

  // Dos sugerencias para inspirarse: vuestros favoritos (o los primeros), más los ya elegidos.
  const suggested = useMemo(() => {
    const fav = [...plates].sort((a, b) => b.preference - a.preference || a.name.localeCompare(b.name, 'es')).slice(0, 2)
    const chosen = plates.filter((d) => req.inspiredBy.includes(d.id))
    return [...chosen, ...fav.filter((d) => !chosen.includes(d))]
  }, [plates, req.inspiredBy])
  const toggleInspired = (id: string) =>
    set({
      inspiredBy: req.inspiredBy.includes(id) ? req.inspiredBy.filter((x) => x !== id) : [...req.inspiredBy, id].slice(-3),
    })

  const groups: { title: string; chips: { label: string; on: boolean; set: () => void }[] }[] = [
    {
      title: '¿Para cuándo?',
      chips: [
        { label: 'Comida', on: req.slot === 'comida', set: () => set({ slot: 'comida' }) },
        { label: 'Cena', on: req.slot === 'cena', set: () => set({ slot: 'cena' }) },
        { label: 'Me da igual', on: req.slot === null, set: () => set({ slot: null }) },
      ],
    },
    {
      title: 'Esfuerzo',
      chips: (['rapido', 'normal', 'elaborado'] as const).map((e) => ({
        label: { rapido: 'Rápido', normal: 'Normal', elaborado: 'Elaborado' }[e],
        on: req.effort === e,
        set: () => set({ effort: req.effort === e ? null : e }),
      })),
    },
    {
      title: '¿Cuánto llena?',
      chips: [
        { label: 'Ligero', on: req.heaviness === 'ligero', set: () => set({ heaviness: 'ligero' }) },
        { label: 'Contundente', on: req.heaviness === 'contundente', set: () => set({ heaviness: 'contundente' }) },
        { label: 'Me da igual', on: req.heaviness === null, set: () => set({ heaviness: null }) },
      ],
    },
  ]

  return (
    <>
      <IdeasHeader
        title="Ideas con IA"
        back={onBack}
        backLabel="Volver a Platos"
        right={
          <button
            type="button"
            onClick={() => setInfo(!info)}
            aria-label="Cómo funciona"
            aria-expanded={info}
            className="flex h-11 w-11 shrink-0 items-center justify-center text-ink-soft"
          >
            <InfoIcon size={22} />
          </button>
        }
      />
      {info && (
        <div role="dialog" aria-label="Cómo funciona" className="relative z-30 mx-4 -mb-2 flex items-start gap-1.5 rounded-note bg-note py-3.5 pr-2 pl-4 shadow-pop">
          <p className="m-0 flex-1 text-[13.5px] leading-[1.45] text-chip-ink">
            Os propongo 3 o 4 platos nuevos a partir de vuestros {plates.length} platos y de lo que os apetezca hoy. Solo se
            guarda lo que aprobéis.{' '}
            <Link to="/ajustes/gustos-ia" className="font-bold text-tomato">
              Gustos para la IA ›
            </Link>
          </p>
          <button type="button" onClick={() => setInfo(false)} aria-label="Cerrar" className="-mt-2 flex h-9 w-9 shrink-0 items-center justify-center text-ink-soft">
            <CloseIcon size={16} />
          </button>
        </div>
      )}

      <form
        className="flex flex-1 flex-col px-4 pb-6"
        onSubmit={(e) => {
          e.preventDefault()
          onPropose()
        }}
      >
        {hasIdeas && (
          <button type="button" onClick={onShowIdeas} className="mt-3 flex min-h-11 items-center justify-between rounded-note bg-ok-tint px-4 text-[13.5px] font-bold text-ok">
            Ver las últimas propuestas <span aria-hidden="true">›</span>
          </button>
        )}
        {groups.map((g) => (
          <fieldset key={g.title} className="m-0 mt-[18px] flex flex-col border-0 p-0">
            <legend className={`${sectionLabel} mb-2`}>{g.title}</legend>
            <div className="flex flex-wrap gap-2">
              {g.chips.map((c) => (
                <ChoiceChip key={c.label} on={c.on} onClick={c.set}>
                  {c.label}
                </ChoiceChip>
              ))}
            </div>
          </fieldset>
        ))}

        <fieldset className="m-0 mt-[18px] border-0 p-0">
          <legend className={`${sectionLabel} mb-2`}>Proteína</legend>
          <div className="flex flex-wrap gap-2">
            {PROTEIN_GROUPS.map((p: ProteinGroup) => {
              const on = req.proteins.includes(p)
              return (
                <ChoiceChip
                  key={p}
                  on={on}
                  className="gap-1 pl-1.5"
                  onClick={() => set({ proteins: on ? req.proteins.filter((x) => x !== p) : [...req.proteins, p] })}
                >
                  <Icon name={p as IconName} size={26} wash={!on} washColor={WASH[p]} />
                  {PROTEIN_GROUP_LABEL[p]}
                </ChoiceChip>
              )
            })}
          </div>
        </fieldset>

        <div className="mt-[18px] flex flex-col gap-2">
          <label htmlFor="encasa" className={sectionLabel}>
            Tengo en casa
          </label>
          <div className="flex min-h-12 flex-wrap items-center gap-1.5 rounded-[14px] border-[1.5px] border-chip-line bg-note px-2 py-1.5">
            {req.atHome.map((a) => (
              <span key={a} className="flex h-8 items-center gap-0.5 rounded-full bg-rail pr-1.5 pl-3 text-[13px] font-semibold">
                {a}
                <button
                  type="button"
                  aria-label={`Quitar ${a.toLowerCase()}`}
                  onClick={() => set({ atHome: req.atHome.filter((x) => x !== a) })}
                  className="flex h-7 w-7 items-center justify-center text-ink-soft"
                >
                  <CloseIcon size={14} />
                </button>
              </span>
            ))}
            <input
              id="encasa"
              value={home}
              onChange={(e) => setHome(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ',') {
                  e.preventDefault()
                  addHome()
                }
              }}
              onBlur={addHome}
              enterKeyHint="done"
              autoComplete="off"
              placeholder="Añadir un ingrediente"
              className="h-[34px] min-w-[120px] flex-1 bg-transparent text-[14px] text-ink outline-none"
            />
          </div>
        </div>

        {plates.length > 0 && (
          <fieldset className="m-0 mt-[18px] border-0 p-0">
            <legend className={`${sectionLabel} mb-2`}>Inspirado en un plato vuestro</legend>
            <div className="flex flex-wrap gap-2">
              {suggested.map((d) => (
                <ChoiceChip key={d.id} on={req.inspiredBy.includes(d.id)} onClick={() => toggleInspired(d.id)}>
                  {d.name}
                </ChoiceChip>
              ))}
              <button
                type="button"
                onClick={() => setPicking(true)}
                className="h-10 rounded-full border border-dashed border-ink-line px-3.5 text-[13.5px] font-bold text-tomato"
              >
                Elegir otro…
              </button>
            </div>
          </fieldset>
        )}

        <div className="mt-[18px] flex flex-col gap-2">
          <label htmlFor="apetece" className={sectionLabel}>
            Hoy nos apetece…
          </label>
          <textarea
            id="apetece"
            rows={2}
            maxLength={300}
            value={req.wish}
            onChange={(e) => set({ wish: e.target.value })}
            placeholder="algo tipo bowl, que se pueda llevar en tupper"
            className="resize-none rounded-[14px] border-[1.5px] border-chip-line bg-note px-3.5 py-3 text-[14.5px] leading-[1.45] text-ink outline-none focus:border-tomato"
          />
        </div>
        {prefs && (prefs.dislikes.length > 0 || prefs.allergies.length > 0) && (
          <p className="mx-1 mt-3 mb-0 text-[12.5px] leading-snug text-ink-soft">
            Se tienen en cuenta vuestros{' '}
            <Link to="/ajustes/gustos-ia" className="font-semibold text-tomato">
              gustos para la IA
            </Link>
            .
          </p>
        )}
      </form>

      <Footer>
        <button type="button" onClick={onPropose} className="flex h-[52px] items-center justify-center gap-2 rounded-full bg-tomato shadow-tomato text-[15px] font-extrabold text-white">
          <BulbIcon size={20} />
          Proponer platos
        </button>
      </Footer>

      {picking && (
        <PickDishSheet
          dishes={plates}
          selected={req.inspiredBy}
          onPick={(id) => {
            if (!req.inspiredBy.includes(id)) toggleInspired(id)
            setPicking(false)
          }}
          onClose={() => setPicking(false)}
        />
      )}
    </>
  )
}

function PickDishSheet({ dishes, selected, onPick, onClose }: { dishes: Dish[]; selected: string[]; onPick: (id: string) => void; onClose: () => void }) {
  const [q, setQ] = useState('')
  const visible = dishes.filter((d) => searchKey(d.name).includes(searchKey(q)))
  return (
    <Sheet label="Elegir un plato" title="Inspirado en…" onClose={onClose}>
      <label className="flex h-12 shrink-0 items-center gap-2 rounded-[14px] border-[1.5px] border-tomato px-3.5">
        <SearchIcon size={18} className="shrink-0 text-ink-soft" />
        <input aria-label="Buscar plato" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" className="min-w-0 flex-1 text-base outline-none" />
      </label>
      <ul className="m-0 mt-2 list-none p-0">
        {visible.map((d) => (
          <li key={d.id}>
            <button type="button" onClick={() => onPick(d.id)} className="flex min-h-12 w-full items-center gap-3 border-b border-rule text-left text-[15px] font-semibold">
              <Icon name={ideaCategory(d) as IconName} size={30} washColor={WASH[ideaCategory(d)]} />
              <span className="flex-1">{d.name}</span>
              {selected.includes(d.id) && <span className="text-[12.5px] font-bold text-tomato">Elegido</span>}
            </button>
          </li>
        ))}
        {visible.length === 0 && <li className="p-3 text-[14px] text-ink-soft">Ningún plato coincide.</li>}
      </ul>
    </Sheet>
  )
}

// ── Propuestas ─────────────────────────────────────────────────────────────────

const TAG = {
  slot: 'bg-ok-tint text-ok',
  time: 'bg-notice text-notice-ink',
  heavy: 'bg-tomato-tint text-tomato',
  plain: 'bg-rail text-chip-ink',
}

export function ideaTags(idea: Idea): { label: string; cls: string }[] {
  if (idea.role === 'postre') return [{ label: 'Postre', cls: 'bg-wash-postre text-tag-postre-ink' }, { label: minutesLabel(idea), cls: TAG.time }]
  const tags = [
    { label: idea.slot_fit === 'ambas' ? 'Comida o cena' : idea.slot_fit === 'comida' ? 'Comida' : 'Cena', cls: TAG.slot },
    { label: minutesLabel(idea), cls: TAG.time },
    idea.heaviness === 3 ? { label: 'Contundente', cls: TAG.heavy } : { label: idea.heaviness === 1 ? 'Ligero' : 'Normal', cls: TAG.plain },
  ]
  if (idea.tags.includes('tupper')) tags.push({ label: 'Tupper', cls: TAG.plain })
  return tags
}

export function IdeaCard({ idea, onOpen, onDiscard }: { idea: Idea; onOpen: () => void; onDiscard?: () => void }) {
  const cat = ideaCategory(idea)
  return (
    <article className="overflow-hidden rounded-note bg-note shadow-note">
      <button type="button" onClick={onOpen} className="flex w-full gap-3 px-3.5 pt-3.5 pb-2.5 text-left">
        <Icon name={cat as IconName} size={44} washColor={WASH[cat]} />
        <span className="flex min-w-0 flex-1 flex-col gap-[7px]">
          <span className="text-[15.5px] leading-[1.25] font-extrabold">{idea.name}</span>
          <span className="flex flex-wrap gap-[5px]">
            {ideaTags(idea).map((t) => (
              <span key={t.label} className={`flex h-6 items-center rounded-full px-2.5 text-[12.5px] font-bold ${t.cls}`}>
                {t.label}
              </span>
            ))}
          </span>
          {idea.why && <span className="font-hand text-[19px] leading-[1.1] font-bold text-pencil">{idea.why}</span>}
        </span>
      </button>
      <div className="mx-3.5 flex items-center gap-2 border-t-[1.5px] border-dashed border-rule pt-1.5 pb-1.5">
        {idea.source && <span className="min-w-0 truncate text-[12.5px] text-ink-soft">{idea.source.replace(/^https?:\/\//, '')}</span>}
        {onDiscard && (
          <button type="button" onClick={onDiscard} aria-label={`No nos convence: ${idea.name}`} className="ml-auto flex h-11 w-11 items-center justify-center text-pencil">
            <ThumbDownIcon size={19} />
          </button>
        )}
        <button type="button" onClick={onOpen} className={`${onDiscard ? '' : 'ml-auto my-1.5'} min-h-11 shrink-0 rounded-full border-[1.5px] border-tomato px-4 text-[13.5px] font-extrabold text-tomato`}>
          Ver receta
        </button>
      </div>
    </article>
  )
}

function SavedToast({ onClose, onWeek }: { onClose: () => void; onWeek: () => void }) {
  useEffect(() => {
    const t = setTimeout(onClose, 6000)
    return () => clearTimeout(t)
  }, [onClose])
  return (
    <div role="status" className="fixed inset-x-4 bottom-[max(96px,calc(env(safe-area-inset-bottom)+88px))] z-40 mx-auto flex max-w-[560px] items-center gap-2.5 rounded-note bg-ink py-3 pr-2 pl-3.5 text-note shadow-pop">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ok text-white">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
      </span>
      <span className="flex-1 text-[14px] leading-snug">Guardado en Platos</span>
      <button type="button" onClick={onWeek} className="flex h-11 items-center px-2.5 text-[13.5px] font-bold whitespace-nowrap text-tomato-tint">
        Ponerlo en la semana
      </button>
    </div>
  )
}

// ── Avisos ─────────────────────────────────────────────────────────────────────

const RECHARGE_URL = 'https://platform.deepseek.com/top_up'

function ErrorCard({ kind, message, onRetry, onBack }: { kind: IdeasErrorKind; message: string; onRetry: () => void; onBack: () => void }) {
  const spec = {
    offline: { icon: <WifiOffIcon size={22} />, wash: 'bg-rail text-chip-ink', title: 'Sin conexión', text: '', action: 'Reintentar', primary: false },
    bad_output: { icon: <SwapIcon size={22} />, wash: 'bg-tomato-tint text-tomato', title: 'No se han podido leer las ideas', text: '', action: 'Volver a pedir', primary: true },
    daily_limit: { icon: <ClockIcon size={22} />, wash: 'bg-notice text-notice-ink', title: 'Límite de hoy alcanzado', text: 'Mañana podréis pedir más ideas.', action: '', primary: false },
    no_balance: { icon: <CoinIcon size={22} />, wash: 'bg-notice text-notice-ink', title: 'Sin saldo en DeepSeek', text: '', action: 'Cómo recargar', primary: false },
    other: { icon: <SwapIcon size={22} />, wash: 'bg-tomato-tint text-tomato', title: 'No se han podido pedir ideas', text: message, action: 'Reintentar', primary: true },
  }[kind]
  const btn = `mt-1.5 flex h-10 items-center self-start rounded-full px-4 text-[13.5px] font-bold ${spec.primary ? 'bg-tomato shadow-tomato text-white' : 'bg-ok-tint text-ok'}`
  return (
    <div className="flex flex-col gap-3">
      <article role="alert" className="flex items-center gap-3 rounded-note bg-note px-4 py-3.5 shadow-note">
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${spec.wash}`}>{spec.icon}</span>
        <div className="flex flex-1 flex-col gap-1">
          <h2 className="m-0 text-[15px] font-semibold">{spec.title}</h2>
          {spec.text && <p className="m-0 text-[13px] leading-[1.45] text-chip-ink">{spec.text}</p>}
          {kind === 'no_balance' ? (
            <a href={RECHARGE_URL} target="_blank" rel="noreferrer" className={btn}>
              {spec.action}
            </a>
          ) : (
            spec.action && (
              <button type="button" onClick={onRetry} className={btn}>
                {spec.action}
              </button>
            )
          )}
        </div>
      </article>
      <button type="button" onClick={onBack} className="min-h-11 self-center text-[14px] font-semibold text-ink-soft">
        Volver a lo que pedí
      </button>
    </div>
  )
}
