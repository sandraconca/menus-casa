// «Próxima compra»: lista permanente del hogar, independiente del menú semanal.
// Sin cantidades de receta, envases ni equivalencias; una unidad de venta por producto.
import { useEffect, useState } from 'react'
import Icon, { type IconName } from '../components/Icon'
import MercadonaSendSheet from '../components/MercadonaSendSheet'
import { showDemoNote } from '../demo/DemoUi'
import { IS_DEMO } from '../demo/flag'
import ProductPhoto from '../components/ProductPhoto'
import ProductPicker from '../components/ProductPicker'
import { AddChoiceSheet, AddExtraSheet } from '../components/ShoppingSheets'
import Sheet from '../components/Sheet'
import { InfoButton, PrimaryButton, RoundCheck, checkedTextClass, secondaryButtonClass } from '../components/Cuaderno'
import { ChevronDownIcon, ChevronRightIcon, ClipboardIcon, PlusIcon } from '../components/icons'
import { SECTIONS, type Section } from '../lib/recipes'
import { euro } from '../mercadona/format'
import { sectionForCategory } from '../shopping/extras'
import { mondayOf, weekRange } from '../lib/week'
import { usePurchaseList, type MenuSuggestion } from '../lib/usePurchaseList'
import type { PurchaseItem } from '../lib/purchaseList'
import { listAsText } from '../shopping/list-text'

const STYLE: Record<Section, { icon: IconName; wash: string }> = {
  'Fruta y verdura': { icon: 'verdura', wash: 'var(--color-wash-verdura)' },
  'Carne y pescado': { icon: 'carne', wash: 'var(--color-wash-carne)' },
  Refrigerados: { icon: 'queso', wash: 'var(--color-wash-queso)' },
  Despensa: { icon: 'otro', wash: 'var(--color-wash-otro)' },
  Congelados: { icon: 'pescado', wash: 'var(--color-wash-pescado)' },
  Otros: { icon: 'otro', wash: 'var(--color-wash-otro)' },
}
const CLOSED_KEY = 'gordi:proxima:closed:v1'

function storedClosed(): Set<Section> {
  try {
    const raw = localStorage.getItem(CLOSED_KEY)
    if (raw) {
      const parsed: unknown = JSON.parse(raw)
      if (Array.isArray(parsed)) return new Set(parsed.filter((s): s is Section => typeof s === 'string' && s in STYLE))
    }
  } catch {
    // Sin almacenamiento: estado de sesión.
  }
  return new Set()
}

/** Copia al portapapeles; si el navegador no deja, abre el menú de compartir del móvil. */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    try {
      if (navigator.share) {
        await navigator.share({ text })
        return true
      }
    } catch {
      // Cancelado o no disponible.
    }
    return false
  }
}

