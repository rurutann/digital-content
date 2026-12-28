// K04: 投稿者本人の写真を削除する。
import { createAdminClient, getUser, requireRoomMember } from '../_shared/auth.ts'
import { ApiError, jsonResponse, toErrorResponse } from '../_shared/errors.ts'
import { handleCors } from '../_shared/cors.ts'
import { requirePhotoOwner, storagePaths } from './logic.ts'

// K05で用意するDB処理。写真行の削除と部屋の枚数・容量の減算を同一トランザクションで行う。
const DELETE_PHOTO_RPC = 'delete_photo_and_update_counters'

type DeletePhotoBody = { photo_id?: unknown }
type PhotoRow = import('./logic.ts').DeletablePhoto

Deno.serve(async (request) => {
  const preflight = handleCors(request)
  if (preflight) return preflight
  if (request.method !== 'POST') return jsonResponse(405, { code: 'INTERNAL_ERROR', message: 'POSTで呼び出してください' })

  try {
    const body = (await request.json().catch(() => null)) as DeletePhotoBody | null
    if (!body || typeof body.photo_id !== 'string') throw new ApiError('PHOTO_NOT_FOUND')

    const admin = createAdminClient()
    const user = await getUser(request, admin)
    const { data: photo, error: photoError } = await admin
      .from('photos')
      .select('id, room_id, uploader_id, storage_path, thumbnail_path, size_bytes')
      .eq('id', body.photo_id)
      .maybeSingle()
    if (photoError) throw photoError
    if (!photo) throw new ApiError('PHOTO_NOT_FOUND')

    const room = await requireRoomMember(admin, photo.room_id, user.id)
    requirePhotoOwner(photo, user.id)

    const { data: deleted, error: deleteError } = await admin.rpc(DELETE_PHOTO_RPC, {
      target_photo_id: photo.id,
      target_room_id: room.id,
      target_uploader_id: user.id,
    })
    if (deleteError) throw deleteError
    if (deleted !== true) throw new ApiError('PHOTO_NOT_FOUND')

    const paths = storagePaths(photo)
    const { error: storageError } = await admin.storage.from('room-photos').remove(paths)
    if (storageError) {
      // DB行とカウンターはすでに削除済み。残ファイルはK06のルーム単位削除で回収する。
      console.error('Photo row deleted but Storage cleanup failed; K06 will clean the room folder', {
        photoId: photo.id,
        roomId: room.id,
        storageError,
      })
    }

    return jsonResponse(200, { photo_id: photo.id })
  } catch (cause) {
    return toErrorResponse(cause)
  }
})
