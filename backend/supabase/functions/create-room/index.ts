// 部屋を作る（docs/api.md 4.1）— T03
//
// 入力：なし
// 戻り値（201）：{ room_id, expires_at }
// エラー：UNAUTHENTICATED、INTERNAL_ERROR
//
// 部屋を作り（expires_at は DB の既定値で「作成時刻＋24時間」）、作った人を入室名簿に登録する。

import { createAdminClient, getUser, toIsoString } from '../_shared/auth.ts'
import { handleCors } from '../_shared/cors.ts'
import { jsonResponse, toErrorResponse } from '../_shared/errors.ts'

Deno.serve(async (request) => {
  const preflight = handleCors(request)
  if (preflight) return preflight
  if (request.method !== 'POST') {
    return jsonResponse(405, { code: 'INTERNAL_ERROR', message: 'Only POST is supported' })
  }

  try {
    const admin = createAdminClient()
    const user = await getUser(request, admin)

    const { data: room, error: roomError } = await admin
      .from('rooms')
      .insert({ created_by: user.id })
      .select('id, expires_at')
      .single()
    if (roomError) throw roomError

    const { error: memberError } = await admin
      .from('room_members')
      .insert({ room_id: room.id, user_id: user.id })
    if (memberError) {
      // 名簿に入れられなかったら、誰も入れない部屋が残らないように消す
      await admin.from('rooms').delete().eq('id', room.id)
      throw memberError
    }

    return jsonResponse(201, { room_id: room.id, expires_at: toIsoString(room.expires_at) })
  } catch (error) {
    return toErrorResponse(error)
  }
})
