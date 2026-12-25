// _shared/ の共通部品のテスト — T03
// 実行：deno test tests/functions/shared_test.ts

import { isExpired, isUuid, toIsoString } from '../../backend/supabase/functions/_shared/auth.ts'
import { corsHeaders, handleCors } from '../../backend/supabase/functions/_shared/cors.ts'
import {
  ApiError,
  ERROR_STATUS,
  errorResponse,
  jsonResponse,
  toErrorResponse,
} from '../../backend/supabase/functions/_shared/errors.ts'

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

Deno.test('errorResponse returns { code, message } with the status from api.md 2.2', async () => {
  const response = errorResponse('ROOM_EXPIRED')
  assert(response.status === 410, `expected 410, got ${response.status}`)
  assert(response.headers.get('Access-Control-Allow-Origin') === '*', 'expected CORS header')
  const body = await response.json()
  assert(body.code === 'ROOM_EXPIRED', 'unexpected code')
  assert(typeof body.message === 'string' && body.message.length > 0, 'expected default message')
  assert(Object.keys(body).length === 2, 'body must contain only code and message')
})

Deno.test('status codes match api.md 2.2', () => {
  const expected: Record<string, number> = {
    UNAUTHENTICATED: 401,
    NOT_MEMBER: 403,
    FORBIDDEN: 403,
    ROOM_NOT_FOUND: 404,
    PHOTO_NOT_FOUND: 404,
    ROOM_EXPIRED: 410,
    PHOTO_LIMIT_EXCEEDED: 409,
    STORAGE_LIMIT_EXCEEDED: 409,
    FILE_TOO_LARGE: 413,
    UNSUPPORTED_FORMAT: 415,
    INTERNAL_ERROR: 500,
  }
  assert(Object.keys(ERROR_STATUS).length === Object.keys(expected).length, 'unexpected number of codes')
  for (const [code, status] of Object.entries(expected)) {
    assert(ERROR_STATUS[code as keyof typeof ERROR_STATUS] === status, `unexpected status for ${code}`)
  }
})

Deno.test('toErrorResponse keeps ApiError codes and hides unexpected errors', async () => {
  const known = toErrorResponse(new ApiError('NOT_MEMBER', 'custom'))
  assert(known.status === 403, 'expected 403')
  const knownBody = await known.json()
  assert(knownBody.code === 'NOT_MEMBER' && knownBody.message === 'custom', 'unexpected ApiError body')

  const originalError = console.error
  console.error = () => {}
  try {
    const unknown = toErrorResponse(new Error('secret database detail'))
    assert(unknown.status === 500, 'expected 500')
    const unknownBody = await unknown.json()
    assert(unknownBody.code === 'INTERNAL_ERROR', 'expected INTERNAL_ERROR')
    assert(!unknownBody.message.includes('secret'), 'must not leak internal error messages')
  } finally {
    console.error = originalError
  }
})

Deno.test('jsonResponse sets JSON and CORS headers', async () => {
  const response = jsonResponse(201, { room_id: 'x' })
  assert(response.status === 201, 'expected 201')
  assert(response.headers.get('Content-Type') === 'application/json', 'expected JSON content type')
  assert((await response.json()).room_id === 'x', 'unexpected body')
})

Deno.test('handleCors answers only OPTIONS requests', () => {
  const preflight = handleCors(new Request('http://localhost', { method: 'OPTIONS' }))
  assert(preflight !== null && preflight.status === 200, 'expected preflight response')
  assert(
    preflight.headers.get('Access-Control-Allow-Headers') === corsHeaders['Access-Control-Allow-Headers'],
    'expected allowed headers',
  )
  assert(handleCors(new Request('http://localhost', { method: 'POST' })) === null, 'POST must pass through')
})

Deno.test('isUuid accepts only UUID strings', () => {
  assert(isUuid('3f9a2c1e-7b4d-4e8a-9c1f-2b3d4e5f6a7b'), 'expected valid UUID')
  assert(!isUuid('not-a-uuid'), 'must reject malformed IDs')
  assert(!isUuid('1'), 'must reject sequential IDs')
  assert(!isUuid(undefined), 'must reject missing IDs')
  assert(!isUuid(123), 'must reject numbers')
})

Deno.test('isExpired follows api.md 1.4 (open until expires_at itself)', () => {
  const expiresAt = '2026-11-21T04:00:00.000Z'
  assert(!isExpired(expiresAt, new Date('2026-11-21T03:59:59.999Z')), 'before expires_at is open')
  assert(!isExpired(expiresAt, new Date('2026-11-21T04:00:00.000Z')), 'exactly at expires_at is still open')
  assert(isExpired(expiresAt, new Date('2026-11-21T04:00:00.001Z')), 'after expires_at is expired')
})

Deno.test('toIsoString formats DB timestamps like api.md 1.3', () => {
  assert(toIsoString('2026-11-21T04:00:00.123456+00:00') === '2026-11-21T04:00:00.123Z', 'expected UTC Z format')
  assert(toIsoString('2026-11-21T13:00:00+09:00') === '2026-11-21T04:00:00.000Z', 'expected conversion to UTC')
})
