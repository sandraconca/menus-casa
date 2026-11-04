// Hojas de la lista de la compra: detalle de un artículo (docs/mockup/DetalleArticulo.dc.html),
// algo añadido a mano y «Añadir algo».
import { useEffect, useState, type FormEvent } from 'react'
import type { CatalogInfo, CatalogRow } from '../lib/products'
import { SECTIONS, formatQuantity, parseQuantity, type Section } from '../lib/recipes'
import { euro, offerText, shortDate } from '../mercadona/format'
import { dayShort } from '../lib/week'
import { defaultExtraQuantity, extraQuantityText, sectionForCategory } from '../shopping/extras'
import { formatAmounts, haveDecision, type Decision, type Extra, type HaveMode, type Line } from '../shopping/list'
import type { PurchaseLine, PurchaseUnit } from '../shopping/purchase'
import Icon from './Icon'
import ProductPhoto from './ProductPhoto'
import Sheet from './Sheet'

const HAVE_OPTIONS: { value: HaveMode; label: string }[] = [
  { value: 'nada', label: 'Nada' },
  { value: 'parte', label: 'Una parte' },
  { value: 'todo', label: 'Todo' },
]
const STEP = { g: 50, ml: 50, ud: 1 } as const
const r3 = (n: number) => Math.round(n * 1000) / 1000
const showNumber = (n: number) => n.toLocaleString('es-ES', { maximumFractionDigits: 3, useGrouping: false })

const secondary = 'h-[52px] flex-1 rounded-2xl border border-[#DDE1E7] bg-surface text-[14.5px] font-bold text-[#3E4757]'
const primary = 'h-[52px] flex-1 rounded-2xl bg-accent text-[15px] font-bold text-white disabled:opacity-60'

/** Producto de Mercadona de la línea esta semana, para la hoja de detalle. */
export type ItemProduct = {
  product: CatalogRow | null
  /** El producto guardado (de esta semana o habitual) no está en el catálogo. */
  missing: boolean
  isHabitual: boolean
  catalog: CatalogInfo | null
  catalogError: boolean
  onPick: () => void
  onRemove: () => void
}

type ItemProps = {
  line: Line
  product: ItemProduct
  purchase: PurchaseLine | null
  onDecide: (patch: Partial<Decision>) => void
  onManual: (qty: number, unit: PurchaseUnit) => void
  onResetPurchase: () => void
  onEquivalence: (grams: number) => void
  onClose: () => void
}

