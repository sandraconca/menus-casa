// Exportación temporal de una lista autenticada para el diagnóstico de Mercadona.
// Solo se carga cuando import.meta.env.DEV; el archivo contiene información privada de la compra.
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import PageHeader from '../../components/PageHeader'
import { PrimaryButton } from '../../components/Premium'
import { useShopping } from '../../lib/useShopping'
import { isMonday, isoDate, mondayOf, weekRange } from '../../lib/week'

const download = (name: string, text: string) => {
  const blob = new Blob([text], { type: 'application/json;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function ExportarCompra() {
  const [params] = useSearchParams()
  const today = isoDate(new Date())
  const w = params.get('w')
  const weekStart = isMonday(w) ? w : mondayOf(today)
  const shop = useShopping(weekStart)
  const [error, setError] = useState<string | null>(null)
  const ready = Boolean(shop.list && shop.hasMenu && !shop.loading)

  function exportFile() {
    try {
      setError(null)
      const snapshot = shop.exportSnapshot()
      download(`gordi-compra-${weekStart}.json`, `${JSON.stringify(snapshot, null, 2)}\n`)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <main className="flex min-h-dvh flex-col bg-bg pb-8">
      <PageHeader title="Exportar compra" backTo={`/compra?w=${weekStart}`} backLabel="Volver a Compra" kicker={weekRange(weekStart)} />
      <section className="mx-4 mt-4 flex flex-col gap-4 rounded-[18px] bg-card p-5 shadow-[var(--shadow-card)]">
        <div className="flex flex-col gap-1">
          <h2 className="m-0 font-display text-[22px] font-semibold text-red">Diagnóstico local</h2>
          <p className="m-0 text-[13px] leading-relaxed text-ink-soft">
            Este archivo se usa para comparar la lista con el carrito de Mercadona. Incluye nombres de
            ingredientes, decisiones, cantidades, extras y la relación con las recetas.
          </p>
        </div>
        <div className="rounded-[12px] bg-yellow-tint px-3.5 py-2.5 text-[12.5px] leading-snug text-yellow-ink">
          <strong>Es privado.</strong> No lo subas a Git ni lo compartas. No contiene tokens ni cookies de
          Mercadona, pero sí información de tu compra.
        </div>
        <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[13px]">
          <dt className="text-ink-soft">Semana</dt>
          <dd className="m-0 font-semibold">{weekRange(weekStart)}</dd>
          <dt className="text-ink-soft">Lista</dt>
          <dd className="m-0 font-mono text-[12px]">{shop.listId ?? 'sin lista'}</dd>
          <dt className="text-ink-soft">Necesidades</dt>
          <dd className="m-0 font-semibold">{shop.purchase?.lines.length ?? 0} productos calculados</dd>
        </dl>
        {!shop.loading && !shop.hasMenu && <p className="m-0 text-sm text-ink-soft">Esta semana no tiene menú guardado.</p>}
        {!shop.loading && shop.hasMenu && !shop.list && (
          <p className="m-0 text-sm text-ink-soft">La lista de esta semana aún no existe. Abre Compra y toca algo para crearla.</p>
        )}
        {error && <p role="alert" className="m-0 rounded-[10px] bg-red-tint px-3 py-2 text-[13px] text-red">{error}</p>}
        <PrimaryButton type="button" onClick={exportFile} disabled={!ready}>
          Descargar snapshot de compra
        </PrimaryButton>
        <Link to={`/compra?w=${weekStart}`} className="text-center text-[13px] font-semibold text-ink-soft">
          Volver a la compra
        </Link>
      </section>
    </main>
  )
}
