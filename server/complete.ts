// POST /api/complete («Completar con IA» en Editar plato): recibe el borrador del plato (nombre, notas,
// ingredientes y pasos) y devuelve una propuesta de pasos, ingredientes que faltan y avisos. No guarda nada.
import { BadIdeasError } from '../src/ai/ideas'
import { buildCompleteMessages, parseCompletion, sanitizeComplete } from '../src/ai/completeRecipe'
import { HttpError, askDeepSeek, errorResponse, json, requireHousehold, takeQuota } from './_lib/ai'
import { nodeHandler } from './_lib/http'

const AI_TIMEOUT_MS = 45_000

export async function handle(request: Request): Promise<Response> {
  try {
    if (request.method !== 'POST') return json({ error: 'METHOD' }, 405)
    const { householdId } = await requireHousehold(request)
    const req = sanitizeComplete(await request.json().catch(() => null))
    if (!req) throw new HttpError(400, 'BAD_INPUT', 'Falta el nombre del plato.')

    await takeQuota(householdId)
    const { system, user } = buildCompleteMessages(req)
    const signal = AbortSignal.timeout(AI_TIMEOUT_MS)
    const existing = req.ingredients.map((i) => i.name)
    for (let attempt = 0; ; attempt++) {
      const { content, finish } = await askDeepSeek('complete', system, user, signal)
      try {
        if (finish === 'length') throw new BadIdeasError('Respuesta cortada')
        return json(parseCompletion(content, existing))
      } catch (error) {
        if (!(error instanceof BadIdeasError)) throw error
        console.error('complete: respuesta no válida', error.message)
        if (attempt > 0) throw new HttpError(502, 'BAD_OUTPUT', 'No se ha podido leer la propuesta.')
      }
    }
  } catch (error) {
    return errorResponse('complete', error)
  }
}

export default nodeHandler(handle)
