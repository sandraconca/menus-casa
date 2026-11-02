import { NavLink } from 'react-router'
import { CalendarIcon, HistoryIcon, HomeIcon, ListIcon } from './icons'

const tabs = [
  { to: '/', label: 'Inicio', Icon: HomeIcon },
  { to: '/semana', label: 'Semana', Icon: CalendarIcon },
  { to: '/platos', label: 'Platos', Icon: ListIcon },
  { to: '/historial', label: 'Historial', Icon: HistoryIcon },
]

// `home` cambia el color del borde superior para que case con el fondo beige de Inicio.
export default function BottomNav({ home = false }: { home?: boolean }) {
  return (
    <nav
      aria-label="Principal"
      className={`sticky bottom-0 mt-auto grid grid-cols-4 border-t bg-surface pb-[max(8px,env(safe-area-inset-bottom))] ${
        home ? 'border-line-home' : 'border-[#ECEEF2]'
      }`}
    >
      {tabs.map(({ to, label, Icon }) => (
        <NavLink
          key={to}
          to={to}
          end={to === '/'}
          className={({ isActive }) =>
            `flex h-[68px] flex-col items-center justify-center gap-1 text-xs ${
              isActive ? 'font-bold text-accent' : 'font-semibold text-ink-soft'
            }`
          }
        >
          <Icon />
          {label}
        </NavLink>
      ))}
    </nav>
  )
}
