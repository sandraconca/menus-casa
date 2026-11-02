import type { ReactNode } from 'react'
import { Navigate, Outlet } from 'react-router'
import { signOut, useAuth } from '../lib/auth'

// Rutas protegidas: sin sesión, al login; con sesión pero sin hogar, un aviso.
export default function RequireAuth() {
  const { loading, session, noHousehold } = useAuth()
  if (loading) return <div className="min-h-dvh bg-bg-home" />
  if (!session) return <Navigate to="/login" replace />
  if (noHousehold) {
    return (
      <Notice title="Falta el hogar">
        Tu usuario ({session.user.email}) no está en ningún hogar. Añádelo en Supabase a la tabla
        household_members y vuelve a entrar.
        <button
          type="button"
          onClick={() => void signOut()}
          className="mt-4 h-11 rounded-xl bg-ink px-4 text-sm font-semibold text-white"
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
    <div className="flex min-h-dvh items-center justify-center bg-bg-home p-4">
      <div className="flex max-w-sm flex-col rounded-[22px] bg-surface p-5 text-sm leading-relaxed text-ink-muted">
        <h1 className="m-0 mb-2 text-lg font-bold text-ink">{title}</h1>
        {children}
      </div>
    </div>
  )
}
