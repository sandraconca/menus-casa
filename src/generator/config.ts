// Constantes del generador. Se pueden sobrescribir en cada llamada (GenerateOptions).

/** Intentos por semana: se devuelve el mejor. */
export const ATTEMPTS = 200

/** Se elige al azar entre los N mejores candidatos de cada hueco. */
export const TOP_K = 5

/**
 * Temperatura de la elección ponderada: probabilidad ∝ e^(puntuación / T).
 * Más alta = más variedad entre semanas; más baja = casi siempre el mejor candidato.
 */
export const TEMPERATURE = 3
