// K04: 投稿者本人の写真を削除する。
import { createAdminClient, getUser, requireRoomMember } from '../_shared/auth.ts'
import { createDeletePhotoHandler, type DeletablePhoto } from './logic.ts'

// K05との接続契約：
// public.delete_photo_and_update_counters(target_photo_id uuid, target_room_id uuid, target_uploader_id uuid)
// 写真行の削除と rooms.photo_count / rooms.total_bytes の減算を同一トランザクションで行い、
// 削除できたとき true、対象がなければ false を返す。
const DELETE_PHOTO_RPC = 'delete_photo_and_update_counters'

const handler = createDeletePhotoHandler({
  authenticate: async (request) => {
    const admin = createAdminClient()
    const user = await getUser(request, admin)
    return user.id
  },
  findPhoto: async (photoId) => {
    const admin = createAdminClient()
    const { data, error } = await admin
      .from('photos')
      .select('id, room_id, uploader_id, storage_path, thumbnail_path, size_bytes')
      .eq('id', photoId)
      .maybeSingle()
    if (error) throw error
    return data as DeletablePhoto | null
  },
  requireRoomMember: async (roomId, userId) => {
    await requireRoomMember(createAdminClient(), roomId, userId)
  },
  deletePhotoAndUpdateCounters: async (photo, userId) => {
    const { data, error } = await createAdminClient().rpc(DELETE_PHOTO_RPC, {
      target_photo_id: photo.id,
      target_room_id: photo.room_id,
      target_uploader_id: userId,
    })
    if (error) throw error
    return data === true
  },
  removeStorage: async (paths) => {
    const { error } = await createAdminClient().storage.from('room-photos').remove(paths)
    if (error) throw error
  },
  logStorageFailure: (photoId, roomId, error) => {
    console.error('Photo row deleted but Storage cleanup failed; K06 will clean the room folder', { photoId, roomId, error })
  },
})

Deno.serve(handler)
