// 認証と参加者の確認 — T03
//
// 使い方（例：参加者だけが使える関数）：
//   const admin = createAdminClient()
//   const user = await getUser(request, admin)                 // ログインしていなければ UNAUTHENTICATED
//   const room = await requireRoomMember(admin, roomId, user.id)
//   // ↑ 部屋がない：ROOM_NOT_FOUND ／ 期限切れ：ROOM_EXPIRED ／ 参加していない：NOT_MEMBER
//
// どれも失敗すると ApiError を投げるので、関数の最後で toErrorResponse(error) に渡す。

import { createClient, type SupabaseClient, type User } from 'https://esm.sh/@supabase/supabase-js@2'
import { ApiError } from './errors.ts'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** 部屋の基本情報 */
export type Room = {
  id: string
  expires_at: string
}

function getEnv(name: string): string {
  const value = Deno.env.get(name)
  if (!value) throw new Error(`Missing environment variable: ${name}`)
  return value
}

/**
 * サーバー用の Supabase クライアント（service_role）。RLS を通らずに読み書きできる。
 * 鍵は Edge Function の環境変数から読む。画面側では絶対に使わない。
 */
export function createAdminClient(): SupabaseClient {
  return createClient(getEnv('SUPABASE_URL'), getEnv('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

/** UUID の形かどうか */
export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value)
}

/**
 * 日時を api.md 1.3 の形（ISO 8601・UTC、例 "2026-11-21T04:00:00.000Z"）にそろえる。
 * DB からは "2026-11-21T04:00:00.123456+00:00" の形で返るため、応答に入れる前に使う。
 */
export function toIsoString(value: string): string {
  return new Date(value).toISOString()
}

/** 期限切れかどうか（api.md 1.4：現在時刻 > expires_at なら期限切れ。時刻はサーバーのもの） */
export function isExpired(expiresAt: string, now: Date = new Date()): boolean {
  return now.getTime() > new Date(expiresAt).getTime()
}

/** 呼んだ人（匿名ユーザーを含む）を調べる。ログインしていなければ UNAUTHENTICATED */
export async function getUser(request: Request, admin: SupabaseClient): Promise<User> {
  const authorization = request.headers.get('Authorization') ?? ''
  const token = authorization.startsWith('Bearer ') ? authorization.slice('Bearer '.length).trim() : ''
  if (!token) throw new ApiError('UNAUTHENTICATED')

  const { data, error } = await admin.auth.getUser(token)
  if (error || !data.user) throw new ApiError('UNAUTHENTICATED')
  return data.user
}

/**
 * 使える部屋を読む。
 * ID の形がおかしい・部屋がない：ROOM_NOT_FOUND ／ 期限切れ：ROOM_EXPIRED
 */
export async function getActiveRoom(admin: SupabaseClient, roomId: unknown): Promise<Room> {
  if (!isUuid(roomId)) throw new ApiError('ROOM_NOT_FOUND')

  const { data, error } = await admin
    .from('rooms')
    .select('id, expires_at')
    .eq('id', roomId)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new ApiError('ROOM_NOT_FOUND')
  if (isExpired(data.expires_at)) throw new ApiError('ROOM_EXPIRED')
  return data
}

/** その人が部屋の参加者かどうか */
export async function isRoomMember(admin: SupabaseClient, roomId: string, userId: string): Promise<boolean> {
  const { data, error } = await admin
    .from('room_members')
    .select('user_id')
    .eq('room_id', roomId)
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw error
  return data !== null
}

/**
 * 使える部屋の参加者であることを確かめ、部屋を返す。
 * ROOM_NOT_FOUND ／ ROOM_EXPIRED ／ NOT_MEMBER のどれかで失敗する。
 */
export async function requireRoomMember(admin: SupabaseClient, roomId: unknown, userId: string): Promise<Room> {
  const room = await getActiveRoom(admin, roomId)
  if (!(await isRoomMember(admin, room.id, userId))) throw new ApiError('NOT_MEMBER')
  return room
}
