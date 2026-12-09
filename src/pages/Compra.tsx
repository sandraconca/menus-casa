// «Próxima compra»: lista permanente del hogar, independiente del menú semanal.
// Sin cantidades de receta, envases ni equivalencias; una unidad de venta por producto.
import { useEffect, useState } from 'react'
import Icon, { type IconName } from '../components/Icon'
import MercadonaSendSheet from '../components/MercadonaSendSheet'
import ProductPhoto from '../components/ProductPhoto'
import ProductPicker from '../components/ProductPicker'
import { AddChoiceSheet, AddExtraSheet } from '../components/ShoppingSheets'
import Sheet from '../components/Sheet'
import { PrimaryButton, RoundCheck } from '../components/Cuaderno'
import { ChevronDownIcon, PlusIcon } from '../components/icons'
import { SECTIONS, type Section } from '../lib/recipes'
import { euro } from '../mercadona/format'
import { sectionForCategory } from '../shopping/extras'
import { mondayOf, weekRange } from '../lib/week'
import { usePurchaseList, type MenuSuggestion } from '../lib/usePurchaseList'
import type { PurchaseItem } from '../lib/purchaseList'

const STYLE: Record<Section, { icon: IconName; wash: string }> = {
  'Fruta y verdura': { icon: 'verdura', wash: '#E1EEE7' },
  'Carne y pescado': { icon: 'carne', wash: '#F4E3E1' },
  Refrigerados: { icon: 'queso', wash: '#F7EDD2' },
  Despensa: { icon: 'otro', wash: '#EEE8DF' },
  Congelados: { icon: 'pescado', wash: '#E5EDF1' },
  Otros: { icon: 'otro', wash: '#EEE8DF' },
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

export default function Compra() {
  const list = usePurchaseList()
  const [closed, setClosed] = useState<Set<Section>>(storedClosed)
  const [openItem, setOpenItem] = useState<PurchaseItem | null>(null)
  const [picking, setPicking] = useState<{ mode: 'new' } | { mode: 'associate'; item: PurchaseItem } | null>(null)
  const [adding, setAdding] = useState<'choice' | 'text' | null>(null)
  const [suggestOpen, setSuggestOpen] = useState(false)
  const [legacyOpen, setLegacyOpen] = useState(false)
  const [favoritesOpen, setFavoritesOpen] = useState(false)
  const [finishOpen, setFinishOpen] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [mercadonaOpen, setMercadonaOpen] = useState(false)

  useEffect(() => {
    try {
      localStorage.setItem(CLOSED_KEY, JSON.stringify([...closed]))
    } catch {
      // Sin almacenamiento: estado de sesión.
    }
  }, [closed])

  if (list.loading) return <main className="p-4 text-sm text-ink-soft">Cargando Próxima compra…</main>
  if (list.error && !list.list) return <main className="p-4 text-sm text-red">{list.error}</main>

  const sections = SECTIONS.map((section) => ({ section, items: list.items.filter((i) => i.section === section) })).filter(
    (s) => s.items.length > 0,
  )
  const pending = list.items.filter((i) => i.status === 'pending')
  const inCart = list.items.filter((i) => i.status === 'cart')
  const bought = list.items.filter((i) => i.status === 'bought')

  return (
    <main className="flex flex-1 flex-col pb-6">
      <header className="sticky top-0 z-20 border-b border-hairline bg-bg px-4 pt-[max(12px,env(safe-area-inset-top))] pb-2">
        <span className="text-[13px] font-semibold text-ink-soft">{list.saving ? 'Guardando…' : 'Compartida con tu hogar'}</span>
        <div className="flex items-center justify-between gap-2">
          <h1 className="m-0 font-display text-[30px] leading-[1.05] font-semibold text-red">Próxima compra</h1>
          <button
            type="button"
            aria-label="Añadir algo"
            onClick={() => setAdding('choice')}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-red text-white"
          >
            <PlusIcon size={22} />
          </button>
        </div>
      </header>

      <div className="mx-4 mt-2 flex flex-col gap-2 rounded-[16px] bg-card px-4 py-3 shadow-[var(--shadow-card)]">
        <div className="flex items-baseline justify-between">
          <span className="text-[14px] font-semibold">{pending.length} por comprar</span>
          <span className="text-[12px] text-ink-soft">{inCart.length} en el carro · {bought.length} comprados</span>
        </div>
        <div aria-hidden="true" className="h-[5px] overflow-hidden rounded-[3px] bg-[#EFE7DB]">
          <div
            className="h-[5px] rounded-[3px] bg-blue"
            style={{ width: `${list.items.length ? Math.round((bought.length / list.items.length) * 100) : 0}%` }}
          />
        </div>
      </div>

      {pending.length > 0 && (
        <div className="mx-4 mt-2 rounded-[16px] bg-card px-4 py-3 shadow-[var(--shadow-card)]">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[14px] font-semibold">Selección inicial</span>
            <strong className="text-[17px] font-semibold">{list.cost.total === 0 && list.cost.missing > 0 ? '—' : euro(list.cost.total)}</strong>
          </div>
          <p className="mt-0.5 mb-0 text-[12px] leading-snug text-ink-soft">
            Una unidad de cada producto pendiente; no es el presupuesto del mes.
            {list.cost.missing > 0 ? ` · ${list.cost.missing} sin precio` : ''}
          </p>
        </div>
      )}

      <div className="mx-4 mt-2 grid grid-cols-2 gap-2">
        <button type="button" onClick={() => setSuggestOpen(true)} className="min-h-11 rounded-full bg-card text-[12.5px] font-semibold text-red shadow-[var(--shadow-card)]">
          Añadir desde el menú
        </button>
        <button type="button" onClick={() => setFavoritesOpen(true)} className="min-h-11 rounded-full bg-card text-[12.5px] font-semibold text-red shadow-[var(--shadow-card)]">
          Añadir habituales
        </button>
        <button type="button" onClick={() => setLegacyOpen(true)} className="col-span-2 min-h-11 rounded-full bg-card text-[12px] font-semibold text-ink-soft shadow-[var(--shadow-card)]">
          Traer pendientes de una semana
        </button>
      </div>

      <button
        type="button"
        onClick={() => setMercadonaOpen(true)}
        disabled={pending.length === 0}
        className="mx-4 mt-2 flex min-h-11 items-center justify-center gap-2 rounded-full bg-card text-[13.5px] font-semibold text-red shadow-[var(--shadow-card)] disabled:opacity-50"
      >
        <Icon name="compra" size={20} washColor="#F8E1E1" />
        Enviar a Mercadona
      </button>

      <div className="flex flex-col gap-3 px-4 pt-3">
        {sections.map(({ section, items }) => {
          const open = !closed.has(section)
          const left = items.filter((i) => i.status === 'pending').length
          const style = STYLE[section]
          return (
            <section key={section} className="overflow-hidden rounded-[16px] bg-card shadow-[var(--shadow-card)]">
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setClosed((current) => {
                  const next = new Set(current)
                  if (next.has(section)) next.delete(section)
                  else next.add(section)
                  return next
                })}
                className="flex min-h-[52px] w-full items-center gap-2.5 px-3 text-left"
              >
                <Icon name={style.icon} size={24} washColor={style.wash} />
                <h2 className="m-0 flex-1 text-[12px] font-bold tracking-[0.8px] text-ink-soft uppercase">{section}</h2>
                <span className="text-[12px] text-ink-muted">{left} por comprar</span>
                <ChevronDownIcon size={16} className={`text-ink-muted ${open ? 'rotate-180' : ''}`} />
              </button>
              {open && (
                <ul className="m-0 list-none border-t border-hairline px-3">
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
          <p className="m-0 rounded-[18px] bg-card p-4 text-sm text-ink-soft shadow-[var(--shadow-card)]">
            Tu Próxima compra está vacía. Añade un producto, texto o sugerencias del menú.
          </p>
        )}

        <button
          type="button"
          onClick={() => setAdding('choice')}
          className="flex min-h-[52px] items-center justify-center gap-2 rounded-[16px] bg-card text-[14.5px] font-semibold text-red shadow-[var(--shadow-card)]"
        >
          <PlusIcon size={18} />
          Añadir algo (papel de cocina, fruta…)
        </button>

        <button type="button" onClick={() => setFinishOpen(true)} className="min-h-11 text-[13px] font-bold text-red">
          Finalizar compra
        </button>
        <button type="button" onClick={() => setHistoryOpen(true)} className="min-h-11 text-[12.5px] font-semibold text-ink-soft">
          Compras anteriores
        </button>
      </div>

      {list.error && <p role="alert" className="mx-4 mt-2 rounded-[10px] bg-red-tint px-3 py-2 text-[12.5px] text-red">{list.error}</p>}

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

      {legacyOpen && (
        <SuggestSheet
          currentWeek={mondayOf(new Date().toISOString().slice(0, 10))}
          load={list.weeklyPendingFor}
          onAdd={list.addSuggestions}
          title="Traer pendientes"
          subtitle="Elige una semana; no se importan todas"
          onClose={() => setLegacyOpen(false)}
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
    <li className="flex items-center gap-1 border-t border-[#EFE7DB] first:border-t-0">
      {item.status === 'bought' ? (
        <span className="flex h-[52px] w-9 shrink-0 items-center" aria-hidden="true">
          <span className="flex h-[22px] w-[22px] items-center justify-center rounded-full bg-[#EFE7DB] text-ink-soft">
            <span className="h-2 w-2 rounded-full bg-ink-soft" />
          </span>
        </span>
      ) : (
        <button type="button" role="checkbox" aria-checked={!pending} aria-label={`${item.name} en el carro`} onClick={onToggle} className="flex h-[52px] w-9 shrink-0 items-center">
          <span className={`flex h-[22px] w-[22px] items-center justify-center rounded-full ${pending ? 'border-[1.5px] border-[#CFC5B8]' : 'bg-blue text-white'}`}>
            {!pending && <span className="h-2 w-2 rounded-full bg-white" />}
          </span>
        </button>
      )}
      <button type="button" onClick={onOpen} className="flex min-h-[52px] min-w-0 flex-1 items-center gap-2.5 py-1.5 text-left">
        {product && <ProductPhoto url={product.thumbnail_url} alt={product.name} size={44} />}
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-[15px] font-semibold">{item.name}</span>
          <span className="truncate text-xs text-ink-soft">
            {item.status === 'bought' ? 'Comprado' : item.status === 'cart' ? 'En el carro' : product?.name ?? 'Texto libre'}
          </span>
        </span>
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
  return (
    <Sheet label={item.name} subtitle={item.section} title={item.name} onClose={onClose}>
      {product ? (
        <div className="flex items-center gap-3 rounded-[14px] border border-[#EFE7DB] p-3">
          <ProductPhoto url={product.thumbnail_url} alt={product.name} size={80} />
          <div className="min-w-0 flex-1">
            <div className="text-[15px] font-bold">{product.name}</div>
            <div className="text-[12.5px] text-ink-soft">{product.category ?? item.section}</div>
          </div>
        </div>
      ) : (
        <p className="m-0 text-sm text-ink-soft">Texto libre. Puedes elegir un producto para tener foto y enviarlo a Mercadona.</p>
      )}
      <div className="mt-3 flex flex-col gap-2">
        <button type="button" onClick={onChangeProduct} className="h-11 rounded-full border border-[#E2D8CA] text-[14px] font-semibold text-ink">
          {product ? 'Cambiar producto' : 'Elegir producto'}
        </button>
        {product && (
          <button type="button" onClick={onSaveFavorite} className="h-11 rounded-full border border-[#E2D8CA] text-[14px] font-semibold text-ink">
            Guardar como habitual de compra
          </button>
        )}
        <button type="button" onClick={() => onStatus('cart')} className="h-11 rounded-full border border-[#E2D8CA] text-[14px] font-semibold text-ink">
          En el carro
        </button>
        <button type="button" onClick={() => onStatus('bought')} className="h-11 rounded-full border border-[#E2D8CA] text-[14px] font-semibold text-ink">
          Comprado
        </button>
        <button type="button" onClick={onRemove} className="h-11 rounded-full border border-[#E2D8CA] text-[14px] font-semibold text-red">
          Ya lo tengo / Quitar de la lista
        </button>
      </div>
    </Sheet>
  )
}

function SuggestSheet({ currentWeek, load, onAdd, title = 'Añadir desde el menú', subtitle = 'Sugerencias; no se añaden solas', onClose }: {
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
      <label className="flex flex-col gap-1 text-[12px] font-semibold text-ink-soft">
        Semana
        <select value={week} onChange={(e) => setWeek(e.target.value)} className="h-11 rounded-xl border border-[#E2D8CA] bg-card px-3 text-base font-semibold text-ink">
          {weeks.map((w) => <option key={w} value={w}>{weekRange(w).replace(' – ', ' al ')}</option>)}
        </select>
      </label>
      {loading && <p className="m-0 py-4 text-sm text-ink-soft">Cargando ingredientes…</p>}
      {!loading && items.length === 0 && <p className="m-0 py-4 text-sm text-ink-soft">Esa semana no tiene comidas ni cenas planificadas.</p>}
      <div className="mt-3 flex flex-col">
        {items.map((item) => (
          <div key={item.key} className="flex min-h-[52px] items-center gap-2 border-t border-hairline first:border-t-0">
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
              <span className="truncate text-[14px] font-semibold">{item.name}</span>
              <span className="truncate text-[11.5px] text-ink-soft">{item.product ? item.product.name : 'Sin producto: se añadirá como texto'}</span>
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
    <Sheet label="Añadir habituales" title="Añadir habituales" subtitle="Elige los que faltan esta vez" onClose={onClose}>
      {favorites.length === 0 && <p className="m-0 py-3 text-sm text-ink-soft">Todavía no has guardado habituales. Guarda un producto desde su ficha.</p>}
      {favorites.map((f) => (
        <div key={f.product_id} className="flex min-h-[52px] items-center gap-2 border-t border-hairline first:border-t-0">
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
          <span className="min-w-0 flex-1 truncate text-[14px] font-semibold">{f.name}</span>
          <button type="button" onClick={() => onRemove(f.product_id)} className="h-11 px-2 text-[12px] font-semibold text-ink-soft">Quitar</button>
        </div>
      ))}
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
    <Sheet label="Finalizar compra" title="Finalizar compra" subtitle="Confirma qué has comprado" onClose={onClose}>
      <p className="m-0 text-[12.5px] text-ink-soft">Los no marcados pasarán a la siguiente Próxima compra. No se toca el carrito de Mercadona.</p>
      <div className="mt-3 flex flex-col">
        {items.map((item) => (
          <div key={item.id} className="flex min-h-[52px] items-center gap-2 border-t border-hairline first:border-t-0">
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
              <span className="truncate text-[14px] font-semibold">{item.name}</span>
              <span className="text-[11.5px] text-ink-soft">{item.status === 'cart' ? 'En el carro' : item.status === 'bought' ? 'Ya comprado' : 'Pendiente'}</span>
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
      {history.length === 0 && <p className="m-0 py-3 text-sm text-ink-soft">Todavía no hay compras finalizadas.</p>}
      {history.map((h) => (
        <div key={h.list.id} className="mt-3 rounded-[14px] border border-[#EFE7DB] p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-bold">{h.list.completed_at ? new Date(h.list.completed_at).toLocaleDateString('es-ES') : 'Compra'}</span>
            <button type="button" onClick={() => { onReadd(h.items); onClose() }} className="h-11 text-[12px] font-bold text-red">Volver a añadir</button>
          </div>
          <ul className="m-0 mt-1 list-none p-0">
            {h.items.map((i) => <li key={i.id} className="truncate text-[13px] text-ink-soft">{i.name}</li>)}
          </ul>
        </div>
      ))}
    </Sheet>
  )
}
