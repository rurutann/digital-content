-- K02: member and owner checks for direct Storage upload and retry.
-- Run with: npx supabase test db --workdir backend
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(9);

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'k02-member@example.test', '', now(), '{}', '{}', now(), now()),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'k02-outsider@example.test', '', now(), '{}', '{}', now(), now());

insert into public.rooms (id, expires_at)
values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', now() + interval '1 hour');
insert into public.room_members (room_id, user_id)
values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', true);
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}', true);
select ok(public.k02_is_room_member('cccccccc-cccc-4ccc-8ccc-cccccccccccc'), 'room member passes the K02 membership check');

select lives_ok(
  $$insert into storage.objects (bucket_id, name, owner_id)
    values ('room-photos', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc/11111111-1111-4111-8111-111111111111.jpg', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')$$,
  'room member can upload to the room path'
);
select lives_ok(
  $$update storage.objects set metadata = '{"retry":true}'::jsonb
    where bucket_id = 'room-photos'
      and name = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc/11111111-1111-4111-8111-111111111111.jpg'$$,
  'owner can update the object for an upsert retry'
);

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', true);
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}', true);
select ok(not public.k02_is_room_member('cccccccc-cccc-4ccc-8ccc-cccccccccccc'), 'non-member fails the K02 membership check');
select is(
  (select count(*)::int from storage.objects
    where bucket_id = 'room-photos'
      and name = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc/11111111-1111-4111-8111-111111111111.jpg'),
  0,
  'non-member cannot read another room photo'
);
select throws_ok(
  $$insert into storage.objects (bucket_id, name, owner_id)
    values ('room-photos', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc/22222222-2222-4222-8222-222222222222.jpg', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')$$,
  '42501', null,
  'non-member cannot upload to the room path'
);
update storage.objects set metadata = '{"forbidden":true}'::jsonb
where bucket_id = 'room-photos'
  and name = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc/11111111-1111-4111-8111-111111111111.jpg';
reset role;
select is(
  (select metadata->>'forbidden' from storage.objects
    where bucket_id = 'room-photos'
      and name = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc/11111111-1111-4111-8111-111111111111.jpg'),
  null,
  'non-owner cannot update another member object for retry'
);

set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select is(
  (select count(*)::int from storage.objects
    where bucket_id = 'room-photos'
      and name = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc/11111111-1111-4111-8111-111111111111.jpg'),
  0,
  'unauthenticated user cannot read a room photo'
);
select throws_ok(
  $$insert into storage.objects (bucket_id, name, owner_id)
    values ('room-photos', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc/33333333-3333-4333-8333-333333333333.jpg', null)$$,
  '42501', null,
  'unauthenticated user cannot upload a room photo'
);
reset role;

select * from finish();
rollback;
