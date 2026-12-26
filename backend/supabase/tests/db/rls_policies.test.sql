-- T04: 参加者だけが自分の部屋のデータを読めるか（2人の匿名ユーザーで確認）
-- Run with: npm run db:test
--
-- 登場人物と部屋：
--   Aさん … 部屋X と 部屋Y の参加者
--   Bさん … 部屋Y だけの参加者（部屋X には入っていない）
--   部屋X には Aさんの写真が1枚、部屋Y には Bさんの写真が1枚ある
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(26);

-- 0. テスト用のデータ（postgres の権限で作る。RLS は効かない）
insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, is_anonymous
) values
  ('a0000000-0000-4000-8000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', null, '', null, '{}', '{}', now(), now(), true),
  ('b0000000-0000-4000-8000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', null, '', null, '{}', '{}', now(), now(), true);

insert into public.rooms (id, created_by) values
  ('10000000-0000-4000-8000-0000000000aa', 'a0000000-0000-4000-8000-00000000000a'),  -- 部屋X
  ('20000000-0000-4000-8000-0000000000bb', 'b0000000-0000-4000-8000-00000000000b');  -- 部屋Y

insert into public.room_members (room_id, user_id) values
  ('10000000-0000-4000-8000-0000000000aa', 'a0000000-0000-4000-8000-00000000000a'),
  ('20000000-0000-4000-8000-0000000000bb', 'a0000000-0000-4000-8000-00000000000a'),
  ('20000000-0000-4000-8000-0000000000bb', 'b0000000-0000-4000-8000-00000000000b');

insert into public.photos (id, room_id, uploader_id, storage_path, mime_type, size_bytes) values
  ('3a000000-0000-4000-8000-00000000000a', '10000000-0000-4000-8000-0000000000aa', 'a0000000-0000-4000-8000-00000000000a',
   '10000000-0000-4000-8000-0000000000aa/3a000000-0000-4000-8000-00000000000a.jpg', 'image/jpeg', 1000),
  ('3b000000-0000-4000-8000-00000000000b', '20000000-0000-4000-8000-0000000000bb', 'b0000000-0000-4000-8000-00000000000b',
   '20000000-0000-4000-8000-0000000000bb/3b000000-0000-4000-8000-00000000000b.png', 'image/png', 2000);

-- 1. 関数とポリシーがそろっているか
select has_function('public', 'is_room_member', array['uuid'], '参加判定の関数 is_room_member がある');
select function_privs_are('public', 'is_room_member', array['uuid'], 'anon', array[]::text[],
  'anon は is_room_member を実行できない');
select function_privs_are('public', 'is_room_member', array['uuid'], 'authenticated', array['EXECUTE'],
  'authenticated は is_room_member を実行できる');
select policies_are('public', 'rooms', array['Room members can read their rooms'],
  'rooms のポリシーは「参加者は読める」だけ');
select policies_are('public', 'room_members', array['Room members can read the member list'],
  'room_members のポリシーは「参加者は読める」だけ');
select policies_are('public', 'photos', array['Room members can read room photos'],
  'photos のポリシーは「参加者は読める」だけ');

-- 2. Aさん（部屋X・部屋Yの参加者）
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-4000-8000-00000000000a', true);
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated","is_anonymous":true}', true);

select ok(public.is_room_member('10000000-0000-4000-8000-0000000000aa'), 'Aさんは部屋Xの参加者と判定される');
select is((select count(*)::int from public.rooms), 2, 'Aさんには、参加している2部屋が見える');
select is((select count(*)::int from public.photos where room_id = '10000000-0000-4000-8000-0000000000aa'), 1,
  'Aさんは部屋Xの写真の一覧を読める');
select is((select count(*)::int from public.room_members where room_id = '20000000-0000-4000-8000-0000000000bb'), 2,
  'Aさんは部屋Yの名簿（Aさん・Bさん）を読める');
-- 雨谷さんの fetchPhotos（A02）が読む列
select lives_ok(
  $$ select expires_at from public.rooms where id = '10000000-0000-4000-8000-0000000000aa' $$,
  'A02 が読む rooms の列（expires_at）を読める'
);
select lives_ok(
  $$ select id, room_id, uploader_id, storage_path, thumbnail_path, mime_type, size_bytes, created_at
     from public.photos where room_id = '10000000-0000-4000-8000-0000000000aa' $$,
  'A02 が読む photos の8列を読める'
);

-- 端末からは書き込めない（書き込みは Edge Function だけ）
select throws_ok(
  $$ insert into public.photos (room_id, uploader_id, storage_path, mime_type, size_bytes)
     values ('10000000-0000-4000-8000-0000000000aa', 'a0000000-0000-4000-8000-00000000000a', 'x/direct.jpg', 'image/jpeg', 1) $$,
  '42501', null, '参加者でも、端末から写真を直接登録できない'
);
select throws_ok(
  $$ update public.rooms set expires_at = now() + interval '30 days' where id = '10000000-0000-4000-8000-0000000000aa' $$,
  '42501', null, '参加者でも、端末から部屋の期限を延ばせない'
);
select throws_ok(
  $$ insert into public.room_members (room_id, user_id)
     values ('10000000-0000-4000-8000-0000000000aa', 'b0000000-0000-4000-8000-00000000000b') $$,
  '42501', null, '参加者でも、端末から他の人を名簿に追加できない'
);
select throws_ok(
  $$ delete from public.photos where room_id = '10000000-0000-4000-8000-0000000000aa' $$,
  '42501', null, '参加者でも、端末から写真の行を直接消せない'
);

-- 3. Bさん（部屋Xには入っていない）
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'b0000000-0000-4000-8000-00000000000b', true);
select set_config('request.jwt.claims', '{"sub":"b0000000-0000-4000-8000-00000000000b","role":"authenticated","is_anonymous":true}', true);

select ok(not public.is_room_member('10000000-0000-4000-8000-0000000000aa'), 'Bさんは部屋Xの参加者ではないと判定される');
select is_empty(
  $$ select id from public.rooms where id = '10000000-0000-4000-8000-0000000000aa' $$,
  'Bさんは、部屋IDを知っていても部屋Xを読めない'
);
select is_empty(
  $$ select id from public.photos where room_id = '10000000-0000-4000-8000-0000000000aa' $$,
  'Bさんは部屋Xの写真の一覧を読めない'
);
select is_empty(
  $$ select user_id from public.room_members where room_id = '10000000-0000-4000-8000-0000000000aa' $$,
  'Bさんは部屋Xの名簿を読めない'
);
select is((select count(*)::int from public.rooms), 1, 'Bさんに見えるのは、参加している部屋Yだけ');
select is((select count(*)::int from public.photos), 1, 'Bさんに見える写真は、部屋Yの1枚だけ');

-- 4. ログイン情報のない端末（authenticated だが uid がない）
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
select is_empty($$ select id from public.rooms $$, 'uid がない場合は、どの部屋も読めない');
select is_empty($$ select id from public.photos $$, 'uid がない場合は、どの写真も読めない');

-- 5. サインインしていない端末（anon）
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok($$ select id from public.rooms $$, '42501', null, 'anon は rooms を読めない');
select throws_ok($$ select id from public.photos $$, '42501', null, 'anon は photos を読めない');
reset role;

select * from finish();
rollback;
