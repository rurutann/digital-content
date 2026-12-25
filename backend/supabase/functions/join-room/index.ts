// 部屋に参加する（docs/api.md 4.2）— T03
//
// 入力：{ room_id }
// 戻り値（200）：{ room_id, expires_at }
// エラー：UNAUTHENTICATED、ROOM_NOT_FOUND（ID の形がおかしい場合も）、ROOM_EXPIRED
//
// 入室名簿に登録する。すでに参加済みなら何もせず、同じ戻り値を返す（何度呼んでもよい）。

import { createAdminClient, getActiveRoom, getUser, toIsoString } from '../_shared/auth.ts'
import { handleCors } from '../_shared/cors.ts'
import { jsonResponse, toErrorResponse } from '../_shared/errors.ts'

async function readRoomId(request: Request): Promise<unknown> {
  try {
    const body = await request.json()
    return typeof body === 'object' && body !== null ? (body as Record<string, unknown>).room_id : undefined
  } catch {
    return undefined // 本文が JSON でない → room_id がない扱い（ROOM_NOT_FOUND）
  }
}

Deno.serve(async (request) => {
  const preflight = handleCors(request)
  if (preflight) return preflight
  if (request.method !== 'POST') {
    return jsonResponse(405, { code: 'INTERNAL_ERROR', message: 'Only POST is supported' })
  }

  try {
    const admin = createAdminClient()
    const user = await getUser(request, admin)
    const room = await getActiveRoom(admin, await readRoomId(request))

    const { error } = await admin
      .from('room_members')
      .upsert({ room_id: room.id, user_id: user.id }, { onConflict: 'room_id,user_id', ignoreDuplicates: true })
    if (error) throw error

    return jsonResponse(200, { room_id: room.id, expires_at: toIsoString(room.expires_at) })
  } catch (error) {
    return toErrorResponse(error)
  }
})
