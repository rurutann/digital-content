import { ApiError } from '../../backend/supabase/functions/_shared/errors.ts'
import {
  calculateUrlTtl,
  createDownloadFileName,
  MAX_PHOTOS_PER_REQUEST,
  resolveRequestedPhotos,
  validatePhotoIds,
  type DownloadPhoto,
} from '../../backend/supabase/functions/download-photos/logic.ts'

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

function expectApiError(run: () => unknown, code: string) {
  try {
    run()
  } catch (error) {
    assert(error instanceof ApiError && error.code === code, `expected ${code}`)
    return
  }
  throw new Error(`expected ${code} to be thrown`)
}

const jpeg: DownloadPhoto = {
  id: '11111111-1111-4111-8111-111111111111', room_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', storage_path: 'room-a/photo-a.jpg',
  mime_type: 'image/jpeg', created_at: '2026-12-01T00:00:00.000Z',
}

Deno.test('accepts 1 to 50 unique photo IDs and rejects invalid counts or duplicates', () => {
  validatePhotoIds(['11111111-1111-4111-8111-111111111111'])
  validatePhotoIds(Array.from({ length: MAX_PHOTOS_PER_REQUEST }, (_, index) => `11111111-1111-4111-8111-${String(index).padStart(12, '0')}`))
  expectApiError(() => validatePhotoIds([]), 'PHOTO_NOT_FOUND')
  expectApiError(() => validatePhotoIds(Array.from({ length: 51 }, (_, index) => `11111111-1111-4111-8111-${String(index).padStart(12, '0')}`)), 'PHOTO_NOT_FOUND')
  expectApiError(() => validatePhotoIds(['11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111']), 'PHOTO_NOT_FOUND')
  expectApiError(() => validatePhotoIds(['abc']), 'PHOTO_NOT_FOUND')
})

Deno.test('keeps photos in the requested order and rejects missing IDs', () => {
  const second = { ...jpeg, id: '22222222-2222-4222-8222-222222222222' }
  const result = resolveRequestedPhotos([second.id, jpeg.id], [jpeg, second])
  assert(result[0].id === second.id && result[1].id === jpeg.id, 'request order must be preserved')
  expectApiError(() => resolveRequestedPhotos(['missing'], [jpeg]), 'PHOTO_NOT_FOUND')
})

Deno.test('creates agreed download-date filenames with request-order sequence and correct extension', () => {
  const date = new Date('2026-12-27T23:30:00.000Z')
  assert(createDownloadFileName(jpeg, 0, date) === 'ichie_20261227_001.jpg', 'unexpected JPEG filename')
  assert(createDownloadFileName({ ...jpeg, mime_type: 'image/png' }, 1, date) === 'ichie_20261227_002.png', 'unexpected PNG filename')
  expectApiError(() => createDownloadFileName({ ...jpeg, mime_type: 'image/heic' }, 0, date), 'PHOTO_NOT_FOUND')
})

Deno.test('limits signed URL lifetime to one hour and never beyond room expiry', () => {
  const now = Date.parse('2026-12-27T12:00:00.000Z')
  assert(calculateUrlTtl('2026-12-27T12:30:00.000Z', now) === 1800, 'must stop at the room expiry')
  assert(calculateUrlTtl('2026-12-27T15:00:00.000Z', now) === 3600, 'must cap lifetime at one hour')
  assert(calculateUrlTtl('2026-12-27T11:59:59.000Z', now) <= 0, 'expired room must not get a URL')
})
