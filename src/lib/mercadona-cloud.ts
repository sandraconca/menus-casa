// Cliente de la API server-side de Mercadona. El token de Mercadona nunca pasa por aquí:
// esta capa solo envía el JWT de Supabase y recibe propuestas/resultados.
import { demoUnavailable } from '../demo/DemoUi'
import { IS_DEMO } from '../demo/flag'
import { supabase } from './supabase'

export type CloudItemState = 'add' | 'increase' | 'covered' | 'pending'

export type CloudProposalItem = {
  productId: string
  name: string
  format: string
  requiredQty: number
  cartQty: number
  finalQty: number
  state: CloudItemState
  reason: string | null
  priceFrom: number | null
  priceTo: number | null
  priceChanged: boolean
  thumbnailUrl: string | null
}

export type CloudProposal = {
  weekStart: string
  listId: string
  accountRef: string
  cartVersion: number
  fingerprint: string
  items: CloudProposalItem[]
  selectedIds: string[]
  selectedCost: number | null
  pending: { ingredientId: string; name: string; reason: string; pending: string }[]
  foreignLines: { productId: string; name: string; quantity: number }[]
  priceChanges: { productId: string; name: string; from: number; to: number }[]
  totalCurrent: number | null
  totalProposed: number | null
  partial: boolean
  counts: { add: number; increase: number; covered: number; pending: number }
}

export type CloudResult = {
  operationId: string
  status: string
  selectedIds: string[]
  selectedCost: number | null
  totalProposed: number | null
  message: string
  idempotent?: boolean
}

export async function cloudCall<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (IS_DEMO) throw demoUnavailable('mercadona')
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new Error('Inicia sesión en Gordi\'s.')
  const response = await fetch(`/api/mercadona/${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(init.headers ?? {}),
    },
  })
  let payload: unknown = null
  try {
    payload = await response.json()
  } catch {
    // La respuesta puede ser un error de plataforma sin JSON.
  }
  if (!response.ok) {
    const p = payload as { message?: string; error?: string; proposal?: CloudProposal } | null
    const error = new Error(p?.message ?? `No se pudo completar la operación (${response.status}).`)
    Object.assign(error, { status: response.status, code: p?.error, proposal: p?.proposal })
    throw error
  }
  return payload as T
}

export const getMercadonaStatus = () =>
  cloudCall<{ connected: boolean; updatedAt: string | null }>('status')

export const saveMercadonaSession = (refreshToken: string) =>
  cloudCall<{ connected: boolean }>('session', { method: 'POST', body: JSON.stringify({ refreshToken }) })

export const getMercadonaProposal = (selectedProductIds?: string[]) =>
  cloudCall<CloudProposal>('proposal', {
    method: 'POST',
    body: JSON.stringify({ selectedProductIds }),
  })

export const applyMercadonaProposal = (input: {
  selectedProductIds: string[]
  fingerprint: string
  operationId: string
}) =>
  cloudCall<CloudResult>('apply', { method: 'POST', body: JSON.stringify(input) })
