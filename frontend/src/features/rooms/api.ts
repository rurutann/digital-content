// ルームAPI（docs/api.md 4.1・4.2）— T03
//
// 関数名・引数・戻り値・エラーは T01 の仮実装と同じなので、画面側の変更は不要。
// 失敗すると ApiError を投げる。画面の出し分けには error.code を使う。

import { FunctionsHttpError } from '@supabase/supabase-js'
import { getSupabase } from '../../lib/supabase'
import { ensureSession } from '../auth/api'
import { ApiError } from './types'
import type { ApiErrorCode, CreateRoomResponse, JoinRoomResponse } from './types'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const KNOWN_CODES: readonly ApiErrorCode[] = [
  'UNAUTHENTICATED',
  'NOT_MEMBER',
  'FORBIDDEN',
  'ROOM_NOT_FOUND',
  'PHOTO_NOT_FOUND',
  'ROOM_EXPIRED',
  'PHOTO_LIMIT_EXCEEDED',
  'STORAGE_LIMIT_EXCEEDED',
  'FILE_TOO_LARGE',
  'UNSUPPORTED_FORMAT',
  'INTERNAL_ERROR',
]

function isKnownCode(value: unknown): value is ApiErrorCode {
  return typeof value === 'string' && (KNOWN_CODES as readonly string[]).includes(value)
}

/** supabase.functions.invoke のエラーを ApiError に変える（docs/api.md 2.1） */
export async function toApiError(error: unknown): Promise<ApiError> {
  if (error instanceof FunctionsHttpError) {
    const response = error.context as Response | undefined
    const body: unknown = await response?.json?.().catch(() => null)
    if (typeof body === 'object' && body !== null) {
      const { code, message } = body as { code?: unknown; message?: unknown }
      if (isKnownCode(code)) {
        return new ApiError(code, typeof message === 'string' ? message : code)
      }
    }
    // 関数に届く前に Supabase の入口ではじかれた（ログインの情報が壊れている・期限切れなど）
    if (response?.status === 401) {
      return new ApiError('UNAUTHENTICATED', 'ログインし直してください')
    }
  }
  // 通信できなかった・想定外の応答だった
  return new ApiError('INTERNAL_ERROR', error instanceof Error ? error.message : '予期しないエラーが発生しました')
}

async function invokeFunction<T>(name: string, body?: Record<string, unknown>): Promise<T> {
  try {
    await ensureSession()
  } catch (error) {
    throw new ApiError('UNAUTHENTICATED', error instanceof Error ? error.message : 'ログインできませんでした')
  }

  const { data, error } = await getSupabase().functions.invoke<T>(name, { method: 'POST', body })
  if (error) throw await toApiError(error)
  if (data === null) throw new ApiError('INTERNAL_ERROR', 'サーバーから結果が返りませんでした')
  return data
}

/**
 * 部屋を作る。作った人は参加者として登録される。
 * @throws {ApiError} UNAUTHENTICATED、INTERNAL_ERROR
 */
export function createRoom(): Promise<CreateRoomResponse> {
  return invokeFunction<CreateRoomResponse>('create-room')
}

/**
 * 部屋に参加する。参加済みでも同じ結果を返す（何度呼んでもよい）。
 * @throws {ApiError} UNAUTHENTICATED、ROOM_NOT_FOUND（形がおかしいIDも含む）、ROOM_EXPIRED
 */
export async function joinRoom(roomId: string): Promise<JoinRoomResponse> {
  // 形がおかしい ID は、サーバーに聞くまでもなく「部屋がない」
  if (!UUID_PATTERN.test(roomId)) {
    throw new ApiError('ROOM_NOT_FOUND', 'ルームが見つかりません')
  }
  return invokeFunction<JoinRoomResponse>('join-room', { room_id: roomId })
}
