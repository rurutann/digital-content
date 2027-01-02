-- K05: K04 が使う、写真削除と部屋カウンター更新をまとめたDB関数。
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
  -- 投稿時の上限判定と同じ部屋行をロックし、同時更新によるカウンターずれを防ぐ。
  perform 1
  from public.rooms r
  where r.id = target_room_id
  for update;

  if not found then
    return false;
  end if;

  delete from public.photos p
  where p.id = target_photo_id
    and p.room_id = target_room_id
    and p.uploader_id = target_uploader_id
  returning p.size_bytes into deleted_size_bytes;

  if not found then
    return false;
  end if;

  update public.rooms r
  set photo_count = r.photo_count - 1,
      total_bytes = r.total_bytes - deleted_size_bytes
  where r.id = target_room_id;

  return true;
end;
$$;

comment on function public.delete_photo_and_update_counters(uuid, uuid, uuid) is
  'K04/K05: 投稿者本人の写真を削除し、ルームの枚数・容量を同一トランザクションで減算する';

revoke all on function public.delete_photo_and_update_counters(uuid, uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.delete_photo_and_update_counters(uuid, uuid, uuid)
  to service_role;
