import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../types/database';
import type { Photo, PhotoApiError, PhotoApiErrorCode, PhotoRecord } from './types';
import type { DownloadSource } from './utils/download';

const maxPhotoSizeBytes = 20_000_000;
// K03's current provisional limit; update this with the API contract if it changes.
export const MAX_PHOTOS_PER_DOWNLOAD = 50;
const signedUrlMaxTtlSeconds = 3600;
const photoStorageBucket = 'room-photos';
let client: SupabaseClient<Database> | null = null;
let signInPromise: Promise<void> | null = null;

function apiError(code: PhotoApiErrorCode, message: string): PhotoApiError {
  return Object.assign(new Error(message), { code });
}

function getEnv(name: string): string | undefined {
  const runtime = import.meta as ImportMeta & { env: Record<string, string | undefined> };
  return runtime.env[name];
}

function getClient(): SupabaseClient<Database> {
  if (client) return client;

  const url = getEnv('VITE_SUPABASE_URL');
  const key = getEnv('VITE_SUPABASE_ANON_KEY');
  if (!url || !key) {
    throw apiError('INTERNAL_ERROR', 'Supabaseの接続設定がありません。');
  }

  client = createClient<Database>(url, key);
  return client;
}

async function ensureSession(): Promise<SupabaseClient<Database>> {
  const supabase = getClient();
  const { data, error } = await supabase.auth.getSession();
  if (error) throw apiError('UNAUTHENTICATED', error.message);
  if (data.session) return supabase;

  // T03 ができたら lib/supabase.ts に置き換える。
  if (!signInPromise) {
    signInPromise = supabase.auth.signInAnonymously().then(({ error: signInError }) => {
      if (signInError) throw apiError('UNAUTHENTICATED', signInError.message);
    }).finally(() => {
      signInPromise = null;
    });
  }
  await signInPromise;
  return supabase;
}

function fileExtension(file: File): string {
  return file.name.split('.').pop()?.toLowerCase() ?? '';
}

function isHeic(file: File): boolean {
  const mimeType = file.type.toLowerCase();
  return mimeType === 'image/heic' || mimeType === 'image/heif'
    || fileExtension(file) === 'heic' || fileExtension(file) === 'heif';
}

function imageError(message: string): PhotoApiError {
  return apiError('UNSUPPORTED_FORMAT', message);
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(imageError('このブラウザではHEIC画像を読み込めません。JPEGまたはPNGを選択してください。'));
    };
    image.src = objectUrl;
  });
}

