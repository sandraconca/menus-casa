// «Importar receta» desde el móvil: manda el enlace o el texto a /api/import con la sesión de Supabase.
import type { Idea } from '../ai/ideas'
import { demoUnavailable } from '../demo/DemoUi'
import { IS_DEMO } from '../demo/flag'
import { supabase } from './supabase'

export type ImportErrorKind = 'offline' | 'bad_input' | 'unreadable' | 'no_recipe' | 'carousel' | 'bad_output' | 'daily_limit' | 'no_balance' | 'other'

export class ImportError extends Error {
  kind: ImportErrorKind
  constructor(kind: ImportErrorKind, message: string) {
    super(message)
    this.kind = kind
  }
}

const KIND: Record<string, ImportErrorKind> = {
  BAD_INPUT: 'bad_input',
  UNREADABLE: 'unreadable',
  NO_RECIPE: 'no_recipe',
  CAROUSEL: 'carousel',
  BAD_OUTPUT: 'bad_output',
  DAILY_LIMIT: 'daily_limit',
  NO_BALANCE: 'no_balance',
  AI_UNREACHABLE: 'offline',
}

export async function importRecipe(input: string, signal?: AbortSignal): Promise<Idea> {
  if (IS_DEMO) throw new ImportError('other', demoUnavailable('importar').message)
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new ImportError('other', 'Inicia sesión otra vez.')
  let response: Response
  try {
    response = await fetch('/api/import', {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ input }),
    })
  } catch (error) {
    if (signal?.aborted) throw error
    throw new ImportError('offline', 'Sin conexión.')
  }
  const payload = (await response.json().catch(() => null)) as { recipe?: Idea; error?: string; message?: string } | null
  if (!response.ok || !payload?.recipe) {
    throw new ImportError(KIND[payload?.error ?? ''] ?? 'other', payload?.message ?? `No se ha podido importar (${response.status}).`)
  }
  return payload.recipe
}
