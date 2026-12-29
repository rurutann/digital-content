-- T05: 期限が過ぎた部屋は、自動削除の前でも使えないか（DB の時計 now() で判定）
-- Run with: npm run db:test
--
-- 部屋：
--   部屋X … 期限内（あと1時間）
--   部屋Z … 期限切れ（1分前に閉まった）
--   部屋E … ちょうど今閉まる（expires_at = now()。決まりでは、まだ使える）
-- 登場人物：
--   Aさん … 部屋X・Z・E の参加者。それぞれに写真を1枚ずつ投稿
--   Bさん … 部屋X の参加者
-- 確かめること：DB の表（rooms・room_members・photos）と Storage の写真ファイルの両方
-- ※ テストは1つのトランザクションの中なので、now() はずっと同じ時刻になる
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(25);

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, is_anonymous
) values
  ('a5000000-0000-4000-8000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', null, '', null, '{}', '{}', now(), now(), true),
  ('b5000000-0000-4000-8000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', null, '', null, '{}', '{}', now(), now(), true);

insert into public.rooms (id, created_by, created_at, expires_at) values
  ('15000000-0000-4000-8000-0000000000aa', 'a5000000-0000-4000-8000-00000000000a', now() - interval '23 hours', now() + interval '1 hour'),    -- 部屋X
  ('25000000-0000-4000-8000-0000000000ff', 'a5000000-0000-4000-8000-00000000000a', now() - interval '24 hours 1 minute', now() - interval '1 minute'), -- 部屋Z
  ('35000000-0000-4000-8000-0000000000ee', 'a5000000-0000-4000-8000-00000000000a', now() - interval '24 hours', now());                       -- 部屋E

insert into public.room_members (room_id, user_id) values
  ('15000000-0000-4000-8000-0000000000aa', 'a5000000-0000-4000-8000-00000000000a'),
  ('15000000-0000-4000-8000-0000000000aa', 'b5000000-0000-4000-8000-00000000000b'),
  ('25000000-0000-4000-8000-0000000000ff', 'a5000000-0000-4000-8000-00000000000a'),
  ('35000000-0000-4000-8000-0000000000ee', 'a5000000-0000-4000-8000-00000000000a');

insert into public.photos (id, room_id, uploader_id, storage_path, mime_type, size_bytes) values
  ('4a500000-0000-4000-8000-00000000000a', '15000000-0000-4000-8000-0000000000aa', 'a5000000-0000-4000-8000-00000000000a', 't05/x.jpg', 'image/jpeg', 10),
  ('4b500000-0000-4000-8000-00000000000b', '25000000-0000-4000-8000-0000000000ff', 'a5000000-0000-4000-8000-00000000000a', 't05/z.jpg', 'image/jpeg', 10),
  ('4c500000-0000-4000-8000-00000000000c', '35000000-0000-4000-8000-0000000000ee', 'a5000000-0000-4000-8000-00000000000a', 't05/e.jpg', 'image/jpeg', 10);

-- 1. 関数と権限
select has_function('public', 'get_room_status', array['uuid'], '期限の状態を返す関数 get_room_status がある');
select function_privs_are('public', 'get_room_status', array['uuid'], 'service_role', array['EXECUTE'],
  'service_role（Edge Function）は get_room_status を実行できる');
select function_privs_are('public', 'get_room_status', array['uuid'], 'authenticated', array[]::text[],
  '端末（authenticated）は get_room_status を実行できない');
select function_privs_are('public', 'get_room_status', array['uuid'], 'anon', array[]::text[],
  'anon は get_room_status を実行できない');

-- 2. Aさん（3部屋すべての参加者）
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a5000000-0000-4000-8000-00000000000a', true);
select set_config('request.jwt.claims', '{"sub":"a5000000-0000-4000-8000-00000000000a","role":"authenticated","is_anonymous":true}', true);

select ok(public.is_room_member('15000000-0000-4000-8000-0000000000aa'), '期限内の部屋Xでは、参加者と判定される');
select ok(not public.is_room_member('25000000-0000-4000-8000-0000000000ff'), '期限切れの部屋Zでは、参加者でも判定は false');
select ok(public.is_room_member('35000000-0000-4000-8000-0000000000ee'), '閉まる時刻ちょうど（now() = expires_at）は、まだ使える');

select is(
  (select array_agg(id order by id) from public.rooms),
  array['15000000-0000-4000-8000-0000000000aa', '35000000-0000-4000-8000-0000000000ee']::uuid[],
  'Aさんに見える部屋は X と E だけ（期限切れの Z は見えない）'
);
select is_empty(
  $$ select id from public.photos where room_id = '25000000-0000-4000-8000-0000000000ff' $$,
  '期限切れの部屋Zの写真は、投稿者本人でも読めない'
);
select is_empty(
  $$ select user_id from public.room_members where room_id = '25000000-0000-4000-8000-0000000000ff' $$,
  '期限切れの部屋Zの名簿は読めない'
);
select is((select count(*)::int from public.photos where room_id = '15000000-0000-4000-8000-0000000000aa'), 1,
  '期限内の部屋Xの写真は読める');
