/// <reference types="vite/client" />

// frontend/.env.local で設定する値（docs/development.md 2章）
interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_ANON_KEY?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
