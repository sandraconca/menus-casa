import { NavLink } from 'react-router'
import Icon, { type IconName } from './Icon'

const tabs: { to: string; label: string; icon: IconName }[] = [
  { to: '/', label: 'Inicio', icon: 'inicio' },
  { to: '/semana', label: 'Semana', icon: 'semana' },
  { to: '/platos', label: 'Platos', icon: 'platos' },
  { to: '/historial', label: 'Historial', icon: 'historial' },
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
      {tabs.map(({ to, label, icon }) => (
        <NavLink
          key={to}
          to={to}
          end={to === '/'}
          className={({ isActive }) =>
            `flex h-[68px] flex-col items-center justify-center gap-0.5 text-xs ${
              isActive ? 'font-bold text-accent' : 'font-semibold text-ink-soft'
            }`
          }
        >
          {({ isActive }) => (
            <>
              <Icon name={icon} size={30} wash={isActive} />
              {label}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  )
}
