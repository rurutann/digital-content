# 開発環境（Supabase）の使い方

担当：志鳥（T02） ／ 最終更新：2026-12-19

このファイルは、**ローカルのSupabaseを動かして開発する手順**と、**クラウドのSupabaseへ反映する手順**をまとめたものです。
フロントエンドの準備（`npm run setup` など）は [README.md](../README.md) を見てください。
DBの中身は [database.md](database.md)、APIは [api.md](api.md) を見てください。

---

## 1. 全体像

| 環境 | 使う場面 | どこで動くか |
|---|---|---|
| **ローカル** | ふだんの開発・テスト | 自分のPCのDocker |
| **クラウド** | スマホでの確認、公開URL | Supabaseのサーバー |

- ローカルのSupabaseは、本物のSupabaseと同じ部品（DB・認証・Storage・Edge Function・管理画面）を、自分のPCのDockerで動かします。
- ローカルのデータは**自分のPCの中だけ**にあり、ほかの人やクラウドとは共有されません。

---

## 2. 最初に1回だけやること

### 2.1 必要なもの

| もの | 確認方法 | 備考 |
|---|---|---|
| Node.js（22以上） | `node -v` | |
| Git | `git --version` | |
| **Docker Desktop** | 画面左下が「Engine running」（緑） | ローカルのSupabaseに必要 |
| **ディスクの空き 15GB 以上** | エクスプローラーでCドライブを確認 | Supabaseの部品だけで約7〜8GB使う。**空きがなくなるとDockerが壊れることがある**（9章） |

Supabase CLI（`supabase` コマンド）は、リポジトリの開発用の部品に入っています。別にインストールする必要はありません。

### 2.2 準備

リポジトリ直下（`digital-content` フォルダ）で実行します。

```powershell
npm run setup        # 部品をインストール（Supabase CLIも入る）
npm run db:start     # ローカルのSupabaseを起動
```

**初回の `db:start` は、部品のダウンロードに10〜30分かかります。** 2回目からは1分ほどで起動します。
起動すると、migration（テーブルの作成）と開発用データ（seed）が自動で読み込まれます。

### 2.3 フロントエンドの環境変数

1. `frontend/.env.example` をコピーして、`frontend/.env.local` を作る
2. 次のコマンドでローカルのキーを表示し、`Publishable`（または `ANON_KEY`）の値を `VITE_SUPABASE_ANON_KEY` に貼る
   ```powershell
   npm run db:status
   ```
3. `VITE_SUPABASE_URL` は `http://127.0.0.1:54321` のまま

`.env.local` はGitの管理対象外です。コミットされません。

---

## 3. ふだんの使い方

| やりたいこと | コマンド（リポジトリ直下で実行） |
|---|---|
| Supabaseを起動する | `npm run db:start` |
| フロントエンドを起動する | `npm run dev` → http://localhost:5173 |
| URL・キーを確認する | `npm run db:status` |
| Supabaseを止める（データは残る） | `npm run db:stop` |
| DBを作り直す（migrationとseedを入れ直す） | `npm run db:reset` |
| DBのテストを実行する | `npm run db:test` |
| DBの型を作り直す | `npm run db:types` |

**使い終わったら `npm run db:stop` で止めてください。** 動かしたままだと、PCのメモリを2GBほど使い続けます。

### ローカルのアドレス

| 用途 | URL |
|---|---|
| API（フロントエンドからつなぐ先） | http://127.0.0.1:54321 |
| **管理画面（Studio）** | http://127.0.0.1:54323 （テーブルの中身を見たり、SQLを実行したりできる） |
| メールの確認（Mailpit） | http://127.0.0.1:54324 （ICHIEではメールを使わない） |

### 開発用データ（seed）

`backend/supabase/seed.sql` で、次の3つの部屋が作られます。時刻は `db:start`（初回）や `db:reset` を実行した時点が基準です。

| 部屋 | 状態 | アルバム画面のURL |
|---|---|---|
| `00000000-0000-4000-8000-000000000001` | 使える（24時間） | http://localhost:5173/rooms/00000000-0000-4000-8000-000000000001 |
| `00000000-0000-4000-8000-000000000002` | 期限切れ | 期限切れ画面への移動の確認用 |
| `00000000-0000-4000-8000-000000000003` | あと10分で閉まる | 使っている途中で期限切れになる動きの確認用 |

参加者と写真は入っていません（参加は画面から、写真は投稿機能ができてから画面で投稿します）。

---

## 4. DBを変更するとき（migration）

1. 新しいmigrationファイルを作る
   ```powershell
   npx supabase migration new <用途> --workdir backend
   ```
   `backend/supabase/migrations/<日時>_<用途>.sql` ができるので、SQLを書きます。
