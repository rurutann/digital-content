// ルームAPI（docs/api.md 4.1・4.2）
//
// T03でSupabase Functionsに接続するまでの仮実装です。
// HomePage向けのcreateRoomの戻り値は、既存画面が使うcamelCaseを維持します。

import { ApiError } from './types'
import type { CreateRoomResponse, JoinRoomResponse } from './types'

/** 仮実装で使う固定の部屋ID */
export const MOCK_ROOM_ID = '00000000-0000-4000-8000-000000000001'

/** 仮実装で「期限切れ」を確認するための部屋ID */
export const MOCK_EXPIRED_ROOM_ID = '00000000-0000-4000-8000-0000000000ee'

const MOCK_DELAY_MS = 500
const ROOM_LIFETIME_MS = 24 * 60 * 60 * 1000
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type CreatedRoom = {
  roomId: string
  expiresAt: string
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function mockExpiresAt(): string {
  return new Date(Date.now() + ROOM_LIFETIME_MS).toISOString()
}

/** 部屋を作る。作成した人は参加者として登録される想定 */
export async function createRoom(): Promise<CreatedRoom> {
  await wait(MOCK_DELAY_MS)

  // 仮実装でもAPI仕様と同じsnake_caseの応答を作り、画面用の形に変換します。
  const response: CreateRoomResponse = {
    room_id: MOCK_ROOM_ID,
    expires_at: mockExpiresAt(),
  }

  return { roomId: response.room_id, expiresAt: response.expires_at }
}

/**
 * 部屋に参加する。参加済みでも同じ結果を返します。
 * @throws {ApiError} ROOM_NOT_FOUND（形がおかしいIDを含む）、ROOM_EXPIRED
 */
export async function joinRoom(roomId: string): Promise<JoinRoomResponse> {
  await wait(MOCK_DELAY_MS)

  if (!UUID_PATTERN.test(roomId)) {
    throw new ApiError('ROOM_NOT_FOUND', 'ルームが見つかりません')
  }
  if (roomId === MOCK_EXPIRED_ROOM_ID) {
    throw new ApiError('ROOM_EXPIRED', 'このルームは期限切れです')
  }

  return { room_id: roomId, expires_at: mockExpiresAt() }
}