export default function Compra() {
  const list = usePurchaseList()
  const [closed, setClosed] = useState<Set<Section>>(storedClosed)
  const [openItem, setOpenItem] = useState<PurchaseItem | null>(null)
  const [picking, setPicking] = useState<{ mode: 'new' } | { mode: 'associate'; item: PurchaseItem } | null>(null)
  const [adding, setAdding] = useState<'choice' | 'text' | null>(null)
  const [suggestOpen, setSuggestOpen] = useState(false)
  const [favoritesOpen, setFavoritesOpen] = useState(false)
  const [finishOpen, setFinishOpen] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [mercadonaOpen, setMercadonaOpen] = useState(false)
  const [copied, setCopied] = useState<'ok' | 'fail' | null>(null)

  useEffect(() => {
    try {
      localStorage.setItem(CLOSED_KEY, JSON.stringify([...closed]))
    } catch {
      // Sin almacenamiento: estado de sesión.
    }
  }, [closed])

  if (list.loading) return <main className="p-6 text-center font-hand text-[22px] font-semibold text-pencil">Cargando la compra…</main>
  if (list.error && !list.list) return <main className="p-4 text-[14px] font-bold text-tomato-ink">{list.error}</main>

  const sections = SECTIONS.map((section) => ({ section, items: list.items.filter((i) => i.section === section) })).filter(
    (s) => s.items.length > 0,
  )
  const pending = list.items.filter((i) => i.status === 'pending')
  const inCart = list.items.filter((i) => i.status === 'cart')
  const bought = list.items.filter((i) => i.status === 'bought')

  return (
    <main className="flex flex-1 flex-col pb-6">
      <header className="paper sticky top-0 z-20 flex items-end justify-between gap-2 pt-[max(18px,env(safe-area-inset-top))] pr-3.5 pb-2 pl-5">
        <div className="flex min-w-0 flex-col">
          <span className="font-hand text-[22px] leading-none font-semibold text-pencil">
            {list.saving ? 'guardando…' : 'compartida con tu hogar'}
          </span>
          <h1 className="m-0 font-display text-[34px] leading-[1.15] font-semibold text-tomato">Compra</h1>
        </div>
        <PrimaryButton type="button" onClick={() => setAdding('choice')} className="mb-1 pr-4 pl-3">
          <PlusIcon size={16} />
          Añadir algo
        </PrimaryButton>
      </header>

      <div className="mx-4 mt-3 flex items-center gap-3 rounded-note bg-note px-4 pt-3.5 pb-4 shadow-note">
        <Icon name="compra" size={48} />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="flex flex-wrap items-baseline justify-between gap-x-2">
            <span className="font-display text-[18px] font-semibold whitespace-nowrap">{pending.length} por comprar</span>
            <span className="font-hand text-[19px] leading-none font-bold whitespace-nowrap text-pencil">
              {inCart.length} en el carro · {bought.length} hechos
            </span>
          </div>
          <div
            role="progressbar"
            aria-label="Progreso de la compra"
            aria-valuemin={0}
            aria-valuemax={list.items.length}
            aria-valuenow={inCart.length + bought.length}
            className="h-2.5 overflow-hidden rounded-[5px] bg-progress-track"
          >
            <div
              className="h-2.5 rounded-[5px] bg-progress"
              style={{ width: `${list.items.length ? Math.round(((inCart.length + bought.length) / list.items.length) * 100) : 0}%` }}
            />
          </div>
        </div>
      </div>

      {pending.length > 0 && (
        <div className="mx-4 mt-3 flex min-h-[52px] items-center gap-1 rounded-note bg-note pr-1 pl-4 shadow-note">
          <span className="flex-1 text-[15px] font-extrabold">Selección inicial</span>
          <span className="font-hand text-[24px] font-bold">
            {list.cost.total === 0 && list.cost.missing > 0 ? '—' : euro(list.cost.total)}
          </span>
          <InfoButton label="Qué es la selección inicial" title="Selección inicial">
            Una unidad de cada producto pendiente; no es el presupuesto del mes.
            {list.cost.missing > 0 ? ` Hay ${list.cost.missing} sin precio.` : ''}
          </InfoButton>
        </div>
      )}

      <div className="mx-4 mt-3 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => (IS_DEMO ? showDemoNote('mercadona') : setMercadonaOpen(true))}
          disabled={pending.length === 0}
          className={`${secondaryButtonClass} px-2 text-[13.5px] text-tomato disabled:opacity-50`}
        >
          <Icon name="compra" size={28} />
          A Mercadona
        </button>
        <button
          type="button"
          onClick={async () => {
            const text = listAsText(
              list.items.map((i) => ({ ...i, productName: i.product_id ? list.products.get(i.product_id)?.name : null })),
              new Date(),
            )
            setCopied((await copyText(text)) ? 'ok' : 'fail')
            setTimeout(() => setCopied(null), 2500)
          }}
          disabled={pending.length === 0}
          className={`${secondaryButtonClass} px-2 text-[13.5px] disabled:opacity-50`}
        >
          <ClipboardIcon size={18} />
          <span aria-live="polite">{copied === 'ok' ? '¡Copiada!' : copied === 'fail' ? 'No se pudo' : 'Copiar lista'}</span>
        </button>
      </div>

      {(pending.length > 0 || inCart.length > 0) && (
        <div className="mx-4 mt-3 -mb-2 flex justify-end">
          <button
            type="button"
            disabled={list.saving}
            onClick={() => void (pending.length > 0 ? list.setManyStatus(pending, 'cart') : list.setManyStatus(inCart, 'pending'))}
            className="min-h-11 px-2 text-[14px] font-extrabold text-tomato disabled:opacity-50"
          >
            {pending.length > 0 ? 'Seleccionar todo' : 'Quitar selección'}
          </button>
        </div>
      )}

      <div className="flex flex-col gap-4 px-4 pt-5">
        {sections.map(({ section, items }) => {
          const open = !closed.has(section)
          const left = items.filter((i) => i.status === 'pending').length
          const style = STYLE[section]
          return (
            <section key={section} className="overflow-hidden rounded-note bg-note shadow-note">
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setClosed((current) => {
                  const next = new Set(current)
                  if (next.has(section)) next.delete(section)
                  else next.add(section)
                  return next
                })}
                className="flex min-h-[58px] w-full items-center gap-2.5 pr-4 pl-2.5 text-left"
              >
                <Icon name={style.icon} size={36} washColor={style.wash} />
                <h2 className="m-0 flex-1 font-display text-[18px] font-semibold">{section}</h2>
                <span className="font-hand text-[19px] font-bold text-pencil">faltan {left}</span>
                <ChevronDownIcon size={16} className={`text-pencil transition-[rotate] duration-200 ${open ? 'rotate-180' : ''}`} />
              </button>
              {open && (
                <ul className="anim-unfold m-0 list-none border-t-[1.5px] border-dashed border-rule p-0">
                  {items.map((item) => (
                    <PurchaseRow
                      key={item.id}
                      item={item}
                      product={item.product_id ? list.products.get(item.product_id) : undefined}
                      onToggle={() => list.setStatus(item, item.status === 'cart' ? 'pending' : 'cart')}
                      onOpen={() => setOpenItem(item)}
                    />
                  ))}
                </ul>
              )}
            </section>
          )
        })}

        {list.items.length === 0 && (
          <p className="m-0 rounded-note bg-note p-5 text-center text-[15px] font-bold text-ink-soft shadow-note">
            La lista está vacía.
          </p>
        )}

        <div className="mt-1 flex flex-col items-center gap-0.5">
          <button type="button" onClick={() => setFinishOpen(true)} className="min-h-11 px-4 text-[15px] font-extrabold text-tomato">
            Finalizar compra
          </button>
          <button type="button" onClick={() => setHistoryOpen(true)} className="min-h-11 px-4 text-[14px] font-bold text-ink-soft">
            Compras anteriores
          </button>
        </div>
      </div>

      {list.error && <p role="alert" className="mx-4 mt-2 rounded-[14px] bg-tomato-tint px-3.5 py-2.5 text-[13.5px] font-bold text-tomato-ink">{list.error}</p>}

      {openItem && (
        <ItemSheet
          item={openItem}
          product={openItem.product_id ? list.products.get(openItem.product_id) : undefined}
          onClose={() => setOpenItem(null)}
          onStatus={(status) => {
            void list.setStatus(openItem, status)
            setOpenItem(null)
          }}
          onRemove={() => {
            void list.removeItem(openItem)
            setOpenItem(null)
          }}
          onChangeProduct={() => {
            setOpenItem(null)
            setPicking({ mode: 'associate', item: openItem })
          }}
          onSaveFavorite={() => {
            const product = openItem.product_id ? list.products.get(openItem.product_id) : undefined
            if (product) void list.saveFavorite(product, openItem.section)
          }}
        />
      )}

      {picking && (
        <ProductPicker
          ingredientName={picking.mode === 'associate' ? picking.item.name : ''}
          section={picking.mode === 'associate' ? picking.item.section : null}
          currentId={picking.mode === 'associate' ? picking.item.product_id : null}
          habitualId={null}
          catalog={list.catalog}
          onUse={(product) => {
            const section = sectionForCategory(product.category)
            if (picking.mode === 'associate') void list.associate(picking.item, product, section)
            else void list.addProduct(product, section)
            setPicking(null)
          }}
          onClose={() => setPicking(null)}
        />
      )}

      {adding === 'choice' && (
        <AddChoiceSheet
          onSearch={() => {
            setAdding(null)
            setPicking({ mode: 'new' })
          }}
          onText={() => setAdding('text')}
          onMenu={() => {
            setAdding(null)
            setSuggestOpen(true)
          }}
          onFavorites={() => {
            setAdding(null)
            setFavoritesOpen(true)
          }}
          onClose={() => setAdding(null)}
        />
      )}
      {adding === 'text' && <AddExtraSheet onAdd={(name, section) => void list.addText(name, section)} onClose={() => setAdding(null)} />}

      {suggestOpen && (
        <SuggestSheet
          currentWeek={mondayOf(new Date().toISOString().slice(0, 10))}
          load={list.suggestionsFor}
          onAdd={list.addSuggestions}
          onClose={() => setSuggestOpen(false)}
        />
      )}

      {favoritesOpen && (
        <FavoritesSheet
          favorites={list.favorites}
          onAdd={list.addFavorites}
          onRemove={list.deleteFavorite}
          onClose={() => setFavoritesOpen(false)}
        />
      )}

      {finishOpen && (
        <FinishSheet items={list.items} onFinish={list.finish} onClose={() => setFinishOpen(false)} />
      )}

      {historyOpen && (
        <HistorySheet history={list.history} onReadd={list.addHistoryItems} onClose={() => setHistoryOpen(false)} />
      )}

      {mercadonaOpen && (
        <MercadonaSendSheet
          onResolveProduct={(itemId) => {
            const item = list.items.find((i) => i.id === itemId)
            setMercadonaOpen(false)
            if (item) setPicking({ mode: 'associate', item })
          }}
          onSent={(productIds) => {
            for (const item of list.items) {
              if (item.product_id && productIds.includes(item.product_id) && item.status === 'pending') {
                void list.setStatus(item, 'cart')
              }
            }
          }}
          onClose={() => setMercadonaOpen(false)}
        />
      )}
    </main>
  )
}