export function ItemSheet({ line, product, purchase, onDecide, onManual, onResetPurchase, onEquivalence, onClose }: ItemProps) {
  const { need, single } = line
  const unit = single?.unit
  const [mode, setMode] = useState<HaveMode>(line.have)
  const [qty, setQty] = useState(line.have === 'parte' && line.decision.have_qty !== null ? showNumber(line.decision.have_qty) : '')
  const value = parseQuantity(qty) ?? 0

  function setHave(next: HaveMode, amount = value) {
    setMode(next)
    if (next === 'parte' && single) {
      // Primera vez: un paso (o la mitad, si la necesidad es menor).
      const start = amount > 0 ? amount : STEP[single.unit] < single.quantity ? STEP[single.unit] : r3(single.quantity / 2)
      setQty(showNumber(start))
      onDecide(haveDecision(line, 'parte', start))
    } else onDecide(haveDecision(line, next))
  }

  function step(delta: number) {
    if (!single) return
    const next = r3(Math.min(Math.max(value + delta, 0), single.quantity))
    setQty(showNumber(next))
    onDecide(haveDecision(line, 'parte', next))
  }

  const pendingText = line.pending.length || (need.toTaste && line.have !== 'todo') ? formatAmounts(line.pending, need.toTaste && line.have !== 'todo') : 'Nada'

  return (
    <Sheet label={need.ingredient.name} subtitle={need.ingredient.section} title={need.ingredient.name} onClose={onClose}>
      <p className="m-0 text-[15px] font-semibold text-ink-soft">
        Necesitáis <strong className="text-ink">{formatAmounts(need.amounts, need.toTaste)}</strong>
      </p>

      <h2 className="mt-[18px] mb-1 text-[13px] font-semibold text-ink-soft">De dónde sale</h2>
      <ul className="m-0 list-none p-0">
        {need.sources.map((s, i) => (
          <li key={i} className="flex items-center gap-2.5 border-t border-[#EEF0F3] py-2 text-sm first:border-t-0">
            <span className="w-[34px] shrink-0 text-xs font-bold text-ink-soft uppercase">{dayShort(s.date)}</span>
            <span className="min-w-0 flex-1 font-semibold">{s.dishName}</span>
            <span className="font-bold whitespace-nowrap">{formatQuantity(s.quantity, s.unit)}</span>
          </li>
        ))}
      </ul>

      <h2 className="mt-[18px] mb-2 text-[13px] font-semibold text-ink-soft">¿Tenéis ya en casa?</h2>
      <div role="group" aria-label="Ya tengo" className="grid grid-cols-3 gap-1 rounded-[14px] bg-[#EEF0F3] p-1">
        {HAVE_OPTIONS.filter((o) => o.value !== 'parte' || single).map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={mode === o.value}
            onClick={() => setHave(o.value)}
            className={`h-[42px] rounded-[10px] text-sm ${mode === o.value ? 'bg-surface font-bold text-ink' : 'font-semibold text-[#4A5262]'}`}
          >
            {o.label}
          </button>
        ))}
      </div>
      {!single && (
        <p className="mt-2 mb-0 text-[12.5px] text-ink-soft">
          {need.toTaste ? 'Va «al gusto»' : 'Va en varias unidades'}: solo «Nada» o «Todo».
          {line.have === 'parte' ? ' Ya tenéis una parte; «Todo» cubre lo que falta ahora y las unidades nuevas volverán a faltar.' : ''}
        </p>
      )}

      {mode === 'parte' && single && (
        <div className="mt-2.5 flex items-center justify-between gap-3">
          <label htmlFor="tenemos" className="text-sm text-[#3E4757]">
            Tenemos
          </label>
          <div className="flex items-center gap-1.5">
            <button type="button" aria-label="Menos" onClick={() => step(-STEP[single.unit])} className="h-11 w-11 rounded-xl border border-[#DDE1E7] text-xl font-semibold text-[#3E4757]">
              −
            </button>
            <span className="flex items-baseline justify-center gap-1">
              <input
                id="tenemos"
                inputMode="decimal"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                onBlur={() => onDecide(haveDecision(line, 'parte', value))}
                className="w-14 rounded-lg border border-transparent text-right text-base font-bold outline-none focus:border-[#DDE1E7]"
              />
              <span className="text-base font-bold">{unit}</span>
            </span>
            <button type="button" aria-label="Más" onClick={() => step(STEP[single.unit])} className="h-11 w-11 rounded-xl border border-[#DDE1E7] text-xl font-semibold text-[#3E4757]">
              +
            </button>
          </div>
        </div>
      )}

      <div className="mt-4 flex items-center justify-between gap-3 rounded-[14px] bg-[#E8F5EA] px-4 py-3.5 text-[#22562B]">
        <span className="text-[15px] font-semibold">Hay que comprar</span>
        <span className="text-right text-xl font-bold">{pendingText}</span>
      </div>
      <ProductBox {...product} removed={line.decision.product_state === 'quitado'} />
      <PurchaseBox purchase={purchase} line={line} onManual={onManual} onReset={onResetPurchase} onEquivalence={onEquivalence} />

      <div className="mt-5 flex gap-2.5">
        <button
          type="button"
          onClick={() => {
            onDecide({ excluded: true })
            onClose()
          }}
          className={secondary}
        >
          Quitar de la lista
        </button>
        <button type="button" onClick={onClose} className={primary}>
          Hecho
        </button>
      </div>
    </Sheet>
  )
}

