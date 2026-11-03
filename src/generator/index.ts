// Generador de menús: funciones puras (sin Supabase, sin React, sin Date.now()).
export { generateWeek, type GenerateOptions, type GenerateResult } from './generate'
export { scoreWeek } from './score'
export { suggestAlternatives, type Alternative, type AlternativesOptions } from './alternatives'
export { emptyWeek, slotKey } from './dates'
export { DEFAULT_RULES } from './defaults'
export { ATTEMPTS, TEMPERATURE, TOP_K } from './config'
export type * from './types'
