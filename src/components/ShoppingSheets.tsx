// Hojas de la lista de la compra: producto elegido, «ya lo tengo», en el carro y extras.
// Compra no muestra ni edita cantidades: cada producto va con una unidad de venta.
import { useState, type FormEvent } from 'react'
import type { CatalogInfo, CatalogRow } from '../lib/products'
import { SECTIONS, type Section } from '../lib/recipes'
import { offerText, shortDate } from '../mercadona/format'
import { dayShort } from '../lib/week'
import { sectionForCategory } from '../shopping/extras'
import { boughtDecision, haveDecision, type Decision, type Extra, type HaveMode, type Line } from '../shopping/list'
import Icon from './Icon'
import { CheckIcon } from './icons'
import ProductPhoto from './ProductPhoto'
import Sheet from './Sheet'

const HAVE_OPTIONS: { value: Exclude<HaveMode, 'parte'>; label: string }[] = [
  { value: 'nada', label: 'No' },
  { value: 'todo', label: 'Sí, ya lo tengo' },
]

const secondary = 'h-11 flex-1 rounded-full border-[1.5px] border-chip-line bg-note text-[14.5px] font-semibold text-ink'
const primary = 'min-h-12 flex-1 rounded-full bg-tomato shadow-tomato text-[15px] font-extrabold text-white disabled:opacity-60'

export type ItemProduct = {
  product: CatalogRow | null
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
  onDecide: (patch: Partial<Decision>) => void
  onClose: () => void
}

export function ItemSheet({ line, product, onDecide, onClose }: ItemProps) {
  const { need } = line
  return (
    <Sheet label={need.ingredient.name} subtitle={need.ingredient.section} title={need.ingredient.name} onClose={onClose}>
      <h2 className="mt-1 mb-1 text-[13px] font-semibold text-ink-soft">De dónde sale</h2>
      <ul className="m-0 list-none p-0">
        {need.sources.map((s, i) => (
          <li key={i} className="flex items-center gap-2.5 border-t border-rule py-2 text-[14px] first:border-t-0">
            <span className="w-[34px] shrink-0 text-[12.5px] font-bold text-ink-soft uppercase">{dayShort(s.date)}</span>
            <span className="min-w-0 flex-1 font-semibold">{s.dishName}</span>
          </li>
        ))}
      </ul>

      <h2 className="mt-[18px] mb-2 text-[13px] font-semibold text-ink-soft">¿Ya lo tienes en casa?</h2>
      <div role="group" aria-label="Ya lo tengo" className="grid grid-cols-2 gap-1 rounded-[14px] bg-rail p-1">
        {HAVE_OPTIONS.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={line.have === o.value}
            onClick={() => onDecide(haveDecision(line, o.value))}
            className={`h-[42px] rounded-[10px] text-[14px] ${line.have === o.value ? 'bg-note font-bold text-ink' : 'font-semibold text-ink-soft'}`}
          >
            {o.label}
          </button>
        ))}
      </div>

      <ProductBox {...product} removed={line.decision.product_state === 'quitado'} />

      <button
        type="button"
        aria-pressed={line.decision.bought}
        onClick={() => onDecide(boughtDecision(line, !line.decision.bought))}
        className={`mt-4 flex min-h-[52px] w-full items-center justify-between rounded-[14px] px-3.5 text-left ${
          line.decision.bought ? 'bg-ok-tint text-ok' : 'border-[1.5px] border-chip-line bg-note text-ink'
        }`}
      >
        <span className="text-[14.5px] font-semibold">En el carro</span>
        <span className="flex h-[22px] w-[22px] items-center justify-center rounded-full border-[1.5px] border-current">
          {line.decision.bought && <CheckIcon size={14} />}
        </span>
      </button>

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
          className="flex min-h-[52px] items-center gap-3 rounded-[14px] border-[1.5px] border-dashed border-ink-line px-3.5 py-2 text-left disabled:opacity-60"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-rail text-pencil">
            <Icon name="compra" size={22} wash={false} />
          </span>
          <span className="flex-1 text-[14.5px] font-bold text-tomato">Elegir producto</span>
        </button>
        {note && <p className={`m-0 text-[12.5px] ${missing ? 'text-notice-ink' : 'text-ink-soft'}`}>{note}</p>}
      </div>
    )
  }
  const warnings = [
    product.absent_since ? 'No aparece en la última copia del catálogo: comprobad que sigue a la venta.' : null,
    !product.published || product.unavailable_from ? 'Mercadona lo marca como no disponible.' : null,
  ].filter(Boolean)
  return (
    <div className="mt-3 flex flex-col gap-2.5 rounded-[14px] border border-rule p-3">
      <div className="flex items-center gap-3">
        <ProductPhoto url={product.photo_url ?? product.thumbnail_url} alt={product.name} size={96} eager />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          {isHabitual && <span className="self-start rounded-full bg-ok-tint px-2 py-0.5 text-[12.5px] font-bold text-ok">Vuestro habitual</span>}
          <span className="text-[15px] leading-tight font-bold">{product.name}</span>
          <span className="text-[12.5px] leading-snug text-chip-ink">{offerText(product)}</span>
          <span className="text-[12.5px] text-ink-soft">
            Precio de referencia del {shortDate(product.price_date)}
            {catalog?.warehouse ? '' : ' · almacén sin determinar'}
          </span>
        </div>
      </div>
      {warnings.map((w) => (
        <p key={w} className="m-0 rounded-[10px] bg-notice px-3 py-2 text-[12.5px] text-notice-ink">
          {w}
        </p>
      ))}
      <div className="flex gap-2">
        <button type="button" onClick={onPick} className="min-h-11 flex-1 rounded-full bg-note text-[14px] font-extrabold text-ink shadow-soft">
          Cambiar
        </button>
        <button type="button" onClick={onRemove} className="min-h-11 flex-1 rounded-full bg-note text-[14px] font-extrabold text-ink shadow-soft">
          Quitar producto
        </button>
      </div>
    </div>
  )
}

