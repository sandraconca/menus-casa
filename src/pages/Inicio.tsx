import type { ReactNode } from 'react'
import { Link } from 'react-router'
import Icon, { type IconName } from '../components/Icon'
import { Washi } from '../components/Cuaderno'
import { balanceRows } from '../lib/balance'
import { dishCategory } from '../lib/catalog'
import { useShopping } from '../lib/useShopping'
import { useWeek } from '../lib/useWeek'
import { isoDate, mondayOf, weekRange } from '../lib/week'

function Tile({ to, title, subtitle, icon }: { to: string; title: string; subtitle: ReactNode; icon: IconName }) {
  return (
    <Link
      to={to}
      className="flex h-[116px] flex-col justify-between rounded-note bg-note px-3 pt-2.5 pb-3 shadow-note active:opacity-80"
    >
      <Icon name={icon} size={50} />
      <div className="flex flex-col">
        <span className="font-display text-[16px] leading-[1.15] font-semibold">{title}</span>
        <span className="truncate text-[12.5px] font-semibold text-ink-soft">{subtitle}</span>
      </div>
    </Link>
  )
}

export default function Inicio() {
  const now = new Date()
  const today = isoDate(now)
  const weekStart = mondayOf(today)
  const week = useWeek(weekStart)
  const shop = useShopping(weekStart)
  const byId = new Map(week.dishes.map((d) => [d.id, d]))
  const rows = week.input && week.score ? balanceRows(week.input, week.score) : null
  const dateLabel = now.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })

  const todayRows = (['comida', 'cena'] as const).map((meal) => {
    const slot = week.slots.find((x) => x.date === today && x.meal === meal)
    const dish = slot?.dishId ? byId.get(slot.dishId) : undefined
    const side = slot?.sideDishId ? byId.get(slot.sideDishId) : undefined
    const cat = dish ? dishCategory(dish.protein, dish.veg_level) : 'otro'
    const status = slot?.status === 'fuera' ? 'Comemos fuera' : slot?.status === 'libre' ? 'Libre' : null
    return {
      key: meal,
      icon: cat as IconName,
      name: dish ? dish.name : status ?? 'Sin plato',
      side: side?.name ?? null,
      planned: Boolean(dish),
    }
  })

  const listLeft = shop.list ? shop.list.total - shop.list.done : null
  const dishes = week.dishes.filter((d) => d.active).length

  return (
    <>
      <header className="flex flex-col items-center px-4 pt-[max(28px,env(safe-area-inset-top))]">
        <h1 className="m-0">
          <img src="/img/logo-gordis.png" alt="Gordi's" className="block h-[120px] w-[230px] object-contain" />
        </h1>
        <p className="m-0 mt-0.5 -rotate-[1.5deg] font-hand text-[24px] font-semibold text-pencil">{dateLabel}</p>
      </header>

      <main className="mx-auto flex w-full max-w-[600px] flex-col gap-3.5 px-4 pt-[22px] pb-5">
        <Link to="/semana" className="relative flex flex-col rounded-note bg-note px-4 pt-[18px] pb-2 shadow-note-lg active:opacity-80">
          <Washi width={92} />
          <div className="flex items-baseline justify-between">
            <h2 className="m-0 font-display text-[28px] font-semibold text-tomato">Hoy</h2>
            <span className="text-[13px] font-extrabold text-pencil">Ver semana ›</span>
          </div>
          {todayRows.map((m, i) => (
            <div key={m.key} className={`flex min-h-[66px] items-center gap-3 py-1.5 ${i ? 'border-t-[1.5px] border-dashed border-rule' : ''}`}>
              <Icon name={m.icon} size={46} wash={m.planned} />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="font-hand text-[20px] leading-none font-bold text-pencil">{m.key}</span>
                <span className="text-[16.5px] leading-[1.25] font-extrabold">{m.name}</span>
                {m.side && <span className="truncate text-[12.5px] font-semibold text-ink-soft">+ {m.side}</span>}
              </div>
              {!m.planned && week.slots.length > 0 && <span className="text-[13px] font-extrabold text-tomato">Elegir</span>}
            </div>
          ))}
          {week.slots.length === 0 && !week.loading && (
            <div className="flex min-h-[66px] items-center text-[14px] font-semibold text-ink-soft">
              Aún no hay menú · <span className="ml-1 font-extrabold text-tomato">Generar</span>
            </div>
          )}
        </Link>

        <div className="grid grid-cols-3 gap-2.5">
          <Tile to="/semana" title="Semana" subtitle={weekRange(weekStart)} icon="semana" />
          <Tile to="/compra" title="Compra" subtitle={listLeft === null ? 'Lista semanal' : `${listLeft} por coger`} icon="compra" />
          <Tile to="/platos" title="Platos" subtitle={`${dishes} guardados`} icon="platos" />
          <Tile
            to="/equilibrio"
            title="Equilibrio"
            subtitle={rows ? `${rows.filter((r) => r.ok).length} de ${rows.length} reglas` : 'Sin menú'}
            icon="equilibrio"
          />
          <Tile to="/historial" title="Historial" subtitle="Semanas" icon="historial" />
          <Tile to="/ajustes" title="Ajustes" subtitle="Reglas" icon="ajustes" />
        </div>

        <Link to="/platos/ideas" className="flex min-h-[64px] items-center gap-3 rounded-note bg-note px-3.5 shadow-note active:opacity-80">
          <Icon name="sugerencia" size={42} washColor="var(--color-wash-equilibrio)" />
          <span className="flex-1 font-display text-[16px] font-semibold">Ideas con IA</span>
          <span className="text-[13px] font-extrabold text-pencil">Ver ideas ›</span>
        </Link>
      </main>
    </>
  )
}
