// Hoja «Enviar a Mercadona»: selección de productos, resolución de pendientes, vista previa
// server-side y confirmación. Nunca guarda el token de Mercadona en el navegador.
import { useEffect, useState } from 'react'
import { euro } from '../mercadona/format'
import {
  applyMercadonaProposal,
  getMercadonaProposal,
  getMercadonaStatus,
  saveMercadonaSession,
  type CloudProposal,
} from '../lib/mercadona-cloud'
import ProductPhoto from './ProductPhoto'
import Sheet from './Sheet'
import { PrimaryButton, RoundCheck, SecondaryButton } from './Premium'

type Props = {
  weekStart: string
  weekLabel: string
  onResolveProduct: (ingredientId: string) => void
  onClose: () => void
}

type Phase = 'checking' | 'disconnected' | 'loading' | 'ready' | 'preview' | 'applying' | 'done'

export default function MercadonaSendSheet({ weekStart, weekLabel, onResolveProduct, onClose }: Props) {
  const [phase, setPhase] = useState<Phase>('checking')
  const [proposal, setProposal] = useState<CloudProposal | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [preview, setPreview] = useState<CloudProposal | null>(null)
  const [operationId, setOperationId] = useState<string | null>(null)
  const [token, setToken] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function load() {
    setPhase('loading')
    setError(null)
    try {
      const next = await getMercadonaProposal(weekStart)
      setProposal(next)
      setSelected(new Set(next.selectedIds))
      setPhase('ready')
    } catch (e) {
      setError((e as Error).message)
      setPhase('ready')
    }
  }

  useEffect(() => {
    let alive = true
    getMercadonaStatus()
      .then((status) => {
        if (!alive) return
        if (!status.connected) setPhase('disconnected')
        else void load()
      })
      .catch((e) => {
        if (!alive) return
        setError((e as Error).message)
        setPhase('ready')
      })
    return () => {
      alive = false
    }
    // La semana forma parte de la identidad de la propuesta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weekStart])

  async function connect() {
    if (!token.trim()) return
    setSaving(true)
    setError(null)
    try {
      await saveMercadonaSession(token.trim())
      setToken('')
      await load()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  const available = proposal?.items.filter((i) => i.state === 'add' || i.state === 'increase') ?? []
  const pending = proposal?.pending ?? []
  const allSelected = available.length > 0 && available.every((i) => selected.has(i.productId))

  function toggle(productId: string) {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(productId)) next.delete(productId)
      else next.add(productId)
      return next
    })
    setPreview(null)
  }

  async function review() {
    if (selected.size === 0) return
    setPhase('loading')
    setError(null)
    try {
      const next = await getMercadonaProposal(weekStart, [...selected])
      setPreview(next)
      setOperationId(crypto.randomUUID())
      setPhase('preview')
    } catch (e) {
      setError((e as Error).message)
      setPhase('ready')
    }
  }

  async function confirm() {
    if (!preview || !operationId) return
    setPhase('applying')
    setError(null)
    try {
      const result = await applyMercadonaProposal({
        weekStart,
        selectedProductIds: [...selected],
        fingerprint: preview.fingerprint,
        operationId,
      })
      if (result.status !== 'succeeded') throw new Error(result.message || 'No se pudo confirmar el resultado.')
      setPhase('done')
    } catch (e) {
      const err = e as Error & { status?: number; code?: string; proposal?: CloudProposal }
      setError(err.message)
      if (err.proposal) {
        setProposal(err.proposal)
        setPreview(null)
        setSelected(new Set(err.proposal.selectedIds))
        setPhase('ready')
      } else {
        setPhase('ready')
      }
    }
  }

  return (
    <Sheet label="Enviar a Mercadona" title="Enviar a Mercadona" subtitle={weekLabel} onClose={onClose}>
      {phase === 'checking' && <p className="m-0 py-6 text-center text-sm text-ink-soft">Comprobando la conexión…</p>}

      {phase === 'disconnected' && (
        <div className="flex flex-col gap-3 py-2">
          <p className="m-0 text-[13px] leading-relaxed text-ink-soft">
            Conecta tu cuenta una vez. El token se envía al servidor de Gordi’s y se guarda cifrado;
            no se queda en este navegador.
          </p>
          <label className="flex flex-col gap-1 text-[12px] font-semibold text-ink-soft">
            Refresh token de Mercadona
            <input
              type="password"
              autoComplete="off"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              className="h-11 rounded-xl border border-[#E2D8CA] bg-card px-3 text-base outline-none focus:border-accent"
            />
          </label>
          <PrimaryButton type="button" onClick={connect} disabled={saving || !token.trim()}>
            {saving ? 'Conectando…' : 'Conectar Mercadona'}
          </PrimaryButton>
          <p className="m-0 text-[11.5px] leading-snug text-ink-soft">
            No pegues este token en el chat. Se obtiene una vez desde la web oficial de Mercadona.
          </p>
        </div>
      )}

      {phase === 'loading' && <p className="m-0 py-8 text-center text-sm text-ink-soft">Calculando la propuesta…</p>}

      {phase === 'ready' && !proposal && (
        <div className="flex flex-col gap-3 py-2">
          <p role="alert" className="m-0 rounded-[10px] bg-red-tint px-3 py-2 text-[12.5px] text-red">
            {error ?? 'No se pudo cargar la propuesta de Mercadona.'}
          </p>
          <SecondaryButton type="button" onClick={onClose}>Cerrar</SecondaryButton>
        </div>
      )}

      {(phase === 'ready' || phase === 'preview' || phase === 'applying' || phase === 'done') && proposal && (
        <>
          {phase === 'done' ? (
            <div className="flex flex-col gap-3 py-2">
              <p className="m-0 rounded-[12px] bg-blue-tint px-3.5 py-3 text-[13px] font-semibold text-blue">
                Enviado a Mercadona y verificado. Los productos siguen sin marcarse como comprados en Gordi’s.
              </p>
              <PrimaryButton type="button" onClick={onClose}>Cerrar</PrimaryButton>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold text-ink-soft">
                  {available.length} disponible{available.length === 1 ? '' : 's'} · {pending.length} pendiente{pending.length === 1 ? '' : 's'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSelected(allSelected ? new Set() : new Set(available.map((i) => i.productId)))
                    setPreview(null)
                  }}
                  className="min-h-11 text-[12px] font-bold text-red"
                >
                  {allSelected ? 'Quitar selección' : 'Seleccionar todos los disponibles'}
                </button>
              </div>

              <div className="flex flex-col">
                {available.map((item) => (
                  <div key={item.productId} className="flex min-h-[64px] items-center gap-2 border-t border-hairline first:border-t-0">
                    <RoundCheck
                      checked={selected.has(item.productId)}
                      onChange={() => toggle(item.productId)}
                      label={`Seleccionar ${item.name}`}
                    />
                    <ProductPhoto url={item.thumbnailUrl} alt={item.name} size={42} />
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="truncate text-[14px] font-semibold">{item.name}</span>
                      <span className="truncate text-[11.5px] text-ink-soft">
                        {item.format} · {item.cartQty} → {item.finalQty} · {item.priceTo === null ? 'precio actual desconocido' : `${euro(item.priceTo)}/ud`}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {pending.length > 0 && (
                <div className="mt-3 flex flex-col gap-1.5">
                  <h2 className="m-0 text-[12px] font-bold tracking-[0.5px] text-ink-soft uppercase">Pendientes</h2>
                  {pending.map((item) => (
                    <div key={`${item.ingredientId}-${item.name}`} className="flex min-h-[44px] items-center gap-2">
                      <div className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-[13px] font-semibold">{item.name}</span>
                        <span className="truncate text-[11.5px] text-yellow-ink">{item.reason}</span>
                      </div>
                      {!item.ingredientId.startsWith('extra:') && (
                        <button type="button" onClick={() => onResolveProduct(item.ingredientId)} className="h-11 shrink-0 px-2 text-[12px] font-bold text-red">
                          Elegir
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {error && <p role="alert" className="m-0 rounded-[10px] bg-red-tint px-3 py-2 text-[12.5px] text-red">{error}</p>}

              {phase === 'ready' && (
                <PrimaryButton type="button" onClick={review} disabled={selected.size === 0} className="mt-2 w-full">
                  Revisar {selected.size} producto{selected.size === 1 ? '' : 's'}
                </PrimaryButton>
              )}

              {phase === 'preview' && preview && (
                <div className="mt-2 flex flex-col gap-2 rounded-[14px] bg-[#F7F1E7] p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[13px] font-bold">Cambio propuesto</span>
                    <span className="text-[12px] text-ink-soft">Carrito v{preview.cartVersion}</span>
                  </div>
                  {preview.items.filter((i) => selected.has(i.productId)).map((item) => (
                    <div key={item.productId} className="flex items-center justify-between gap-2 text-[12.5px]">
                      <span className="min-w-0 truncate">{item.name}</span>
                      <strong className="shrink-0">{item.cartQty} → {item.finalQty}</strong>
                    </div>
                  ))}
                  <div className="flex items-center justify-between border-t border-[#E2D8CA] pt-2 text-[13px] font-bold">
                    <span>Añadido</span>
                    <span>{preview.selectedCost === null ? 'precio pendiente' : euro(preview.selectedCost)}</span>
                  </div>
                  <div className="flex items-center justify-between text-[12px] text-ink-soft">
                    <span>Total del carrito</span>
                    <span>{preview.totalProposed === null ? 'incompleto' : euro(preview.totalProposed)}</span>
                  </div>
                  {preview.partial && <p className="m-0 text-[11.5px] text-yellow-ink">Propuesta parcial: hay artículos pendientes que no se enviarán.</p>}
                  <div className="flex gap-2">
                    <SecondaryButton type="button" onClick={() => setPhase('ready')} className="flex-1">Volver</SecondaryButton>
                    <PrimaryButton type="button" onClick={confirm} className="flex-1">Confirmar envío</PrimaryButton>
                  </div>
                </div>
              )}

              {phase === 'applying' && <p className="m-0 py-4 text-center text-sm text-ink-soft">Enviando y verificando…</p>}
              {error && phase !== 'ready' && <p role="alert" className="m-0 rounded-[10px] bg-red-tint px-3 py-2 text-[12.5px] text-red">{error}</p>}
            </>
          )}
        </>
      )}
    </Sheet>
  )
}