2. ローカルに反映して確認する
   ```powershell
   npm run db:reset
   npm run db:test
   ```
3. 型を作り直して、一緒にコミットする
   ```powershell
   npm run db:types
   ```

- **取り込み済み（mainに入った）migrationファイルは修正しないでください。** 変更は新しいファイルで追加します（[database.md](database.md) 6章）。
- テストは `backend/supabase/tests/db/` に `*.test.sql` の名前で置きます（pgTAPという仕組みで書きます）。

### テーブル・関数を追加するときは、権限（GRANT）を必ず書く

**ローカルとクラウドでは、新しいテーブルに自動で付く権限が違います。** ローカルでは全員に付き、クラウドでは付きません。そのまま作ると「ローカルでは動くのに、クラウドでは `permission denied` になる」ことが起きます。
そのため、`20261219043405_grant_table_privileges.sql` で、両方とも**自動では付かない**ようにそろえました。テーブルを追加する migration には、次のように必要な権限を書いてください。

```sql
grant select on table public.<テーブル名> to authenticated;                         -- 画面から読む場合（どの行が見えるかは RLS）
grant select, insert, update, delete on table public.<テーブル名> to service_role;  -- Edge Function が読み書きする場合
```

- `anon`（サインインしていない端末）には何も付けません。
- **関数は例外で、作った時点で全員が実行できます**（PostgreSQL の決まり。ローカル・クラウド共通）。実行させたくない関数は、`revoke execute on function ... from public, anon;` を書いてください。

---

## 5. Edge Function（ローカル）

`npm run db:start` で、`backend/supabase/functions/` の関数もローカルで動きます。
呼び出し先は `http://127.0.0.1:54321/functions/v1/<関数名>` です（画面からは `supabase.functions.invoke('<関数名>')` で呼ぶ）。

関数のコードを書き換えたときに、ログを見ながら確認したい場合は、次を使います。

```powershell
npx supabase functions serve --workdir backend
```

---

## 6. クラウドのSupabase

### 6.1 プロジェクトとメンバー

| 項目 | 内容 |
|---|---|
| プロジェクト名 | `ichie` |
| プロジェクトID | `jgpzpfeytgsyoftiqauy` |
| URL | `https://jgpzpfeytgsyoftiqauy.supabase.co` |
| リージョン | Northeast Asia (Tokyo)（`ap-northeast-1`） |
| プラン | Free（無料） |
| メンバー | 4人をダッシュボードの組織のメンバーに招待する（招待状況：相談して記入） |

プロジェクトIDとURLは秘密の値ではありません。

### 無料プランの注意点

| 上限 | ICHIEで気をつけること |
|---|---|
| **写真の倉庫（Storage）1GB** | 1部屋の上限は500MBなので、満杯に近い部屋が2つあると届く。24時間後の自動削除（K06）で空く |
| **データの送信量 月5GB** | 写真を見る・保存するたびに増える。例：5MBの写真100枚を30人が全部開くと約15GB。**大人数でのデモの前に見積もる** |
| **1週間使わないと休止する** | ダッシュボードから再開できる。**発表・デモの前に、休止していないか確認する** |

