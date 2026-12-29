create or replace function public.delete_photo_and_update_counters(
  target_photo_id uuid,
  target_room_id uuid,
  target_uploader_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  deleted_size_bytes bigint;
begin
  -- Lock the room first so concurrent uploads/deletes update counters serially.
  perform 1
  from public.rooms
  where id = target_room_id
  for update;

  if not found then
    return false;
  end if;

  delete from public.photos
  where id = target_photo_id
    and room_id = target_room_id
    and uploader_id = target_uploader_id
  returning size_bytes into deleted_size_bytes;

  if not found then
    return false;
  end if;

  update public.rooms
  set photo_count = photo_count - 1,
      total_bytes = total_bytes - deleted_size_bytes
  where id = target_room_id;

  return true;
end;
$$;

revoke all on function public.delete_photo_and_update_counters(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.delete_photo_and_update_counters(uuid, uuid, uuid) to service_role;

create or replace function public.register_photo_and_update_counters(
  target_photo_id uuid,
  target_room_id uuid,
  target_uploader_id uuid,
  target_storage_path text,
  target_thumbnail_path text,
  target_mime_type text,
  target_size_bytes bigint
)
returns public.photos
language plpgsql
security definer
set search_path = ''
as $$
declare
  inserted_photo public.photos;
begin
  perform 1
  from public.rooms
  where id = target_room_id
  for update;

  if not found then
    raise foreign_key_violation using message = 'Room not found';
  end if;

  insert into public.photos (
    id, room_id, uploader_id, storage_path, thumbnail_path, mime_type, size_bytes
  ) values (
    target_photo_id, target_room_id, target_uploader_id, target_storage_path,
    target_thumbnail_path, target_mime_type, target_size_bytes
  )
  returning * into inserted_photo;

  update public.rooms
  set photo_count = photo_count + 1,
      total_bytes = total_bytes + target_size_bytes
  where id = target_room_id;

  return inserted_photo;
end;
$$;

revoke all on function public.register_photo_and_update_counters(uuid, uuid, uuid, text, text, text, bigint)
  from public, anon, authenticated;
grant execute on function public.register_photo_and_update_counters(uuid, uuid, uuid, text, text, text, bigint)
  to service_role;

-- Repair counters for rooms that already had photos before this function existed.
update public.rooms as room
set photo_count = counts.photo_count,
    total_bytes = counts.total_bytes
from (
  select room_id, count(*)::integer as photo_count, coalesce(sum(size_bytes), 0)::bigint as total_bytes
  from public.photos
  group by room_id
) as counts
where room.id = counts.room_id;

update public.rooms as room
set photo_count = 0,
    total_bytes = 0
where not exists (
  select 1 from public.photos where photos.room_id = room.id
);
