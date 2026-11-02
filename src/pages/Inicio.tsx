import type { ReactNode } from 'react'
import { Link } from 'react-router'
import Icon, { type IconName } from '../components/Icon'
import { ChevronRightIcon } from '../components/icons'
import { balanceRows } from '../lib/balance'
import { weekLabel, weekdayName } from '../lib/dates'
import { useWeek } from '../lib/useWeek'
import { isoDate, mondayOf } from '../lib/week'


type TileProps = {
  to: string
  title: string
  subtitle: ReactNode
  icon: IconName
}

function Tile({ to, title, subtitle, icon }: TileProps) {
  return (
    <Link
      to={to}
      className="flex min-h-[116px] flex-col justify-between gap-2.5 rounded-[22px] bg-surface p-4 active:opacity-80"
    >
      <Icon name={icon} size={48} className="-m-1 text-icon-ink" />
      <div className="flex flex-col gap-0.5">
        <span className="text-base font-bold">{title}</span>
        <span className="text-[13px] text-ink-muted">{subtitle}</span>
      </div>
    </Link>
  )
}

export default function Inicio() {
  const now = new Date()
  const today = isoDate(now)
  const week = useWeek(mondayOf(today))
  const byId = new Map(week.dishes.map((d) => [d.id, d]))
  const rows = week.input && week.score ? balanceRows(week.input, week.score) : null
  const meal = (m: 'comida' | 'cena') => {
    const s = week.slots.find((x) => x.date === today && x.meal === m)
    if (!s) return '—'
    if (s.status === 'fuera') return 'fuera'
    if (s.status === 'libre') return 'libre'
    const dish = s.dishId ? byId.get(s.dishId) : undefined
    const side = s.sideDishId ? byId.get(s.sideDishId) : undefined
    return dish ? (side ? `${dish.name} + ${side.name}` : dish.name) : 'sin plato'
  }
  const todayText = week.loading
    ? 'Cargando…'
    : !week.slots.length
      ? <>Aún no hay menú · <span className="font-semibold text-accent">Generar</span></>
      : `Hoy, ${weekdayName(now)}: ${meal('comida')} · ${meal('cena')}`
  return (
    <>
      <header className="flex flex-col items-center px-5 pt-[max(28px,env(safe-area-inset-top))] text-center">
        <h1 className="m-0 font-display text-[40px] leading-[1.1] font-semibold tracking-[-0.3px] text-forest">
          Menú para dos
        </h1>
        <span className="mt-1.5 text-sm font-medium text-forest-soft">{weekLabel(now)}</span>
      </header>

      <div className="flex justify-center pt-2 pb-1">
        <img
          src="/img/hipopotamos.jpg"
          alt="Dos hipopótamos cocineros con gorro de chef: uno sostiene una olla verde y el otro una cuchara"
          width={236}
          height={234}
          className="block h-[234px] w-[236px] rounded-3xl object-cover"
        />
      </div>

      <main className="flex flex-col gap-3 px-4 pt-2 pb-5">
        <Link to="/semana" className="flex items-center gap-3.5 rounded-[22px] bg-surface p-4 active:opacity-80">
          <Icon name="semana" size={48} className="text-icon-ink" />
          <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
            <span className="text-[17px] font-bold">Semana actual</span>
            <span className="text-[13px] leading-[1.4] text-ink-muted">
              {todayText}
            </span>
          </div>
          <ChevronRightIcon size={20} className="shrink-0 text-ink-soft" />
        </Link>

        <div className="grid grid-cols-2 gap-3">
          <Tile
            to="/equilibrio"
            title="Equilibrio"
            subtitle={rows ? `${rows.filter((r) => r.ok).length} de ${rows.length} reglas` : week.slots.length ? 'Sin platos esta semana' : 'Sin menú esta semana'}
            icon="equilibrio"
          />
          <Tile
            to="/platos"
            title="Platos"
            subtitle={`${week.dishes.filter((d) => d.active).length} guardados`}
            icon="platos"
          />
          <Tile
            to="/historial"
            title="Historial"
            subtitle="Semanas anteriores"
            icon="historial"
          />
          <Tile
            to="/platos/nuevo"
            title="Nuevo plato"
            subtitle="Alta rápida"
            icon="nuevo"
          />
        </div>

        <Link
          to="/ajustes"
          className="flex min-h-[60px] items-center gap-3 rounded-[18px] bg-white/60 px-4 py-2.5 active:opacity-80"
        >
          <Icon name="ajustes" size={36} className="text-icon-ink" />
          <div className="flex flex-1 flex-col">
            <span className="text-[15px] font-bold">Ajustes</span>
            <span className="text-[12.5px] text-[#3E4757]">Reglas y comidas fuera</span>
          </div>
          <ChevronRightIcon size={18} className="text-ink-soft" />
        </Link>
      </main>
    </>
  )
}
