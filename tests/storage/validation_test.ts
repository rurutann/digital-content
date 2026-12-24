import {
  detectImageMime,
  MAX_PHOTO_BYTES,
  parseUploadPhotoInput,
  PHOTO_BUCKET,
  thumbnailStoragePath,
} from '../../backend/supabase/functions/upload-photo/validation.ts'

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

const roomId = '123e4567-e89b-42d3-a456-426614174000'
const photoId = '123e4567-e89b-42d3-a456-426614174001'

Deno.test('accepts only matching room/photo UUID paths', () => {
  const valid = parseUploadPhotoInput({ room_id: roomId, photo_id: photoId, storage_path: `${roomId}/${photoId}.jpg` })
  assert(valid?.photo_id === photoId, 'expected valid JPEG path')
  assert(parseUploadPhotoInput({ room_id: roomId, photo_id: photoId, storage_path: `${roomId}/other.jpg` }) === null, 'must reject mismatched path')
  assert(parseUploadPhotoInput({ room_id: roomId, photo_id: photoId, storage_path: `${roomId}/${photoId}.heic` }) === null, 'must reject HEIC path')
})

Deno.test('recognizes JPEG and PNG signatures only', () => {
  assert(detectImageMime(new Uint8Array([0xff, 0xd8, 0xff, 0x00])) === 'image/jpeg', 'expected JPEG')
  assert(detectImageMime(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])) === 'image/png', 'expected PNG')
  assert(detectImageMime(new Uint8Array([0, 1, 2, 3])) === null, 'must reject unknown format')
})

Deno.test('uses the decided bucket, size limit, and thumbnail path', () => {
  assert(PHOTO_BUCKET === 'room-photos', 'unexpected bucket name')
  assert(MAX_PHOTO_BYTES === 20_000_000, 'unexpected upload limit')
  assert(thumbnailStoragePath(`${roomId}/${photoId}.png`) === `${roomId}/${photoId}_thumb.jpg`, 'unexpected thumbnail path')
})
