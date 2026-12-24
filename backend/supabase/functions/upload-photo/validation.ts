export const MAX_PHOTO_BYTES = 20_000_000
export const PHOTO_BUCKET = 'room-photos'
export const THUMBNAIL_MAX_EDGE = 320

export type UploadPhotoInput = {
  room_id: string
  photo_id: string
  storage_path: string
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function parseUploadPhotoInput(value: unknown): UploadPhotoInput | null {
  if (!value || typeof value !== 'object') return null
  const body = value as Record<string, unknown>
  if (typeof body.room_id !== 'string' || !UUID.test(body.room_id)) return null
  if (typeof body.photo_id !== 'string' || !UUID.test(body.photo_id)) return null
  if (typeof body.storage_path !== 'string') return null

  const base = `${body.room_id}/${body.photo_id}`
  if (body.storage_path !== `${base}.jpg` && body.storage_path !== `${base}.png`) return null
  return { room_id: body.room_id, photo_id: body.photo_id, storage_path: body.storage_path }
}

export function detectImageMime(bytes: Uint8Array): 'image/jpeg' | 'image/png' | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  const png = [137, 80, 78, 71, 13, 10, 26, 10]
  if (bytes.length >= png.length && png.every((value, index) => bytes[index] === value)) return 'image/png'
  return null
}

export function thumbnailStoragePath(storagePath: string): string {
  return storagePath.replace(/\.(?:jpg|png)$/i, '_thumb.jpg')
}
