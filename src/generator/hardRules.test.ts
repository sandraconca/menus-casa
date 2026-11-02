import { describe, expect, it } from 'vitest'
import { buildContext, mainKey, type Placed } from './context'
import { dayNumber, emptyWeek } from './dates'
import { generateWeek } from './generate'
import { candidatesFor, hardViolations } from './hardRules'
import { csvDishes, defaultRules, dish } from './testData'
import type { GenDish, HistoryEntry, Meal } from './types'

const at = (d: GenDish, date: string, meal: Meal): Placed => ({ index: 0, day: dayNumber(date), meal, dish: d })
const ctxOf = (dishes: GenDish[], history: HistoryEntry[] = [], rules = defaultRules()) =>
  buildContext({ dishes, rules, history })
const codes = (v: { code: string }[]) => v.map((x) => x.code)

describe('D1 · encaja en la toma', () => {
  it('un plato de cena no vale para comida; uno de "ambas" vale para las dos', () => {
    const cena = dish('cena', { slot_fit: 'cena' })
    const ambas = dish('ambas', { slot_fit: 'ambas' })
    const ctx = ctxOf([cena, ambas])
    const mon = dayNumber('2026-11-02')
    expect(codes(hardViolations(cena, mon, 'comida', [], ctx))).toEqual(['D1'])
    expect(hardViolations(cena, mon, 'cena', [], ctx)).toEqual([])
    expect(hardViolations(ambas, mon, 'comida', [], ctx)).toEqual([])
  })
})

describe('D2 · no repetir plato en 10 días', () => {
  const a = dish('a')
  // Sin max_main_per_week, que también saltaría al repetir el mismo plato.
  const rules = defaultRules().filter((r) => r.code !== 'max_main_per_week')
  const thu = dayNumber('2026-11-05')

  it('no se repite dentro de la misma semana', () => {
    const ctx = ctxOf([a], [], rules)
    expect(codes(hardViolations(a, thu, 'cena', [at(a, '2026-11-02', 'comida')], ctx))).toEqual(['D2'])
  })

  it('mira el historial: hace 5 días no, hace 10 días sí', () => {
    const recent = ctxOf([a], [{ date: '2026-10-31', meal: 'cena', dishId: 'a' }])
    expect(codes(hardViolations(a, thu, 'comida', [], recent))).toEqual(['D2'])
    const old = ctxOf([a], [{ date: '2026-10-26', meal: 'cena', dishId: 'a' }])
    expect(hardViolations(a, thu, 'comida', [], old)).toEqual([])
  })

  it('usa los días del parámetro y se puede desactivar', () => {
    const days3 = rules.map((r) => (r.code === 'no_repeat_dish' ? { ...r, params: { days: 3 } } : r))
    const history = [{ date: '2026-10-31', meal: 'cena' as const, dishId: 'a' }]
    expect(hardViolations(a, thu, 'comida', [], ctxOf([a], history, days3))).toEqual([])
    const off = rules.map((r) => (r.code === 'no_repeat_dish' ? { ...r, active: false } : r))
    expect(hardViolations(a, thu, 'cena', [at(a, '2026-11-02', 'comida')], ctxOf([a], [], off))).toEqual([])
  })
})

