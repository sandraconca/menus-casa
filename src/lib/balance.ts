// Panel de Equilibrio y aviso de la Semana a partir de scoreWeek. Funciones puras, con tests en balance.test.ts.
import { scoreWeek, slotKey, suggestAlternatives, type GenDish, type RuleScore, type Slot, type WeekInput, type WeekScore } from '../generator'
import { num, strList } from '../generator/context'
import { heavyOf, sameProteinGroup, vegOf } from '../generator/softRules'
import { CARB_LABEL, type Carb } from './catalog'
import { dayShort } from './week'

export type BalanceRow = {
  key: string
  code: string
  name: string
  /** "2 / mín. 3", "4 / 5 días"… */
  value: string
  /** Relleno de la barra, de 0 a 1. */
  pct: number
  ok: boolean
  detail: string
  /** Resumen corto del problema para el aviso: "legumbres: 1 de 2". */
  issue: string | null
}

type Item = { slot: Slot; dish: GenDish; side?: GenDish }

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
const capital = (s: string) => s[0].toUpperCase() + s.slice(1)
const short = (date: string) => dayShort(date).toLowerCase()
/** "Pescado azul mínimo" → "Pescado azul". */
const groupName = (label: string) => label.replace(/\s+(mínimo|máximo)$/i, '')

function placedItems(input: WeekInput): Item[] {
  const dishes = new Map(input.dishes.map((d) => [d.id, d]))
  return [...input.slots]
    .sort((a, b) => a.date.localeCompare(b.date) || (a.meal === 'comida' ? -1 : 1))
    .flatMap((slot) => {
      const dish = slot.status === 'planificado' && slot.dishId ? dishes.get(slot.dishId) : undefined
      const side = dish && slot.sideDishId ? dishes.get(slot.sideDishId) : undefined
      return dish ? [{ slot, dish, ...(side ? { side } : {}) }] : []
    })
}

/** Días con comida y cena en casa, como pares [comida, cena]. */
function dayPairs(items: Item[]): [Item, Item][] {
  const out: [Item, Item][] = []
  for (const a of items) {
    if (a.slot.meal !== 'comida') continue
    const b = items.find((x) => x.slot.date === a.slot.date && x.slot.meal === 'cena')
    if (b) out.push([a, b])
  }
  return out
}

const dishList = (items: Item[]) =>
  items.length ? items.map((i) => `${i.dish.name} (${short(i.slot.date)})`).join(' · ') : 'Ninguno esta semana'

/** Fallo de un día para las reglas que comparan comida y cena. */
function pairFails(code: string, params: Record<string, unknown>, [a, b]: [Item, Item]): boolean {
  switch (code) {
    case 'carb_same_day':
      return a.dish.carb !== 'ninguno' && a.dish.carb === b.dish.carb
    case 'protein_same_day':
      return sameProteinGroup(a.dish, b.dish)
    case 'veg_daily': {
      const min = num(params.min_level, 1)
      return vegOf(a) < min && vegOf(b) < min
    }
    case 'heaviness_pair':
      return heavyOf(a) + heavyOf(b) > num(params.max_sum, 4)
    default:
      return false
  }
}

const PAIR_ISSUE: Record<string, (n: number) => string> = {
  carb_same_day: (n) => `hidrato repetido ${plural(n, 'día', 'días')}`,
  protein_same_day: (n) => `proteína repetida ${plural(n, 'día', 'días')}`,
  veg_daily: (n) => `${plural(n, 'día', 'días')} sin verdura`,
  heaviness_pair: (n) => `${plural(n, 'día muy contundente', 'días muy contundentes')}`,
}

/**
 * Filas del panel de Equilibrio: las reglas blandas con objetivo (las de premio, como «favoritos»,
 * no cuentan como reglas). Mismo orden que la tabla rules.
 */