async function convertHeicToJpeg(file: File): Promise<File> {
  let source: CanvasImageSource;
  let width: number;
  let height: number;
  let closeSource = () => {};

  if (typeof globalThis.createImageBitmap === 'function') {
    try {
      const bitmap = await globalThis.createImageBitmap(file);
      source = bitmap;
      width = bitmap.width;
      height = bitmap.height;
      closeSource = () => bitmap.close();
    } catch {
      const image = await loadImage(file);
      source = image;
      width = image.naturalWidth;
      height = image.naturalHeight;
    }
  } else {
    const image = await loadImage(file);
    source = image;
    width = image.naturalWidth;
    height = image.naturalHeight;
  }

  const maxCanvasPixels = 16_000_000;
  const scale = width * height > maxCanvasPixels
    ? Math.sqrt(maxCanvasPixels / (width * height))
    : 1;
  const outputWidth = Math.max(1, Math.floor(width * scale));
  const outputHeight = Math.max(1, Math.floor(height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = outputWidth;
  canvas.height = outputHeight;
  const context = canvas.getContext('2d');
  if (!context) {
    closeSource();
    throw imageError('HEIC画像をJPEGに変換できませんでした。JPEGまたはPNGを選択してください。');
  }

  let blob: Blob | null;
  try {
    blob = await new Promise<Blob | null>((resolve, reject) => {
      try {
        context.drawImage(source, 0, 0, outputWidth, outputHeight);
        canvas.toBlob(resolve, 'image/jpeg', 0.92);
      } catch (error) {
        reject(error);
      }
    });
  } catch {
    throw imageError('HEIC画像をJPEGに変換できませんでした。JPEGまたはPNGを選択してください。');
  } finally {
    closeSource();
  }
  if (!blob) {
    throw imageError('HEIC画像をJPEGに変換できませんでした。JPEGまたはPNGを選択してください。');
  }

  const baseName = file.name.replace(/\.(heic|heif)$/i, '') || 'photo';
  return new File([blob], `${baseName}.jpg`, { type: 'image/jpeg', lastModified: file.lastModified });
}

/** Convert HEIC before checking the 20 MB server limit, as required by T01. */
export async function preparePhotoFile(file: File): Promise<File> {
  let prepared: File;
  if (isHeic(file)) {
    prepared = await convertHeicToJpeg(file);
  } else if (file.type.toLowerCase() === 'image/jpeg' || ['jpg', 'jpeg'].includes(fileExtension(file))) {
    prepared = file.type === 'image/jpeg' ? file : new File([file], file.name, { type: 'image/jpeg', lastModified: file.lastModified });
  } else if (file.type.toLowerCase() === 'image/png' || fileExtension(file) === 'png') {
    prepared = file.type === 'image/png' ? file : new File([file], file.name, { type: 'image/png', lastModified: file.lastModified });
  } else {
    throw imageError('対応していない形式です。JPEG、PNG、HEICを選択してください。');
  }

  if (prepared.size > maxPhotoSizeBytes) {
    throw apiError('FILE_TOO_LARGE', '写真は変換後20MB以内のファイルを選択してください。');
  }
  return prepared;
}

async function readApiError(error: unknown): Promise<PhotoApiError> {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = String(error.code);
    if (code in errorMessages) return apiError(code, errorMessages[code]);
  }

  if (typeof error === 'object' && error !== null && 'context' in error && error.context instanceof Response) {
    try {
      const body: unknown = await error.context.clone().json();
      if (typeof body === 'object' && body !== null && 'code' in body) {
        const code = String(body.code);
        if (code in errorMessages) return apiError(code, errorMessages[code]);
      }
    } catch {
      // Keep the generic error when the Function response is not JSON.
    }
  }

  return apiError('INTERNAL_ERROR', '写真の処理に失敗しました。時間をおいて再試行してください。');
}

const errorMessages: Record<string, string> = {
  UNAUTHENTICATED: '認証を確認できません。ページを再読み込みしてください。',
  NOT_MEMBER: 'このルームの参加者ではないため、投稿できません。',
  FORBIDDEN: 'この操作は許可されていません。',
  ROOM_NOT_FOUND: 'ルームが見つかりません。',
  PHOTO_NOT_FOUND: '写真が見つかりません。',
  ROOM_EXPIRED: 'ルームの期限が切れています。',
  PHOTO_LIMIT_EXCEEDED: 'これ以上投稿できません（100枚まで）。',
  STORAGE_LIMIT_EXCEEDED: 'ルームの容量上限に達しました。',
  FILE_TOO_LARGE: '変換後20MB以内の写真を選択してください。',
  UNSUPPORTED_FORMAT: '対応していない形式です。JPEG、PNG、HEICを選択してください。',
  INTERNAL_ERROR: '投稿に失敗しました。時間をおいて再試行してください。',
};

export function getPhotoErrorMessage(code: string): string {
  return errorMessages[code] ?? errorMessages.INTERNAL_ERROR;
}

/** Read a room's photo rows and create signed display URLs for its participants. */
export async function fetchPhotos(roomId: string): Promise<Photo[]> {
  const supabase = await ensureSession();
  const { data: room, error: roomError } = await supabase
    .from('rooms')
    .select('expires_at')
    .eq('id', roomId)
    .maybeSingle();
  if (roomError) throw await readApiError(roomError);
  if (!room) throw apiError('ROOM_NOT_FOUND', errorMessages.ROOM_NOT_FOUND);

  const ttl = Math.min(signedUrlMaxTtlSeconds, Math.floor((new Date(room.expires_at).getTime() - Date.now()) / 1000));
  if (ttl <= 0) throw apiError('ROOM_EXPIRED', errorMessages.ROOM_EXPIRED);

  const { data: records, error } = await supabase
    .from('photos')
    .select('id, room_id, uploader_id, storage_path, thumbnail_path, mime_type, size_bytes, created_at')
    .eq('room_id', roomId)
    .order('created_at', { ascending: true });
  if (error) throw await readApiError(error);
  if (!records?.length) return [];

  const displayPaths = records.map((record) => record.thumbnail_path ?? record.storage_path);
  const originalPaths = records.map((record) => record.storage_path);
  const bucket = supabase.storage.from(photoStorageBucket);
  const [displayResult, originalResult] = await Promise.all([
    bucket.createSignedUrls(displayPaths, ttl),
    bucket.createSignedUrls(originalPaths, ttl),
  ]);
  if (displayResult.error) throw await readApiError(displayResult.error);
  if (originalResult.error) throw await readApiError(originalResult.error);
  if (!displayResult.data || displayResult.data.length !== records.length
    || !originalResult.data || originalResult.data.length !== records.length) {
    throw apiError('INTERNAL_ERROR', errorMessages.INTERNAL_ERROR);
  }

  return records.map((record, index) => {
    const displayUrl = displayResult.data[index]?.signedUrl;
    const originalUrl = originalResult.data[index]?.signedUrl;
    if (!displayUrl || !originalUrl) throw apiError('INTERNAL_ERROR', errorMessages.INTERNAL_ERROR);
    return { ...record, display_url: displayUrl, original_url: originalUrl };
  });
}

/** Upload directly to private Storage, then register the file with upload-photo. */
export async function uploadPhoto(roomId: string, sourceFile: File, photoId: string): Promise<PhotoRecord> {
  const file = await preparePhotoFile(sourceFile);
  const supabase = await ensureSession();
  const extension = file.type === 'image/png' ? 'png' : 'jpg';
  const storagePath = `${roomId}/${photoId}.${extension}`;

  const { error: storageError } = await supabase.storage.from(photoStorageBucket).upload(storagePath, file, {
    contentType: file.type,
    upsert: true,
  });
  if (storageError) throw await readApiError(storageError);

  const { data, error } = await supabase.functions.invoke('upload-photo', {
    body: { room_id: roomId, photo_id: photoId, storage_path: storagePath },
  });
  if (error) throw await readApiError(error);
  return data as PhotoRecord;
}

/** Request short-lived original-photo URLs from the K03 Edge Function. */
export async function requestPhotoDownloadUrls(
  roomId: string,
  photoIds: readonly string[],
): Promise<DownloadSource[]> {
  if (photoIds.length === 0) {
    throw new Error('保存する写真が選択されていません。');
  }
  if (photoIds.length > MAX_PHOTOS_PER_DOWNLOAD) {
    throw apiError(
      'PHOTO_NOT_FOUND',
      `一度に保存できる写真は最大${MAX_PHOTOS_PER_DOWNLOAD}枚です（暫定上限）。`,
    );
  }
  if (new Set(photoIds).size !== photoIds.length) {
    throw apiError('PHOTO_NOT_FOUND', '同じ写真を重複して保存対象にできません。');
  }

  const supabase = await ensureSession();
  const { data, error } = await supabase.functions.invoke('download-photos', {
    body: { room_id: roomId, photo_ids: [...photoIds] },
  });
  if (error) throw await readApiError(error);

  const items = (data as { items?: unknown } | null)?.items;
  if (!Array.isArray(items) || items.length !== photoIds.length) {
    throw apiError('INTERNAL_ERROR', errorMessages.INTERNAL_ERROR);
  }

  const sources: DownloadSource[] = [];
  for (const item of items) {
    if (typeof item !== 'object' || item === null || !('photo_id' in item)
      || !('url' in item) || !('file_name' in item)
      || typeof item.photo_id !== 'string' || typeof item.url !== 'string'
      || typeof item.file_name !== 'string' || !item.url || !item.file_name) {
      throw apiError('INTERNAL_ERROR', errorMessages.INTERNAL_ERROR);
    }
    sources.push({ url: item.url, fileName: item.file_name });
  }

  const returnedIds = new Set((items as Array<{ photo_id: string }>).map((item) => item.photo_id));
  if (returnedIds.size !== photoIds.length || photoIds.some((id) => !returnedIds.has(id))) {
    throw apiError('INTERNAL_ERROR', errorMessages.INTERNAL_ERROR);
  }
  const sourceById = new Map((items as Array<{ photo_id: string; url: string; file_name: string }>)
    .map((item) => [item.photo_id, { url: item.url, fileName: item.file_name }]));
  return photoIds.map((id) => sourceById.get(id) as DownloadSource);
}

export function getPhotoApiErrorCode(error: unknown): PhotoApiErrorCode {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    return String(error.code);
  }
  return 'INTERNAL_ERROR';
}
