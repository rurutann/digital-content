// K03: 参加者に原本の期限付きダウンロードURLを返す。
import { createAdminClient, getUser, requireRoomMember, toIsoString } from '../_shared/auth.ts'
import { ApiError, handleCors, jsonResponse, toErrorResponse } from '../_shared/errors.ts'

const BUCKET = 'room-photos'
// 仮設定：A01/K03で正式な枚数上限が決まったら更新する。
const MAX_PHOTOS_PER_REQUEST = 50
const MAX_URL_TTL_SECONDS = 60 * 60

type RequestBody = { room_id?: unknown; photo_ids?: unknown }
type PhotoRow = { id: string; room_id: string; storage_path: string; mime_type: string; created_at: string }

function fileName(photo: PhotoRow, index: number): string {
  // 仮設定：正式な命名規則が決まったらA04と合わせて更新する。
  const extension = photo.mime_type === 'image/png' ? 'png' : photo.mime_type === 'image/jpeg' ? 'jpg' : null
  if (!extension) throw new ApiError('PHOTO_NOT_FOUND')
  const date = new Date(photo.created_at).toISOString().slice(0, 10).replaceAll('-', '')
  return `ichie_${date}_${String(index + 1).padStart(3, '0')}.${extension}`
}

Deno.serve(async (request) => {
  const preflight = handleCors(request)
  if (preflight) return preflight
  if (request.method !== 'POST') return jsonResponse(405, { code: 'INTERNAL_ERROR', message: 'POSTで呼び出してください' })

  try {
    const body = (await request.json().catch(() => null)) as RequestBody | null
    if (!body || typeof body.room_id !== 'string' || !Array.isArray(body.photo_ids)) {
      throw new ApiError('ROOM_NOT_FOUND')
    }
    const photoIds = body.photo_ids
    if (photoIds.length === 0 || photoIds.length > MAX_PHOTOS_PER_REQUEST || photoIds.some((id) => typeof id !== 'string')) {
      throw new ApiError('PHOTO_NOT_FOUND', `写真は1〜${MAX_PHOTOS_PER_REQUEST}枚で指定してください（枚数上限は仮設定です）`)
    }
    if (new Set(photoIds).size !== photoIds.length) throw new ApiError('PHOTO_NOT_FOUND')

    const admin = createAdminClient()
    const user = await getUser(request, admin)
    const room = await requireRoomMember(admin, body.room_id, user.id)
    const ttl = Math.min(MAX_URL_TTL_SECONDS, Math.floor((new Date(room.expires_at).getTime() - Date.now()) / 1000))
    if (ttl <= 0) throw new ApiError('ROOM_EXPIRED')

    const { data, error } = await admin
      .from('photos')
      .select('id, room_id, storage_path, mime_type, created_at')
      .eq('room_id', room.id)
      .in('id', photoIds)
    if (error) throw error
    const photos = (data ?? []) as PhotoRow[]
    if (photos.length !== photoIds.length) throw new ApiError('PHOTO_NOT_FOUND')
    const byId = new Map(photos.map((photo) => [photo.id, photo]))
    const ordered = photoIds.map((id) => byId.get(id as string)!)
    const { data: signed, error: signError } = await admin.storage.from(BUCKET).createSignedUrls(
      ordered.map((photo) => photo.storage_path),
      ttl,
      { download: true },
    )
    if (signError) throw signError
    if (signed.length !== ordered.length || signed.some((item) => !item.signedUrl)) throw new ApiError('PHOTO_NOT_FOUND')

    return jsonResponse(200, {
      items: ordered.map((photo, index) => ({
        photo_id: photo.id,
        url: signed[index].signedUrl,
        file_name: fileName(photo, index),
        expires_at: toIsoString(new Date(Date.now() + ttl * 1000).toISOString()),
      })),
    })
  } catch (error) {
    return toErrorResponse(error)
  }
})
