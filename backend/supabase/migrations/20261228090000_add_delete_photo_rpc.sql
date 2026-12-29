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
  -- Serialize photo additions and deletions for this room before changing its counters.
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

revoke all on function public.delete_photo_and_update_counters(uuid, uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.delete_photo_and_update_counters(uuid, uuid, uuid)
  to service_role;
