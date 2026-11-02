// Azar reproducible: la misma semilla da siempre la misma secuencia.

/** PRNG mulberry32: devuelve números en [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Semilla del intento i. El intento 0 usa la semilla tal cual (así la semilla devuelta reproduce la
 * semana con un solo intento); los demás la mezclan para que dos semillas cercanas no compartan intentos.
 */
export function attemptSeed(seed: number, i: number): number {
  if (i === 0) return seed >>> 0
  let h = (seed ^ Math.imul(i, 0x9e3779b9)) >>> 0
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0
  return (h ^ (h >>> 16)) >>> 0
}

/** Elige un elemento con probabilidad ∝ e^(score / temperature). */
export function weightedPick<T>(items: { item: T; score: number }[], temperature: number, rng: () => number): T {
  const best = Math.max(...items.map((i) => i.score))
  const weights = items.map((i) => Math.exp((i.score - best) / temperature))
  let r = rng() * weights.reduce((a, b) => a + b, 0)
  for (let i = 0; i < items.length; i++) {
    r -= weights[i]
    if (r < 0) return items[i].item
  }
  return items[items.length - 1].item
}
