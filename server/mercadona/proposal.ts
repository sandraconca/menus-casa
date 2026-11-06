import { HttpError, buildCloudProposal, json, proposalResponse, requireUser, withErrors } from '../_lib/mercadona-server'
import { nodeHandler } from '../_lib/http'

const isDate = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)

async function handle(request: Request) {
  return withErrors(async () => {
    if (request.method !== 'POST') return json({ error: 'METHOD' }, 405)
    const { householdId, db, userDb } = await requireUser(request)
    let body: { weekStart?: unknown; selectedProductIds?: unknown }
    try {
      body = await request.json()
    } catch {
      throw new HttpError(400, 'BAD_BODY', 'Falta la semana.')
    }
    if (!isDate(body.weekStart)) throw new HttpError(400, 'BAD_WEEK', 'La semana no es válida.')
    const selected = Array.isArray(body.selectedProductIds)
      ? body.selectedProductIds.filter((id): id is string => typeof id === 'string')
      : undefined
    const built = await buildCloudProposal(householdId, body.weekStart, db, userDb)
    return json(proposalResponse(built, selected))
  })
}

export default nodeHandler(handle)