select throws_ok(
  $$ select * from public.get_room_status('15000000-0000-4000-8000-0000000000aa') $$,
  '42501', null, '端末から get_room_status は呼べない'
);
select throws_ok(
  $$ delete from public.photos where id = '4a500000-0000-4000-8000-00000000000a' $$,
  '42501', null, '自分の写真でも、端末から直接は消せない（削除は delete-photo を通す）'
);

-- 3. Bさん（部屋Xの参加者。Aさんの写真を消そうとする）
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'b5000000-0000-4000-8000-00000000000b', true);
select set_config('request.jwt.claims', '{"sub":"b5000000-0000-4000-8000-00000000000b","role":"authenticated","is_anonymous":true}', true);

select throws_ok(
  $$ delete from public.photos where id = '4a500000-0000-4000-8000-00000000000a' $$,
  '42501', null, '他人の写真を、API を直接呼んで消すことはできない'
);
select throws_ok(
  $$ update public.photos set uploader_id = 'b5000000-0000-4000-8000-00000000000b' where id = '4a500000-0000-4000-8000-00000000000a' $$,
  '42501', null, '他人の写真の投稿者を、自分に書き換えることはできない'
);
reset role;
select is(
  (select uploader_id from public.photos where id = '4a500000-0000-4000-8000-00000000000a'),
  'a5000000-0000-4000-8000-00000000000a'::uuid,
  'Aさんの写真は、Aさんの写真のまま残っている'
);

-- 4. Storage（写真のファイル）も、期限が切れると参加者でも読めず、送れない
insert into storage.objects (bucket_id, name, owner_id) values
  ('room-photos', '15000000-0000-4000-8000-0000000000aa/4a500000-0000-4000-8000-00000000000a.jpg', 'a5000000-0000-4000-8000-00000000000a'),
  ('room-photos', '25000000-0000-4000-8000-0000000000ff/4b500000-0000-4000-8000-00000000000b.jpg', 'a5000000-0000-4000-8000-00000000000a');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'a5000000-0000-4000-8000-00000000000a', true);
select set_config('request.jwt.claims', '{"sub":"a5000000-0000-4000-8000-00000000000a","role":"authenticated","is_anonymous":true}', true);

select is(
  (select count(*)::int from storage.objects where bucket_id = 'room-photos' and name like '15000000-0000-4000-8000-0000000000aa/%'),
  1, 'Storage：期限内の部屋Xの写真ファイルは読める'
);
select is(
  (select count(*)::int from storage.objects where bucket_id = 'room-photos' and name like '25000000-0000-4000-8000-0000000000ff/%'),
  0, 'Storage：期限切れの部屋Zの写真ファイルは、参加者でも読めない'
);
select lives_ok(
  $$ insert into storage.objects (bucket_id, name, owner_id)
     values ('room-photos', '15000000-0000-4000-8000-0000000000aa/4d500000-0000-4000-8000-00000000000d.jpg', 'a5000000-0000-4000-8000-00000000000a') $$,
  'Storage：期限内の部屋Xには写真を送れる'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name, owner_id)
     values ('room-photos', '25000000-0000-4000-8000-0000000000ff/4e500000-0000-4000-8000-00000000000e.jpg', 'a5000000-0000-4000-8000-00000000000a') $$,
  '42501', null, 'Storage：期限切れの部屋Zには、参加者でも写真を送れない'
);
reset role;

-- 5. Edge Function（service_role）から見た期限の状態
set local role service_role;
select is((select is_expired from public.get_room_status('25000000-0000-4000-8000-0000000000ff')), true,
  'get_room_status：部屋Zは期限切れ');
select is((select is_expired from public.get_room_status('15000000-0000-4000-8000-0000000000aa')), false,
  'get_room_status：部屋Xは期限内');
select is((select is_expired from public.get_room_status('35000000-0000-4000-8000-0000000000ee')), false,
  'get_room_status：閉まる時刻ちょうどの部屋Eは、まだ期限内');
select is_empty(
  $$ select * from public.get_room_status('99999999-9999-4999-8999-999999999999') $$,
  'get_room_status：ない部屋は0行'
);
-- 自動削除（K06）は service_role で動くので、期限切れの部屋も見える
select is((select count(*)::int from public.photos where room_id = '25000000-0000-4000-8000-0000000000ff'), 1,
  'service_role からは、期限切れの部屋Zの写真も見える（自動削除できる）');
reset role;

select * from finish();
rollback;
