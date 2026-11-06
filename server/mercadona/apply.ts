import {
  HttpError,
  bodyForSelection,
  buildCloudProposal,
  getCart,
  json,
  proposalResponse,
  putCart,
  requireUser,
  selectionOf,
  verifyApplied,
  withErrors,
} from '../_lib/mercadona-server'
import { randomUUID } from 'node:crypto'
import { nodeHandler } from '../_lib/http'
import { AmbiguousWriteError, CartConflictError, CartWriteError } from '../../scripts/mercadona/write-cart.mjs'

const isDate = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)

const signature = (cart: { version: number; lines: Array<Record<string, unknown>> }) =>
  JSON.stringify({
    version: cart.version,
    lines: cart.lines.map((line) => {
      const product = (line.product ?? {}) as Record<string, unknown>
      return {
        id: String(product.id),
        quantity: Number(line.quantity),
        sources: Array.isArray(line.sources) ? line.sources : [],
      }
    }),
  })

async function mark(db: any, id: string, status: string, result: unknown) {
  await db.from('mercadona_operations').update({ status, result, updated_at: new Date().toISOString() }).eq('id', id)
}

async function handle(request: Request) {
  return withErrors(async () => {
    if (request.method !== 'POST') return json({ error: 'METHOD' }, 405)
    const { householdId, userId, db, userDb } = await requireUser(request)
    let body: {
      weekStart?: unknown
      selectedProductIds?: unknown
      fingerprint?: unknown
      operationId?: unknown
    }
    try {
      body = await request.json()
    } catch {
      throw new HttpError(400, 'BAD_BODY', 'Faltan datos para aplicar la propuesta.')
    }
    if (!isDate(body.weekStart)) throw new HttpError(400, 'BAD_WEEK', 'La semana no es válida.')
    if (typeof body.fingerprint !== 'string' || !body.fingerprint) throw new HttpError(400, 'NO_FINGERPRINT', 'Falta la huella de la propuesta.')
    if (typeof body.operationId !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.operationId)) {
      throw new HttpError(400, 'BAD_OPERATION', 'La operación no es válida.')
    }
    const selected = Array.isArray(body.selectedProductIds)
      ? body.selectedProductIds.filter((id): id is string => typeof id === 'string')
      : []

    const { data: previous, error: previousError } = await db
      .from('mercadona_operations')
      .select('*')
      .eq('operation_key', body.operationId)
      .maybeSingle()
    if (previousError) throw new HttpError(500, 'OPERATION_DB', 'No se pudo consultar la operación.')
    if (previous) {
      if (previous.status === 'succeeded' && previous.result) return json({ ...previous.result, idempotent: true })
      return json({ error: 'OPERATION_EXISTS', message: 'Esa operación ya existe y no está terminada.', status: previous.status }, 409)
    }

    const built = await buildCloudProposal(householdId, body.weekStart, db, userDb)
    const selection = selectionOf(built.proposal, selected)
    if (selection.fingerprint !== body.fingerprint) {
      return json({
        error: 'PROPOSAL_STALE',
        message: 'La propuesta cambió. Revisa la nueva antes de confirmar.',
        proposal: proposalResponse(built, selected),
      }, 409)
    }
    if (selection.selectedItems.length === 0) throw new HttpError(400, 'NOTHING_SELECTED', 'No hay productos válidos seleccionados.')
    const bodyToSend = bodyForSelection(built.rawCart as never, selection)

    // Relectura inmediatamente antes de escribir: no confiar en la propuesta si cambió el carrito.
    const reread = await getCart({
      accessToken: built.auth.accessToken,
      customerId: built.auth.customerId,
      deviceId: randomUUID(),
    })
    if (signature(reread as never) !== signature(built.rawCart as never)) {
      return json({
        error: 'CART_CHANGED',
        message: 'El carrito cambió después de la propuesta. Vuelve a revisarla.',
        proposal: proposalResponse(await buildCloudProposal(householdId, body.weekStart, db), selected),
      }, 409)
    }

    const { data: operation, error: insertError } = await db
      .from('mercadona_operations')
      .insert({
        operation_key: body.operationId,
        household_id: householdId,
        user_id: userId,
        cart_id: String(built.rawCart.id),
        week_start: body.weekStart,
        fingerprint: selection.fingerprint,
        status: 'pending',
      })
      .select('id')
      .single()
    if (insertError) {
      if (insertError.code === '23505') {
        return json({ error: 'OPERATION_IN_PROGRESS', message: 'Hay otra operación pendiente sobre este carrito. Espera o comprueba el estado.' }, 409)
      }
      throw new HttpError(500, 'OPERATION_SAVE', 'No se pudo registrar la operación.')
    }

    try {
      await putCart({
        state: { customerId: built.auth.customerId, accessToken: built.auth.accessToken, deviceId: built.deviceId },
        body: bodyToSend,
      })
    } catch (error) {
      if (error instanceof CartConflictError) {
        await mark(db, operation.id, 'failed', { reason: 'version_conflict' })
        return json({ error: 'CART_CONFLICT', message: 'La versión del carrito cambió. No se aplicó el cuerpo; vuelve a revisar.' }, 409)
      }
      if (error instanceof AmbiguousWriteError) {
        const after = await getCart({ accessToken: built.auth.accessToken, customerId: built.auth.customerId, deviceId: randomUUID() })
        if (verifyApplied(bodyToSend, after as never) === 'applied') {
          const result = { operationId: body.operationId, status: 'succeeded', message: 'Cambio aplicado y verificado tras un timeout.' }
          await mark(db, operation.id, 'succeeded', result)
          return json(result)
        }
        await mark(db, operation.id, 'ambiguous', { reason: 'timeout' })
        return json({ error: 'WRITE_AMBIGUOUS', message: 'No se pudo confirmar el resultado. No se reintenta; comprueba el carrito.', operationId: body.operationId }, 202)
      }
      if (error instanceof CartWriteError) {
        await mark(db, operation.id, 'failed', { code: error.code, status: error.status })
        return json({ error: error.code, message: error.message }, error.status === 401 ? 401 : 400)
      }
      await mark(db, operation.id, 'ambiguous', { reason: 'unexpected' })
      throw error
    }

    const after = await getCart({ accessToken: built.auth.accessToken, customerId: built.auth.customerId, deviceId: randomUUID() })
    if (verifyApplied(bodyToSend, after as never) !== 'applied') {
      await mark(db, operation.id, 'ambiguous', { reason: 'verification_mismatch' })
      return json({ error: 'VERIFY_MISMATCH', message: 'La escritura terminó, pero la lectura no coincide. No se reintenta.', operationId: body.operationId }, 202)
    }
    const result = {
      operationId: body.operationId,
      status: 'succeeded',
      selectedIds: selection.selectedIds,
      selectedCost: selection.selectedCost,
      totalProposed: proposalResponse(built, selected).totalProposed,
      message: 'Cambio aplicado y verificado.',
    }
    await mark(db, operation.id, 'succeeded', result)
    return json(result)
  })
}

export default nodeHandler(handle)
