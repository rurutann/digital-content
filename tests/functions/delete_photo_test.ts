import { ApiError } from '../../backend/supabase/functions/_shared/errors.ts'
import {
  createDeletePhotoHandler,
  type DeletablePhoto,
  type DeletePhotoDependencies,
} from '../../backend/supabase/functions/delete-photo/logic.ts'

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

const photo: DeletablePhoto = {
  id: '11111111-1111-4111-8111-111111111111',
  room_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  uploader_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  storage_path: 'room/photo.jpg',
  thumbnail_path: 'room/photo_thumb.jpg',
  size_bytes: 1234,
}

function fixture(overrides: Partial<DeletePhotoDependencies> = {}) {
  const calls = { dbDelete: 0, storage: 0, paths: [] as string[], logs: 0 }
  const deps: DeletePhotoDependencies = {
    authenticate: async () => photo.uploader_id,
    findPhoto: async () => photo,
    requireRoomMember: async () => {},
    deletePhotoAndUpdateCounters: async () => { calls.dbDelete++; return true },
    removeStorage: async (paths) => { calls.storage++; calls.paths = paths },
    logStorageFailure: () => { calls.logs++ },
    ...overrides,
  }
  return { handler: createDeletePhotoHandler(deps), calls }
}

async function call(handler: (request: Request) => Promise<Response>) {
  return handler(new Request('http://local/delete-photo', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ photo_id: photo.id }),
  }))
}

async function errorCode(response: Response, status: number, code: string) {
  assert(response.status === status, `expected status ${status}, got ${response.status}`)
  const body = await response.json()
  assert(body.code === code, `expected ${code}, got ${body.code}`)
}

Deno.test('owner deletes photo, updates counters once, then removes original and thumbnail', async () => {
  const { handler, calls } = fixture()
  const response = await call(handler)
  assert(response.status === 200, 'expected success')
  assert((await response.json()).photo_id === photo.id, 'returns deleted photo ID')
  assert(calls.dbDelete === 1, 'DB/counter RPC must run once')
  assert(calls.storage === 1, 'Storage cleanup must run once')
  assert(calls.paths.join('|') === 'room/photo.jpg|room/photo_thumb.jpg', 'both files must be removed')
})

Deno.test('unauthenticated user receives UNAUTHENTICATED', async () => {
  const { handler } = fixture({ authenticate: async () => { throw new ApiError('UNAUTHENTICATED') } })
  await errorCode(await call(handler), 401, 'UNAUTHENTICATED')
})

Deno.test('non-member receives NOT_MEMBER', async () => {
  const { handler, calls } = fixture({ requireRoomMember: async () => { throw new ApiError('NOT_MEMBER') } })
  await errorCode(await call(handler), 403, 'NOT_MEMBER')
  assert(calls.dbDelete === 0 && calls.storage === 0, 'must not delete for non-member')
})

Deno.test('expired room receives ROOM_EXPIRED', async () => {
  const { handler, calls } = fixture({ requireRoomMember: async () => { throw new ApiError('ROOM_EXPIRED') } })
  await errorCode(await call(handler), 410, 'ROOM_EXPIRED')
  assert(calls.dbDelete === 0 && calls.storage === 0, 'must not delete after expiry')
})

Deno.test('missing photo receives PHOTO_NOT_FOUND', async () => {
  const { handler, calls } = fixture({ findPhoto: async () => null })
  await errorCode(await call(handler), 404, 'PHOTO_NOT_FOUND')
  assert(calls.dbDelete === 0 && calls.storage === 0, 'must not delete missing photo')
})

Deno.test('another uploader receives FORBIDDEN', async () => {
  const { handler, calls } = fixture({ authenticate: async () => 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' })
  await errorCode(await call(handler), 403, 'FORBIDDEN')
  assert(calls.dbDelete === 0 && calls.storage === 0, 'must not delete another user photo')
})

Deno.test('DB/counter failure returns error and does not start Storage cleanup', async () => {
  const { handler, calls } = fixture({ deletePhotoAndUpdateCounters: async () => { throw new Error('db unavailable') } })
  await errorCode(await call(handler), 500, 'INTERNAL_ERROR')
  assert(calls.storage === 0, 'Storage must not be removed when DB transaction fails')
})

Deno.test('Storage cleanup failure is logged and still returns success after DB/counter deletion', async () => {
  const { handler, calls } = fixture({
    removeStorage: async () => { calls.storage++; throw new Error('storage unavailable') },
    logStorageFailure: () => { calls.logs++ },
  })
  const response = await call(handler)
  assert(response.status === 200, 'DB deletion is authoritative')
  assert(calls.dbDelete === 1 && calls.storage === 1 && calls.logs === 1, 'must delete DB, attempt Storage, and log failure')
})