function PurchaseRow({ item, product, onToggle, onOpen }: {
  item: PurchaseItem
  product?: ReturnType<ReturnType<typeof usePurchaseList>['products']['get']>
  onToggle: () => void
  onOpen: () => void
}) {
  const pending = item.status === 'pending'
  return (
    <li className="flex min-h-[60px] items-center gap-1 border-t-[1.5px] border-dashed border-rule pr-3 pl-1.5 first:border-t-0">
      <RoundCheck
        checked={!pending}
        disabled={item.status === 'bought'}
        onChange={onToggle}
        label={item.status === 'bought' ? `${item.name}, comprado` : `${item.name} en el carro`}
      />
      <button type="button" onClick={onOpen} className="flex min-h-[56px] min-w-0 flex-1 items-center gap-2.5 py-1.5 text-left">
        <span className={`flex min-w-0 flex-1 flex-col ${pending ? '' : checkedTextClass}`}>
          <span className="text-[15.5px] leading-tight font-extrabold">{item.name}</span>
          <span className="truncate text-[12.5px] font-semibold text-ink-soft">
            {item.status === 'bought' ? 'Comprado' : item.status === 'cart' ? 'En el carro' : product?.name ?? 'Texto libre'}
          </span>
        </span>
        {product && <ProductPhoto url={product.thumbnail_url} alt={product.name} size={44} />}
      </button>
    </li>
  )
}

