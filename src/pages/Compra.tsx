// Lista de la compra (docs/mockup/ListaCompra.dc.html): /compra?w=AAAA-MM-DD (por defecto, esta semana).
// Lo que pide el menú se calcula en src/shopping; aquí se marcan «en el carro», «ya tengo» y lo añadido a mano.
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import Icon, { type IconName } from '../components/Icon'
import MercadonaSendSheet from '../components/MercadonaSendSheet'
import ProductPhoto from '../components/ProductPhoto'
import ProductPicker from '../components/ProductPicker'
import { AddChoiceSheet, AddExtraSheet, ExtraSheet, ItemSheet, ProductExtraSheet } from '../components/ShoppingSheets'
import { CheckIcon, ChevronDownIcon, ChevronRightIcon, CloseIcon, PlusIcon } from '../components/icons'
import type { CatalogRow } from '../lib/products'
import { formatQuantity, type Section } from '../lib/recipes'
import { euro, offerText, shortDate } from '../mercadona/format'
import { useShopping } from '../lib/useShopping'
import { isMonday, isoDate, mondayOf, weekRange } from '../lib/week'
import { extraQuantityText } from '../shopping/extras'
import { boughtDecision, formatAmounts, itemState, type Extra, type Item, type Line } from '../shopping/list'
import type { ExtraBreakdown, PurchaseLine } from '../shopping/purchase'
import { weekProductId } from '../shopping/products'

const SECTION_STYLE: Record<Section, { icon: IconName; wash: string }> = {
  'Fruta y verdura': { icon: 'verdura', wash: '#E1EEE7' },
  'Carne y pescado': { icon: 'carne', wash: '#F4E3E1' },
  Refrigerados: { icon: 'queso', wash: '#F7EDD2' },
  Despensa: { icon: 'otro', wash: '#EEE8DF' },
  Congelados: { icon: 'pescado', wash: '#E5EDF1' },
  Otros: { icon: 'otro', wash: '#EEE8DF' },
}

/** Texto pequeño bajo el nombre: cómo va o el producto elegido. Nunca los platos de origen. */
function lineSub(line: Line, product: CatalogRow | undefined): { text: string; tone: string } {
  const { decision, have } = line
  if (line.boughtStale) return { text: 'Ahora hace falta más: vuelve a cogerlo', tone: 'text-[#6B5210]' }
  if (have === 'todo') return { text: 'Ya lo tenéis', tone: 'text-ink-soft' }
  if (have === 'parte' && line.single && decision.have_qty !== null) {
    return {
      text: `Necesitáis ${formatQuantity(line.single.quantity, line.single.unit)} · ya tenéis ${formatQuantity(decision.have_qty, line.single.unit)}`,
      tone: 'text-[#2448B8]',
    }
  }
  if (product) return { text: product.name, tone: 'text-[#4A3F37]' }
  return { text: '', tone: 'text-ink-soft' }
}

