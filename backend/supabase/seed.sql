-- T02: ローカル開発用のデータ
-- `npx supabase db reset --workdir backend` を実行すると、migration の後に自動で読み込まれる。
-- 時刻は reset した時点を基準に決まる（期限が近い部屋は、reset から約10分で期限切れになる）。
--
-- 入室名簿（room_members）と写真（photos）は入れていない。
--   - 参加者は匿名ユーザー（auth.users）なので、画面を開いたときに作られる。参加は join-room（T03）で行う。
--   - 写真はファイル本体が Storage に必要なため、投稿機能（K02）ができてから画面で投稿する。
-- 本番（クラウド）には読み込まれない。

-- 使える部屋（作成から24時間）
-- アルバム画面：http://localhost:5173/rooms/00000000-0000-4000-8000-000000000001
insert into public.rooms (id, created_at, expires_at)
values (
  '00000000-0000-4000-8000-000000000001',
  now(),
  now() + interval '24 hours'
);

-- 期限切れの部屋（1時間前に閉まった）。期限切れ画面（/expired）への移動の確認用
insert into public.rooms (id, created_at, expires_at)
values (
  '00000000-0000-4000-8000-000000000002',
  now() - interval '25 hours',
  now() - interval '1 hour'
);

-- 期限が近い部屋（あと10分で閉まる）。使っている途中で期限切れになる動きの確認用
insert into public.rooms (id, created_at, expires_at)
values (
  '00000000-0000-4000-8000-000000000003',
  now() - interval '23 hours 50 minutes',
  now() + interval '10 minutes'
);
