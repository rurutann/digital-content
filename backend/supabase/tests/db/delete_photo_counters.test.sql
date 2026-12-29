-- K04/K05: delete a photo and decrement room counters atomically.
-- Run with: npm run db:test
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(12);

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, is_anonymous
) values
  ('a1000000-0000-4000-8000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', null, '', null, '{}', '{}', now(), now(), true),
  ('b1000000-0000-4000-8000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', null, '', null, '{}', '{}', now(), now(), true);

insert into public.rooms (id, photo_count, total_bytes)
values ('c1000000-0000-4000-8000-00000000000c', 1, 1234);
insert into public.photos (id, room_id, uploader_id, storage_path, mime_type, size_bytes)
values (
  'd1000000-0000-4000-8000-00000000000d',
  'c1000000-0000-4000-8000-00000000000c',
  'a1000000-0000-4000-8000-00000000000a',
  'c1000000-0000-4000-8000-00000000000c/d1000000-0000-4000-8000-00000000000d.jpg',
  'image/jpeg', 1234
);

select has_function('public', 'delete_photo_and_update_counters', array['uuid', 'uuid', 'uuid'],
  'delete_photo_and_update_counters exists');
select function_privs_are('public', 'delete_photo_and_update_counters', array['uuid', 'uuid', 'uuid'], 'anon', array[]::text[],
  'anon cannot execute the delete function');
select function_privs_are('public', 'delete_photo_and_update_counters', array['uuid', 'uuid', 'uuid'], 'authenticated', array[]::text[],
  'authenticated cannot execute the delete function');
select function_privs_are('public', 'delete_photo_and_update_counters', array['uuid', 'uuid', 'uuid'], 'service_role', array['EXECUTE'],
  'service_role can execute the delete function');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'a1000000-0000-4000-8000-00000000000a', true);
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-00000000000a","role":"authenticated","is_anonymous":true}', true);
select throws_ok(
  $$select public.delete_photo_and_update_counters(
    'd1000000-0000-4000-8000-00000000000d',
    'c1000000-0000-4000-8000-00000000000c',
    'a1000000-0000-4000-8000-00000000000a'
  )$$,
  '42501', null,
  'authenticated cannot call the delete function directly'
);
reset role;

set local role service_role;
select ok(not public.delete_photo_and_update_counters(
  'd1000000-0000-4000-8000-00000000000d',
  'c1000000-0000-4000-8000-00000000000c',
  'b1000000-0000-4000-8000-00000000000b'
), 'wrong uploader does not delete the photo');
select is((select photo_count from public.rooms where id = 'c1000000-0000-4000-8000-00000000000c'), 1,
  'wrong uploader does not change photo_count');
select is((select total_bytes from public.rooms where id = 'c1000000-0000-4000-8000-00000000000c'), 1234::bigint,
  'wrong uploader does not change total_bytes');
select ok(public.delete_photo_and_update_counters(
  'd1000000-0000-4000-8000-00000000000d',
  'c1000000-0000-4000-8000-00000000000c',
  'a1000000-0000-4000-8000-00000000000a'
), 'photo owner deletes the photo');
select is((select count(*)::int from public.photos where id = 'd1000000-0000-4000-8000-00000000000d'), 0,
  'photo row is deleted');
select is((select photo_count from public.rooms where id = 'c1000000-0000-4000-8000-00000000000c'), 0,
  'photo_count decreases by one');
select is((select total_bytes from public.rooms where id = 'c1000000-0000-4000-8000-00000000000c'), 0::bigint,
  'total_bytes decreases by the photo size');
reset role;

select * from finish();
rollback;
