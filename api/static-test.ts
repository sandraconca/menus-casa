import { json } from './_lib/mercadona-server'
import { nodeHandler } from './_lib/http'

export default nodeHandler(async () => json({ ok: true }))
