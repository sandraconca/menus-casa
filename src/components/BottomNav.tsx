import { NavLink } from 'react-router'
import Icon, { type IconName } from './Icon'

const tabs: { to: string; label: string; icon: IconName }[] = [
  { to: '/', label: 'Inicio', icon: 'inicio' },
  { to: '/semana', label: 'Semana', icon: 'semana' },
  { to: '/compra', label: 'Compra', icon: 'compra' },
  { to: '/platos', label: 'Platos', icon: 'platos' },
]

// Barra inferior translúcida del rediseño premium.
export default function BottomNav() {
  return (
    <nav
      aria-label="Principal"
      className="sticky bottom-0 z-30 mt-auto grid h-[84px] grid-cols-4 border-t border-[rgba(43,33,27,0.08)] bg-[rgba(255,252,247,0.88)] px-2 pt-1.5 pb-[max(30px,env(safe-area-inset-bottom))] backdrop-blur-[20px]"
    >
      {tabs.map(({ to, label, icon }) => (
        <NavLink
          key={to}
          to={to}
          end={to === '/'}
          className="flex flex-col items-center justify-center gap-0"
        >
          {({ isActive }) => (
            <>
              <Icon name={icon} size={28} wash={isActive} washColor="#F8E1E1" />
              <span className={`text-[10.5px] leading-[1.2] ${isActive ? 'font-bold text-red' : 'font-semibold text-ink-muted'}`}>
                {label}
              </span>
            </>
          )}
        </NavLink>
      ))}
    </nav>
  )
}