function SectionPicker({ section, onChange }: { section: Section; onChange: (s: Section) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="pl-1 font-display text-[17px] font-semibold">Sección</span>
      <div className="flex flex-wrap gap-2">
        {SECTIONS.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={section === s}
            onClick={() => onChange(s)}
            className={`h-11 rounded-full px-3.5 text-[13px] font-extrabold ${section === s ? 'bg-tomato-tint text-tomato-ink ring-[1.5px] ring-tomato ring-inset' : 'border-[1.5px] border-chip-line bg-note text-chip-ink'}`}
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
  onSection: (section: Section) => void
  onPickProduct: () => void
  onClose: () => void
}

export function ExtraSheet({ extra, product, onRemove, onSection, onPickProduct, onClose }: ExtraProps) {
  return (
    <Sheet label={extra.name} subtitle={extra.section} title={extra.name} onClose={onClose}>
      {product ? (
        <>
          <div className="flex items-center gap-3 rounded-[14px] border border-rule p-3">
            <ProductPhoto url={product.thumbnail_url} alt={product.name} size={80} />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-[15px] leading-tight font-bold">{product.name}</span>
              <span className="text-[12.5px] leading-snug text-chip-ink">{offerText(product)}</span>
            </div>
          </div>
          <button type="button" onClick={onPickProduct} className="mt-3 h-11 text-[13px] font-bold text-tomato">
            Cambiar producto
          </button>
        </>
      ) : (
        <>
          <p className="m-0 text-[14px] text-ink-soft">Añadido a mano a la lista de esta semana. Elige un producto si quieres foto y precio.</p>
          <button
            type="button"
            onClick={onPickProduct}
            className="mt-3 flex min-h-[52px] w-full items-center justify-center rounded-[14px] border-[1.5px] border-dashed border-ink-line px-3.5 text-[14px] font-bold text-tomato"
          >
            Elegir producto
          </button>
        </>
      )}
      <div className="mt-4">
        <SectionPicker section={extra.section} onChange={onSection} />
      </div>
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

export function AddChoiceSheet({ onSearch, onText, onMenu, onFavorites, onClose }: {
  onSearch: () => void
  onText: () => void
  onMenu: () => void
  onFavorites: () => void
  onClose: () => void
}) {
  return (
    <Sheet label="Añadir a la lista" title="Añadir a la lista" onClose={onClose}>
      <div className="flex flex-col gap-2.5">
        <button
          type="button"
          onClick={onSearch}
          className="flex min-h-[68px] items-center gap-3 rounded-note bg-note pr-4 pl-3 text-left shadow-note"
        >
          <Icon name="compra" size={44} />
          <span className="flex flex-1 flex-col">
            <span className="text-[15.5px] font-extrabold text-tomato">Buscar en Mercadona</span>
            <span className="font-hand text-[18px] leading-none font-bold text-pencil">con foto y precio</span>
          </span>
        </button>
        <button
          type="button"
          onClick={onText}
          className="flex min-h-[68px] items-center gap-3 rounded-note bg-note pr-4 pl-3 text-left shadow-note"
        >
          <Icon name="nuevo" size={44} />
          <span className="flex flex-1 flex-col">
            <span className="text-[15.5px] font-extrabold">Añadir texto libre</span>
            <span className="font-hand text-[18px] leading-none font-bold text-pencil">lo que no está en el catálogo</span>
          </span>
        </button>
        <button
          type="button"
          onClick={onMenu}
          className="flex min-h-[68px] items-center gap-3 rounded-note bg-note pr-4 pl-3 text-left shadow-note"
        >
          <Icon name="semana" size={44} />
          <span className="flex flex-1 flex-col">
            <span className="text-[15.5px] font-extrabold">Desde el menú</span>
            <span className="font-hand text-[18px] leading-none font-bold text-pencil">ingredientes de los platos</span>
          </span>
        </button>
        <button
          type="button"
          onClick={onFavorites}
          className="flex min-h-[68px] items-center gap-3 rounded-note bg-note pr-4 pl-3 text-left shadow-note"
        >
          <Icon name="historial" size={44} />
          <span className="flex flex-1 flex-col">
            <span className="text-[15.5px] font-extrabold">Habituales</span>
            <span className="font-hand text-[18px] leading-none font-bold text-pencil">lo que soléis comprar</span>
          </span>
        </button>
      </div>
    </Sheet>
  )
}

export function ProductExtraSheet({ product, title = 'Añadir producto', onSave, onClose }: {
  product: CatalogRow
  title?: string
  onSave: (section: Section) => void
  onClose: () => void
}) {
  const [section, setSection] = useState<Section>(sectionForCategory(product.category))
  return (
    <Sheet label={title} subtitle={product.name} title={title} onClose={onClose}>
      <div className="flex items-center gap-3 rounded-[14px] border border-rule p-3">
        <ProductPhoto url={product.thumbnail_url} alt={product.name} size={80} />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-[15px] leading-tight font-bold">{product.name}</span>
          <span className="text-[12.5px] leading-snug text-chip-ink">{offerText(product)}</span>
        </div>
      </div>
      <div className="mt-3">
        <SectionPicker section={section} onChange={setSection} />
      </div>
      <button type="button" onClick={() => onSave(section)} className={`${primary} mt-4`}>
        Añadir a la lista
      </button>
    </Sheet>
  )
}

export function AddExtraSheet({ onAdd, onClose }: { onAdd: (name: string, section: Section) => void; onClose: () => void }) {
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
          className="min-h-[50px] rounded-[14px] border-[1.5px] border-chip-line bg-white px-3.5 text-base font-bold text-ink outline-none focus:border-tomato"
        />
        <div className="flex flex-col gap-2">
          <span className="pl-1 font-display text-[17px] font-semibold">Sección</span>
          <div className="flex flex-wrap gap-2">
            {SECTIONS.map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={section === s}
                onClick={() => setSection(s)}
                className={`h-11 rounded-full px-3.5 text-[13.5px] font-extrabold ${
                  section === s ? 'bg-tomato-tint text-tomato-ink ring-[1.5px] ring-tomato ring-inset' : 'border-[1.5px] border-chip-line bg-note text-chip-ink'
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
