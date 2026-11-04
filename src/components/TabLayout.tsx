import { Outlet } from 'react-router'
import BottomNav from './BottomNav'

// Pantallas con barra de navegación inferior: Inicio, Semana, Compra y Platos.
export default function TabLayout() {
  return (
    <div className="flex min-h-dvh flex-col bg-bg">
      <Outlet />
      <BottomNav />
    </div>
  )
}
