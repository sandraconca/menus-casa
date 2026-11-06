// Paso C1 (solo en desarrollo, /dev/muestra): enseña datos/muestra-catalogo.json para revisar los
// productos y probar las fotos a tamaño de móvil. No entra en la app publicada (ver App.tsx).
import { useEffect, useState } from 'react'
import PageHeader from '../../components/PageHeader'
import Sheet from '../../components/Sheet'

type Mode = 'automática' | 'aproximada' | 'revisar'
type Item = {
  ingredient: string
  recipeUnit: string
  why: string
  error?: string
  product: {
    id: string
    name: string
    brand: string | null
    category: string | null
    shareUrl: string | null
    format: {
      packaging: string | null
      sellingMethod: string
      size: number | null
      sizeFormat: string | null
      approxSize: boolean
      totalUnits: number | null
      drainedWeight: number | null
      minAmount: number | null
      step: number | null
    }
    usable: { quantity: number | null; unit: string | null; basis: string }
    price: {
      packPrice: number | null
      packPriceApprox: boolean
      referencePrice: number | null
      referenceFormat: string | null
    }
    availability: { published: boolean | null; unavailableFrom: string | null }
    photos: { thumbnail: string | null; regular: string | null; zoom: string | null; count: number }
  }
  conversion: { mode: Mode; reason: string }
  source: { date: string; warehouse: string }
  live?: { ok: boolean; checkedAt: string; price?: { packPrice: number | null; referencePrice: number | null } }
}
type Sample = { generatedAt: string; source: { date: string; revision: string }; items: Item[] }

const MODE_STYLE: Record<Mode, string> = {
  automática: 'bg-[#E8F5EA] text-[#22562B]',
  aproximada: 'bg-[#FFF3D6] text-[#7A5200]',
  revisar: 'bg-[#FCE4EA] text-[#962744]',
}

const euro = (n: number | null) =>
  n === null ? '—' : n.toLocaleString('es-ES', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2 })
const amount = (n: number, unit: string) => `${n.toLocaleString('es-ES', { maximumFractionDigits: 3 })} ${unit}`
const REF: Record<string, string> = { kg: 'kg', L: 'l', l: 'l', dc: 'docena', dz: 'docena', ud: 'ud' }

function formatText(f: Item['product']['format']) {
  const parts = [f.sellingMethod === 'granel' ? null : (f.packaging ?? (f.totalUnits ? `Pack de ${f.totalUnits}` : null))]
  if (f.sellingMethod === 'granel' && f.step !== null && f.sizeFormat) parts.push(`a granel, de ${amount(f.step, f.sizeFormat)} en ${amount(f.step, f.sizeFormat)}`)
  else if (f.size !== null && f.sizeFormat) parts.push(`${f.approxSize ? '≈ ' : ''}${amount(f.size, f.sizeFormat)}`)
  return parts.filter(Boolean).join(' · ')
}

/** Foto con hueco fijo (no salta al cargar) y aviso si no llega. */
function Photo({ src, broken, ...rest }: { src: string | null; alt: string; size: number; broken: boolean }) {
  const url = src && broken ? src.replace('prod-mercadona.imgix.net', 'foto-rota.invalid') : src
  return <PhotoFrame key={url} url={url} {...rest} />
}

function PhotoFrame({ url, alt, size }: { url: string | null; alt: string; size: number }) {
  const [state, setState] = useState<'cargando' | 'ok' | 'error'>(url ? 'cargando' : 'error')
  return (
    <span
      className="relative flex shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#EFE7DB] bg-white"
      style={{ width: size, height: size }}
    >
      {url && state !== 'error' && (
        <img
          src={url}
          alt={alt}
          loading="lazy"
          decoding="async"
          width={size}
          height={size}
          onLoad={() => setState('ok')}
          onError={() => setState('error')}
          className={`h-full w-full object-contain transition-opacity ${state === 'ok' ? 'opacity-100' : 'opacity-0'}`}
        />
      )}
      {state === 'cargando' && <span className="absolute inset-0 animate-pulse bg-[#F1F3F6]" />}
      {state === 'error' && <span className="px-1 text-center text-[11px] leading-tight font-semibold text-ink-soft">Sin foto</span>}
    </span>
  )
}

