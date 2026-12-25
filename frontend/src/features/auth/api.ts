// 匿名サインイン（docs/api.md 1.2）— T03
//
// ensureSession() を呼ぶと、ログインしていなければ匿名ユーザーとしてサインインする。
// セッションはブラウザに保存されるので、同じブラウザなら次に開いたときも同じユーザーになる。
// ※ 匿名ユーザーはブラウザごとに別人（Safari と Chrome では別の投稿者）。
//
// 同時に何回呼ばれても、サインインは1回だけ行う。

import { getSupabase } from '../../lib/supabase'

let signInPromise: Promise<string> | null = null

async function signIn(): Promise<string> {
  const supabase = getSupabase()

  // 保存済みのセッションがあれば、それを使う（期限が近ければ自動で更新される）
  const { data: sessionData } = await supabase.auth.getSession()
  if (sessionData.session) return sessionData.session.user.id

  const { data, error } = await supabase.auth.signInAnonymously()
  if (error || !data.user) {
    throw new Error(`匿名サインインに失敗しました：${error?.message ?? 'ユーザーがありません'}`)
  }
  return data.user.id
}

/** ログイン済みにして、ユーザーID を返す */
export function ensureSession(): Promise<string> {
  if (!signInPromise) {
    signInPromise = signIn().finally(() => {
      signInPromise = null
    })
  }
  return signInPromise
}
