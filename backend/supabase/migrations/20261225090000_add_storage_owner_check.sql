-- Keep storage.objects private from the Data API and expose only this boolean check.
create or replace function public.k02_storage_object_is_owned(
  target_bucket_id text,
  target_object_name text,
  target_user_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from storage.objects object_row
    where object_row.bucket_id = target_bucket_id
      and object_row.name = target_object_name
      and object_row.owner_id = target_user_id::text
  );
$$;

revoke all on function public.k02_storage_object_is_owned(text, text, uuid) from public, anon, authenticated;
grant execute on function public.k02_storage_object_is_owned(text, text, uuid) to service_role;
