import { describe, expect, it } from 'vitest'
import { emptyWeek, generateWeek, scoreWeek, slotKey, type Rule, type WeekInput } from '../generator'
import { csvDishes, defaultRules } from '../generator/testData'
import { balanceBanner, balanceRows, findFix, hardIssues } from './balance'

const WEEK = '2026-11-02'
const base = (over: Partial<WeekInput> = {}): WeekInput => ({
  dishes: csvDishes(),
  rules: defaultRules(),
  history: [],
  slots: emptyWeek(WEEK),
  ...over,
})

describe('balanceRows', () => {
  it('una fila por regla con objetivo (las de premio no cuentan)', () => {
    const { slots } = generateWeek(base(), 5)
    const input = base({ slots })
    const rows = balanceRows(input, scoreWeek(input))
    expect(rows.map((r) => r.name)).toEqual([
      'Pescado',
      'Pescado azul',
      'Legumbres',
      'Carne',
      'Procesada',
      'Huevo',
      'Cada hidrato máximo 2 veces',
      'Hidrato distinto en comida y cena',
      'Verdura todos los días',
      'Comida y cena complementarias',
      'Proteína distinta en comida y cena',
    ])
    const fish = rows[0]
    expect(fish.value).toMatch(/^\d+ \/ mín\. 3$/)
    expect(fish.detail).toMatch(/\((lun|mar|mié|jue|vie|sáb|dom)\)/)
  })

  it('el aviso resume el problema de más peso', () => {
    const d = csvDishes()
    const legumbres = new Set(d.filter((x) => x.protein === 'legumbre').map((x) => x.id))
    const { slots } = generateWeek(base({ dishes: d.map((x) => (legumbres.has(x.id) ? { ...x, active: false } : x)) }), 2)
    const input = base({ slots })
    const score = scoreWeek(input)
    const rows = balanceRows(input, score)
    const leg = rows.find((r) => r.name === 'Legumbres')!
    expect(leg).toMatchObject({ ok: false, value: '0 / mín. 2', issue: 'legumbres: 0 de 2', pct: 0 })
    const banner = balanceBanner(rows, score)
    expect(banner.ok).toBe(false)
    expect(banner.text).toMatch(/^\d+ de 11 reglas · /)
  })

  it('semana sin problemas', () => {
    const rows = [{ key: 'a', code: 'x', name: 'A', value: '', pct: 1, ok: true, detail: '', issue: null }]
    expect(balanceBanner(rows, { total: 0, rules: [], warnings: [] })).toEqual({ text: '1 de 1 reglas · semana equilibrada', ok: true })
  })
})

describe('hardIssues', () => {
  it('nombra el día y la toma del plato que se salta una regla obligatoria', () => {
    const d = csvDishes()
    const lentejas = d.find((x) => x.name.startsWith('Lentejas'))!
    const slots = emptyWeek(WEEK).map((s, i) => (i === 0 || i === 4 ? { ...s, dishId: lentejas.id, locked: true } : s))
    const score = scoreWeek(base({ slots }))
    const texts = hardIssues(score).map((h) => h.text)
    expect(texts).toContain(`Lun · comida: «${lentejas.name}» se repite esta semana`)
    expect(balanceBanner(balanceRows(base({ slots }), score), score).text).toBe('Hay platos que se saltan reglas obligatorias')
  })
})

describe('findFix', () => {
  it('propone cambiar un hueco por un plato que resuelve la regla y mejora la nota', () => {
    const rules: Rule[] = defaultRules().map((r) => (r.label === 'Legumbres mínimo' ? { ...r, params: { ...r.params, min: 1 } } : r))
    const d = csvDishes()
    const legumbre = new Set(d.filter((x) => x.protein === 'legumbre').map((x) => x.id))
    const { slots } = generateWeek(base({ rules, dishes: d.map((x) => (legumbre.has(x.id) ? { ...x, active: false } : x)) }), 4)
    const input = base({ rules, slots })
    const ruleKey = scoreWeek(input).rules.find((r) => r.label === 'Legumbres mínimo')!.key

    const fix = findFix(input, ruleKey, '2026-11-01')!
    expect(fix).not.toBeNull()
    expect(legumbre.has(fix.dishId)).toBe(true)
    const after = scoreWeek({ ...input, slots: slots.map((s) => (slotKey(s) === fix.slotKey ? { ...s, dishId: fix.dishId } : s)) })
    expect(after.rules.find((r) => r.key === ruleKey)?.status).toBe('cumple')
  })

  it('no propone cambiar días pasados ni huecos bloqueados', () => {
    const rules: Rule[] = defaultRules().map((r) => (r.label === 'Legumbres mínimo' ? { ...r, params: { ...r.params, min: 1 } } : r))
    const d = csvDishes()
    const legumbre = new Set(d.filter((x) => x.protein === 'legumbre').map((x) => x.id))
    const { slots } = generateWeek(base({ rules, dishes: d.map((x) => (legumbre.has(x.id) ? { ...x, active: false } : x)) }), 4)
    const locked = slots.map((s) => (s.date < '2026-11-07' ? s : { ...s, locked: true }))
    const input = base({ rules, slots: locked })
    const ruleKey = scoreWeek(input).rules.find((r) => r.label === 'Legumbres mínimo')!.key
    expect(findFix(input, ruleKey, '2026-11-07')).toBeNull()
  })
})
