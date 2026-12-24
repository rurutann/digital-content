import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { Image } from 'https://deno.land/x/imagescript@1.2.15/mod.ts'
import {
  detectImageMime,
  MAX_PHOTO_BYTES,
  PHOTO_BUCKET,
  parseUploadPhotoInput,
  THUMBNAIL_MAX_EDGE,
  thumbnailStoragePath,
} from './validation.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

function error(status: number, code: string, message: string): Response {
  return json(status, { code, message })
}

function getEnv(name: string): string {
  const value = Deno.env.get(name)
  if (!value) throw new Error(`Missing environment variable: ${name}`)
  return value
}

async function createThumbnail(bytes: Uint8Array): Promise<Uint8Array | null> {
  try {
    const image = await Image.decode(bytes)
    const ratio = Math.min(1, THUMBNAIL_MAX_EDGE / Math.max(image.width, image.height))
    const width = Math.max(1, Math.round(image.width * ratio))
    const height = Math.max(1, Math.round(image.height * ratio))
    image.resize(width, height)
    return await image.encodeJPEG(78)
  } catch (cause) {
    console.error('Thumbnail generation failed; original will be used', cause)
    return null
  }
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return error(405, 'INTERNAL_ERROR', 'Only POST is supported')

  const authorization = request.headers.get('Authorization')
  if (!authorization?.startsWith('Bearer ')) {
    return error(401, 'UNAUTHENTICATED', 'A valid login is required')
  }

  try {
    const url = getEnv('SUPABASE_URL')
    const anonKey = getEnv('SUPABASE_ANON_KEY')
    const serviceRoleKey = getEnv('SUPABASE_SERVICE_ROLE_KEY')
    const userClient = createClient(url, anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const admin = createClient(url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })

    const { data: authData, error: authError } = await userClient.auth.getUser()
    if (authError || !authData.user) return error(401, 'UNAUTHENTICATED', 'A valid login is required')

    let rawBody: unknown
    try {
      rawBody = await request.json()
    } catch {
      return error(400, 'INTERNAL_ERROR', 'Request body must be valid JSON')
    }
    const input = parseUploadPhotoInput(rawBody)
    if (!input) return error(400, 'INTERNAL_ERROR', 'room_id, photo_id, or storage_path is invalid')

    const { data: room, error: roomError } = await admin
      .from('rooms')
      .select('id, expires_at')
      .eq('id', input.room_id)
      .maybeSingle()
    if (roomError) return error(500, 'INTERNAL_ERROR', 'Could not check the room')
    if (!room) return error(404, 'ROOM_NOT_FOUND', 'Room was not found')
    if (Date.now() > new Date(room.expires_at).getTime()) {
      return error(410, 'ROOM_EXPIRED', 'Room has expired')
    }

    // Keep K02's membership helper until T04 is ready to replace it.
    const { data: membership, error: membershipError } = await userClient
      .rpc('k02_is_room_member', { target_room_id: input.room_id })
    if (membershipError) return error(500, 'INTERNAL_ERROR', 'Could not check room membership')
    if (!membership) return error(403, 'NOT_MEMBER', 'User is not a member of this room')

    // A retry after a lost response must not remove an already registered photo.
    const { data: existingPhoto, error: existingPhotoError } = await admin
      .from('photos')
      .select('id, room_id, uploader_id, storage_path, thumbnail_path, mime_type, size_bytes, created_at')
      .eq('id', input.photo_id)
      .maybeSingle()
    if (existingPhotoError) return error(500, 'INTERNAL_ERROR', 'Could not check existing photo')
    if (existingPhoto) {
      if (
        existingPhoto.room_id === input.room_id &&
        existingPhoto.uploader_id === authData.user.id &&
        existingPhoto.storage_path === input.storage_path
      ) return json(200, existingPhoto)
      return error(409, 'INTERNAL_ERROR', 'Photo ID is already used')
    }

    // Reject objects uploaded by another account before any cleanup can touch them.
    const { data: ownsUpload, error: storedObjectError } = await admin.rpc(
      'k02_storage_object_is_owned',
      {
        target_bucket_id: PHOTO_BUCKET,
        target_object_name: input.storage_path,
        target_user_id: authData.user.id,
      },
    )
    if (storedObjectError) return error(500, 'INTERNAL_ERROR', 'Could not check uploaded file owner')
    if (!ownsUpload) {
      return error(403, 'FORBIDDEN', 'The uploaded file does not belong to this user')
    }

    const { data: object, error: downloadError } = await admin.storage
      .from(PHOTO_BUCKET)
      .download(input.storage_path)
    if (downloadError || !object) return error(400, 'INTERNAL_ERROR', 'Upload the image to Storage first')

    const bytes = new Uint8Array(await object.arrayBuffer())
    if (bytes.length === 0) {
      await admin.storage.from(PHOTO_BUCKET).remove([input.storage_path])
      return error(415, 'UNSUPPORTED_FORMAT', 'Empty files are not supported')
    }
    if (bytes.length > MAX_PHOTO_BYTES) {
      await admin.storage.from(PHOTO_BUCKET).remove([input.storage_path])
      return error(413, 'FILE_TOO_LARGE', 'Image exceeds the 20 MB limit')
    }

    const mimeType = detectImageMime(bytes)
    if (!mimeType) {
      await admin.storage.from(PHOTO_BUCKET).remove([input.storage_path])
      return error(415, 'UNSUPPORTED_FORMAT', 'Only JPEG and PNG are supported')
    }
    const expectedExtension = mimeType === 'image/jpeg' ? '.jpg' : '.png'
    if (!input.storage_path.endsWith(expectedExtension)) {
      await admin.storage.from(PHOTO_BUCKET).remove([input.storage_path])
      return error(415, 'UNSUPPORTED_FORMAT', 'File type does not match Storage path')
    }

    // A matching signature is not enough: reject files the decoder cannot read.
    try {
      await Image.decode(bytes)
    } catch {
      await admin.storage.from(PHOTO_BUCKET).remove([input.storage_path])
      return error(415, 'UNSUPPORTED_FORMAT', 'The image file is damaged or invalid')
    }

    const thumbPath = thumbnailStoragePath(input.storage_path)
    const thumbnail = await createThumbnail(bytes)
    let thumbnailPath: string | null = null
    if (thumbnail) {
      const { error: thumbnailError } = await admin.storage.from(PHOTO_BUCKET).upload(thumbPath, thumbnail, {
        contentType: 'image/jpeg',
        upsert: true,
      })
      if (!thumbnailError) thumbnailPath = thumbPath
      else console.error('Thumbnail upload failed; original will be used', thumbnailError)
    }

    const photo = {
      id: input.photo_id,
      room_id: input.room_id,
      uploader_id: authData.user.id,
      storage_path: input.storage_path,
      thumbnail_path: thumbnailPath,
      mime_type: mimeType,
      size_bytes: bytes.length,
    }
    const { data: inserted, error: insertError } = await admin
      .from('photos')
      .insert(photo)
      .select('id, room_id, uploader_id, storage_path, thumbnail_path, mime_type, size_bytes, created_at')
      .single()

    if (insertError || !inserted) {
      // Resolve a concurrent or retried insert before deleting anything.
      const { data: racedPhoto } = await admin
        .from('photos')
        .select('id, room_id, uploader_id, storage_path, thumbnail_path, mime_type, size_bytes, created_at')
        .eq('id', input.photo_id)
        .maybeSingle()
      if (
        racedPhoto?.room_id === input.room_id &&
        racedPhoto.uploader_id === authData.user.id &&
        racedPhoto.storage_path === input.storage_path
      ) return json(200, racedPhoto)
      if (racedPhoto) return error(409, 'INTERNAL_ERROR', 'Photo ID is already used')

      const paths = [input.storage_path, thumbPath]
      const { error: cleanupError } = await admin.storage.from(PHOTO_BUCKET).remove(paths)
      if (cleanupError) console.error('Failed to clean up after photo registration failure', cleanupError)
      return error(500, 'INTERNAL_ERROR', 'Photo registration failed; upload the file again to retry')
    }

    return json(201, inserted)
  } catch (cause) {
    console.error('upload-photo failed', cause)
    return error(500, 'INTERNAL_ERROR', 'Photo registration failed')
  }
})