export default function MuestraCatalogo() {
  const [sample, setSample] = useState<Sample | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState<Item | null>(null)
  const [broken, setBroken] = useState(false)

  useEffect(() => {
    fetch('/datos/muestra-catalogo.json')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${r.status}`))))
      .then(setSample)
      .catch((e: Error) => setError(`No se ha podido leer datos/muestra-catalogo.json (${e.message}).`))
  }, [])

  const items = sample?.items.filter((i) => !i.error) ?? []
  const counts = items.reduce<Record<string, number>>((acc, i) => ({ ...acc, [i.conversion.mode]: (acc[i.conversion.mode] ?? 0) + 1 }), {})

  return (
    <div className="flex min-h-dvh flex-col bg-bg pb-8">
      <PageHeader title="Muestra del catálogo" backTo="/" />
      <main className="flex flex-col gap-3 px-4">
        {error && <p className="m-0 rounded-xl bg-[#FCE4EA] p-3 text-sm text-[#962744]">{error}</p>}
        {sample && (
          <>
            <p className="m-0 rounded-[14px] bg-[#FFF3D6] px-3.5 py-3 text-[13px] leading-[1.45] text-[#5C3D00]">
              Copia de datania del {new Date(sample.source.date).toLocaleDateString('es-ES')}. Los precios son de esa copia,{' '}
              <strong>no son precios actuales</strong>. Almacén: desconocido.
            </p>
            <div className="flex flex-wrap gap-2 text-[12.5px] font-bold">
              {(['automática', 'aproximada', 'revisar'] as Mode[]).map((m) => (
                <span key={m} className={`rounded-full px-3 py-1.5 ${MODE_STYLE[m]}`}>
                  {m} · {counts[m] ?? 0}
                </span>
              ))}
            </div>
            <label className="flex min-h-11 items-center gap-2.5 text-sm font-semibold text-[#4A3F37]">
              <input type="checkbox" checked={broken} onChange={(e) => setBroken(e.target.checked)} className="h-5 w-5 accent-accent" />
              Simular fotos rotas
            </label>
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {items.map((i) => (
                <li key={i.product.id}>
                  <button
                    type="button"
                    onClick={() => setOpen(i)}
                    className="flex w-full items-center gap-3 rounded-2xl bg-surface p-2.5 text-left shadow-[0_1px_2px_rgba(17,24,39,0.06)]"
                  >
                    <Photo src={i.product.photos.thumbnail} alt={i.product.name} size={64} broken={broken} />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="text-[11.5px] font-bold tracking-[0.2px] text-ink-soft uppercase">
                        {i.ingredient} · {i.recipeUnit}
                      </span>
                      <span className="truncate text-[15px] font-bold">{i.product.name}</span>
                      <span className="truncate text-[13px] text-ink-soft">{formatText(i.product.format)}</span>
                      <span className="flex items-center justify-between gap-2">
                        <span className="text-[13.5px] font-bold">
                          {i.product.price.packPrice !== null ? `${i.product.price.packPriceApprox ? '≈ ' : ''}${euro(i.product.price.packPrice)}` : 'Por peso'}
                          <span className="font-semibold text-ink-soft">
                            {' '}
                            · {euro(i.product.price.referencePrice)}/{REF[i.product.price.referenceFormat ?? ''] ?? i.product.price.referenceFormat}
                          </span>
                        </span>
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11.5px] font-bold ${MODE_STYLE[i.conversion.mode]}`}>
                          {i.conversion.mode}
                        </span>
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </main>

      {open && (
        <Sheet label={open.product.name} subtitle={open.ingredient} title={open.product.name} onClose={() => setOpen(null)}>
          <div className="flex justify-center">
            <Photo src={open.product.photos.regular} alt={open.product.name} size={Math.min(300, window.innerWidth - 32)} broken={broken} />
          </div>
          <dl className="mt-4 mb-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 text-[13.5px]">
            <dt className="text-ink-soft">Formato</dt>
            <dd className="m-0 font-semibold">{formatText(open.product.format)}</dd>
            <dt className="text-ink-soft">Aprovechable</dt>
            <dd className="m-0 font-semibold">
              {open.product.usable.quantity !== null && open.product.usable.unit
                ? `${amount(open.product.usable.quantity, open.product.usable.unit)} (${open.product.usable.basis})`
                : open.product.usable.basis}
            </dd>
            <dt className="text-ink-soft">Envase</dt>
            <dd className="m-0 font-semibold">
              {open.product.price.packPrice !== null ? `${open.product.price.packPriceApprox ? '≈ ' : ''}${euro(open.product.price.packPrice)}` : 'Se paga por peso'}
            </dd>
            <dt className="text-ink-soft">Por medida</dt>
            <dd className="m-0 font-semibold">
              {euro(open.product.price.referencePrice)}/{REF[open.product.price.referenceFormat ?? ''] ?? open.product.price.referenceFormat}
            </dd>
            <dt className="text-ink-soft">Disponible</dt>
            <dd className="m-0 font-semibold">
              {open.product.availability.published ? 'Publicado en la copia' : 'No publicado'}; en tienda hoy: desconocido
            </dd>
            {open.live && (
              <>
                <dt className="text-ink-soft">Comprobado</dt>
                <dd className="m-0 font-semibold">
                  {open.live.ok
                    ? `${new Date(open.live.checkedAt).toLocaleDateString('es-ES')}: ${euro(open.live.price?.packPrice ?? null)} · ${euro(open.live.price?.referencePrice ?? null)}`
                    : 'No se pudo consultar'}
                </dd>
              </>
            )}
            <dt className="text-ink-soft">Fotos</dt>
            <dd className="m-0 font-semibold">{open.product.photos.count}</dd>
          </dl>
          <p className={`mt-4 mb-0 rounded-[14px] px-3.5 py-3 text-[13px] leading-[1.45] ${MODE_STYLE[open.conversion.mode]}`}>
            <strong>Conversión {open.conversion.mode}.</strong> {open.conversion.reason}
          </p>
          <p className="mt-2 mb-0 text-[12.5px] text-ink-soft">{open.why}</p>
        </Sheet>
      )}
    </div>
  )
}
