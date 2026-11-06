import { json, requireUser, sessionStatus, withErrors } from '../_lib/mercadona-server'
import { nodeHandler } from '../_lib/http'

async function handle(request: Request) {
  return withErrors(async () => {
    if (request.method !== 'GET') return json({ error: 'METHOD' }, 405)
    const { householdId, db } = await requireUser(request)
    return json(await sessionStatus(householdId, db))
  })
}

export default nodeHandler(handle)