（2026年12月時点の [料金ページ](https://supabase.com/pricing) より）

### 6.2 鍵の扱い

| 鍵 | 公開してよいか | 置き場所 |
|---|---|---|
| Publishable key（anon key） | ○ ブラウザに読み込まれる前提の鍵 | `.env.local`、ホスティングの環境変数 |
| **Secret key（service_role key）** | **× 絶対に公開しない** | Edge Functionの中だけ（クラウドでは自動で設定される） |

- **service_role key・secret key は、リポジトリ・チャット・画面のコードに貼らないでください。** 必要な人は、ダッシュボードに招待されたアカウントで自分で確認します（鍵を人に渡さない）。
- DBのパスワードも同じ扱いです。

### 6.3 クラウドの設定（作成時に1回）

ダッシュボードで設定します。

- Authentication → Sign In / Providers → **Allow anonymous sign-ins を有効にする**
- Authentication → Rate Limits → **匿名サインインの上限を引き上げる**（300程度）
  （初期値は「同じIPアドレスから1時間に30回」。パーティー会場で全員が同じWi-Fiにつなぐと、30人を超えるとサインインできなくなるため）
- **どちらも、変更したらページ下の「Save changes」を押す。** スイッチを切り替えただけでは保存されない（画面を再読み込みして、オンのままか確認する）

匿名サインインのCAPTCHA（ロボット対策）は、「QRを読んですぐ参加」の手軽さを損なうため、MVPでは使いません（上限で守る。Phase 2で検討）。

### 6.4 migrationをクラウドに反映する

最初に1回、ローカルのリポジトリとクラウドのプロジェクトを結び付けます（ブラウザでのログインと、DBのパスワードの入力があります）。

```powershell
npx supabase login
npx supabase link --project-ref jgpzpfeytgsyoftiqauy --workdir backend
```

その後は、mainに入ったmigrationを反映するたびに、mainに切り替えて最新にしてから、次を実行します。

```powershell
npx supabase db push --remote --workdir backend --dry-run   # 何が反映されるかの確認だけ（反映しない）
npx supabase db push --remote --workdir backend             # 実際に反映する
```

- **`--remote` を必ず付けてください。** Supabase CLI 3.x では、付けないとローカルが対象になります。
- **反映するのは、mainにマージされたmigrationだけ**にしてください（作業中のブランチから反映しない）。
- seed（開発用データ）はクラウドには入りません。
- 反映できる人：（相談して記入）

### 6.5 Edge Functionをクラウドにデプロイする

```powershell
npx supabase functions deploy <関数名> --workdir backend
```

- 関数の中で使う `SUPABASE_URL`・`SUPABASE_SERVICE_ROLE_KEY` などは、クラウドでは自動で設定されます。
- それ以外の秘密の値が必要になったら、`npx supabase secrets set <名前>=<値> --workdir backend` で設定します（コードに書かない）。
- デプロイできる人：（相談して記入）

### 6.6 公開サイト（ホスティング）の環境変数

ホスティングの設定画面で、次の2つを設定します（担当：佐藤さん）。

| 名前 | 値 |
|---|---|
| `VITE_SUPABASE_URL` | クラウドのURL |
| `VITE_SUPABASE_ANON_KEY` | クラウドのPublishable key（anon key） |

---

## 7. 設定ファイル

| ファイル | 内容 |
|---|---|
| `backend/supabase/config.jsonc` | ローカルのSupabaseの設定（ポート、匿名サインインの有効化など）。**Supabase CLI 3.x からこの名前**です（以前の `config.toml` の代わり） |
| `backend/supabase/seed.sql` | ローカル用の開発データ |
| `backend/supabase/migrations/` | DBの変更（テーブル・関数・ポリシー） |
| `backend/supabase/tests/db/` | DBのテスト |
| `frontend/.env.example` | 環境変数の見本 |

- フォルダが `backend/supabase` なので、Supabase CLIのコマンドには `--workdir backend` を付けます（`npm run db:*` には付いています）。
- `config.jsonc` を変えたら、`npm run db:stop` → `npm run db:start` で反映されます。

---

## 8. 困ったとき

| 症状 | 対処 |
|---|---|
| `db:start` で「Docker」に関するエラーが出る | Docker Desktopを起動し、画面左下が「Engine running」になってから実行する |
| `toomanyrequests: Rate exceeded` と出る | ダウンロード元の混雑。自動で再試行されるので、そのまま待つ。止まった場合は時間をおいて `db:start` をやり直す |
| ポートが使われている（`port is already allocated`） | ほかのSupabaseが動いている。`npx supabase stop --all --workdir backend` で止めてから起動する |
| 画面からSupabaseにつながらない | `.env.local` の値を確認し、`npm run dev` を一度止めてから起動し直す |
| `supabase` が見つからない | リポジトリ直下で `npm run setup` を実行する |

## 9. ディスクの空きがなくなったとき（Windows）

Dockerは、Cドライブの空きがなくなると、中のディスクが壊れて「read-only file system」や「Internal Server Error」のエラーを出し続けることがあります。

1. **Cドライブの空きを15GB以上**にする
2. Docker Desktopを終了し、PowerShellで `wsl --shutdown` を実行してから、Docker Desktopを起動し直す（起動直後はエラーが出ることがあるので、1〜2分待つ）
3. `docker run --rm hello-world` で「Hello from Docker!」と出れば回復している
4. 部品のダウンロード途中で壊れた場合は、Supabaseの部品を消してから `npm run db:start` をやり直す
   ```powershell
   npm run db:stop
   docker images --format "{{.Repository}}:{{.Tag}}" | Select-String supabase | ForEach-Object { docker rmi -f $_ }
   ```
5. それでも直らない場合は、Docker Desktopの Troubleshoot →「Clean / Purge data」（Dockerの中のデータがすべて消える）

Dockerのデータ（`docker_data.vhdx`）は、中身を消しても自動では小さくなりません。

---

## 変更履歴

| 日付 | 内容 |
|---|---|
| 2026-12-19 | 初版（T02）。ローカル環境の手順。クラウドのプロジェクト情報、無料プランの注意点、権限（GRANT）のルール、`db push --remote` を追記 |
