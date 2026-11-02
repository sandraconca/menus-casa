import { Outlet, useLocation } from 'react-router'
import BottomNav from './BottomNav'

// Pantallas con barra de navegación inferior: Inicio, Semana, Platos e Historial.
export default function TabLayout() {
  const home = useLocation().pathname === '/'
  return (
    <div className={`flex min-h-dvh flex-col ${home ? 'bg-bg-home' : 'bg-bg'}`}>
      <Outlet />
      <BottomNav home={home} />
    </div>
  )
}
