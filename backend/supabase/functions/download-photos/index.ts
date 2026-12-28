// K03: 参加者に原本の期限付きダウンロードURLを返す。
import { createAdminClient, getUser, requireRoomMember, toIsoString } from '../_shared/auth.ts'
import { ApiError, jsonResponse, toErrorResponse } from '../_shared/errors.ts'
import { handleCors } from '../_shared/cors.ts'
import { calculateUrlTtl, createDownloadFileName, MAX_PHOTOS_PER_REQUEST, resolveRequestedPhotos, validatePhotoIds, type DownloadPhoto } from './logic.ts'

const BUCKET = 'room-photos'
type RequestBody = { room_id?: unknown; photo_ids?: unknown }
type PhotoRow = DownloadPhoto

Deno.serve(async (request) => {
  const preflight = handleCors(request)
  if (preflight) return preflight
  if (request.method !== 'POST') return jsonResponse(405, { code: 'INTERNAL_ERROR', message: 'POSTで呼び出してください' })

  try {
    const body = (await request.json().catch(() => null)) as RequestBody | null
    if (!body || typeof body.room_id !== 'string' || !Array.isArray(body.photo_ids)) {
      throw new ApiError('ROOM_NOT_FOUND')
    }
    validatePhotoIds(body.photo_ids)
    const photoIds = body.photo_ids

    const admin = createAdminClient()
    const user = await getUser(request, admin)
    const room = await requireRoomMember(admin, body.room_id, user.id)
    const ttl = calculateUrlTtl(room.expires_at)
    if (ttl <= 0) throw new ApiError('ROOM_EXPIRED')

    const { data, error } = await admin
      .from('photos')
      .select('id, room_id, storage_path, mime_type, created_at')
      .eq('room_id', room.id)
      .in('id', photoIds)
    if (error) throw error
    const ordered = resolveRequestedPhotos(photoIds, (data ?? []) as PhotoRow[])
    const { data: signed, error: signError } = await admin.storage.from(BUCKET).createSignedUrls(
      ordered.map((photo) => photo.storage_path),
      ttl,
      { download: true },
    )
    if (signError) throw signError
    if (signed.length !== ordered.length || signed.some((item) => !item.signedUrl)) throw new ApiError('PHOTO_NOT_FOUND')

    const downloadedAt = new Date()
    return jsonResponse(200, {
      items: ordered.map((photo, index) => ({
        photo_id: photo.id,
        url: signed[index].signedUrl,
        file_name: createDownloadFileName(photo, index, downloadedAt),
        expires_at: toIsoString(new Date(Date.now() + ttl * 1000).toISOString()),
      })),
    })
  } catch (error) {
    return toErrorResponse(error)
  }
})
