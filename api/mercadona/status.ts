import { json, requireUser, sessionStatus, withErrors } from '../_lib/mercadona-server'

export default async function handler(request: Request) {
  return withErrors(async () => {
    if (request.method !== 'GET') return json({ error: 'METHOD' }, 405)
    const { householdId, db } = await requireUser(request)
    return json(await sessionStatus(householdId, db))
  })
}
