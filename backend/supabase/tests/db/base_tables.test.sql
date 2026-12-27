-- T02: 基本テーブル（T01 の migration）が仕様どおりに入っているかのテスト
-- 実行：npx supabase test db --workdir backend
-- 仕様：docs/database.md
-- テストの中で入れたデータは、最後の rollback で消える。

begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(17);

-- 1. テーブルがある
select has_table('public', 'rooms', 'rooms テーブルがある');
select has_table('public', 'room_members', 'room_members テーブルがある');
select has_table('public', 'photos', 'photos テーブルがある');

-- 2. 主キー（同じ人は名簿に1行だけ）
select col_is_pk('public', 'room_members', array['room_id', 'user_id'], '名簿の主キーは (room_id, user_id)');

-- 3. RLS が有効（ポリシーがないうちは、端末からは読み書きできない）
select ok(
  (select relrowsecurity from pg_class where oid = 'public.rooms'::regclass),
  'rooms の RLS が有効'
);
select ok(
  (select relrowsecurity from pg_class where oid = 'public.room_members'::regclass),
  'room_members の RLS が有効'
);
select ok(
  (select relrowsecurity from pg_class where oid = 'public.photos'::regclass),
  'photos の RLS が有効'
);

-- 4. 部屋の既定値：期限は作成から24時間、枚数・容量は0
insert into public.rooms (id) values ('11111111-1111-4111-8111-111111111111');

select is(
  (select expires_at - created_at from public.rooms where id = '11111111-1111-4111-8111-111111111111'),
  interval '24 hours',
  '部屋の期限は作成から24時間'
);
select is(
  (select photo_count from public.rooms where id = '11111111-1111-4111-8111-111111111111'),
  0,
  '写真の枚数は0から始まる'
);

-- 5. 部屋の制約
select throws_ok(
  $$ update public.rooms set photo_count = 101 where id = '11111111-1111-4111-8111-111111111111' $$,
  '23514', null,
  '写真の枚数は100を超えられない'
);
select throws_ok(
  $$ update public.rooms set total_bytes = 500000001 where id = '11111111-1111-4111-8111-111111111111' $$,
  '23514', null,
  '合計サイズは500,000,000バイトを超えられない'
);
select throws_ok(
  $$ insert into public.rooms (created_at, expires_at) values (now(), now() - interval '1 second') $$,
  '23514', null,
  '期限は作成日時より後でなければならない'
);

-- 6. 写真の制約
select lives_ok(
  $$ insert into public.photos (room_id, storage_path, mime_type, size_bytes)
     values ('11111111-1111-4111-8111-111111111111', 'test/ok.jpg', 'image/jpeg', 20000000) $$,
  'JPEG・20,000,000バイトの写真は登録できる'
);
select throws_ok(
  $$ insert into public.photos (room_id, storage_path, mime_type, size_bytes)
     values ('11111111-1111-4111-8111-111111111111', 'test/ng.heic', 'image/heic', 1000) $$,
  '23514', null,
  'HEIC は登録できない（端末で JPEG に変換してから送る）'
);
select throws_ok(
  $$ insert into public.photos (room_id, storage_path, mime_type, size_bytes)
     values ('11111111-1111-4111-8111-111111111111', 'test/big.jpg', 'image/jpeg', 20000001) $$,
  '23514', null,
  '20,000,000バイトを超える写真は登録できない'
);

-- 7. 部屋を消すと、その部屋の写真の行も消える
delete from public.rooms where id = '11111111-1111-4111-8111-111111111111';
select is(
  (select count(*)::int from public.photos where storage_path = 'test/ok.jpg'),
  0,
  '部屋を消すと写真の行も消える（on delete cascade）'
);

-- 8. 端末（ログイン情報なし）からは読めない（参加者だけ読めるルールは T04 の rls_policies.test.sql で確認）
set local role authenticated;
select is_empty(
  'select id from public.rooms',
  '名簿に載っていない端末からは rooms を読めない'
);
reset role;

select * from finish();
rollback;
