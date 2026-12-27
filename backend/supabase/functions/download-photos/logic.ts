import { ApiError } from '../_shared/errors.ts'
import { isUuid } from '../_shared/auth.ts'

export const MAX_PHOTOS_PER_REQUEST = 50
export const MAX_URL_TTL_SECONDS = 60 * 60

export type DownloadPhoto = {
  id: string
  room_id: string
  storage_path: string
  mime_type: string
  created_at: string
}

export function validatePhotoIds(photoIds: unknown): asserts photoIds is string[] {
  if (!Array.isArray(photoIds) || photoIds.length === 0 || photoIds.length > MAX_PHOTOS_PER_REQUEST || photoIds.some((id) => !isUuid(id))) {
    throw new ApiError('PHOTO_NOT_FOUND', `写真は1〜${MAX_PHOTOS_PER_REQUEST}枚で指定してください（暫定上限）`)
  }
  if (new Set(photoIds).size !== photoIds.length) throw new ApiError('PHOTO_NOT_FOUND')
}

export function resolveRequestedPhotos(photoIds: string[], photos: DownloadPhoto[]): DownloadPhoto[] {
  const byId = new Map(photos.map((photo) => [photo.id, photo]))
  const requested = photoIds.map((id) => byId.get(id))
  if (requested.some((photo) => !photo)) throw new ApiError('PHOTO_NOT_FOUND')
  return requested as DownloadPhoto[]
}

export function createDownloadFileName(photo: DownloadPhoto, index: number, downloadedAt = new Date()): string {
  const extension = photo.mime_type === 'image/png' ? 'png' : photo.mime_type === 'image/jpeg' ? 'jpg' : null
  if (!extension) throw new ApiError('PHOTO_NOT_FOUND')
  const date = downloadedAt.toISOString().slice(0, 10).replaceAll('-', '')
  return `ichie_${date}_${String(index + 1).padStart(3, '0')}.${extension}`
}

export function calculateUrlTtl(expiresAt: string, now = Date.now()): number {
  return Math.min(MAX_URL_TTL_SECONDS, Math.floor((new Date(expiresAt).getTime() - now) / 1000))
}
