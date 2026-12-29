-- K05: delete-photo DB transaction and counter updates.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(8);

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, is_anonymous
) values
  ('a1000000-0000-4000-8000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', null, '', null, '{}', '{}', now(), now(), true),
  ('b1000000-0000-4000-8000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', null, '', null, '{}', '{}', now(), now(), true);

insert into public.rooms (id, photo_count, total_bytes)
values ('c1000000-0000-4000-8000-00000000000c', 2, 3500);
insert into public.photos (id, room_id, uploader_id, storage_path, mime_type, size_bytes)
values
  ('d1000000-0000-4000-8000-00000000000d', 'c1000000-0000-4000-8000-00000000000c', 'a1000000-0000-4000-8000-00000000000a', 'c1000000-0000-4000-8000-00000000000c/d1000000-0000-4000-8000-00000000000d.jpg', 'image/jpeg', 1500),
  ('e1000000-0000-4000-8000-00000000000e', 'c1000000-0000-4000-8000-00000000000c', 'b1000000-0000-4000-8000-00000000000b', 'c1000000-0000-4000-8000-00000000000c/e1000000-0000-4000-8000-00000000000e.jpg', 'image/jpeg', 2000);

select function_privs_are('public', 'delete_photo_and_update_counters', array['uuid', 'uuid', 'uuid'], 'authenticated', array[]::text[],
  'authenticated cannot execute the deletion RPC');

set local role service_role;
select is(public.delete_photo_and_update_counters(
  'd1000000-0000-4000-8000-00000000000d',
  'c1000000-0000-4000-8000-00000000000c',
  'a1000000-0000-4000-8000-00000000000a'
), true, 'uploader deletion returns true');
select is((select count(*)::int from public.photos where id = 'd1000000-0000-4000-8000-00000000000d'), 0,
  'uploader deletion removes the photo row');
select is((select photo_count from public.rooms where id = 'c1000000-0000-4000-8000-00000000000c'), 1,
  'successful deletion decrements photo_count');
select is((select total_bytes from public.rooms where id = 'c1000000-0000-4000-8000-00000000000c'), 2000::bigint,
  'successful deletion subtracts the photo size from total_bytes');
select is(public.delete_photo_and_update_counters(
  'e1000000-0000-4000-8000-00000000000e',
  'c1000000-0000-4000-8000-00000000000c',
  'a1000000-0000-4000-8000-00000000000a'
), false, 'a different uploader cannot delete the row');
select is((select photo_count from public.rooms where id = 'c1000000-0000-4000-8000-00000000000c'), 1,
  'rejected deletion leaves photo_count unchanged');
select is((select total_bytes from public.rooms where id = 'c1000000-0000-4000-8000-00000000000c'), 2000::bigint,
  'rejected deletion leaves total_bytes unchanged');
reset role;

select * from finish();
rollback;
