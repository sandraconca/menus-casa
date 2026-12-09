import type { ReactNode } from 'react'
import { Navigate, Outlet } from 'react-router'
import { signOut, useAuth } from '../lib/auth'

// Rutas protegidas: sin sesión, al login; con sesión pero sin hogar, un aviso.
export default function RequireAuth() {
  const { loading, session, noHousehold, householdError } = useAuth()
  if (loading) return <div className="min-h-dvh" />
  if (!session) return <Navigate to="/login" replace />
  if (noHousehold) {
    return (
      <Notice title={householdError ? 'No se ha podido leer el hogar' : 'Falta el hogar'}>
        {householdError ? (
          <>
            Supabase ha devuelto este error al buscar tu hogar:
            <code className="mt-2 block rounded-lg bg-rail p-2 text-[13px] break-words text-ink">
              {householdError}
            </code>
          </>
        ) : (
          <>
            Tu usuario ({session.user.email}) no está en ningún hogar. Añádelo en Supabase a la tabla
            household_members y vuelve a entrar.
          </>
        )}
        <button
          type="button"
          onClick={() => void signOut()}
          className="mt-4 min-h-11 rounded-full border-[1.5px] border-chip-line px-4 text-[14px] font-extrabold text-chip-ink"
        >
          Cerrar sesión
        </button>
      </Notice>
    )
  }
  return <Outlet />
}

export function Notice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex min-h-dvh items-center justify-center p-4">
      <div className="flex max-w-sm flex-col rounded-note bg-note p-5 text-[14.5px] leading-relaxed font-semibold text-ink-soft shadow-note-lg">
        <h1 className="m-0 mb-2 font-display text-[22px] font-semibold text-tomato">{title}</h1>
        {children}
      </div>
    </div>
  )
}
