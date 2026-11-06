import { HttpError, json, requireUser, saveMercadonaSession, withErrors } from '../_lib/mercadona-server'
import { nodeHandler } from '../_lib/http'

async function handle(request: Request) {
  return withErrors(async () => {
    if (request.method !== 'POST') return json({ error: 'METHOD' }, 405)
    const { householdId, db } = await requireUser(request)
    let body: { refreshToken?: unknown }
    try {
      body = await request.json()
    } catch {
      throw new HttpError(400, 'BAD_BODY', 'Falta el refresh token.')
    }
    const refreshToken = typeof body.refreshToken === 'string' ? body.refreshToken.trim() : ''
    if (refreshToken.length < 20 || refreshToken.length > 4000) {
      throw new HttpError(400, 'BAD_TOKEN', 'El refresh token no tiene un formato utilizable.')
    }
    try {
      await saveMercadonaSession(householdId, refreshToken, db)
    } catch (error) {
      if (error instanceof HttpError) throw error
      throw new HttpError(401, 'SESSION_INVALID', 'Mercadona rechazó la sesión. Vuelve a obtener el refresh token.')
    }
    return json({ connected: true })
  })
}

export default nodeHandler(handle)
