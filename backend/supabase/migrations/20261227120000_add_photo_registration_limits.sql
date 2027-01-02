-- K05: lock the room, check limits, insert the photo, and update counters atomically.
create or replace function public.register_photo_with_limits(
  target_photo_id uuid,
  target_room_id uuid,
  target_uploader_id uuid,
  target_storage_path text,
  target_thumbnail_path text,
  target_mime_type text,
  target_size_bytes bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  room_row public.rooms%rowtype;
  photo_row public.photos%rowtype;
begin
  select r.* into room_row
  from public.rooms r
  where r.id = target_room_id
  for update;

  if not found then
    return jsonb_build_object('status', 'ROOM_NOT_FOUND');
  end if;

  -- Retries with the same identity are idempotent and never increment counters twice.
  select p.* into photo_row
  from public.photos p
  where p.id = target_photo_id;

  if found then
    if photo_row.room_id = target_room_id
       and photo_row.uploader_id = target_uploader_id
       and photo_row.storage_path = target_storage_path then
      return jsonb_build_object('status', 'EXISTING', 'photo', to_jsonb(photo_row));
    end if;
    return jsonb_build_object('status', 'PHOTO_ID_CONFLICT');
  end if;

  if room_row.photo_count >= 100 then
    return jsonb_build_object(
      'status', 'PHOTO_LIMIT_EXCEEDED',
      'remaining_photos', greatest(0, 100 - room_row.photo_count)
    );
  end if;

  if room_row.total_bytes + target_size_bytes > 500000000 then
    return jsonb_build_object(
      'status', 'STORAGE_LIMIT_EXCEEDED',
      'remaining_bytes', greatest(0, 500000000 - room_row.total_bytes)
    );
  end if;

  insert into public.photos (id, room_id, uploader_id, storage_path, thumbnail_path, mime_type, size_bytes)
  values (target_photo_id, target_room_id, target_uploader_id, target_storage_path,
          target_thumbnail_path, target_mime_type, target_size_bytes)
  returning * into photo_row;

  update public.rooms r
  set photo_count = r.photo_count + 1,
      total_bytes = r.total_bytes + target_size_bytes
  where r.id = target_room_id;

  return jsonb_build_object('status', 'CREATED', 'photo', to_jsonb(photo_row));
end;
$$;

comment on function public.register_photo_with_limits(uuid, uuid, uuid, text, text, text, bigint) is
  'K05: atomically checks room limits, registers a photo, and increments room counters';

revoke all on function public.register_photo_with_limits(uuid, uuid, uuid, text, text, text, bigint)
  from public, anon, authenticated;
grant execute on function public.register_photo_with_limits(uuid, uuid, uuid, text, text, text, bigint)
  to service_role;
