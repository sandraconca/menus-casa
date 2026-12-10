// Sesión del usuario y hogar al que pertenece.
import type { Session } from '@supabase/supabase-js'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { resetDemo } from '../demo/db'
import { DEMO_HOUSEHOLD, DEMO_USER, IS_DEMO } from '../demo/flag'
import { supabase } from './supabase'

type AuthState = {
  loading: boolean
  session: Session | null
  householdId: string | null
  /** true si hay sesión pero el usuario no está en ningún hogar */
  noHousehold: boolean
  /** error de Supabase al buscar el hogar (para mostrarlo en pantalla) */
  householdError: string | null
}

const AuthContext = createContext<AuthState>({ loading: true, session: null, householdId: null, noHousehold: false, householdError: null })

/** En la demo se entra sin login, siempre con el mismo hogar de ejemplo. */
const DEMO_STATE: AuthState = {
  loading: false,
  session: { access_token: 'demo', refresh_token: 'demo', token_type: 'bearer', expires_in: 0, user: { id: DEMO_USER, email: 'demo@ejemplo.com' } } as Session,
  householdId: DEMO_HOUSEHOLD,
  noHousehold: false,
  householdError: null,
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>(
    IS_DEMO ? DEMO_STATE : { loading: true, session: null, householdId: null, noHousehold: false, householdError: null },
  )

  useEffect(() => {
    if (IS_DEMO) return
    let current: string | null = null

    async function load(session: Session | null) {
      const userId = session?.user.id ?? null
      if (!session || !userId) {
        current = null
        setState({ loading: false, session: null, householdId: null, noHousehold: false, householdError: null })
        return
      }
      if (userId === current) {
        setState((s) => ({ ...s, session })) // renovación del token: el hogar no cambia
        return
      }
      current = userId
      const { data, error } = await supabase
        .from('household_members')
        .select('household_id')
        .eq('user_id', userId)
        .limit(1)
        .maybeSingle()
      const householdId = (data?.household_id as string | undefined) ?? null
      setState({
        loading: false,
        session,
        householdId,
        noHousehold: !householdId,
        householdError: error ? `${error.code ?? ''} ${error.message}`.trim() : null,
      })
    }

    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      // No se puede llamar a Supabase dentro del callback: se difiere.
      setTimeout(() => void load(session), 0)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>
}

export function useAuth() {
  return useContext(AuthContext)
}

/** Id del hogar del usuario. Solo usar dentro de rutas protegidas (RequireAuth). */
export function useHouseholdId(): string {
  const { householdId } = useAuth()
  if (!householdId) throw new Error('useHouseholdId fuera de una ruta protegida')
  return householdId
}

export function signOut() {
  if (IS_DEMO) {
    resetDemo()
    window.location.assign('/')
    return Promise.resolve()
  }
  return supabase.auth.signOut()
}
