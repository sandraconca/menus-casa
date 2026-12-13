import { describe, expect, it } from 'vitest'
import platosCsv from '../../datos/platos.csv?raw'
import plantillaCsv from '../../datos/platos_plantilla.csv?raw'
import { dishesToCsv, parseCsv, validateDishCsv } from './csv'

const HEADER = 'nombre;cuando;hidrato;proteina;verdura;contundencia;esfuerzo;ingrediente_principal;etiquetas;preferencia;notas'

describe('parseCsv', () => {
  it('detecta el separador ; y quita el BOM', () => {
    expect(parseCsv('﻿a;b\r\n1;2\r\n')).toEqual([['a', 'b'], ['1', '2']])
  })

  it('detecta el separador , y respeta las comillas', () => {
    expect(parseCsv('a,b\n"Cocido (pollo, garbanzos)","dice ""hola"""')).toEqual([
      ['a', 'b'],
      ['Cocido (pollo, garbanzos)', 'dice "hola"'],
    ])
  })
})

describe('validateDishCsv', () => {
  it('los 36 platos de datos/platos.csv son válidos', () => {
    const r = validateDishCsv(platosCsv)
    expect(r.errors).toEqual([])
    expect(r.rows).toHaveLength(36)
  })

  it('la plantilla es válida y convierte etiquetas y preferencia', () => {
    const r = validateDishCsv(plantillaCsv)
    expect(r.errors).toEqual([])
    expect(r.rows[0].dish).toMatchObject({
      name: 'Lentejas con chorizo',
      slot_fit: 'comida',
      carb: 'legumbre',
      protein: 'legumbre',
      tags: ['invierno', 'cuchara'],
      preference: 2,
      notes: null,
    })
  })

  it('informa de los errores con su número de fila', () => {
    const csv = [
      HEADER,
      'Bien;cena;ninguno;huevo;2;1;rapido;huevo;;;',
      'Mal;merienda;pasta;pez;5;1;rapido;;;;',
    ].join('\n')
    const r = validateDishCsv(csv)
    expect(r.rows).toHaveLength(1)
    expect(r.errors).toHaveLength(1)
    expect(r.errors[0].line).toBe(3)
    expect(r.errors[0].messages).toEqual([
      '«cuando» no válido: «merienda» (comida, cena o ambas)',
      'proteína no válida: «pez»',
      'verdura no válida: «5» (0, 1 o 2)',
      'falta el ingrediente principal',
    ])
  })

  it('valores vacíos opcionales: cuando = ambas, esfuerzo = normal, preferencia = 1', () => {
    const r = validateDishCsv(`${HEADER}\nTortilla;;ninguno;huevo;0;1;;huevo;;;`)
    expect(r.rows[0].dish).toMatchObject({ slot_fit: 'ambas', effort: 'normal', preference: 1 })
  })

  it('columna opcional «tipo»: plato por defecto, acompañamiento con o sin tilde, postre', () => {
    expect(validateDishCsv(`${HEADER}\nTortilla;;ninguno;huevo;0;1;;huevo;;;`)).toMatchObject({
      hasRole: false,
      rows: [{ dish: { role: 'plato' } }],
    })
    const csv = [
      `${HEADER};tipo`,
      'Tempura;cena;ninguno;ninguna;2;2;normal;verdura;;;;acompañamiento',
      'Ensalada;cena;ninguno;ninguna;2;1;rapido;lechuga;;;;Acompanamiento',
      'Tortilla;cena;ninguno;huevo;0;1;rapido;huevo;;;;',
      'Flan;cena;ninguno;huevo;0;1;rapido;huevo;;;;postre',
      'Mal;cena;ninguno;huevo;0;1;rapido;huevo;;;;bebida',
    ].join('\n')
    const r = validateDishCsv(csv)
    expect(r.hasRole).toBe(true)
    expect(r.rows.map((x) => x.dish.role)).toEqual(['acompanamiento', 'acompanamiento', 'plato', 'postre'])
    expect(r.errors[0].messages).toEqual(['tipo no válido: «bebida» (plato, acompanamiento o postre)'])
  })

  it('detecta platos repetidos sin distinguir mayúsculas ni espacios', () => {
    const r = validateDishCsv(
      `${HEADER}\nCocido;comida;legumbre;legumbre;1;3;elaborado;garbanzo;;;\n  COCIDO  ;comida;legumbre;legumbre;1;3;elaborado;garbanzo;;;`,
    )
    expect(r.rows).toHaveLength(1)
    expect(r.errors[0]).toEqual({ line: 3, messages: ['plato repetido (ya está en la fila 2)'] })
  })

  it('ignora filas vacías', () => {
    const r = validateDishCsv(`${HEADER}\n\nTortilla;cena;ninguno;huevo;0;1;rapido;huevo;;;\n;;;;;;;;;;\n`)
    expect(r.rows).toHaveLength(1)
    expect(r.errors).toEqual([])
  })

  it('cabecera incorrecta', () => {
    const r = validateDishCsv('nombre;tipo\nTortilla;cena')
    expect(r.rows).toEqual([])
    expect(r.errors[0].line).toBe(1)
  })
})

describe('dishesToCsv', () => {
  it('lo exportado se vuelve a importar igual (con tipo, etiquetas y comillas)', () => {
    const { rows } = validateDishCsv(platosCsv)
    const dishes = rows.map((r) => r.dish)
    dishes[0] = { ...dishes[0], notes: 'con "salsa"; picante', role: 'acompanamiento', tags: ['a', 'b'] }
    const again = validateDishCsv(dishesToCsv(dishes))
    expect(again.errors).toEqual([])
    expect(again.hasRole).toBe(true)
    const byName = (list: typeof dishes) => [...list].sort((a, b) => a.name.localeCompare(b.name, 'es'))
    expect(again.rows.map((r) => r.dish)).toEqual(byName(dishes))
  })
})
