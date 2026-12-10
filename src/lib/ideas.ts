// «Ideas con IA» desde el móvil: pedir ideas al servidor (/api/ideas), gustos del hogar y guardar una
// propuesta como plato (save_ai_dish, migración 0019). La clave de DeepSeek nunca pasa por aquí.
import { DEFAULT_PREFERENCES, ideaToSave, type AiPreferences, type Idea, type IdeaRequest } from '../ai/ideas'
import type { Ingredient } from './recipes'
import { demoUnavailable } from '../demo/DemoUi'
import { IS_DEMO } from '../demo/flag'
import { supabase } from './supabase'

/** Motivo de un fallo, para elegir el aviso (docs/mockup/ia/IA_Avisos.dc.html). */
export type IdeasErrorKind = 'offline' | 'bad_output' | 'daily_limit' | 'no_balance' | 'other'

export class IdeasError extends Error {
  kind: IdeasErrorKind
  constructor(kind: IdeasErrorKind, message: string) {
    super(message)
    this.kind = kind
  }
}

const KIND: Record<string, IdeasErrorKind> = {
  BAD_OUTPUT: 'bad_output',
  DAILY_LIMIT: 'daily_limit',
  NO_BALANCE: 'no_balance',
  AI_UNREACHABLE: 'offline',
}

export async function requestIdeas(req: IdeaRequest, signal?: AbortSignal): Promise<Idea[]> {
  if (IS_DEMO) throw new IdeasError('other', demoUnavailable('ia').message)
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new IdeasError('other', 'Inicia sesión otra vez.')
  let response: Response
  try {
    response = await fetch('/api/ideas', {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(req),
    })
  } catch (error) {
    if (signal?.aborted) throw error
    throw new IdeasError('offline', 'Sin conexión.')
  }
  const payload = (await response.json().catch(() => null)) as { ideas?: Idea[]; error?: string; message?: string } | null
  if (!response.ok || !payload?.ideas) {
    const kind = KIND[payload?.error ?? ''] ?? 'other'
    throw new IdeasError(kind, payload?.message ?? `No se ha podido pedir ideas (${response.status}).`)
  }
  return payload.ideas
}

export async function getPreferences(householdId: string): Promise<AiPreferences> {
  const { data, error } = await supabase
    .from('ai_preferences')
    .select('dislikes, allergies, cooking_for_two, tupper, air_fryer, notes')
    .eq('household_id', householdId)
    .maybeSingle()
  if (error) throw new Error(`No se han podido cargar los gustos: ${error.message}`)
  return { ...DEFAULT_PREFERENCES, ...(data ?? {}) }
}

export async function savePreferences(householdId: string, prefs: AiPreferences): Promise<void> {
  const { error } = await supabase
    .from('ai_preferences')
    .upsert({ ...prefs, household_id: householdId, updated_at: new Date().toISOString() }, { onConflict: 'household_id' })
  if (error) throw new Error(`No se han podido guardar los gustos: ${error.message}`)
}

/** Guarda la propuesta revisada. Devuelve el id del plato; si el nombre ya existe, lanza DuplicateNameError. */
export class DuplicateNameError extends Error {}

export async function saveIdea(householdId: string, idea: Idea, known: Ingredient[]): Promise<string> {
  const { dish, steps, ingredients } = ideaToSave(idea, known)
  const { data, error } = await supabase.rpc('save_ai_dish', {
    p_household: householdId,
    p_dish: dish,
    p_steps: steps,
    p_ingredients: ingredients,
  })
  if (error) {
    if (error.code === '23505') throw new DuplicateNameError('Ya hay un plato con ese nombre.')
    throw new Error(`No se ha podido guardar: ${error.message}`)
  }
  return data as string
}
