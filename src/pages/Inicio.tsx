import type { ComponentType, ReactNode } from 'react'
import { Link } from 'react-router'
import {
  CalendarIcon,
  ChevronRightIcon,
  HistoryIcon,
  PlateIcon,
  PlusIcon,
  ScaleIcon,
  SlidersIcon,
} from '../components/icons'
import { weekLabel, weekdayName } from '../lib/dates'

// Datos de ejemplo hasta que conectemos Supabase (fases 1b–1d).
const sample = {
  today: { lunch: 'Lentejas con verduras y chorizo', dinner: 'Puré de calabaza' },
  rulesOk: 6,
  rulesTotal: 7,
  dishes: 37,
  weeks: 5,
}

type TileProps = {
  to: string
  title: string
  subtitle: ReactNode
  Icon: ComponentType<{ size?: number }>
  iconClass: string
}

function Tile({ to, title, subtitle, Icon, iconClass }: TileProps) {
  return (
    <Link
      to={to}
      className="flex min-h-[116px] flex-col justify-between gap-2.5 rounded-[22px] bg-surface p-4 active:opacity-80"
    >
      <span className={`flex h-11 w-11 items-center justify-center rounded-[14px] ${iconClass}`}>
        <Icon size={22} />
      </span>
      <div className="flex flex-col gap-0.5">
        <span className="text-base font-bold">{title}</span>
        <span className="text-[13px] text-ink-muted">{subtitle}</span>
      </div>
    </Link>
  )
}

export default function Inicio() {
  const now = new Date()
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
          <span className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-2xl bg-[#FFE3DD] text-[#B23A22]">
            <CalendarIcon size={26} />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
            <span className="text-[17px] font-bold">Semana actual</span>
            <span className="text-[13px] leading-[1.4] text-ink-muted">
              Hoy, {weekdayName(now)}: {sample.today.lunch} · {sample.today.dinner}
            </span>
          </div>
          <ChevronRightIcon size={20} className="shrink-0 text-ink-soft" />
        </Link>

        <div className="grid grid-cols-2 gap-3">
          <Tile
            to="/equilibrio"
            title="Equilibrio"
            subtitle={`${sample.rulesOk} de ${sample.rulesTotal} reglas`}
            Icon={ScaleIcon}
            iconClass="bg-[#FFF1C9] text-[#8A5A00]"
          />
          <Tile
            to="/platos"
            title="Platos"
            subtitle={`${sample.dishes} guardados`}
            Icon={PlateIcon}
            iconClass="bg-[#DCEBFB] text-[#1D5C87]"
          />
          <Tile
            to="/historial"
            title="Historial"
            subtitle={`${sample.weeks} semanas`}
            Icon={HistoryIcon}
            iconClass="bg-[#ECE8FB] text-[#4B4790]"
          />
          <Tile
            to="/platos/nuevo"
            title="Nuevo plato"
            subtitle="Alta rápida"
            Icon={PlusIcon}
            iconClass="bg-[#FFE1E8] text-[#A32745]"
          />
        </div>

        <Link
          to="/ajustes"
          className="flex min-h-[60px] items-center gap-3 rounded-[18px] bg-white/60 px-4 py-2.5 active:opacity-80"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-surface text-ink-muted">
            <SlidersIcon size={20} />
          </span>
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
