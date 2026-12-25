// 部屋に参加して、その状態を返すフック（docs/api.md 4.2）— T03
//
// アルバム画面で使う：
//   const room = useRoom(roomId)
//   room.status === 'loading'   … 確認中（読み込み表示を出す）
//   room.status === 'ready'     … 参加できた（room.room に room_id・expires_at）
//   room.status === 'not_found' … 部屋がない・URL がおかしい → /expired へ
//   room.status === 'expired'   … 期限切れ → /expired へ
//   room.status === 'error'     … 通信できなかったなど（room.retry() でやり直せる）
//
// 内部で join-room を呼ぶので、開くだけで入室名簿に登録される（何度呼んでもよい）。

import { useCallback, useEffect, useState } from 'react'
import { joinRoom } from '../api'
import { ApiError } from '../types'
import type { JoinRoomResponse } from '../types'

export type RoomState =
  | { status: 'loading' }
  | { status: 'ready'; room: JoinRoomResponse }
  | { status: 'not_found' }
  | { status: 'expired' }
  | { status: 'error'; message: string }

export type UseRoomResult = RoomState & {
  /** もう一度参加を試す（status が 'error' のときに使う） */
  retry: () => void
}

function toRoomState(error: unknown): RoomState {
  if (error instanceof ApiError) {
    if (error.code === 'ROOM_NOT_FOUND') return { status: 'not_found' }
    if (error.code === 'ROOM_EXPIRED') return { status: 'expired' }
    return { status: 'error', message: error.message }
  }
  return { status: 'error', message: error instanceof Error ? error.message : String(error) }
}

export function useRoom(roomId: string | undefined): UseRoomResult {
  const [state, setState] = useState<RoomState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    setState({ status: 'loading' })

    if (!roomId) {
      setState({ status: 'not_found' })
      return
    }

    joinRoom(roomId)
      .then((room) => {
        if (active) setState({ status: 'ready', room })
      })
      .catch((error: unknown) => {
        if (active) setState(toRoomState(error))
      })

    return () => {
      active = false
    }
  }, [roomId, attempt])

  const retry = useCallback(() => setAttempt((count) => count + 1), [])

  return { ...state, retry }
}
