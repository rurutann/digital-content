-- K05: photo registration limits, retries, counter deletion, and RPC permissions.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(15);

select has_function('public', 'register_photo_with_limits', array['uuid', 'uuid', 'uuid', 'text', 'text', 'text', 'bigint'], 'registration RPC exists');
select function_privs_are('public', 'register_photo_with_limits', array['uuid', 'uuid', 'uuid', 'text', 'text', 'text', 'bigint'], 'service_role', array['EXECUTE'], 'service_role can execute registration RPC');
select function_privs_are('public', 'register_photo_with_limits', array['uuid', 'uuid', 'uuid', 'text', 'text', 'text', 'bigint'], 'authenticated', array[]::text[], 'authenticated cannot execute registration RPC');
select has_function('public', 'delete_photo_and_update_counters', array['uuid', 'uuid', 'uuid'], 'delete-and-counter RPC exists');
select function_privs_are('public', 'delete_photo_and_update_counters', array['uuid', 'uuid', 'uuid'], 'service_role', array['EXECUTE'], 'service_role can execute delete RPC');
select function_privs_are('public', 'delete_photo_and_update_counters', array['uuid', 'uuid', 'uuid'], 'authenticated', array[]::text[], 'authenticated cannot execute delete RPC');

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'k05-owner@example.test', '', now(), '{}', '{}', now(), now()
);

insert into public.rooms (id, photo_count, total_bytes)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 0, 0);

select is(
  public.register_photo_with_limits(
    '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/11111111-1111-4111-8111-111111111111.jpg',
    null, 'image/jpeg', 20000000
  )->>'status',
  'CREATED', 'a 20,000,000-byte photo registers within both limits'
);

select is(
  (select photo_count::text || ':' || total_bytes::text from public.rooms where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  '1:20000000', 'registration increments both counters'
);

select is(
  public.register_photo_with_limits(
    '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/11111111-1111-4111-8111-111111111111.jpg',
    null, 'image/jpeg', 20000000
  )->>'status',
  'EXISTING', 'retry returns existing photo without registering twice'
);

select is(
  (select photo_count::text || ':' || total_bytes::text from public.rooms where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  '1:20000000', 'retry does not increment counters twice'
);

update public.rooms set photo_count = 100, total_bytes = 20000000 where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
select is(
  public.register_photo_with_limits(
    '22222222-2222-4222-8222-222222222222', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/22222222-2222-4222-8222-222222222222.jpg',
    null, 'image/jpeg', 1000
  )->>'status',
  'PHOTO_LIMIT_EXCEEDED', '100-photo limit rejects the next photo'
);
select is(
  (public.register_photo_with_limits(
    '22222222-2222-4222-8222-222222222222', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/22222222-2222-4222-8222-222222222222.jpg',
    null, 'image/jpeg', 1000
  )->>'remaining_photos')::integer,
  0, 'photo limit returns pre-attempt remaining photo count'
);

update public.rooms set photo_count = 1, total_bytes = 499990000 where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
select is(
  (public.register_photo_with_limits(
    '33333333-3333-4333-8333-333333333333', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/33333333-3333-4333-8333-333333333333.jpg',
    null, 'image/jpeg', 20000
  )->>'remaining_bytes')::bigint,
  10000::bigint, 'storage limit returns pre-attempt remaining bytes'
);

-- Restore a row and counters for the K04 deletion RPC check.
update public.rooms set photo_count = 1, total_bytes = 20000000 where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
select is(
  public.delete_photo_and_update_counters(
    '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
  ), true, 'K04 deletion returns true for the owner photo'
);
select is(
  (select photo_count::text || ':' || total_bytes::text from public.rooms where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  '0:0', 'K04 deletion decrements both counters by the deleted photo values'
);

select * from finish();
rollback;