describe('D3 · max_main_per_week: cada ingrediente principal máximo 1 vez por semana (salvo excepciones)', () => {
  const tue = dayNumber('2026-11-03')
  const csv = csvDishes()
  const byName = (start: string) => csv.find((d) => d.name.startsWith(start))!
  const ctx = ctxOf(csv)
  const clash = (d: GenDish, ...week: GenDish[]) =>
    codes(hardViolations(d, tue, d.slot_fit === 'cena' ? 'cena' : 'comida', week.map((w, i) => ({ ...at(w, '2026-11-0' + (4 + i), 'comida'), index: i })), ctx))

  it('gambón, salmón y pizza: nunca dos veces en la semana', () => {
    expect(clash(byName('Poke de gambón'), byName('Espaguetis con gambón'))).toEqual(['D3'])
    expect(clash(byName('Salmón al horno'), byName('Poke de salmón'))).toEqual(['D3'])
    expect(clash(byName('Pizza integral de pavo'), byName('Pizza integral de anchoa'))).toEqual(['D3'])
  })

  it('garbanzo (valor por defecto, 1) tampoco', () => {
    const otro = dish('hummus', { main_ingredient: 'Garbanzo' })
    expect(clash(otro, byName('Cocido'))).toEqual(['D3'])
  })

  it('carne picada hasta 2 por semana', () => {
    expect(clash(byName('Lasaña'), byName('Albóndigas'))).toEqual([])
    expect(clash(byName('BigMac'), byName('Albóndigas'), byName('Lasaña'))).toEqual(['D3'])
  })

  it('pollo y atún sin límite', () => {
    expect(clash(byName('Alitas'), byName('Poke de pollo'), byName('Fideos de arroz'), byName('Pollo (contramuslos)'))).toEqual([])
    expect(clash(byName('Empanada de pisto y atún'), byName('Pasta con atún'))).toEqual([])
  })

  it('compara sin mayúsculas ni tildes', () => {
    const a = dish('a', { main_ingredient: 'GAMBON' })
    const b = dish('b', { main_ingredient: 'gambón' })
    expect(clash(a, b)).toEqual(['D3'])
    const atun = dish('c', { main_ingredient: 'Atun' })
    expect(clash(atun, byName('Pasta con atún'), byName('Empanada de pisto'))).toEqual([])
  })

  it('el historial no cuenta: el límite es por semana', () => {
    const p = byName('Poke de gambón')
    const withLastWeek = ctxOf(csv, [{ date: '2026-10-30', meal: 'comida', dishId: byName('Espaguetis con gambón').id }])
    expect(codes(hardViolations(p, tue, 'comida', [], withLastWeek))).toEqual([])
  })

  it('se puede desactivar', () => {
    const off = defaultRules().map((r) => (r.code === 'max_main_per_week' ? { ...r, active: false } : r))
    const week = [at(byName('Espaguetis con gambón'), '2026-11-04', 'comida')]
    expect(hardViolations(byName('Poke de gambón'), tue, 'comida', week, ctxOf(csv, [], off))).toEqual([])
  })

  it('en 30 semanas generadas nunca se pasa ningún límite', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const { slots } = generateWeek({ dishes: csv, rules: defaultRules(), history: [], slots: emptyWeek('2026-11-02') }, seed, { attempts: 20 })
      const count = new Map<string, number>()
      for (const s of slots) {
        const d = csv.find((x) => x.id === s.dishId)
        if (d) count.set(mainKey(d.main_ingredient), (count.get(mainKey(d.main_ingredient)) ?? 0) + 1)
      }
      for (const [main, n] of count) {
        const max = main === 'pollo' || main === 'atun' ? Infinity : main === 'carne picada' || main === 'huevo' ? 2 : 1
        expect(n, `${main} en la semana ${seed}`).toBeLessThanOrEqual(max)
      }
    }
  })
})

describe('D4 · plato activo', () => {
  it('un plato desactivado incumple D4 y nunca es candidato', () => {
    const off = dish('off', { active: false })
    const ctx = ctxOf([off, dish('on')])
    expect(codes(hardViolations(off, dayNumber('2026-11-02'), 'comida', [], ctx))).toEqual(['D4'])
    expect(candidatesFor(dayNumber('2026-11-02'), 'comida', [], ctx).dishes.map((d) => d.id)).toEqual(['on'])
  })
})

describe('relajación', () => {
  it('sin candidatos, relaja primero D2 y luego D3', () => {
    const a = dish('a', { main_ingredient: 'gambón' })
    const mon = dayNumber('2026-11-02')
    const onlyD2 = ctxOf([a], [{ date: '2026-10-30', meal: 'cena', dishId: 'a' }])
    const r1 = candidatesFor(mon, 'comida', [], onlyD2)
    expect(r1.dishes.map((d) => d.id)).toEqual(['a'])
    expect([...r1.relaxed]).toEqual(['D2'])

    // D2 por el historial y D3 porque ya hay otro plato de gambón esta semana.
    const both = ctxOf([a], [{ date: '2026-11-01', meal: 'cena', dishId: 'a' }])
    const r2 = candidatesFor(mon, 'comida', [at(dish('b', { main_ingredient: 'gambón' }), '2026-11-05', 'cena')], both)
    expect(r2.dishes.map((d) => d.id)).toEqual(['a'])
    expect([...r2.relaxed]).toEqual(['D2', 'D3'])
  })

  it('nunca relaja D1 ni D4', () => {
    const ctx = ctxOf([dish('cena', { slot_fit: 'cena' }), dish('off', { active: false })])
    expect(candidatesFor(dayNumber('2026-11-02'), 'comida', [], ctx).dishes).toEqual([])
  })
})
