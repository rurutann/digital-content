import { ApiError } from '../_shared/errors.ts'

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
