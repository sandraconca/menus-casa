import { describe, expect, it } from 'vitest'
import { attemptSeed, mulberry32, weightedPick } from './random'

const items = [
  { item: 'a', score: 6 },
  { item: 'b', score: 3 },
  { item: 'c', score: 0 },
]

function frequencies(temperature: number) {
  const rng = mulberry32(1)
  const n = { a: 0, b: 0, c: 0 }
  for (let i = 0; i < 10_000; i++) n[weightedPick(items, temperature, rng) as 'a' | 'b' | 'c']++
  return n
}

describe('azar', () => {
  it('mulberry32 es reproducible', () => {
    const a = mulberry32(5)
    const b = mulberry32(5)
    expect([a(), a(), a()]).toEqual([b(), b(), b()])
  })

  it('el intento 0 usa la semilla tal cual; los demás no se solapan entre semillas cercanas', () => {
    expect(attemptSeed(77, 0)).toBe(77)
    const s1 = new Set(Array.from({ length: 200 }, (_, i) => attemptSeed(1, i)))
    const s2 = Array.from({ length: 200 }, (_, i) => attemptSeed(2, i))
    expect(s2.filter((s) => s1.has(s))).toEqual([])
  })

  it('con temperatura casi 0 elige siempre la mejor puntuación', () => {
    expect(frequencies(1e-6)).toEqual({ a: 10_000, b: 0, c: 0 })
  })

  it('con T = 3 la probabilidad es ∝ e^(puntuación / 3)', () => {
    const n = frequencies(3)
    const e = [Math.exp(2), Math.exp(1), 1]
    const total = e[0] + e[1] + e[2]
    expect(n.a / 10_000).toBeCloseTo(e[0] / total, 1)
    expect(n.b / 10_000).toBeCloseTo(e[1] / total, 1)
    expect(n.c).toBeGreaterThan(0)
  })
})
