import { Outlet } from 'react-router'

// Pantallas secundarias, sin barra inferior: Nuevo plato, Equilibrio, Historial y Ajustes.
export default function PlainLayout() {
  return (
    <div className="flex min-h-dvh flex-col bg-bg pb-[env(safe-area-inset-bottom)]">
      <Outlet />
    </div>
  )
}