function ItemSheet({ item, product, onClose, onStatus, onRemove, onChangeProduct, onSaveFavorite }: {
  item: PurchaseItem
  product?: ReturnType<ReturnType<typeof usePurchaseList>['products']['get']>
  onClose: () => void
  onStatus: (status: PurchaseItem['status']) => void
  onRemove: () => void
  onChangeProduct: () => void
  onSaveFavorite: () => void
}) {
  const style = STYLE[item.section]
  const row = 'flex min-h-[52px] w-full items-center gap-2 border-t-[1.5px] border-dashed border-rule pr-3.5 pl-4 text-left first:border-t-0'
  return (
    <Sheet
      label={item.name}
      subtitle={item.section.toLowerCase()}
      title={item.name}
      icon={<Icon name={style.icon} size={58} washColor={style.wash} />}
      onClose={onClose}
    >
      <div className="flex flex-col gap-3.5 pb-1">
        <div className="overflow-hidden rounded-note bg-note shadow-note">
          {product ? (
            <div className="flex items-center gap-3 p-3">
              <ProductPhoto url={product.thumbnail_url} alt={product.name} size={72} />
              <div className="min-w-0 flex-1">
                <div className="text-[15px] font-extrabold">{product.name}</div>
                <div className="text-[12.5px] font-semibold text-ink-soft">{product.category ?? item.section}</div>
              </div>
            </div>
          ) : (
            <div className="flex min-h-[52px] items-center pr-1 pl-4">
              <span className="flex-1 text-[15px] font-extrabold">Texto libre</span>
              <InfoButton label="Qué es texto libre" title="Texto libre">
                Puedes elegir un producto para tener foto y enviarlo a Mercadona.
              </InfoButton>
            </div>
          )}
          <button type="button" onClick={onChangeProduct} className={row}>
            <span className="flex-1 text-[15px] font-extrabold">Producto de Mercadona</span>
            <span className="text-[13.5px] font-extrabold text-pencil">{product ? 'Cambiar' : 'Elegir'}</span>
            <ChevronRightIcon size={16} className="text-pencil" />
          </button>
          {product && (
            <button type="button" onClick={onSaveFavorite} className={row}>
              <span className="flex-1 text-[15px] font-extrabold">Guardar como habitual</span>
              <ChevronRightIcon size={16} className="text-pencil" />
            </button>
          )}
        </div>
        <button type="button" onClick={onRemove} className="min-h-11 self-center px-4 text-[14px] font-extrabold text-tomato">
          Ya lo tengo · quitar de la lista
        </button>
        <div className="grid grid-cols-2 gap-2.5">
          <button type="button" onClick={() => onStatus('cart')} className={secondaryButtonClass}>
            En el carro
          </button>
          <PrimaryButton type="button" onClick={() => onStatus('bought')}>
            Comprado
          </PrimaryButton>
        </div>
      </div>
    </Sheet>
  )
}

