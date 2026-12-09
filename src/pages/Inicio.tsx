import type { ReactNode } from 'react'
import { Link } from 'react-router'
import Icon, { type IconName } from '../components/Icon'
import { GroupedList, GroupedRow } from '../components/Cuaderno'
import { balanceRows } from '../lib/balance'
import { CATEGORY_LABEL, dishCategory, type Category } from '../lib/catalog'
import { useShopping } from '../lib/useShopping'
import { useWeek } from '../lib/useWeek'
import { isoDate, mondayOf, weekRange } from '../lib/week'

const WASH: Record<Category, string> = {
  pescado: '#E5EDF1',
  carne: '#F4E3E1',
  ave: '#F6E6CF',
  embutido: '#F1E1E6',
  huevo: '#FBF0CF',
  legumbre: '#E3ECDF',
  verdura: '#E1EEE7',
  queso: '#F7EDD2',
  otro: '#EEE8DF',
}

const TILE_WASH = {
  semana: '#F4E3E1',
  compra: '#F6E6CF',
  platos: '#E3ECDF',
  equilibrio: '#FBF0CF',
  historial: '#EEDFE6',
  ajustes: '#EAE4D9',
} as const

function Tile({ to, title, subtitle, icon }: { to: string; title: string; subtitle: ReactNode; icon: IconName }) {
  return (
    <Link to={to} className="flex min-h-24 flex-col justify-between rounded-[18px] bg-card p-3 shadow-[var(--shadow-card)] active:opacity-80">
      <Icon name={icon} size={32} washColor={TILE_WASH[icon as keyof typeof TILE_WASH]} />
      <div className="flex flex-col">
        <span className="text-[13.5px] leading-tight font-semibold">{title}</span>
        <span className="text-[11.5px] leading-snug text-ink-soft">{subtitle}</span>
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
  const dateText = now.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })
  const dateLabel = dateText.charAt(0).toUpperCase() + dateText.slice(1)

  const todayRows = (['comida', 'cena'] as const).map((meal) => {
    const slot = week.slots.find((x) => x.date === today && x.meal === meal)
    const dish = slot?.dishId ? byId.get(slot.dishId) : undefined
    const side = slot?.sideDishId ? byId.get(slot.sideDishId) : undefined
    const cat = dish ? dishCategory(dish.protein, dish.veg_level) : 'otro'
    const label = meal === 'comida' ? 'Comida' : 'Cena'
    const status = slot?.status === 'fuera' ? 'Comemos fuera' : slot?.status === 'libre' ? 'Libre' : null
    return {
      key: meal,
      icon: cat as IconName,
      wash: WASH[cat],
      name: dish ? dish.name : status ?? 'Sin plato',
      meta: dish ? `${label} · ${CATEGORY_LABEL[cat]}${side ? ` · + ${side.name}` : ''}` : label,
      planned: Boolean(dish),
    }
  })

  const listLeft = shop.list ? shop.list.total - shop.list.done : null
  const dishes = week.dishes.filter((d) => d.active).length

  return (
    <>
      <header className="sticky top-0 z-20 bg-bg px-5 pt-[max(14px,env(safe-area-inset-top))] pb-2">
        <div className="mx-auto flex w-full max-w-[600px] items-end justify-between gap-3">
          <div className="flex min-w-0 flex-col">
            <span className="truncate text-[13px] font-medium text-ink-soft">{dateLabel}</span>
            <h1 className="m-0 font-display text-[31px] leading-[1.05] font-semibold tracking-[0.2px] text-red">Inicio</h1>
          </div>
        </div>
      </header>

      <div className="flex justify-center px-4 pt-3">
        <img src="/img/logo-gordis.png" alt="Gordi's" className="block h-auto w-[300px] max-w-full object-contain" />
      </div>

      <main className="flex flex-col gap-3 px-4 pt-3 pb-5">
        <Link to="/semana" className="flex flex-col rounded-[20px] bg-card px-3.5 pt-3.5 pb-1.5 shadow-[var(--shadow-card-lg)] active:opacity-80">
          <div className="flex items-center justify-between px-0.5 pb-1.5">
            <span className="text-[11px] font-bold tracking-[1px] text-red uppercase">Hoy</span>
            <span className="text-[13px] font-semibold text-red">Ver semana ›</span>
          </div>
          <div className="flex flex-col">
            {todayRows.map((m, i) => (
              <div key={m.key} className={`flex min-h-[52px] items-center gap-3 ${i ? 'border-t border-hairline' : ''}`}>
                <Icon name={m.icon} size={32} washColor={m.wash} />
                <div className="flex min-w-0 flex-1 flex-col gap-px">
                  <span className="truncate text-[15px] font-semibold">{m.name}</span>
                  <span className="truncate text-[12.5px] text-ink-soft">{m.meta}</span>
                </div>
                {!m.planned && week.slots.length > 0 && <span className="text-[11px] font-semibold text-ink-muted">Elegir</span>}
              </div>
            ))}
            {week.slots.length === 0 && !week.loading && (
              <div className="flex min-h-[52px] items-center text-[13px] text-ink-soft">
                Aún no hay menú · <span className="ml-1 font-semibold text-red">Generar</span>
              </div>
            )}
          </div>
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
          <Tile to="/historial" title="Historial" subtitle="Semanas anteriores" icon="historial" />
          <Tile to="/ajustes" title="Ajustes" subtitle="Reglas" icon="ajustes" />
        </div>

        <Link to="/platos/ideas" className="flex items-center gap-3 rounded-2xl bg-card p-3.5 shadow-[var(--shadow-card)] active:opacity-80">
          <Icon name="legumbre" size={40} washColor={WASH.legumbre} />
          <span className="flex-1 text-[14.5px] font-semibold">Ideas con IA</span>
          <span className="flex h-[34px] items-center rounded-full bg-blue-tint px-3 text-[13px] font-bold text-blue">Ver ideas</span>
        </Link>

        {rows && rows.length > 0 && (
          <GroupedList>
            <Link to="/equilibrio" className="block active:opacity-80">
              <GroupedRow first className="flex min-h-[52px] items-center gap-3 px-4">
                <Icon name="equilibrio" size={28} washColor={TILE_WASH.equilibrio} />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="text-[15px] font-semibold">Equilibrio de la semana</span>
                  <span className="text-[12px] text-ink-soft">{rows.filter((r) => r.ok).length} de {rows.length} reglas en orden</span>
                </div>
                <span className="text-[13px] text-red">Ver ›</span>
              </GroupedRow>
            </Link>
          </GroupedList>
        )}
      </main>
    </>
  )
}
