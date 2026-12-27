// _shared/auth.ts の部屋・写真の確認のテスト — T05
// 実行：deno test tests/functions/auth_test.ts
//
// 本物の DB の代わりに、必要な呼び出しだけを持つ「にせのクライアント」を使う。
// 期限の判定そのもの（now() > expires_at）は DB 側の get_room_status が行うので、
// ここでは「DB の判定結果どおりにエラーを返すか」を確かめる（DB 側は tests/db/rls_expiry.test.sql）。

import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'
import {
  getActiveRoom,
  type Photo,
  requireOwnPhoto,
  requireRoomMember,
} from '../../backend/supabase/functions/_shared/auth.ts'
import { ApiError } from '../../backend/supabase/functions/_shared/errors.ts'

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

async function expectCode(promise: Promise<unknown>, code: string) {
  try {
    await promise
  } catch (error) {
    assert(error instanceof ApiError, `expected ApiError, got ${error}`)
    assert(error.code === code, `expected ${code}, got ${error.code}`)
    return
  }
  throw new Error(`expected ${code}, but it succeeded`)
}

const ACTIVE_ROOM = '11111111-1111-4111-8111-111111111111'
const EXPIRED_ROOM = '22222222-2222-4222-8222-222222222222'
const MISSING_ROOM = '33333333-3333-4333-8333-333333333333'
const ALICE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const BOB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const OUTSIDER = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const ALICE_PHOTO = '44444444-4444-4444-8444-444444444444'
const EXPIRED_PHOTO = '55555555-5555-4555-8555-555555555555'
const MISSING_PHOTO = '66666666-6666-4666-8666-666666666666'

const rooms: Record<string, { id: string; expires_at: string; is_expired: boolean }> = {
  [ACTIVE_ROOM]: { id: ACTIVE_ROOM, expires_at: '2026-11-21T04:00:00+00:00', is_expired: false },
  [EXPIRED_ROOM]: { id: EXPIRED_ROOM, expires_at: '2026-11-20T04:00:00+00:00', is_expired: true },
}
const members = [
  { room_id: ACTIVE_ROOM, user_id: ALICE },
  { room_id: ACTIVE_ROOM, user_id: BOB },
  { room_id: EXPIRED_ROOM, user_id: ALICE },
]
const photos: Photo[] = [
  { id: ALICE_PHOTO, room_id: ACTIVE_ROOM, uploader_id: ALICE, storage_path: `${ACTIVE_ROOM}/${ALICE_PHOTO}.jpg`, thumbnail_path: null, size_bytes: 10 },
  { id: EXPIRED_PHOTO, room_id: EXPIRED_ROOM, uploader_id: ALICE, storage_path: `${EXPIRED_ROOM}/${EXPIRED_PHOTO}.jpg`, thumbnail_path: null, size_bytes: 10 },
]

/** テスト用のにせのクライアント。rpc と from().select().eq().maybeSingle() だけを持つ */
function fakeAdmin() {
  const calls: string[] = []
  const tables: Record<string, Record<string, unknown>[]> = { room_members: members, photos }
  const client = {
    rpc(name: string, args: { target_room_id: string }) {
      calls.push(`rpc:${name}`)
      return {
        maybeSingle: () => Promise.resolve({ data: name === 'get_room_status' ? rooms[args.target_room_id] ?? null : null, error: null }),
      }
    },
    from(table: string) {
      calls.push(`from:${table}`)
      const filters: [string, unknown][] = []
      const builder = {
        select: () => builder,
        eq: (column: string, value: unknown) => {
          filters.push([column, value])
          return builder
        },
        maybeSingle: () => {
          const row = (tables[table] ?? []).find((r) => filters.every(([c, v]) => r[c] === v)) ?? null
          return Promise.resolve({ data: row, error: null })
        },
      }
      return builder
    },
  }
  return { admin: client as unknown as SupabaseClient, calls }
}

Deno.test('getActiveRoom asks the DB clock (get_room_status), not the server clock', async () => {
  const { admin, calls } = fakeAdmin()
  const room = await getActiveRoom(admin, ACTIVE_ROOM)
  assert(room.id === ACTIVE_ROOM, 'returns the room')
  assert(Object.keys(room).join(',') === 'id,expires_at', 'returns only id and expires_at')
  assert(calls.includes('rpc:get_room_status'), 'uses get_room_status')
  assert(!calls.includes('from:rooms'), 'does not read rooms directly')
})

Deno.test('getActiveRoom: expired → ROOM_EXPIRED, missing or bad id → ROOM_NOT_FOUND', async () => {
  const { admin } = fakeAdmin()
  await expectCode(getActiveRoom(admin, EXPIRED_ROOM), 'ROOM_EXPIRED')
  await expectCode(getActiveRoom(admin, MISSING_ROOM), 'ROOM_NOT_FOUND')
  await expectCode(getActiveRoom(admin, 'not-a-uuid'), 'ROOM_NOT_FOUND')
  await expectCode(getActiveRoom(admin, undefined), 'ROOM_NOT_FOUND')
})

Deno.test('requireRoomMember: member passes, outsider → NOT_MEMBER, expired → ROOM_EXPIRED', async () => {
  const { admin } = fakeAdmin()
  const room = await requireRoomMember(admin, ACTIVE_ROOM, BOB)
  assert(room.id === ACTIVE_ROOM, 'member gets the room')
  await expectCode(requireRoomMember(admin, ACTIVE_ROOM, OUTSIDER), 'NOT_MEMBER')
  // 期限切れは、参加者でも ROOM_EXPIRED（NOT_MEMBER より先に判定する）
  await expectCode(requireRoomMember(admin, EXPIRED_ROOM, ALICE), 'ROOM_EXPIRED')
  await expectCode(requireRoomMember(admin, EXPIRED_ROOM, OUTSIDER), 'ROOM_EXPIRED')
})

Deno.test('requireOwnPhoto: the uploader gets the photo', async () => {
  const { admin } = fakeAdmin()
  const photo = await requireOwnPhoto(admin, ALICE_PHOTO, ALICE)
  assert(photo.id === ALICE_PHOTO && photo.storage_path.endsWith('.jpg'), 'returns the photo row')
})

Deno.test("requireOwnPhoto: another member's photo → FORBIDDEN", async () => {
  const { admin } = fakeAdmin()
  await expectCode(requireOwnPhoto(admin, ALICE_PHOTO, BOB), 'FORBIDDEN')
})

Deno.test('requireOwnPhoto: outsider → NOT_MEMBER (does not reveal whose photo it is)', async () => {
  const { admin } = fakeAdmin()
  await expectCode(requireOwnPhoto(admin, ALICE_PHOTO, OUTSIDER), 'NOT_MEMBER')
})

Deno.test('requireOwnPhoto: expired room → ROOM_EXPIRED even for the uploader', async () => {
  const { admin } = fakeAdmin()
  await expectCode(requireOwnPhoto(admin, EXPIRED_PHOTO, ALICE), 'ROOM_EXPIRED')
})

Deno.test('requireOwnPhoto: missing or bad id → PHOTO_NOT_FOUND', async () => {
  const { admin } = fakeAdmin()
  await expectCode(requireOwnPhoto(admin, MISSING_PHOTO, ALICE), 'PHOTO_NOT_FOUND')
  await expectCode(requireOwnPhoto(admin, 'not-a-uuid', ALICE), 'PHOTO_NOT_FOUND')
  await expectCode(requireOwnPhoto(admin, undefined, ALICE), 'PHOTO_NOT_FOUND')
})
