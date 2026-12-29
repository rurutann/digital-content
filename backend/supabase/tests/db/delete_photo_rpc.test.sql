-- K05: photo registration/deletion functions update room counters atomically.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(18);

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, is_anonymous
) values
  ('a1000000-0000-4000-8000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', null, '', null, '{}', '{}', now(), now(), true),
  ('b1000000-0000-4000-8000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', null, '', null, '{}', '{}', now(), now(), true);
insert into public.rooms (id)
values ('c1000000-0000-4000-8000-00000000000c');

select function_privs_are('public', 'register_photo_and_update_counters', array['uuid', 'uuid', 'uuid', 'text', 'text', 'text', 'bigint'], 'authenticated', array[]::text[],
  'authenticated cannot execute the registration RPC');

set local role service_role;
select is((public.register_photo_and_update_counters(
  'd1000000-0000-4000-8000-00000000000d', 'c1000000-0000-4000-8000-00000000000c',
  'a1000000-0000-4000-8000-00000000000a', 'c1000000-0000-4000-8000-00000000000c/d1000000-0000-4000-8000-00000000000d.jpg',
  null, 'image/jpeg', 1500
)).id, 'd1000000-0000-4000-8000-00000000000d'::uuid, 'registration returns the inserted photo row');
select is((select photo_count from public.rooms where id = 'c1000000-0000-4000-8000-00000000000c'), 1,
  'first registration increments photo_count');
select is((select total_bytes from public.rooms where id = 'c1000000-0000-4000-8000-00000000000c'), 1500::bigint,
  'first registration adds size_bytes to total_bytes');

select is((public.register_photo_and_update_counters(
  'e1000000-0000-4000-8000-00000000000e', 'c1000000-0000-4000-8000-00000000000c',
  'b1000000-0000-4000-8000-00000000000b', 'c1000000-0000-4000-8000-00000000000c/e1000000-0000-4000-8000-00000000000e.png',
  null, 'image/png', 2000
)).id, 'e1000000-0000-4000-8000-00000000000e'::uuid, 'second registration returns the inserted photo row');
select is((select photo_count from public.rooms where id = 'c1000000-0000-4000-8000-00000000000c'), 2,
  'second registration increments photo_count');
select is((select total_bytes from public.rooms where id = 'c1000000-0000-4000-8000-00000000000c'), 3500::bigint,
  'second registration adds size_bytes to total_bytes');

select throws_ok(
  $$select public.register_photo_and_update_counters(
    'e1000000-0000-4000-8000-00000000000e', 'c1000000-0000-4000-8000-00000000000c',
    'b1000000-0000-4000-8000-00000000000b', 'c1000000-0000-4000-8000-00000000000c/e1000000-0000-4000-8000-00000000000e.png',
    null, 'image/png', 2000
  )$$,
  '23505', null,
  'duplicate photo ID fails without registering twice'
);
select is((select photo_count from public.rooms where id = 'c1000000-0000-4000-8000-00000000000c'), 2,
  'duplicate registration does not increment photo_count');

select is(public.delete_photo_and_update_counters(
  'e1000000-0000-4000-8000-00000000000e', 'c1000000-0000-4000-8000-00000000000c',
  'a1000000-0000-4000-8000-00000000000a'
), false, 'wrong uploader cannot delete another user photo');
select is((select photo_count from public.rooms where id = 'c1000000-0000-4000-8000-00000000000c'), 2,
  'wrong uploader leaves photo_count unchanged');
select is((select total_bytes from public.rooms where id = 'c1000000-0000-4000-8000-00000000000c'), 3500::bigint,
  'wrong uploader leaves total_bytes unchanged');

select is(public.delete_photo_and_update_counters(
  'd1000000-0000-4000-8000-00000000000d', 'c1000000-0000-4000-8000-00000000000c',
  'a1000000-0000-4000-8000-00000000000a'
), true, 'uploader deletion returns true');
select is((select photo_count from public.rooms where id = 'c1000000-0000-4000-8000-00000000000c'), 1,
  'first deletion decrements photo_count');
select is((select total_bytes from public.rooms where id = 'c1000000-0000-4000-8000-00000000000c'), 2000::bigint,
  'first deletion subtracts the photo size');
select is(public.delete_photo_and_update_counters(
  'e1000000-0000-4000-8000-00000000000e', 'c1000000-0000-4000-8000-00000000000c',
  'b1000000-0000-4000-8000-00000000000b'
), true, 'last photo can be deleted');
select is((select photo_count from public.rooms where id = 'c1000000-0000-4000-8000-00000000000c'), 0,
  'last deletion leaves photo_count at zero');
select is((select total_bytes from public.rooms where id = 'c1000000-0000-4000-8000-00000000000c'), 0::bigint,
  'last deletion leaves total_bytes at zero');
reset role;

select * from finish();
rollback;
