// Adaptador entre el handler Node de Vercel y las APIs web Request/Response que usan los endpoints.
export async function requestFromNode(req: any): Promise<Request> {
  const proto = String(req.headers?.['x-forwarded-proto'] ?? 'https')
  const host = String(req.headers?.host ?? 'localhost')
  const url = `${proto}://${host}${req.url ?? '/'}`
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  const body = chunks.length ? Buffer.concat(chunks) : undefined
  return new Request(url, {
    method: req.method,
    headers: req.headers as Record<string, string>,
    body,
  })
}

export async function sendNode(res: any, response: Response) {
  res.statusCode = response.status
  response.headers.forEach((value, key) => res.setHeader(key, value))
  res.end(Buffer.from(await response.arrayBuffer()))
}

export function nodeHandler(handler: (request: Request) => Promise<Response>) {
  return async (req: any, res: any) => {
    try {
      await sendNode(res, await handler(await requestFromNode(req)))
    } catch {
      res.statusCode = 500
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.end(JSON.stringify({ error: 'SERVER_ERROR', message: 'Error interno del servidor.' }))
    }
  }
}
