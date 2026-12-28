import { ApiError, jsonResponse, toErrorResponse } from '../_shared/errors.ts'
import { handleCors } from '../_shared/cors.ts'

export type DeletablePhoto = {
  id: string
  room_id: string
  uploader_id: string
  storage_path: string
  thumbnail_path: string | null
  size_bytes: number
}

export function requirePhotoOwner(photo: DeletablePhoto, userId: string): void {
  if (photo.uploader_id !== userId) throw new ApiError('FORBIDDEN')
}

export function storagePaths(photo: DeletablePhoto): string[] {
  return [photo.storage_path, photo.thumbnail_path].filter((path): path is string => Boolean(path))
}

export type DeletePhotoDependencies = {
  authenticate: (request: Request) => Promise<string>
  findPhoto: (photoId: string) => Promise<DeletablePhoto | null>
  requireRoomMember: (roomId: string, userId: string) => Promise<void>
  deletePhotoAndUpdateCounters: (photo: DeletablePhoto, userId: string) => Promise<boolean>
  removeStorage: (paths: string[]) => Promise<unknown>
  logStorageFailure: (photoId: string, roomId: string, error: unknown) => void
}

export function createDeletePhotoHandler(deps: DeletePhotoDependencies): (request: Request) => Promise<Response> {
  return async (request) => {
    const preflight = handleCors(request)
    if (preflight) return preflight
    if (request.method !== 'POST') return jsonResponse(405, { code: 'INTERNAL_ERROR', message: 'POSTで呼び出してください' })

    try {
      const body = await request.json().catch(() => null) as { photo_id?: unknown } | null
      if (!body || typeof body.photo_id !== 'string') throw new ApiError('PHOTO_NOT_FOUND')
      const userId = await deps.authenticate(request)
      const photo = await deps.findPhoto(body.photo_id)
      if (!photo) throw new ApiError('PHOTO_NOT_FOUND')
      await deps.requireRoomMember(photo.room_id, userId)
      requirePhotoOwner(photo, userId)

      const deleted = await deps.deletePhotoAndUpdateCounters(photo, userId)
      if (!deleted) throw new ApiError('PHOTO_NOT_FOUND')
      try {
        await deps.removeStorage(storagePaths(photo))
      } catch (error) {
        deps.logStorageFailure(photo.id, photo.room_id, error)
      }
      return jsonResponse(200, { photo_id: photo.id })
    } catch (error) {
      return toErrorResponse(error)
    }
  }
}
