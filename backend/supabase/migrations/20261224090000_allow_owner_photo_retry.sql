-- K02 keeps its own membership helper until T04 replaces it.
-- A02 retries the same object path with upsert=true. Restrict replacement to its owner.
drop policy if exists "Room members update own room photos" on storage.objects;
create policy "Room members update own room photos"
on storage.objects for update to authenticated
using (
  bucket_id = 'room-photos'
  and owner_id = (select auth.uid()::text)
  and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  and public.k02_is_room_member(((storage.foldername(name))[1])::uuid)
)
with check (
  bucket_id = 'room-photos'
  and owner_id = (select auth.uid()::text)
  and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  and public.k02_is_room_member(((storage.foldername(name))[1])::uuid)
);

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