function purchaseTitle(p: PurchaseLine): string {
  if (p.packages !== null) return `${p.packages} ${p.packages === 1 ? 'paquete' : 'paquetes'}`
  if (p.purchaseQty !== null) return `${p.approximate ? '≈ ' : ''}${formatQuantity(p.purchaseQty, p.unit)}`
  return 'Revisar cantidad'
}

function PurchaseBox({
  purchase,
  line,
  onManual,
  onReset,
  onEquivalence,
}: {
  purchase: PurchaseLine | null
  line: Line
  onManual: (qty: number, unit: PurchaseUnit) => void
  onReset: () => void
  onEquivalence: (grams: number) => void
}) {
  const [qty, setQty] = useState('')
  const [grams, setGrams] = useState('')

  useEffect(() => {
    if (purchase?.packages !== null && purchase?.packages !== undefined) setQty(showNumber(purchase.packages))
    else if (purchase?.purchaseQty !== null && purchase?.purchaseQty !== undefined) setQty(showNumber(purchase.purchaseQty))
    else setQty('')
  }, [purchase?.packages, purchase?.purchaseQty, purchase?.status])

  if (!purchase) {
    return <p className="mt-3 mb-0 rounded-[14px] bg-[#F1F3F6] px-3.5 py-3 text-[12.5px] leading-snug text-ink-soft">Elegid producto para calcular envases, cantidad y coste.</p>
  }

  const usesPackages = purchase.packages !== null
  const amount = usesPackages ? (Number.isInteger(Number(qty)) ? Number(qty) : null) : parseQuantity(qty)
  const valid = amount !== null && amount > 0 && (!usesPackages || Number.isInteger(amount))
  const needsEquivalence = purchase.reasons.some((r) => r.includes('equivalencia'))
  const canEquivalence =
    needsEquivalence &&
    line.need.amounts.some((a) => a.unit === 'ud') &&
    (purchase.product.usable_unit === 'g' || purchase.product.usable_unit === 'ml')
  const unit = usesPackages ? 'envases' : purchase.unit

  return (
    <div className="mt-3 rounded-[14px] border border-[#ECEEF2] p-3">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[13px] font-semibold text-ink-soft">Comprar</span>
        <strong className="text-[15px]">{purchaseTitle(purchase)}</strong>
      </div>
      <p className="mt-1 mb-0 text-[12.5px] leading-snug text-[#3E4757]">
        {purchase.cost === null ? 'Precio pendiente: no cuenta como 0' : `${euro(purchase.cost)} estimados`}
        {' · '}
        {purchase.cost === null ? `sin precio en la copia del ${shortDate(purchase.priceDate)}` : `precios del ${shortDate(purchase.priceDate)}`}
      </p>
      {purchase.leftover !== null && purchase.leftover > 0 && (
        <p className="mt-1 mb-0 text-[12px] text-ink-soft">Sobra previsto: {formatQuantity(purchase.leftover, purchase.unit)}</p>
      )}
      {purchase.origins.length > 1 && (
        <p className="mt-1 mb-0 text-[12px] text-ink-soft">Se comparte con: {purchase.origins.map((o) => o.ingredientName).join(', ')}</p>
      )}
      {(purchase.extras.length > 0 || (purchase.menu.purchaseQty ?? 0) > 0) && (
        <div className="mt-2 flex flex-col gap-1 rounded-[10px] bg-[#F7F8FA] px-3 py-2 text-[12px] text-[#3E4757]">
          {(purchase.menu.purchaseQty ?? 0) > 0 && (
            <div className="flex items-baseline justify-between gap-2">
              <span>Para el menú:</span>
              <strong className="text-right">
                {purchase.menu.packages !== null
                  ? `${purchase.menu.packages} ${purchase.menu.packages === 1 ? 'paquete' : 'paquetes'}`
                  : purchase.menu.purchaseQty !== null
                    ? formatQuantity(purchase.menu.purchaseQty, purchase.unit)
                    : 'revisar'}
                {' · '}
                {purchase.menu.cost === null ? 'precio pendiente' : euro(purchase.menu.cost)}
              </strong>
            </div>
          )}
          {purchase.extras.map((e) => (
            <div key={e.id} className="flex items-baseline justify-between gap-2">
              <span className="min-w-0 truncate">Añadido a mano: {e.name}</span>
              <strong className="shrink-0 text-right">
                {e.packages !== null ? `${e.packages} ${e.packages === 1 ? 'envase' : 'envases'}` : extraQuantityText(e.qty, e.unit)}
                {' · '}
                {e.cost === null ? 'precio pendiente' : euro(e.cost)}
              </strong>
            </div>
          ))}
          <div className="mt-0.5 flex items-baseline justify-between border-t border-[#E3E6EB] pt-1 font-semibold">
            <span>Total de esta línea:</span>
            <strong>{purchase.cost === null ? 'precio pendiente' : euro(purchase.cost)}</strong>
          </div>
        </div>
      )}
      {purchase.basis === 'escurrido' && <p className="mt-1 mb-0 text-[12px] text-[#8A5A00]">Cantidad escurrida.</p>}
      {purchase.reasons.length > 0 && (
        <ul className="mt-2 mb-0 list-none rounded-[10px] bg-[#FFF4D6] px-3 py-2 text-[12px] leading-snug text-[#5C3F00]">
          {purchase.reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}

      {canEquivalence && (
        <div className="mt-2 rounded-[10px] bg-[#F1F3F6] p-2.5">
          <p className="m-0 text-[12.5px] font-semibold">Falta la equivalencia de una pieza</p>
          <div className="mt-1.5 flex items-center gap-2">
            <span className="text-[12.5px] text-ink-soft">1 ud ≈</span>
            <input
              aria-label="Gramos por unidad"
              inputMode="decimal"
              value={grams}
              onChange={(e) => setGrams(e.target.value)}
              placeholder="150"
              className="h-10 w-20 rounded-lg border border-[#DDE1E7] bg-surface px-2 text-right text-base outline-none"
            />
            <span className="text-[12.5px] text-ink-soft">{purchase.product.usable_unit}</span>
            <button
              type="button"
              disabled={!parseQuantity(grams)}
              onClick={() => parseQuantity(grams) && onEquivalence(parseQuantity(grams)!)}
              className="ml-auto h-10 rounded-xl bg-ink px-3 text-[12.5px] font-bold text-white disabled:opacity-50"
            >
              Guardar
            </button>
          </div>
          <p className="mt-1 mb-0 text-[11.5px] leading-snug text-ink-soft">Solo se aplica a este producto y formato; no se inventa.</p>
        </div>
      )}

      {purchase.purchaseQty !== null && (
        <div className="mt-3 flex items-end gap-2">
          <label className="flex min-w-0 flex-1 flex-col gap-1 text-[12px] font-semibold text-ink-soft">
            {usesPackages ? 'Envases finales' : `Cantidad final (${purchase.unit})`}
            <input
              inputMode={usesPackages ? 'numeric' : 'decimal'}
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              className="h-11 w-full rounded-xl border border-[#DDE1E7] bg-surface px-3 text-base font-bold text-ink outline-none focus:border-accent"
            />
          </label>
          <button
            type="button"
            disabled={!valid}
            onClick={() => valid && onManual(amount!, unit)}
            className="h-11 rounded-xl bg-accent px-3 text-[12.5px] font-bold text-white disabled:opacity-50"
          >
            Guardar compra
          </button>
        </div>
      )}
      {purchase.manual && (
        <button type="button" onClick={onReset} className="mt-2 h-11 text-[12.5px] font-bold text-accent">
          Volver al cálculo automático
        </button>
      )}
    </div>
  )
}

function ProductBox({ product, missing, isHabitual, catalog, catalogError, removed, onPick, onRemove }: ItemProduct & { removed: boolean }) {
  if (!product) {
    const note = catalogError
      ? 'El catálogo no responde ahora; la lista funciona igual.'
      : missing
        ? 'El producto guardado ya no aparece en el catálogo: elegid otro.'
        : removed
          ? 'Sin producto esta semana.'
          : null
    return (
      <div className="mt-3 flex flex-col gap-1.5">
        <button
          type="button"
          onClick={onPick}
          disabled={catalogError}
          className="flex min-h-[52px] items-center gap-3 rounded-[14px] border-[1.5px] border-dashed border-[#C9CED6] px-3.5 py-2 text-left disabled:opacity-60"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F1F3F6] text-[#9AA1AD]">
            <Icon name="compra" size={22} wash={false} />
          </span>
          <span className="flex-1 text-[14.5px] font-bold text-accent">Elegir producto</span>
        </button>
        {note && <p className={`m-0 text-[12.5px] ${missing ? 'text-[#8A5A00]' : 'text-ink-soft'}`}>{note}</p>}
      </div>
    )
  }
  const warnings = [
    product.absent_since ? 'No aparece en la última copia del catálogo: comprobad que sigue a la venta.' : null,
    !product.published || product.unavailable_from ? 'Mercadona lo marca como no disponible.' : null,
  ].filter(Boolean)
  return (
    <div className="mt-3 flex flex-col gap-2.5 rounded-[14px] border border-[#ECEEF2] p-3">
      <div className="flex items-center gap-3">
        <ProductPhoto url={product.photo_url ?? product.thumbnail_url} alt={product.name} size={96} eager />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          {isHabitual && <span className="self-start rounded-full bg-[#E8F5EA] px-2 py-0.5 text-[11.5px] font-bold text-[#22562B]">Vuestro habitual</span>}
          <span className="text-[15px] leading-tight font-bold">{product.name}</span>
          <span className="text-[12.5px] leading-snug text-[#3E4757]">{offerText(product)}</span>
          <span className="text-[11.5px] text-ink-soft">
            Precio de referencia del {shortDate(product.price_date)}
            {catalog?.warehouse ? '' : ' · almacén sin determinar'}
          </span>
        </div>
      </div>
      {warnings.map((w) => (
        <p key={w} className="m-0 rounded-[10px] bg-[#FFF4D6] px-3 py-2 text-[12.5px] text-[#5C3F00]">
          {w}
        </p>
      ))}
      <div className="flex gap-2">
        <button type="button" onClick={onPick} className="h-11 flex-1 rounded-xl border border-[#DDE1E7] text-sm font-bold text-[#3E4757]">
          Cambiar
        </button>
        <button type="button" onClick={onRemove} className="h-11 flex-1 rounded-xl border border-[#DDE1E7] text-sm font-bold text-[#3E4757]">
          Quitar producto
        </button>
      </div>
    </div>
  )
}

function SectionPicker({ section, onChange }: { section: Section; onChange: (s: Section) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-[13px] font-semibold text-[#3E4757]">Sección</span>
      <div className="flex flex-wrap gap-2">
        {SECTIONS.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={section === s}
            onClick={() => onChange(s)}
            className={`h-11 rounded-full px-3.5 text-[13px] font-semibold ${section === s ? 'bg-ink text-white' : 'border border-[#E3E6EB] bg-surface text-ink'}`}
          >
            {s}
          </button>
        ))}
      </div>
    </div>
  )
}

type ExtraProps = {
  extra: Extra
  product: CatalogRow | null
  onRemove: () => void
  onQuantity: (qty: number) => void
  onSection: (section: Section) => void
  onPickProduct: () => void
  onClose: () => void
}

export function ExtraSheet({ extra, product, onRemove, onQuantity, onSection, onPickProduct, onClose }: ExtraProps) {
  const [qty, setQty] = useState(extra.buy_qty !== null ? showNumber(extra.buy_qty) : '')
  const unit = extra.buy_unit
  const amount = parseQuantity(qty)
  const valid = amount !== null && amount > 0 && (unit !== 'envases' || Number.isInteger(amount))

  return (
    <Sheet label={extra.name} subtitle={extra.section} title={extra.name} onClose={onClose}>
      {product ? (
        <>
          <div className="flex items-center gap-3 rounded-[14px] border border-[#ECEEF2] p-3">
            <ProductPhoto url={product.thumbnail_url} alt={product.name} size={80} />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-[15px] leading-tight font-bold">{product.name}</span>
              <span className="text-[12.5px] leading-snug text-[#3E4757]">{offerText(product)}</span>
              <span className="text-[11.5px] text-ink-soft">
                Precio de referencia del {shortDate(product.price_date)}
                {product.absent_since ? ' · ya no aparece en la copia' : ''}
              </span>
            </div>
          </div>

          <div className="mt-3 flex items-end gap-2">
            <label className="flex min-w-0 flex-1 flex-col gap-1 text-[12px] font-semibold text-ink-soft">
              Cantidad que quieres comprar
              <div className="flex items-center gap-2">
                <input
                  inputMode={unit === 'envases' ? 'numeric' : 'decimal'}
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  className="h-11 w-full rounded-xl border border-[#DDE1E7] bg-surface px-3 text-base font-bold text-ink outline-none focus:border-accent"
                />
                <span className="text-[14px] font-bold text-ink-soft">{unit === 'envases' ? 'envases' : unit}</span>
              </div>
            </label>
            <button
              type="button"
              disabled={!valid}
              onClick={() => valid && onQuantity(amount!)}
              className="h-11 rounded-xl bg-accent px-3 text-[12.5px] font-bold text-white disabled:opacity-50"
            >
              Guardar
            </button>
          </div>
          <div className="mt-3">
            <SectionPicker section={extra.section} onChange={onSection} />
          </div>
          {extra.bought && extra.buy_qty !== null && extra.bought_qty !== null && extra.buy_qty > extra.bought_qty && (
            <p className="mt-3 mb-0 rounded-[10px] bg-[#FFF4D6] px-3 py-2 text-[12.5px] text-[#5C3F00]">
              Aumentaste la cantidad después de marcarlo: vuelve a quedar pendiente.
            </p>
          )}
          <button type="button" onClick={onPickProduct} className="mt-3 h-11 text-[13px] font-bold text-accent">
            Cambiar producto
          </button>
        </>
      ) : (
        <>
          <p className="m-0 text-sm text-ink-soft">Añadido a mano a la lista de esta semana. Elige un producto si quieres foto, formato y precio.</p>
          <button
            type="button"
            onClick={onPickProduct}
            className="mt-3 flex min-h-[52px] w-full items-center justify-center rounded-[14px] border-[1.5px] border-dashed border-[#C9CED6] px-3.5 text-[14px] font-bold text-accent"
          >
            Elegir producto
          </button>
          <div className="mt-4">
            <SectionPicker section={extra.section} onChange={onSection} />
          </div>
        </>
      )}

      <div className="mt-5 flex gap-2.5">
        <button
          type="button"
          onClick={() => {
            onRemove()
            onClose()
          }}
          className={secondary}
        >
          Quitar de la lista
        </button>
        <button type="button" onClick={onClose} className={primary}>
          Hecho
        </button>
      </div>
    </Sheet>
  )
}

type ChoiceProps = { onSearch: () => void; onText: () => void; onClose: () => void }

export function AddChoiceSheet({ onSearch, onText, onClose }: ChoiceProps) {
  return (
    <Sheet label="Añadir a la lista" title="Añadir a la lista" onClose={onClose}>
      <div className="flex flex-col gap-2.5">
        <button
          type="button"
          onClick={onSearch}
          className="flex min-h-[64px] flex-col items-start justify-center rounded-[14px] border-[1.5px] border-accent px-4 text-left"
        >
          <span className="text-[15px] font-bold text-accent">Buscar en Mercadona</span>
          <span className="text-[12.5px] text-ink-soft">Foto, formato, precio y cantidad de compra</span>
        </button>
        <button
          type="button"
          onClick={onText}
          className="flex min-h-[64px] flex-col items-start justify-center rounded-[14px] border border-[#DDE1E7] px-4 text-left"
        >
          <span className="text-[15px] font-bold text-ink">Añadir texto libre</span>
          <span className="text-[12.5px] text-ink-soft">Para lo que no está en el catálogo o no es comida</span>
        </button>
      </div>
    </Sheet>
  )
}

type ProductExtraProps = {
  product: CatalogRow
  initial?: { qty: number; unit: PurchaseUnit; section: Section } | null
  title?: string
  onSave: (qty: number, unit: PurchaseUnit, section: Section) => void
  onClose: () => void
}

export function ProductExtraSheet({ product, initial, title = 'Añadir producto', onSave, onClose }: ProductExtraProps) {
  const defaults = defaultExtraQuantity(product)
  const unit = initial?.unit ?? defaults.unit
  const [qty, setQty] = useState(showNumber(initial?.qty ?? defaults.qty))
  const [section, setSection] = useState<Section>(initial?.section ?? sectionForCategory(product.category))
  const amount = parseQuantity(qty)
  const valid = amount !== null && amount > 0 && (unit !== 'envases' || Number.isInteger(amount))

  return (
    <Sheet label={title} subtitle={product.name} title={title} onClose={onClose}>
      <div className="flex items-center gap-3 rounded-[14px] border border-[#ECEEF2] p-3">
        <ProductPhoto url={product.thumbnail_url} alt={product.name} size={80} />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-[15px] leading-tight font-bold">{product.name}</span>
          <span className="text-[12.5px] leading-snug text-[#3E4757]">{offerText(product)}</span>
          <span className="text-[11.5px] text-ink-soft">
            Precio de referencia del {shortDate(product.price_date)}
            {product.absent_since ? ' · ya no aparece en la copia' : ''}
          </span>
        </div>
      </div>
      <label className="mt-3 flex flex-col gap-1 text-[12px] font-semibold text-ink-soft">
        Cantidad que quieres comprar
        <div className="flex items-center gap-2">
          <input
            inputMode={unit === 'envases' ? 'numeric' : 'decimal'}
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            className="h-11 w-full rounded-xl border border-[#DDE1E7] bg-surface px-3 text-base font-bold text-ink outline-none focus:border-accent"
          />
          <span className="text-[14px] font-bold text-ink-soft">{unit === 'envases' ? 'envases' : unit}</span>
        </div>
      </label>
      <div className="mt-3">
        <SectionPicker section={section} onChange={setSection} />
      </div>
      <button
        type="button"
        disabled={!valid}
        onClick={() => valid && onSave(amount!, unit, section)}
        className={`${primary} mt-4`}
      >
        Añadir a la lista
      </button>
    </Sheet>
  )
}

type AddProps = { onAdd: (name: string, section: Section) => void; onClose: () => void }

export function AddExtraSheet({ onAdd, onClose }: AddProps) {
  const [name, setName] = useState('')
  const [section, setSection] = useState<Section>('Otros')
  const clean = name.trim().replace(/\s+/g, ' ')

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!clean) return
    onAdd(clean, section)
    onClose()
  }

  return (
    <Sheet label="Añadir a la lista" title="Añadir a la lista" onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <input
          aria-label="Qué añadir"
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Papel de cocina, plátanos…"
          autoComplete="off"
          className="h-12 rounded-[14px] border-[1.5px] border-accent px-3.5 text-base outline-none"
        />
        <div className="flex flex-col gap-2">
          <span className="text-[13px] font-semibold text-[#3E4757]">Sección</span>
          <div className="flex flex-wrap gap-2">
            {SECTIONS.map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={section === s}
                onClick={() => setSection(s)}
                className={`h-11 rounded-full px-3.5 text-[13.5px] font-semibold ${
                  section === s ? 'bg-ink text-white' : 'border border-[#E3E6EB] bg-surface text-ink'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
        <button type="submit" disabled={!clean} className={`${primary} flex-none`}>
          Añadir
        </button>
      </form>
    </Sheet>
  )
}
