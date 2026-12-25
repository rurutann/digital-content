// Supabase への接続（アプリ全体で1つだけ使う）— T03
//
// 使い方：
//   import { getSupabase } from '../../lib/supabase'
//   const supabase = getSupabase()
//
// 接続先と鍵は frontend/.env.local の VITE_SUPABASE_URL・VITE_SUPABASE_ANON_KEY から読む
// （docs/development.md 2.3）。最初に呼ばれたときに作り、2回目からは同じものを返す。
// ※ 画面で使ってよいのは Publishable key（anon key）だけ。secret key は絶対に入れない。

import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../types/database'

let client: SupabaseClient<Database> | null = null

function readEnv(name: string): string | undefined {
  const meta = import.meta as ImportMeta & { env: Record<string, string | undefined> }
  return meta.env[name]
}

export function getSupabase(): SupabaseClient<Database> {
  if (client) return client

  const url = readEnv('VITE_SUPABASE_URL')
  const key = readEnv('VITE_SUPABASE_ANON_KEY')
  if (!url || !key) {
    throw new Error(
      'Supabaseの接続設定がありません。frontend/.env.local に VITE_SUPABASE_URL と VITE_SUPABASE_ANON_KEY を設定してください。',
    )
  }

  client = createClient<Database>(url, key)
  return client
}