function SuggestSheet({ currentWeek, load, onAdd, title = 'Añadir desde el menú', subtitle = 'elige qué añadir', onClose }: {
  currentWeek: string
  load: (week: string) => Promise<MenuSuggestion[]>
  onAdd: (suggestions: MenuSuggestion[]) => void
  title?: string
  subtitle?: string
  onClose: () => void
}) {
  const weeks = Array.from({ length: 9 }, (_, i) => {
    const date = new Date(`${currentWeek}T12:00:00Z`)
    date.setUTCDate(date.getUTCDate() - 7 * (4 - i))
    return date.toISOString().slice(0, 10)
  })
  const [week, setWeek] = useState(currentWeek)
  const [items, setItems] = useState<MenuSuggestion[]>([])
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    let alive = true
    setLoading(true)
    load(week)
      .then((next) => {
        if (!alive) return
        setItems(next)
        setSelected(new Set(next.map((i) => i.key)))
      })
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [load, week])
  return (
    <Sheet label={title} title={title} subtitle={subtitle} onClose={onClose}>
      <label className="flex flex-col gap-1.5 px-1 font-display text-[15px] font-semibold text-ink">
        Semana
        <select value={week} onChange={(e) => setWeek(e.target.value)} className="min-h-[50px] rounded-[14px] border-[1.5px] border-chip-line bg-white px-3 font-sans text-base font-bold text-ink">
          {weeks.map((w) => <option key={w} value={w}>{weekRange(w).replace(' – ', ' al ')}</option>)}
        </select>
      </label>
      {loading && <p className="m-0 py-4 text-center text-[14px] font-bold text-ink-soft">Cargando ingredientes…</p>}
      {!loading && items.length === 0 && <p className="m-0 py-4 text-center text-[14px] font-bold text-ink-soft">Esa semana no tiene comidas ni cenas planificadas.</p>}
      <div className="mt-3 flex flex-col overflow-hidden rounded-note bg-note shadow-note empty:hidden">
        {items.map((item) => (
          <div key={item.key} className="flex min-h-[56px] items-center gap-1 border-t-[1.5px] border-dashed border-rule pr-3 pl-1 first:border-t-0">
            <RoundCheck
              checked={selected.has(item.key)}
              onChange={() => setSelected((current) => {
                const next = new Set(current)
                if (next.has(item.key)) next.delete(item.key)
                else next.add(item.key)
                return next
              })}
              label={`Seleccionar ${item.name}`}
            />
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-[15px] font-extrabold">{item.name}</span>
              <span className="truncate text-[12.5px] font-semibold text-ink-soft">{item.product ? item.product.name : 'Sin producto: se añadirá como texto'}</span>
            </div>
          </div>
        ))}
      </div>
      <PrimaryButton type="button" disabled={selected.size === 0 || loading} onClick={() => { onAdd(items.filter((i) => selected.has(i.key))); onClose() }} className="mt-3 w-full">
        Añadir {selected.size} sugerencias
      </PrimaryButton>
    </Sheet>
  )
}

