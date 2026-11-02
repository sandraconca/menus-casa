import { describe, expect, it } from 'vitest'
import { buildContext, type Placed } from './context'
import { dayNumber } from './dates'
import { contribution } from './softRules'
import { defaultRules, dish } from './testData'
import type { GenDish, HistoryEntry, Meal, Rule } from './types'

const rule = (label: string): Rule => defaultRules().find((r) => r.label === label)!
const at = (d: GenDish, date: string, meal: Meal): Placed => ({ index: 0, day: dayNumber(date), meal, dish: d })
const MON = '2026-11-02'
const mon = dayNumber(MON)

function c(label: string, d: GenDish, filled: Placed[] = [], opts: { date?: string; meal?: Meal; history?: HistoryEntry[] } = {}) {
  const ctx = buildContext({ dishes: [d, ...filled.map((f) => f.dish)], rules: defaultRules(), history: opts.history ?? [] })
  return contribution(rule(label), d, dayNumber(opts.date ?? MON), opts.meal ?? 'cena', filled, ctx)
}

const fish = (id: string) => dish(id, { protein: 'pescado_blanco' })
const meat = (id: string) => dish(id, { protein: 'carne_roja' })

describe('reglas blandas: aporte de cada plato', () => {
  it('protein_min: +1 mientras el grupo va por debajo del mínimo', () => {
    expect(c('Pescado mínimo', fish('f'))).toBe(1)
    const twoFish = [at(fish('a'), '2026-11-03', 'comida'), at(fish('b'), '2026-11-04', 'comida')]
    expect(c('Pescado mínimo', fish('f'), twoFish)).toBe(1)
    const threeFish = [...twoFish, at(fish('c'), '2026-11-05', 'comida')]
    expect(c('Pescado mínimo', fish('f'), threeFish)).toBe(0)
    expect(c('Pescado mínimo', meat('m'))).toBe(0)
  })

  it('protein_max: −exceso si con él se pasa del máximo', () => {
    const three = ['a', 'b', 'c'].map((id, i) => at(meat(id), `2026-11-0${3 + i}`, 'comida'))
    expect(c('Carne máximo', meat('m'), three.slice(0, 2))).toBe(0)
    expect(c('Carne máximo', meat('m'), three)).toBe(-1)
    expect(c('Carne máximo', fish('f'), three)).toBe(0)
  })

  it('carb_max_per_type: −exceso por hidrato, salvo "ninguno"', () => {
    const pasta = (id: string) => dish(id, { carb: 'pasta' })
    const two = [at(pasta('a'), '2026-11-03', 'comida'), at(pasta('b'), '2026-11-04', 'comida')]
    expect(c('Cada hidrato máximo 2 veces', pasta('p'), two)).toBe(-1)
    expect(c('Cada hidrato máximo 2 veces', pasta('p'), two.slice(0, 1))).toBe(0)
    const noCarb = (id: string) => dish(id, { carb: 'ninguno' })
    const many = ['a', 'b', 'c'].map((id, i) => at(noCarb(id), `2026-11-0${3 + i}`, 'comida'))
    expect(c('Cada hidrato máximo 2 veces', noCarb('n'), many)).toBe(0)
  })

  it('carb_same_day: −1 si repite hidrato con la otra toma del día', () => {
    const lunch = at(dish('l', { carb: 'arroz' }), MON, 'comida')
    expect(c('Hidrato distinto en comida y cena', dish('x', { carb: 'arroz' }), [lunch])).toBe(-1)
    expect(c('Hidrato distinto en comida y cena', dish('x', { carb: 'pasta' }), [lunch])).toBe(0)
    const none = at(dish('l', { carb: 'ninguno' }), MON, 'comida')
    expect(c('Hidrato distinto en comida y cena', dish('x', { carb: 'ninguno' }), [none])).toBe(0)
  })

  it('protein_same_day: −1 si comida y cena son del mismo grupo de proteína', () => {
    const rule = 'Proteína distinta en comida y cena'
    const same = (a: GenDish['protein'], b: GenDish['protein']) =>
      c(rule, dish('x', { protein: b }), [at(dish('l', { protein: a }), MON, 'comida')])
    // pescado blanco, azul y marisco son el mismo grupo
    expect(same('pescado_azul', 'pescado_blanco')).toBe(-1)
    expect(same('marisco', 'pescado_azul')).toBe(-1)
    // carne roja, blanca (ave) y procesada son el mismo grupo
    expect(same('carne_roja', 'carne_blanca')).toBe(-1)
    expect(same('procesada', 'carne_blanca')).toBe(-1)
    expect(same('huevo', 'huevo')).toBe(-1)
    expect(same('legumbre', 'legumbre')).toBe(-1)
    expect(same('lacteo', 'lacteo')).toBe(-1)
    // grupos distintos, o sin grupo (vegetal, ninguna): no penaliza
    expect(same('pescado_azul', 'carne_blanca')).toBe(0)
    expect(same('ninguna', 'ninguna')).toBe(0)
    expect(same('vegetal', 'vegetal')).toBe(0)
    // otro día: no penaliza
    const lunch = at(dish('l', { protein: 'huevo' }), MON, 'comida')
    expect(c(rule, dish('x', { protein: 'huevo' }), [lunch], { date: '2026-11-03' })).toBe(0)
  })

  it('veg_daily: −1 si las dos tomas del día van sin verdura', () => {
    const lunch = at(dish('l', { veg_level: 0 }), MON, 'comida')
    expect(c('Verdura todos los días', dish('x', { veg_level: 0 }), [lunch])).toBe(-1)
    expect(c('Verdura todos los días', dish('x', { veg_level: 1 }), [lunch])).toBe(0)
    expect(c('Verdura todos los días', dish('x', { veg_level: 0 }))).toBe(0)
  })

  it('veg_dinner_bonus: +0.5 en la cena con verdura protagonista', () => {
    expect(c('Verdura protagonista en la cena', dish('x', { veg_level: 2 }))).toBe(0.5)
    expect(c('Verdura protagonista en la cena', dish('x', { veg_level: 2 }), [], { meal: 'comida' })).toBe(0)
    expect(c('Verdura protagonista en la cena', dish('x', { veg_level: 1 }))).toBe(0)
  })

  it('heaviness_pair: −(suma − 4) si comida y cena se pasan', () => {
    const lunch = at(dish('l', { heaviness: 3 }), MON, 'comida')
    expect(c('Comida y cena complementarias', dish('x', { heaviness: 3 }), [lunch])).toBe(-2)
    expect(c('Comida y cena complementarias', dish('x', { heaviness: 1 }), [lunch])).toBe(0)
  })

  it('recency_bonus: 1 si nunca se comió; proporcional a las semanas si sí', () => {
    const x = dish('x')
    expect(c('Premiar platos no comidos hace tiempo', x)).toBe(1)
    const sevenDaysAgo = [{ date: '2026-10-26', meal: 'cena' as const, dishId: 'x' }]
    expect(c('Premiar platos no comidos hace tiempo', x, [], { history: sevenDaysAgo })).toBeCloseTo(1 / 3)
    const longAgo = [{ date: '2026-09-01', meal: 'cena' as const, dishId: 'x' }]
    expect(c('Premiar platos no comidos hace tiempo', x, [], { history: longAgo })).toBe(1)
  })

  it('preference_bonus: (preferencia − 1) / 2', () => {
    expect(c('Premiar favoritos', dish('x', { preference: 1 }))).toBe(0)
    expect(c('Premiar favoritos', dish('x', { preference: 2 }))).toBe(0.5)
    expect(c('Premiar favoritos', dish('x', { preference: 3 }))).toBe(1)
  })

  it('weekday_effort: −1 si es elaborado de lunes a jueves', () => {
    const x = dish('x', { effort: 'elaborado' })
    expect(c('Platos sencillos entre semana', x)).toBe(-1) // lunes
    expect(c('Platos sencillos entre semana', x, [], { date: '2026-11-06' })).toBe(0) // viernes
    expect(c('Platos sencillos entre semana', dish('y', { effort: 'rapido' }))).toBe(0)
  })

  it('el lunes de prueba es lunes', () => {
    expect(new Date(`${MON}T12:00:00Z`).getUTCDay()).toBe(1)
    expect(mon % 7).toBe(dayNumber('2026-11-09') % 7)
  })
})
