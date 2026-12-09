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
import { InfoButton, PrimaryButton, RoundCheck, SecondaryButton } from './Cuaderno'

type Props = {
  onResolveProduct: (ingredientId: string) => void
  onSent?: (productIds: string[]) => void
  onClose: () => void
}

type Phase = 'checking' | 'disconnected' | 'loading' | 'ready' | 'applying' | 'done'

type CloudError = Error & { status?: number; code?: string; proposal?: CloudProposal }

export default function MercadonaSendSheet({ onResolveProduct, onSent, onClose }: Props) {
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
      const next = await getMercadonaProposal()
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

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
      let fresh = await getMercadonaProposal([...selected])
      for (;;) {
        try {
          const result = await applyMercadonaProposal({
            selectedProductIds: [...selected],
            fingerprint: fresh.fingerprint,
            operationId: crypto.randomUUID(),
          })
          if (result.status !== 'succeeded') throw new Error(result.message || 'No se pudo confirmar el resultado.')
          setProposal(fresh)
          setSent(result)
          onSent?.(result.selectedIds)
          setPhase('done')
          return
        } catch (e) {
          const err = e as CloudError
          if (!retried && err.status === 409) {
            retried = true
            fresh = err.proposal ?? (await getMercadonaProposal([...selected]))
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
        <div className="flex items-center justify-between gap-2 pl-1">
          <span className="font-hand text-[20px] leading-tight font-bold text-pencil">
            {selected.size === 0
              ? 'nada seleccionado'
              : `${selected.size} ${selected.size === 1 ? 'producto' : 'productos'} · ${
                  cost === null ? `${missingPrices} sin precio` : `≈ ${euro(cost)}`
                }`}
          </span>
          <InfoButton label="Qué se envía" title="Enviar a Mercadona">
            Se añade una unidad de venta por producto. Lo que ya tenéis en el carrito no se toca.
          </InfoButton>
        </div>
        <PrimaryButton type="button" onClick={send} disabled={selected.size === 0 || phase === 'applying'} className="w-full shrink-0">
          {phase === 'applying' ? 'Enviando…' : `Enviar ${selected.size} ${selected.size === 1 ? 'producto' : 'productos'} a Mercadona`}
        </PrimaryButton>
      </div>
    ) : phase === 'done' ? (
      <PrimaryButton type="button" onClick={onClose} className="w-full shrink-0">Hecho</PrimaryButton>
    ) : undefined

  return (
    <Sheet label="Enviar a Mercadona" title="Enviar a Mercadona" subtitle="una unidad de cada producto" onClose={onClose} footer={footer}>
      {phase === 'checking' && <p className="m-0 py-6 text-center font-hand text-[22px] font-semibold text-pencil">comprobando la conexión…</p>}

      {phase === 'disconnected' && (
        <div className="flex flex-col gap-3 py-2">
          <div className="flex items-center justify-between pl-1">
            <span className="font-display text-[18px] font-semibold">Conecta tu cuenta</span>
            <InfoButton label="Cómo se guarda la conexión" title="Conectar Mercadona">
              Solo hace falta una vez. El token se envía al servidor de Gordi’s y se guarda cifrado; no se queda en este
              navegador. Se obtiene una vez desde la web oficial de Mercadona.
            </InfoButton>
          </div>
          <label className="flex flex-col gap-1.5 pl-1 font-display text-[15px] font-semibold text-ink">
            Refresh token de Mercadona
            <input
              type="password"
              autoComplete="off"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              className="min-h-11 rounded-[14px] border-[1.5px] border-chip-line bg-white px-3 text-base font-bold outline-none focus:border-tomato"
            />
          </label>
          <PrimaryButton type="button" onClick={connect} disabled={saving || !token.trim()}>
            {saving ? 'Conectando…' : 'Conectar Mercadona'}
          </PrimaryButton>
          <p className="m-0 rounded-[14px] bg-notice px-3.5 py-2.5 text-[13.5px] font-bold text-notice-ink">
            No pegues este token en ningún chat.
          </p>
        </div>
      )}

      {phase === 'loading' && <p className="m-0 py-8 text-center font-hand text-[22px] font-semibold text-pencil">calculando la propuesta…</p>}

      {phase === 'ready' && !proposal && (
        <div className="flex flex-col gap-3 py-2">
          <p role="alert" className="m-0 rounded-[14px] bg-tomato-tint px-3.5 py-3 text-[14px] font-bold text-tomato-ink">
            {error ?? 'No se pudo cargar la propuesta de Mercadona.'}
          </p>
          <SecondaryButton type="button" onClick={onClose}>Cerrar</SecondaryButton>
        </div>
      )}

      {phase === 'done' && sent && (
        <div className="flex flex-col gap-3 py-2">
          <p className="m-0 rounded-[14px] bg-ok-tint px-3.5 py-3 text-[14px] font-bold text-ok">
            {`Añadidos ${sent.selectedIds.length} ${sent.selectedIds.length === 1 ? 'producto' : 'productos'} a tu carrito de Mercadona.`}
          </p>
          <a
            href="https://tienda.mercadona.es/"
            target="_blank"
            rel="noreferrer"
            className="flex min-h-11 items-center justify-center text-[14px] font-extrabold text-tomato underline"
          >
            Abrir la tienda de Mercadona
          </a>
          <p className="m-0 text-center font-hand text-[20px] font-bold text-pencil">enviado no es comprado: aquí siguen sin marcar</p>
        </div>
      )}

      {(phase === 'ready' || phase === 'applying') && proposal && (
        <>
          <div className="flex items-center justify-between gap-2">
            <span className="font-hand text-[19px] font-bold text-pencil">
              {addable.length} disponible{addable.length === 1 ? '' : 's'} · {pending.length} pendiente{pending.length === 1 ? '' : 's'}
            </span>
            <button
              type="button"
              onClick={() => {
                setSelected(allSelected ? new Set() : new Set(addable.map((i) => i.productId)))
                setError(null)
              }}
              disabled={phase === 'applying'}
              className="min-h-11 text-[13.5px] font-extrabold text-tomato disabled:opacity-50"
            >
              {allSelected ? 'Quitar selección' : 'Seleccionar todos los disponibles'}
            </button>
          </div>

          <div className="flex flex-col overflow-hidden rounded-note bg-note px-2 shadow-note">
            {rows.map((item) => {
              const isCovered = item.state === 'covered'
              return (
                <div key={item.productId} className="flex min-h-[64px] items-center gap-2 border-t-[1.5px] border-dashed border-rule first:border-t-0">
                  <RoundCheck
                    checked={!isCovered && selected.has(item.productId)}
                    onChange={() => toggle(item.productId)}
                    disabled={isCovered || phase === 'applying'}
                    label={isCovered ? `${item.name}, ya en el carrito` : `Seleccionar ${item.name}`}
                  />
                  <ProductPhoto url={item.thumbnailUrl} alt={item.name} size={42} />
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate text-[14.5px] font-extrabold">{item.name}</span>
                    <span className="truncate text-[12.5px] font-bold text-ink-soft">
                      {item.format} · {item.priceTo === null ? 'precio pendiente' : euro(item.priceTo)}
                    </span>
                    {isCovered && <span className="font-hand text-[18px] leading-none font-bold text-ok">ya en el carrito</span>}
                  </div>
                </div>
              )
            })}
          </div>

          {pending.length > 0 && (
            <div className="mt-3 flex flex-col gap-1.5">
              <h2 className="m-0 pl-1 font-display text-[17px] font-semibold">Pendientes</h2>
              {pending.map((item) => (
                <div key={`${item.ingredientId}-${item.name}`} className="flex min-h-[44px] items-center gap-2">
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-[14px] font-extrabold">{item.name}</span>
                    <span className="truncate text-[12.5px] font-bold text-pending">{item.reason}</span>
                  </div>
                  {!item.ingredientId.startsWith('extra:') && (
                    <button type="button" onClick={() => onResolveProduct(item.ingredientId)} className="min-h-11 shrink-0 rounded-full border-[1.5px] border-tomato px-3.5 text-[13px] font-extrabold text-tomato">
                      Elegir
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {covered.length > 0 && (
            <p className="m-0 mt-2 pl-1 font-hand text-[18px] font-bold text-pencil">lo que ya está en el carrito no se toca</p>
          )}

          {error && <p role="alert" className="m-0 mt-2 rounded-[14px] bg-tomato-tint px-3.5 py-3 text-[14px] font-bold text-tomato-ink">{error}</p>}
        </>
      )}
    </Sheet>
  )
}
