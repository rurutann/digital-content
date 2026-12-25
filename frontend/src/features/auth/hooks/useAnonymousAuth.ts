// 匿名サインインの状態を画面で使うためのフック — T03
//
// const auth = useAnonymousAuth()
//   auth.status === 'loading' … サインイン中
//   auth.status === 'ready'   … auth.userId が使える
//   auth.status === 'error'   … サインインできなかった（auth.message に理由）
//
// ルームの関数（createRoom・joinRoom）は内部でサインインするので、
// 画面でこのフックを使わなくても動く。「自分の写真か」の判定などで userId が必要なときに使う。

import { useEffect, useState } from 'react'
import { ensureSession } from '../api'

export type AnonymousAuthState =
  | { status: 'loading' }
  | { status: 'ready'; userId: string }
  | { status: 'error'; message: string }

export function useAnonymousAuth(): AnonymousAuthState {
  const [state, setState] = useState<AnonymousAuthState>({ status: 'loading' })

  useEffect(() => {
    let active = true
    ensureSession()
      .then((userId) => {
        if (active) setState({ status: 'ready', userId })
      })
      .catch((error: unknown) => {
        if (active) setState({ status: 'error', message: error instanceof Error ? error.message : String(error) })
      })
    return () => {
      active = false
    }
  }, [])

  return state
}
