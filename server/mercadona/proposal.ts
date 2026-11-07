import { HttpError, buildCloudProposal, json, proposalResponse, requireUser, withErrors } from '../_lib/mercadona-server'
import { nodeHandler } from '../_lib/http'

async function handle(request: Request) {
  return withErrors(async () => {
    if (request.method !== 'POST') return json({ error: 'METHOD' }, 405)
    const { householdId, db, userDb } = await requireUser(request)
    let body: { selectedProductIds?: unknown }
    try {
      body = await request.json()
    } catch {
      throw new HttpError(400, 'BAD_BODY', 'Falta la selección.')
    }
    const selected = Array.isArray(body.selectedProductIds)
      ? body.selectedProductIds.filter((id): id is string => typeof id === 'string')
      : undefined
    const built = await buildCloudProposal(householdId, db, userDb)
    return json(proposalResponse(built, selected))
  })
}

export default nodeHandler(handle)