export default function Compra() {
  const [params] = useSearchParams()
  const today = isoDate(new Date())
  const w = params.get('w')
  const weekStart = isMonday(w) ? w : mondayOf(today)
  const shop = useShopping(weekStart)
  const [closed, setClosed] = useState<Set<Section>>(new Set(['Despensa', 'Congelados']))
  const [openItem, setOpenItem] = useState<string | null>(null)
  const [picking, setPicking] = useState<string | null>(null)
  const [openExtra, setOpenExtra] = useState<Extra | null>(null)
  const [adding, setAdding] = useState<'choice' | 'text' | null>(null)
  const [pickingExtra, setPickingExtra] = useState<{ mode: 'new' } | { mode: 'edit'; extra: Extra } | null>(null)
  const [productExtra, setProductExtra] = useState<{ product: CatalogRow; extra?: Extra } | null>(null)
  const [mercadonaOpen, setMercadonaOpen] = useState(false)
  const [resumeMercadona, setResumeMercadona] = useState(false)
  const [showBasics, setShowBasics] = useState(false)
  const [showExcluded, setShowExcluded] = useState(false)

  const list = shop.list
  const allLines = list ? [...list.sections.flatMap((s) => s.items.flatMap((i) => (i.kind === 'line' ? [i.line] : []))), ...list.basics, ...list.excluded] : []
  const itemLine = openItem ? allLines.find((l) => l.need.ingredient.id === openItem) : undefined
  const pickLine = picking ? allLines.find((l) => l.need.ingredient.id === picking) : undefined
  const purchaseByIngredient = new Map<string, PurchaseLine>()
  const purchaseByProduct = new Map<string, PurchaseLine>()
  const purchasePrimary = new Set<string>()
  for (const p of shop.purchase?.lines ?? []) {
    for (const o of p.origins) purchaseByIngredient.set(o.ingredientId, p)
    purchaseByProduct.set(p.product.id, p)
    if (p.origins[0]) purchasePrimary.add(p.origins[0].ingredientId)
  }
  const extraBreakdown = (id: string): ExtraBreakdown | undefined =>
    shop.purchase?.lines.flatMap((l) => l.extras).find((e) => e.id === id)
  const itemPurchase = itemLine ? (purchaseByIngredient.get(itemLine.need.ingredient.id) ?? null) : null
  const productOf = (line: Line) => {
    const id = weekProductId(line.decision)
    return id ? shop.products.get(id) : undefined
  }
  const range = weekRange(weekStart).replace(' – ', ' al ')
  const issues = shop.issues
  const purchase = shop.purchase
  const dates = purchase?.priceDates ?? []
  const priceDateText =
    dates.length === 0 ? '' : dates.length === 1 ? `precios del ${shortDate(dates[0])}` : `precios entre ${shortDate(dates[0])} y ${shortDate(dates[dates.length - 1])}`

  const toggleSection = (s: Section) =>
    setClosed((c) => {
      const next = new Set(c)
      if (next.has(s)) next.delete(s)
      else next.add(s)
      return next
    })

  function toggle(item: Item) {
    if (item.kind === 'extra') return shop.toggleExtra(item.extra)
    const { line } = item
    const group = purchaseByIngredient.get(line.need.ingredient.id)
    // Un producto compartido se compra una vez: la marca de «en el carro» se aplica a todos sus
    // ingredientes para que no queden envases/importes duplicados en la lista.
    if (group && group.origins.length > 1) {
      const next = !line.bought
      for (const origin of group.origins) {
        const other = allLines.find((l) => l.need.ingredient.id === origin.ingredientId)
        if (other) shop.decide(other.need.ingredient.id, boughtDecision(other, next))
      }
      return
    }
    shop.decide(line.need.ingredient.id, boughtDecision(line, !line.bought))
  }

  const renderItem = (item: Item) => (
    <ItemRow
      key={item.kind === 'line' ? item.line.need.ingredient.id : item.extra.id}
      item={item}
      product={item.kind === 'line' ? productOf(item.line) : undefined}
      extraProduct={item.kind === 'extra' && item.extra.product_id ? shop.products.get(item.extra.product_id) : undefined}
      purchase={item.kind === 'line' ? purchaseByIngredient.get(item.line.need.ingredient.id) : undefined}
      purchasePrimary={item.kind === 'line' ? purchasePrimary.has(item.line.need.ingredient.id) : true}
      extraBreakdown={item.kind === 'extra' ? extraBreakdown(item.extra.id) : undefined}
      onToggle={() => toggle(item)}
      onOpen={() => (item.kind === 'line' ? setOpenItem(item.line.need.ingredient.id) : setOpenExtra(item.extra))}
    />
  )
  const renderItems = (items: Item[], card = true) => (
    <ul className={`m-0 list-none ${card ? 'overflow-hidden rounded-[16px] bg-card px-3 shadow-[var(--shadow-card)]' : ''}`}>{items.map(renderItem)}</ul>
  )
  const openSections = list?.sections.filter(({ section }) => section !== 'Despensa' && section !== 'Congelados') ?? []
  const groupedSections = list?.sections.filter(({ section }) => section === 'Despensa' || section === 'Congelados') ?? []

  return (
    <main className="flex flex-1 flex-col pb-6">
      <header className="sticky top-0 z-20 border-b border-hairline bg-bg px-4 pt-[max(12px,env(safe-area-inset-top))] pb-2">
        <div className="mx-auto flex w-full max-w-[640px] items-start justify-between gap-2">
          <div className="flex min-w-0 flex-col gap-0.5">
            <div className="flex items-center gap-2">
              <Link to={`/semana?w=${weekStart}`} className="text-[13px] font-medium text-ink-soft">
                Semana del {range}
              </Link>
              {(shop.saving || shop.lastSavedAt) && (
                <span aria-live="polite" className="text-[11.5px] font-semibold text-ink-soft">
                  {shop.saving ? 'Guardando…' : 'Guardado'}
                </span>
              )}
            </div>
            <h1 className="m-0 min-w-0 font-display text-[31px] leading-[1.05] font-semibold tracking-[0.2px] text-red">
              Lista de la compra
            </h1>
          </div>
          {shop.hasSlots && (
            <button
              type="button"
              aria-label="Añadir algo a la lista"
              onClick={() => setAdding('choice')}
              className="mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-red text-white"
            >
              <PlusIcon size={18} />
            </button>
          )}
        </div>
      </header>

      {shop.error && (
        <div role="alert" className="mx-4 mt-2 flex items-center gap-2 rounded-[14px] bg-[#F8E1E1] pl-3.5 text-sm font-medium text-[#A3132A]">
          <span className="flex-1 py-2.5">{shop.error}</span>
          <button onClick={shop.dismissError} aria-label="Cerrar aviso" className="flex h-11 w-11 shrink-0 items-center justify-center">
            <CloseIcon size={18} />
          </button>
        </div>
      )}

      {shop.loading && <p className="px-4 py-10 text-center text-sm text-ink-soft">Cargando la lista…</p>}

      {!shop.loading && !shop.hasSlots && (
        <div className="mx-4 mt-4 flex flex-col items-start gap-3 rounded-[22px] bg-surface p-5">
          <h2 className="m-0 text-[17px] font-bold">{shop.hasMenu ? 'Esta semana no tiene platos' : 'Esta semana aún no tiene menú'}</h2>
          <p className="m-0 text-sm leading-relaxed text-ink-muted">La lista sale de los platos de la semana. Prepara el menú y vuelve aquí.</p>
          <Link to={`/semana?w=${weekStart}`} className="flex h-12 items-center rounded-2xl bg-accent px-5 text-[15px] font-bold text-white">
            Ir a la semana
          </Link>
        </div>
      )}

      {list && issues && shop.hasSlots && (
        <>
          <div className="mx-4 mt-2 flex flex-col gap-2 rounded-[16px] bg-card px-4 py-3 shadow-[var(--shadow-card)]">
            <div className="flex items-baseline justify-between">
              <span className="text-[14px] font-semibold">
                {list.done} de {list.total} en el carro
              </span>
              <span className="text-[12px] text-ink-soft">{list.total - list.done} por coger</span>
            </div>
            <div aria-hidden="true" className="h-[5px] overflow-hidden rounded-[3px] bg-[#EFE7DB]">
              <div className="h-[5px] rounded-[3px] bg-blue" style={{ width: `${list.total ? Math.round((list.done / list.total) * 100) : 0}%` }} />
            </div>
          </div>

          {purchase && purchase.lines.length > 0 && (
            <div className="mx-4 mt-2 rounded-[16px] bg-card px-4 py-3 shadow-[var(--shadow-card)]">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[14px] font-semibold">Coste estimado</span>
                <strong className="text-[17px] font-semibold">{purchase.totalKnown === 0 && (purchase.pendingPriceCount > 0 || purchase.reviewCount > 0) ? '—' : euro(purchase.totalKnown)}</strong>
              </div>
              <p className="mt-0.5 mb-0 text-[12px] leading-snug text-ink-soft">
                {priceDateText || 'sin fecha de precios'}
                {purchase.pendingPriceCount > 0
                  ? ` · ${purchase.pendingPriceCount} ${purchase.pendingPriceCount === 1 ? 'línea' : 'líneas'} sin precio`
                  : purchase.reviewCount === 0
                    ? ' · todas con precio'
                    : ''}
                {purchase.reviewCount > 0 ? ` · ${purchase.reviewCount} por revisar` : ''}
              </p>
            </div>
          )}

          {shop.hasSlots && (
            <button
              type="button"
              onClick={() => setMercadonaOpen(true)}
              className="mx-4 mt-2 flex h-11 items-center justify-center gap-2 rounded-full bg-card text-[13.5px] font-semibold text-red shadow-[var(--shadow-card)]"
            >
              <Icon name="compra" size={20} washColor="#F8E1E1" />
              Enviar a Mercadona
            </button>
          )}

          {issues.noIngredients.length > 0 && (
            <Link
              to={issues.noIngredients.length === 1 ? `/platos/${issues.noIngredients[0].id}` : '/platos?pendientes=1'}
              className="mx-4 mt-2 flex min-h-10 items-center gap-2 rounded-full bg-yellow-tint px-3.5 py-1.5 text-[13px] font-semibold text-yellow-ink"
            >
              <span className="h-2 w-2 shrink-0 rounded-full bg-yellow" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <strong>Sin ingredientes, no cuentan:</strong> {issues.noIngredients.map((d) => d.name).join(', ')}.
              </span>
              <ChevronRightIcon size={16} className="shrink-0" />
            </Link>
          )}

          <div className="flex flex-col gap-3 px-4 pt-1.5">
            {openSections.map(({ section, items }) => {
              const open = !closed.has(section)
              const left = items.filter((i) => itemState(i) === 'pending').length
              const style = SECTION_STYLE[section]
              return (
                <section key={section} className="flex flex-col">
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => toggleSection(section)}
                    className={`flex items-center gap-2 text-left ${
                      open
                        ? 'min-h-10 px-1 pb-1.5'
                        : 'min-h-[52px] rounded-[16px] bg-card px-3 shadow-[var(--shadow-card)]'
                    }`}
                  >
                    <Icon name={style.icon} size={24} washColor={style.wash} />
                    <h2 className="m-0 flex-1 text-[12px] font-bold tracking-[0.8px] text-ink-soft uppercase">{section}</h2>
                    <span className="text-[12px] text-ink-muted">{left} por coger</span>
                    <ChevronDownIcon size={16} className={`text-ink-muted ${open ? 'rotate-180' : ''}`} />
                  </button>
                  {open && renderItems(items)}
                </section>
              )
            })}

            {list.sections.length === 0 && (
              <p className="m-0 rounded-[18px] bg-card p-4 text-sm text-ink-soft shadow-[var(--shadow-card)]">
                Los platos de esta semana aún no tienen ingredientes.{' '}
                <Link to="/ajustes/importar-recetas" className="font-bold text-red">
                  Importar recetas
                </Link>
              </p>
            )}

            {(groupedSections.length > 0 || list.basics.length > 0) && (
              <section className="overflow-hidden rounded-[16px] bg-card shadow-[var(--shadow-card)]">
                {groupedSections.map(({ section, items }, index) => {
                  const open = !closed.has(section)
                  const left = items.filter((i) => itemState(i) === 'pending').length
                  const style = SECTION_STYLE[section]
                  return (
                    <div key={section}>
                      <button
                        type="button"
                        aria-expanded={open}
                        onClick={() => toggleSection(section)}
                        className={`flex min-h-[52px] w-full items-center gap-2.5 px-3 text-left ${index ? 'border-t border-hairline' : ''}`}
                      >
                        <Icon name={style.icon} size={24} washColor={style.wash} />
                        <span className="flex-1 text-[15px] font-medium">{section}</span>
                        <span className="text-[12px] text-ink-muted">{left} por coger</span>
                        {open ? <ChevronDownIcon size={16} className="text-ink-muted" /> : <ChevronRightIcon size={16} className="text-ink-muted" />}
                      </button>
                      {open && <div className="pb-1 pl-3">{renderItems(items, false)}</div>}
                    </div>
                  )
                })}
                {list.basics.length > 0 && (
                  <div className={groupedSections.length ? 'border-t border-hairline' : ''}>
                    <button
                      type="button"
                      aria-expanded={showBasics}
                      onClick={() => setShowBasics(!showBasics)}
                      className="flex min-h-[52px] w-full items-center gap-2.5 px-3 text-left"
                    >
                      <Icon name="ajustes" size={24} washColor="#EAE4D9" />
                      <span className="flex-1 text-[15px] font-medium">¿Te falta algún básico?</span>
                      <span className="text-[12px] text-ink-muted">{list.basics.length}</span>
                      {showBasics ? <ChevronDownIcon size={16} className="text-ink-muted" /> : <ChevronRightIcon size={16} className="text-ink-muted" />}
                    </button>
                    {showBasics && (
                      <ul className="m-0 list-none border-t border-hairline px-3">
                        {list.basics.map((l) => (
                          <li key={l.need.ingredient.id} className="flex items-center gap-2 border-t border-hairline py-1 first:border-t-0">
                            <button type="button" onClick={() => setOpenItem(l.need.ingredient.id)} className="flex min-h-[52px] min-w-0 flex-1 flex-col justify-center text-left">
                              <span className="text-[15px] font-semibold">{l.need.ingredient.name}</span>
                              <span className="text-xs text-ink-soft">{formatAmounts(l.need.amounts, l.need.toTaste)}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => shop.decide(l.need.ingredient.id, { wanted: true })}
                              className="flex h-11 shrink-0 items-center gap-1 rounded-full px-3 text-sm font-bold text-red"
                            >
                              <PlusIcon size={16} />
                              A la lista
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </section>
            )}

            <button
              type="button"
              onClick={() => setAdding('choice')}
              className="flex min-h-[52px] items-center justify-center gap-2 rounded-[16px] bg-card text-[14.5px] font-semibold text-red shadow-[var(--shadow-card)]"
            >
              <PlusIcon size={18} />
              Añadir algo (papel de cocina, fruta…)
            </button>

            {list.excluded.length > 0 && (
              <div>
                <button type="button" onClick={() => setShowExcluded(!showExcluded)} className="min-h-11 text-sm font-semibold text-ink-soft">
                  {showExcluded ? 'Ocultar quitados' : `Quitados (${list.excluded.length})`}
                </button>
                {showExcluded && (
                  <ul className="m-0 list-none overflow-hidden rounded-[16px] bg-card px-3 shadow-[var(--shadow-card)]">
                    {list.excluded.map((l) => (
                      <li key={l.need.ingredient.id} className="flex items-center gap-2 border-t border-hairline py-1.5 first:border-t-0">
                        <span className="min-w-0 flex-1 text-[15px] font-semibold text-ink-soft">{l.need.ingredient.name}</span>
                        <button
                          type="button"
                          onClick={() => shop.decide(l.need.ingredient.id, { excluded: false })}
                          className="h-11 shrink-0 rounded-full px-3 text-sm font-bold text-accent"
                        >
                          Volver a poner
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </>
      )}

      {itemLine && (
        <ItemSheet
          key={itemLine.need.ingredient.id}
          line={itemLine}
          product={{
            product: productOf(itemLine) ?? null,
            missing: Boolean(shop.catalogReady && !shop.catalogError && weekProductId(itemLine.decision) && !productOf(itemLine)),
            isHabitual: Boolean(productOf(itemLine) && shop.habituals.get(itemLine.need.ingredient.id)?.product_id === productOf(itemLine)?.id),
            catalog: shop.catalog,
            catalogError: shop.catalogError,
            onPick: () => {
              setOpenItem(null)
              setPicking(itemLine.need.ingredient.id)
            },
            onRemove: () => shop.dropProduct(itemLine.need.ingredient.id),
          }}
          purchase={itemPurchase}
          onDecide={(patch) => shop.decide(itemLine.need.ingredient.id, patch)}
          onManual={(qty, unit) => itemPurchase && shop.setManualPurchase(itemPurchase.product.id, qty, unit)}
          onResetPurchase={() => itemPurchase && shop.resetManualPurchase(itemPurchase.product.id)}
          onEquivalence={(grams) => itemPurchase && shop.addEquivalence(itemPurchase.product.id, grams)}
          onClose={() => setOpenItem(null)}
        />
      )}
      {pickLine && (
        <ProductPicker
          ingredientName={pickLine.need.ingredient.name}
          aliases={pickLine.need.ingredient.aliases}
          section={pickLine.need.ingredient.section}
          currentId={weekProductId(pickLine.decision)}
          habitualId={shop.habituals.get(pickLine.need.ingredient.id)?.product_id ?? null}
          catalog={shop.catalog}
          onUse={(product, asHabitual) => {
            shop.pickProduct(pickLine.need.ingredient.id, product, asHabitual)
            setPicking(null)
            if (resumeMercadona) {
              setResumeMercadona(false)
              setMercadonaOpen(true)
            } else {
              setOpenItem(pickLine.need.ingredient.id)
            }
          }}
          onClose={() => {
            setPicking(null)
            if (resumeMercadona) {
              setResumeMercadona(false)
              setMercadonaOpen(true)
            } else {
              setOpenItem(pickLine.need.ingredient.id)
            }
          }}
        />
      )}
      {pickingExtra && (
        <ProductPicker
          ingredientName={pickingExtra.mode === 'edit' ? pickingExtra.extra.name : ''}
          currentId={pickingExtra.mode === 'edit' ? pickingExtra.extra.product_id : null}
          habitualId={null}
          catalog={shop.catalog}
          onUse={(product) => {
            const edit = pickingExtra.mode === 'edit' ? pickingExtra.extra : undefined
            setPickingExtra(null)
            setProductExtra({ product, extra: edit })
          }}
          onClose={() => setPickingExtra(null)}
        />
      )}
      {productExtra && (
        <ProductExtraSheet
          key={productExtra.product.id}
          product={productExtra.product}
          initial={
            productExtra.extra?.product_id === productExtra.product.id &&
            productExtra.extra.buy_qty !== null &&
            productExtra.extra.buy_unit
              ? { qty: productExtra.extra.buy_qty, unit: productExtra.extra.buy_unit, section: productExtra.extra.section }
              : null
          }
          title={productExtra.extra ? 'Cambiar producto' : 'Añadir producto'}
          onSave={(qty, unit, section) => {
            if (productExtra.extra) shop.setExtraProduct(productExtra.extra, productExtra.product, qty, unit, section)
            else shop.addProductExtra(productExtra.product, qty, unit, section)
            setProductExtra(null)
          }}
          onClose={() => setProductExtra(null)}
        />
      )}
      {openExtra && (
        <ExtraSheet
          key={openExtra.id}
          extra={openExtra}
          product={openExtra.product_id ? (shop.products.get(openExtra.product_id) ?? null) : null}
          onRemove={() => shop.deleteExtra(openExtra)}
          onQuantity={(qty) => shop.setExtraQuantity(openExtra, qty)}
          onSection={(section) => shop.setExtraSection(openExtra, section)}
          onPickProduct={() => {
            setOpenExtra(null)
            setPickingExtra({ mode: 'edit', extra: openExtra })
          }}
          onClose={() => setOpenExtra(null)}
        />
      )}
      {adding === 'choice' && (
        <AddChoiceSheet
          onSearch={() => {
            setAdding(null)
            setPickingExtra({ mode: 'new' })
          }}
          onText={() => setAdding('text')}
          onClose={() => setAdding(null)}
        />
      )}
      {adding === 'text' && <AddExtraSheet onAdd={shop.addExtra} onClose={() => setAdding(null)} />}
      {mercadonaOpen && (
        <MercadonaSendSheet
          weekStart={weekStart}
          weekLabel={`Semana del ${range}`}
          onResolveProduct={(ingredientId) => {
            setMercadonaOpen(false)
            setOpenItem(null)
            setResumeMercadona(true)
            setPicking(ingredientId)
          }}
          onClose={() => setMercadonaOpen(false)}
        />
      )}
    </main>
  )
}

function buyText(p: PurchaseLine): string {
  if (p.packages !== null) return `${p.packages} ${p.packages === 1 ? 'paquete' : 'paquetes'}`
  if (p.purchaseQty !== null) return `${p.approximate ? 'H ' : ''}${formatQuantity(p.purchaseQty, p.unit)}`
  return 'Revisar'
}

function ItemRow({
  item,
  product,
  extraProduct,
  purchase,
  purchasePrimary,
  extraBreakdown,
  onToggle,
  onOpen,
}: {
  item: Item
  product?: CatalogRow
  extraProduct?: CatalogRow
  purchase?: PurchaseLine
  purchasePrimary: boolean
  extraBreakdown?: ExtraBreakdown
  onToggle: () => void
  onOpen: () => void
}) {
  const state = itemState(item)
  const name = item.kind === 'line' ? item.line.need.ingredient.name : item.extra.name
  const done = state === 'bought'
  const baseSub =
    item.kind === 'line'
      ? lineSub(item.line, product)
      : extraProduct
        ? { text: offerText(extraProduct), tone: 'text-[#4A3F37]' }
        : { text: 'Añadido a mano', tone: 'text-ink-soft' }
  const sub =
    item.kind === 'extra'
      ? extraBreakdown
        ? {
            text: `${baseSub.text} · ${extraBreakdown.cost === null ? 'precio pendiente' : euro(extraBreakdown.cost)}${extraBreakdown.approximate ? ' · ≈' : ''}`,
            tone: extraBreakdown.cost === null ? 'text-[#6B5210]' : baseSub.tone,
          }
        : baseSub
      : purchase
        ? {
            text: purchasePrimary
              ? `${baseSub.text} · ${purchase.cost === null ? 'precio pendiente' : euro(purchase.cost)}${purchase.origins.length > 1 ? ' · comparte producto' : ''}${purchase.status === 'review' ? ' · revisar compra' : ''}`
              : `${baseSub.text} · incluido en otro ingrediente`,
            tone: purchase.status === 'review' ? 'text-[#6B5210]' : baseSub.tone,
          }
        : baseSub
  const qty =
    item.kind === 'extra'
      ? extraBreakdown
        ? extraQuantityText(extraBreakdown.qty, extraBreakdown.unit)
        : ''
      : purchase
        ? purchasePrimary
          ? buyText(purchase)
          : 'Incluido'
        : state === 'had'
          ? formatAmounts(item.line.need.amounts, item.line.need.toTaste)
          : formatAmounts(item.line.pending, item.line.need.toTaste && item.line.have !== 'todo')
  return (
    <li className={`flex items-center gap-1 border-t border-[#EFE7DB] first:border-t-0 ${state === 'pending' ? '' : 'opacity-50'}`}>
      {state === 'had' ? (
        <span className="flex h-[52px] w-9 shrink-0 items-center" aria-hidden="true">
          <span className="flex h-[22px] w-[22px] items-center justify-center rounded-full bg-[#EFE7DB] text-ink-soft">
            <CheckIcon size={13} />
          </span>
        </span>
      ) : (
        <button type="button" role="checkbox" aria-checked={done} aria-label={`${name} en el carro`} onClick={onToggle} className="flex h-[52px] w-9 shrink-0 items-center">
          <span
            className={`flex h-[22px] w-[22px] items-center justify-center rounded-full ${
              done ? 'bg-blue text-white' : 'border-[1.5px] border-[#CFC5B8] bg-transparent'
            }`}
          >
            {done && <CheckIcon size={13} />}
          </span>
        </button>
      )}
      <button type="button" onClick={onOpen} className="flex min-h-[52px] min-w-0 flex-1 items-center gap-2.5 py-1.5 text-left">
        {(product ?? extraProduct) && <ProductPhoto url={(product ?? extraProduct)!.thumbnail_url} alt={(product ?? extraProduct)!.name} size={44} />}
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className={`text-[15px] font-semibold ${done ? 'line-through' : ''}`}>{name}</span>
          {sub.text && <span className={`truncate text-xs ${sub.tone}`}>{sub.text}</span>}
        </span>
        {qty && <span className={`text-[15px] font-bold whitespace-nowrap ${done ? 'line-through' : ''}`}>{qty}</span>}
      </button>
    </li>
  )
}
