// Lectura y validación del CSV de platos (docs/especificacion.md, sección 5).

import {
  CARBS,
  DISH_ROLES,
  EFFORTS,
  PROTEINS,
  SLOT_FITS,
  cleanName,
  normalizeName,
  type DishFields,
  type Heaviness,
  type Preference,
  type VegLevel,
} from './catalog'
import { parseTags } from './dishForm'

/** Separa el texto en filas y celdas. Admite separador ";" o ",", comillas y BOM. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, '')
  const firstLine = src.split(/\r?\n/, 1)[0] ?? ''
  const sep = (firstLine.match(/;/g)?.length ?? 0) >= (firstLine.match(/,/g)?.length ?? 0) ? ';' : ','

  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') {
        quoted = false
      } else {
        cell += ch
      }
    } else if (ch === '"') {
      quoted = true
    } else if (ch === sep) {
      row.push(cell)
      cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else {
      cell += ch
    }
  }
  if (cell !== '' || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows
}

export const CSV_COLUMNS = [
  'nombre', 'cuando', 'hidrato', 'proteina', 'verdura', 'contundencia',
  'esfuerzo', 'ingrediente_principal', 'etiquetas', 'preferencia', 'notas', 'tipo',
] as const
/** Columnas que pueden faltar en la cabecera. */
const OPTIONAL: readonly Column[] = ['etiquetas', 'notas', 'tipo']
type Column = (typeof CSV_COLUMNS)[number]

export type CsvRow = { line: number; dish: DishFields }
export type CsvError = { line: number; messages: string[] }
/** `hasRole`: el archivo trae la columna «tipo» (si no, al actualizar un plato se conserva su tipo). */
export type CsvResult = { rows: CsvRow[]; errors: CsvError[]; hasRole: boolean }

function oneOf<T extends string>(list: readonly T[], value: string): T | null {
  return (list as readonly string[]).includes(value) ? (value as T) : null
}

function intIn(value: string, min: number, max: number): number | null {
  if (!/^\d+$/.test(value)) return null
  const n = Number(value)
  return n >= min && n <= max ? n : null
}

/**
 * Valida todas las filas. `line` es el número de fila en el archivo (la cabecera es la fila 1).
 * Un archivo sin cabecera válida devuelve un único error en la fila 1.
 */
export function validateDishCsv(text: string): CsvResult {
  const table = parseCsv(text)
  const header = (table[0] ?? []).map((h) => h.trim().toLowerCase())
  const missing = CSV_COLUMNS.filter((c) => !OPTIONAL.includes(c) && !header.includes(c))
  if (missing.length) {
    return { rows: [], errors: [{ line: 1, messages: [`Faltan columnas en la cabecera: ${missing.join(', ')}.`] }], hasRole: false }
  }
  const col = (cells: string[], name: Column) => {
    const i = header.indexOf(name)
    return i === -1 ? '' : (cells[i] ?? '').trim()
  }

  const rows: CsvRow[] = []
  const errors: CsvError[] = []
  const seen = new Map<string, number>()

  table.slice(1).forEach((cells, i) => {
    const line = i + 2
    if (cells.every((c) => c.trim() === '')) return // fila vacía

    const msgs: string[] = []
    const name = cleanName(col(cells, 'nombre'))
    const cuando = col(cells, 'cuando').toLowerCase() || 'ambas'
    const hidrato = col(cells, 'hidrato').toLowerCase()
    const proteina = col(cells, 'proteina').toLowerCase()
    const verdura = col(cells, 'verdura')
    const contundencia = col(cells, 'contundencia')
    const esfuerzo = col(cells, 'esfuerzo').toLowerCase() || 'normal'
    const ingrediente = cleanName(col(cells, 'ingrediente_principal')).toLowerCase()
    const preferencia = col(cells, 'preferencia') || '1'
    const tipo = col(cells, 'tipo').toLowerCase().replace('ñ', 'n') || 'plato'

    const slot_fit = oneOf(SLOT_FITS, cuando)
    const carb = oneOf(CARBS, hidrato)
    const protein = oneOf(PROTEINS, proteina)
    const effort = oneOf(EFFORTS, esfuerzo)
    const veg = intIn(verdura, 0, 2)
    const heavy = intIn(contundencia, 1, 3)
    const pref = intIn(preferencia, 1, 3)
    const role = oneOf(DISH_ROLES, tipo)

    if (!name) msgs.push('falta el nombre')
    if (!slot_fit) msgs.push(`«cuando» no válido: «${cuando}» (comida, cena o ambas)`)
    if (!carb) msgs.push(hidrato ? `hidrato no válido: «${hidrato}»` : 'falta el hidrato')
    if (!protein) msgs.push(proteina ? `proteína no válida: «${proteina}»` : 'falta la proteína')
    if (veg === null) msgs.push(verdura ? `verdura no válida: «${verdura}» (0, 1 o 2)` : 'falta la verdura')
    if (heavy === null)
      msgs.push(contundencia ? `contundencia no válida: «${contundencia}» (1, 2 o 3)` : 'falta la contundencia')
    if (!effort) msgs.push(`esfuerzo no válido: «${esfuerzo}» (rapido, normal o elaborado)`)
    if (!ingrediente) msgs.push('falta el ingrediente principal')
    if (pref === null) msgs.push(`preferencia no válida: «${preferencia}» (1, 2 o 3)`)
    if (!role) msgs.push(`tipo no válido: «${tipo}» (plato, acompanamiento o postre)`)

    if (name) {
      const prev = seen.get(normalizeName(name))
      if (prev) msgs.push(`plato repetido (ya está en la fila ${prev})`)
      else seen.set(normalizeName(name), line)
    }

    if (msgs.length || !slot_fit || !carb || !protein || !effort || veg === null || heavy === null || pref === null || !role) {
      errors.push({ line, messages: msgs })
      return
    }
    rows.push({
      line,
      dish: {
        name,
        slot_fit,
        carb,
        protein,
        veg_level: veg as VegLevel,
        heaviness: heavy as Heaviness,
        effort,
        main_ingredient: ingrediente,
        tags: parseTags(col(cells, 'etiquetas')),
        preference: pref as Preference,
        notes: col(cells, 'notas') || null,
        role,
      },
    })
  })

  return { rows, errors, hasRole: header.includes('tipo') }
}

/** Celda de CSV: entre comillas si lleva separador, comillas o saltos de línea. */
const cell = (v: string) => (/[;"\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)

/** Exporta los platos con las mismas columnas que se importan (separador ;, con BOM para Excel). */
export function dishesToCsv(dishes: DishFields[]): string {
  const rows = [...dishes]
    .sort((a, b) => a.name.localeCompare(b.name, 'es'))
    .map((d) =>
      [
        d.name, d.slot_fit, d.carb, d.protein, String(d.veg_level), String(d.heaviness), d.effort,
        d.main_ingredient, d.tags.join('|'), String(d.preference), d.notes ?? '', d.role,
      ].map(cell).join(';'),
    )
  return `﻿${[CSV_COLUMNS.join(';'), ...rows].join('\r\n')}\r\n`
}
