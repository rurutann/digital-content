import { ApiError } from '../../backend/supabase/functions/_shared/errors.ts'
import { requirePhotoOwner, storagePaths, type DeletablePhoto } from '../../backend/supabase/functions/delete-photo/logic.ts'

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

const photo: DeletablePhoto = {
  id: '11111111-1111-4111-8111-111111111111',
  room_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  uploader_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  storage_path: 'room/photo.jpg',
  thumbnail_path: 'room/photo_thumb.jpg',
  size_bytes: 1234,
}

Deno.test('photo owner is allowed and another user receives FORBIDDEN', () => {
  requirePhotoOwner(photo, photo.uploader_id)
  expectApiError(() => requirePhotoOwner(photo, 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'), 'FORBIDDEN')
})

Deno.test('deletion includes original and thumbnail paths, and supports a missing thumbnail', () => {
  assert(storagePaths(photo).join('|') === 'room/photo.jpg|room/photo_thumb.jpg', 'both Storage objects must be removed')
  assert(storagePaths({ ...photo, thumbnail_path: null }).join('|') === 'room/photo.jpg', 'null thumbnail must be skipped')
})
