-- K02: private bucket and room-scoped access for direct browser uploads.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('room-photos', 'room-photos', false, 20000000, array['image/jpeg', 'image/png'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Kept in this migration so K02 works before the later T04 membership migration.
create or replace function public.k02_is_room_member(target_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.room_members rm
    where rm.room_id = target_room_id
      and rm.user_id = (select auth.uid())
  );
$$;

revoke all on function public.k02_is_room_member(uuid) from public;
grant execute on function public.k02_is_room_member(uuid) to authenticated;

drop policy if exists "Room members upload room photos" on storage.objects;
create policy "Room members upload room photos"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'room-photos'
  and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  and public.k02_is_room_member(((storage.foldername(name))[1])::uuid)
);

drop policy if exists "Room members read room photos" on storage.objects;
create policy "Room members read room photos"
on storage.objects for select to authenticated
using (
  bucket_id = 'room-photos'
  and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  and public.k02_is_room_member(((storage.foldername(name))[1])::uuid)
);
