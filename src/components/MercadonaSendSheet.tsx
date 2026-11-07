// Hoja «Enviar a Mercadona»: selección y envío en un solo toque. El servidor calcula,
// comprueba la huella, relee el carrito y verifica; el navegador nunca guarda el token.
import { useEffect, useState } from 'react'
import { euro } from '../mercadona/format'
import {
  applyMercadonaProposal,
  getMercadonaProposal,
  getMercadonaStatus,
  saveMercadonaSession,
  type CloudProposal,
  type CloudResult,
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

type Phase = 'checking' | 'disconnected' | 'loading' | 'ready' | 'applying' | 'done'

type CloudError = Error & { status?: number; code?: string; proposal?: CloudProposal }

export default function MercadonaSendSheet({ weekStart, weekLabel, onResolveProduct, onClose }: Props) {
  const [phase, setPhase] = useState<Phase>('checking')
  const [proposal, setProposal] = useState<CloudProposal | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [sent, setSent] = useState<CloudResult | null>(null)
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

  const addable = proposal?.items.filter((i) => i.state === 'add') ?? []
  const rows = proposal?.items.filter((i) => i.state === 'add' || i.state === 'covered') ?? []
  const covered = rows.filter((i) => i.state === 'covered')
  const pending = proposal?.pending ?? []
  const allSelected = addable.length > 0 && addable.every((i) => selected.has(i.productId))

  const chosen = addable.filter((i) => selected.has(i.productId))
  const missingPrices = chosen.filter((i) => i.priceTo === null).length
  const cost = missingPrices === 0 ? chosen.reduce((n, i) => n + (i.priceTo ?? 0) * i.requiredQty, 0) : null

  function toggle(productId: string) {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(productId)) next.delete(productId)
      else next.add(productId)
      return next
    })
    setError(null)
  }

  async function send() {
    if (selected.size === 0 || phase === 'applying') return
    setPhase('applying')
    setError(null)
    let retried = false
    try {
      let fresh = await getMercadonaProposal(weekStart, [...selected])
      for (;;) {
        try {
          const result = await applyMercadonaProposal({
            weekStart,
            selectedProductIds: [...selected],
            fingerprint: fresh.fingerprint,
            operationId: crypto.randomUUID(),
          })
          if (result.status !== 'succeeded') throw new Error(result.message || 'No se pudo confirmar el resultado.')
          setProposal(fresh)
          setSent(result)
          setPhase('done')
          return
        } catch (e) {
          const err = e as CloudError
          if (!retried && err.status === 409) {
            retried = true
            fresh = err.proposal ?? (await getMercadonaProposal(weekStart, [...selected]))
            setProposal(fresh)
            if (fresh.selectedIds.length === 0) {
              setSelected(new Set())
              throw new Error('El carrito cambió y ya no queda nada que añadir. Revisa la lista.')
            }
            setSelected(new Set(fresh.selectedIds))
            continue
          }
          throw e
        }
      }
    } catch (e) {
      setError((e as Error).message)
      setPhase('ready')
    }
  }

  const footer =
    phase === 'ready' || phase === 'applying' ? (
      <div className="flex flex-col gap-2">
        <p className="m-0 text-[12px] leading-snug text-ink-soft">
          {selected.size === 0 ? (
            'No hay productos seleccionados.'
          ) : (
            <>
              <span className="block">
                {`Se añadirán ${selected.size} ${selected.size === 1 ? 'producto' : 'productos'} · ${
                  cost === null ? `${missingPrices} sin precio` : `≈ ${euro(cost)}`
                }.`}
              </span>
              <span className="block">Lo que ya tenéis en el carrito no se toca.</span>
            </>
          )}
        </p>
        <PrimaryButton type="button" onClick={send} disabled={selected.size === 0 || phase === 'applying'} className="!h-[52px] w-full shrink-0">
          {phase === 'applying' ? 'Enviando…' : `Enviar ${selected.size} ${selected.size === 1 ? 'producto' : 'productos'} a Mercadona`}
        </PrimaryButton>
      </div>
    ) : phase === 'done' ? (
      <PrimaryButton type="button" onClick={onClose} className="!h-[52px] w-full shrink-0">Hecho</PrimaryButton>
    ) : undefined

  return (
    <Sheet label="Enviar a Mercadona" title="Enviar a Mercadona" subtitle={weekLabel} onClose={onClose} footer={footer}>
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

      {phase === 'done' && sent && (
        <div className="flex flex-col gap-3 py-2">
          <p className="m-0 rounded-[12px] bg-blue-tint px-3.5 py-3 text-[13px] font-semibold text-blue">
            {`Añadidos ${sent.selectedIds.length} ${sent.selectedIds.length === 1 ? 'producto' : 'productos'} a tu carrito de Mercadona.`}
          </p>
          <a
            href="https://tienda.mercadona.es/"
            target="_blank"
            rel="noreferrer"
            className="min-h-11 text-center text-[13px] font-bold text-red underline"
          >
            Abrir la tienda de Mercadona
          </a>
          <p className="m-0 text-[11.5px] leading-snug text-ink-soft">
            Enviado no es comprado: los productos siguen sin marcarse como comprados en Gordi’s.
          </p>
        </div>
      )}

      {(phase === 'ready' || phase === 'applying') && proposal && (
        <>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-semibold text-ink-soft">
              {addable.length} disponible{addable.length === 1 ? '' : 's'} · {pending.length} pendiente{pending.length === 1 ? '' : 's'}
            </span>
            <button
              type="button"
              onClick={() => {
                setSelected(allSelected ? new Set() : new Set(addable.map((i) => i.productId)))
                setError(null)
              }}
              disabled={phase === 'applying'}
              className="min-h-11 text-[12px] font-bold text-red disabled:opacity-50"
            >
              {allSelected ? 'Quitar selección' : 'Seleccionar todos los disponibles'}
            </button>
          </div>

          <div className="flex flex-col">
            {rows.map((item) => {
              const isCovered = item.state === 'covered'
              return (
                <div key={item.productId} className="flex min-h-[64px] items-center gap-2 border-t border-hairline first:border-t-0">
                  <RoundCheck
                    checked={!isCovered && selected.has(item.productId)}
                    onChange={() => toggle(item.productId)}
                    disabled={isCovered || phase === 'applying'}
                    label={isCovered ? `${item.name}, ya en el carrito` : `Seleccionar ${item.name}`}
                  />
                  <ProductPhoto url={item.thumbnailUrl} alt={item.name} size={42} />
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate text-[14px] font-semibold">{item.name}</span>
                    <span className="truncate text-[11.5px] text-ink-soft">
                      {item.format} · {item.priceTo === null ? 'precio pendiente' : euro(item.priceTo)}
                    </span>
                    {isCovered && <span className="text-[11px] font-semibold text-ink-soft">Ya en el carrito</span>}
                  </div>
                </div>
              )
            })}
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

          {covered.length > 0 && (
            <p className="m-0 mt-2 text-[11.5px] text-ink-soft">
              Los productos con «Ya en el carrito» no se modifican.
            </p>
          )}

          {error && <p role="alert" className="m-0 rounded-[10px] bg-red-tint px-3 py-2 text-[12.5px] text-red">{error}</p>}
        </>
      )}
    </Sheet>
  )
}
