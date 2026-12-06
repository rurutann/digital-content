# CHIE

フロントエンドはリポジトリ直下で開発します。

## 起動

Node.js と npm を用意し、リポジトリ直下で次を実行します。

```powershell
npm run setup
npm run dev
```

表示された `http://localhost:5173` をブラウザーで開いてください。

## 確認コマンド

```powershell
npm run build
npm run lint
npm test
```

## Supabase

Supabaseを使う場合は、`.env.example` を `.env.local` にコピーし、プロジェクトURLとanon keyを設定します。`service_role` keyはフロントエンドに設定しないでください。

## Netlify

Base directory は空欄（リポジトリ直下）、Build command は `npm run build`、Publish directory は `dist` にします。