export function balanceRows(input: WeekInput, score: WeekScore): BalanceRow[] {
  const soft = input.rules.filter((r) => r.active && r.kind === 'blanda')
  const items = placedItems(input)
  const pairs = dayPairs(items)
  const rows: BalanceRow[] = []

  score.rules.forEach((r: RuleScore, i) => {
    if (r.target === null) return
    const params = soft[i]?.params ?? {}
    const ok = r.status === 'cumple'
    const base = { key: r.key, code: r.code, ok }

    switch (r.code) {
      case 'protein_min':
      case 'protein_max': {
        const group = strList(params.protein)
        const inGroup = items.filter((x) => group.includes(x.dish.protein))
        const isMin = r.code === 'protein_min'
        const limit = num(isMin ? params.min : params.max, 0)
        const name = groupName(r.label)
        rows.push({
          ...base,
          name,
          value: `${r.value} / ${isMin ? 'mín.' : 'máx.'} ${limit}`,
          pct: limit > 0 ? Math.min(r.value / limit, 1) : ok ? 0 : 1,
          detail: dishList(inGroup),
          issue: ok ? null : isMin ? `${name.toLowerCase()}: ${r.value} de ${limit}` : `${name.toLowerCase()}: ${r.value}, máx. ${limit}`,
        })
        return
      }
      case 'carb_max_per_type': {
        const except = strList(params.except)
        const max = num(params.max, 2)
        const counts = new Map<string, number>()
        for (const x of items) if (!except.includes(x.dish.carb)) counts.set(x.dish.carb, (counts.get(x.dish.carb) ?? 0) + 1)
        const sorted = [...counts].sort((a, b) => b[1] - a[1])
        const label = (c: string) => (CARB_LABEL[c as Carb] ?? c).toLowerCase()
        const top = sorted[0]?.[1] ?? 0
        rows.push({
          ...base,
          name: r.label,
          value: `máx. ${max} cada uno`,
          pct: ok ? 1 : max / top,
          detail: sorted.length ? capital(sorted.map(([c, n]) => `${label(c)} ${n}`).join(' · ')) : 'Sin hidratos esta semana',
          issue: ok ? null : `${sorted.filter(([, n]) => n > max).map(([c, n]) => `${label(c)} ×${n}`).join(', ')} (máx. ${max})`,
        })
        return
      }
      case 'carb_same_day':
      case 'protein_same_day':
      case 'veg_daily':
      case 'heaviness_pair': {
        const bad = pairs.filter((p) => pairFails(r.code, params, p))
        const good = pairs.length - bad.length
        rows.push({
          ...base,
          name: r.label,
          value: pairs.length ? `${good} / ${plural(pairs.length, 'día', 'días')}` : '—',
          pct: pairs.length ? good / pairs.length : 1,
          detail: bad.length
            ? `No se cumple: ${bad.map(([a]) => short(a.slot.date)).join(', ')}`
            : pairs.length
              ? 'Días con comida y cena en casa'
              : 'Ningún día con comida y cena en casa',
          issue: ok ? null : PAIR_ISSUE[r.code](bad.length || r.value),
        })
        return
      }
      default:
        rows.push({
          ...base,
          name: r.label,
          value: typeof r.value === 'number' ? r.value.toLocaleString('es-ES', { maximumFractionDigits: 2 }) : String(r.value),
          pct: ok ? 1 : 0,
          detail: '',
          issue: ok ? null : r.label.toLowerCase(),
        })
    }
  })
  return rows
}

/** Problema más importante (el de la regla con más peso), para el aviso de la Semana. */
export function mainIssue(rows: BalanceRow[], score: WeekScore): BalanceRow | null {
  const weight = new Map(score.rules.map((r) => [r.key, r.weight]))
  return rows.filter((r) => !r.ok).sort((a, b) => (weight.get(b.key) ?? 0) - (weight.get(a.key) ?? 0))[0] ?? null
}

/** Texto del aviso: "9 de 11 reglas · legumbres: 1 de 2". */
export function balanceBanner(rows: BalanceRow[], score: WeekScore): { text: string; ok: boolean } {
  const okCount = rows.filter((r) => r.ok).length
  if (score.warnings.length) return { text: 'Hay platos que se saltan reglas obligatorias', ok: false }
  const issue = mainIssue(rows, score)
  return issue
    ? { text: `${okCount} de ${rows.length} reglas · ${issue.issue}`, ok: false }
    : { text: `${okCount} de ${rows.length} reglas · semana equilibrada`, ok: true }
}

/** Avisos de reglas obligatorias, con el día y la toma: "Mié · comida: «X» se repite esta semana". */
export function hardIssues(score: WeekScore): { slotKey: string; text: string }[] {
  return score.warnings.map((w) => {
    const [date, meal] = w.slotKey.split('|')
    return { slotKey: w.slotKey, text: `${dayShort(date)} · ${meal}: ${w.message}` }
  })
}

export type Fix = { slotKey: string; dishId: string }

/**
 * Cambio de un solo plato que hace cumplir la regla `ruleKey` y mejora la nota total. Solo mira huecos
 * planificados sin bloquear desde `today`. Devuelve el que deja mejor nota, o null.
 */
export function findFix(input: WeekInput, ruleKey: string, today: string): Fix | null {
  const base = scoreWeek(input)
  let best: (Fix & { total: number }) | null = null
  for (const slot of input.slots) {
    if (slot.status !== 'planificado' || slot.locked || slot.date < today) continue
    const key = slotKey(slot)
    for (const alt of suggestAlternatives(input, key, { limit: 5 })) {
      const slots = input.slots.map((s) => (slotKey(s) === key ? { ...s, dishId: alt.dishId } : s))
      const next = scoreWeek({ ...input, slots })
      const rule = next.rules.find((r) => r.key === ruleKey)
      if (rule?.status === 'cumple' && next.total > base.total && (!best || next.total > best.total)) {
        best = { slotKey: key, dishId: alt.dishId, total: next.total }
      }
    }
  }
  return best && { slotKey: best.slotKey, dishId: best.dishId }
}