function FavoritesSheet({ favorites, onAdd, onRemove, onClose }: {
  favorites: { product_id: string; name: string; section: Section; product: unknown }[]
  onAdd: (ids: string[]) => void
  onRemove: (id: string) => void
  onClose: () => void
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set())
  return (
    <Sheet label="Añadir habituales" title="Añadir habituales" subtitle="los que faltan esta vez" onClose={onClose}>
      {favorites.length === 0 && <p className="m-0 py-3 text-center text-[14px] font-bold text-ink-soft">Todavía no has guardado habituales. Guarda un producto desde su ficha.</p>}
      <div className="flex flex-col overflow-hidden rounded-note bg-note shadow-note empty:hidden">
      {favorites.map((f) => (
        <div key={f.product_id} className="flex min-h-[56px] items-center gap-1 border-t-[1.5px] border-dashed border-rule pr-1 pl-1 first:border-t-0">
          <RoundCheck
            checked={selected.has(f.product_id)}
            onChange={() => setSelected((current) => {
              const next = new Set(current)
              if (next.has(f.product_id)) next.delete(f.product_id)
              else next.add(f.product_id)
              return next
            })}
            label={`Seleccionar ${f.name}`}
          />
          <span className="min-w-0 flex-1 truncate text-[15px] font-extrabold">{f.name}</span>
          <button type="button" onClick={() => onRemove(f.product_id)} className="h-11 px-3 text-[13.5px] font-extrabold text-ink-soft">Quitar</button>
        </div>
      ))}
      </div>
      <PrimaryButton type="button" disabled={selected.size === 0} onClick={() => { onAdd([...selected]); onClose() }} className="mt-3 w-full">
        Añadir {selected.size} habituales
      </PrimaryButton>
    </Sheet>
  )
}

function FinishSheet({ items, onFinish, onClose }: {
  items: PurchaseItem[]
  onFinish: (ids: string[]) => void
  onClose: () => void
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set(items.filter((i) => i.status === 'cart').map((i) => i.id)))
  return (
    <Sheet label="Finalizar compra" title="Finalizar compra" subtitle="confirma qué has comprado" onClose={onClose}>
      <div className="-mt-1 flex justify-end">
        <InfoButton label="Qué pasa al finalizar" title="Finalizar compra">
          Los no marcados pasarán a la siguiente lista. No se toca el carrito de Mercadona.
        </InfoButton>
      </div>
      <div className="flex flex-col overflow-hidden rounded-note bg-note shadow-note">
        {items.map((item) => (
          <div key={item.id} className="flex min-h-[56px] items-center gap-1 border-t-[1.5px] border-dashed border-rule pr-3 pl-1 first:border-t-0">
            <RoundCheck
              checked={selected.has(item.id)}
              onChange={() => setSelected((current) => {
                const next = new Set(current)
                if (next.has(item.id)) next.delete(item.id)
                else next.add(item.id)
                return next
              })}
              label={`Marcar ${item.name} como comprado`}
            />
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-[15px] font-extrabold">{item.name}</span>
              <span className="text-[12.5px] font-semibold text-ink-soft">{item.status === 'cart' ? 'En el carro' : item.status === 'bought' ? 'Ya comprado' : 'Pendiente'}</span>
            </div>
          </div>
        ))}
      </div>
      <PrimaryButton type="button" onClick={() => { onFinish([...selected]); onClose() }} className="mt-3 w-full">
        Finalizar y archivar {selected.size}
      </PrimaryButton>
    </Sheet>
  )
}

function HistorySheet({ history, onReadd, onClose }: {
  history: { list: { id: string; completed_at: string | null }; items: PurchaseItem[] }[]
  onReadd: (items: PurchaseItem[]) => void
  onClose: () => void
}) {
  return (
    <Sheet label="Compras anteriores" title="Compras anteriores" onClose={onClose}>
      {history.length === 0 && <p className="m-0 py-3 text-center text-[14px] font-bold text-ink-soft">Todavía no hay compras finalizadas.</p>}
      {history.map((h) => (
        <div key={h.list.id} className="mt-3 rounded-note bg-note px-4 pt-1 pb-3 shadow-note">
          <div className="flex items-center justify-between gap-2">
            <span className="font-hand text-[21px] font-bold text-pencil">{h.list.completed_at ? new Date(h.list.completed_at).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' }) : 'compra'}</span>
            <button type="button" onClick={() => { onReadd(h.items); onClose() }} className="h-11 text-[13.5px] font-extrabold text-tomato">Volver a añadir</button>
          </div>
          <ul className="m-0 list-none p-0">
            {h.items.map((i) => <li key={i.id} className="truncate text-[14px] font-semibold text-chip-ink">{i.name}</li>)}
          </ul>
        </div>
      ))}
    </Sheet>
  )
}
