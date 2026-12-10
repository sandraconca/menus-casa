// «Completar con IA» desde Editar plato: manda el borrador a /api/complete con la sesión de Supabase.
import type { CompleteRequest, Completion } from '../ai/completeRecipe'
import { demoUnavailable } from '../demo/DemoUi'
import { IS_DEMO } from '../demo/flag'
import { supabase } from './supabase'

export async function requestCompletion(req: CompleteRequest, signal?: AbortSignal): Promise<Completion> {
  if (IS_DEMO) throw demoUnavailable('ia')
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new Error('Inicia sesión otra vez.')
  let response: Response
  try {
    response = await fetch('/api/complete', {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(req),
    })
  } catch (error) {
    if (signal?.aborted) throw error
    throw new Error('Sin conexión. Prueba otra vez.')
  }
  const payload = (await response.json().catch(() => null)) as (Completion & { error?: string; message?: string }) | null
  if (!response.ok || !payload?.steps) throw new Error(payload?.message ?? `No se ha podido completar (${response.status}).`)
  return payload
}
