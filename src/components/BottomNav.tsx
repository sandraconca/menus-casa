import { NavLink } from 'react-router'
import Icon, { type IconName } from './Icon'

const tabs: { to: string; label: string; icon: IconName }[] = [
  { to: '/', label: 'Inicio', icon: 'inicio' },
  { to: '/semana', label: 'Semana', icon: 'semana' },
  { to: '/compra', label: 'Compra', icon: 'compra' },
  { to: '/platos', label: 'Platos', icon: 'platos' },
]

// Barra inferior del cuaderno: fondo nota y borde superior discontinuo. La activa lleva mancha y texto tomate.
export default function BottomNav() {
  return (
    <nav
      aria-label="Principal"
      className="sticky bottom-0 z-30 mt-auto grid grid-cols-4 border-t-2 border-dashed border-nav-line bg-note px-2.5 pt-1.5 pb-[max(14px,env(safe-area-inset-bottom))]"
    >
      {tabs.map(({ to, label, icon }) => (
        <NavLink
          key={to}
          to={to}
          end={to === '/'}
          className="flex min-h-14 flex-col items-center justify-center gap-px"
        >
          {({ isActive }) => (
            <>
              <Icon name={icon} size={32} wash={isActive} className={isActive ? 'text-ink' : 'text-ink-faint'} />
              <span className={`text-[12.5px] leading-[1.2] ${isActive ? 'font-extrabold text-tomato' : 'font-bold text-ink-soft'}`}>
                {label}
              </span>
            </>
          )}
        </NavLink>
      ))}
    </nav>
  )
}
