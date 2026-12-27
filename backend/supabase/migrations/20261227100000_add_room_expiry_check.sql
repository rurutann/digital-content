-- T05: 期限が過ぎた部屋は、自動削除（K06）の前でも使えないようにする
--
-- 決まり（database.md 4.1・api.md 1.4）：
--   now() <= expires_at の間だけ使える。now() > expires_at なら期限切れ。
--   判定は DB の時計（now()）で行う。端末・Edge Function の時計は使わない。
--
-- この migration でやること：
--   1. is_room_member に「期限内か」の条件を足す
--      → rooms・room_members・photos のポリシー（T04）が、期限切れの部屋を読めなくなる
--      → Storage のポリシーも、is_room_member に一本化された後は同じく拒否する（K03 と合わせて斎藤さんが切り替え）
--   2. Edge Function 用に、DB の時計で期限を判定する get_room_status を追加する
--      （_shared/auth.ts の getActiveRoom が使う）
--
-- 自動削除（K06）は service_role で動くので、RLS の影響を受けず期限切れの部屋も見える。

-- 1. 参加判定：名簿に載っている、かつ部屋が期限内
create or replace function public.is_room_member(target_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.room_members rm
    join public.rooms r on r.id = rm.room_id
    where rm.room_id = target_room_id
      and rm.user_id = (select auth.uid())
      and now() <= r.expires_at
  );
$$;

comment on function public.is_room_member(uuid) is
  'T04・T05: ログイン中のユーザーが指定した部屋の名簿に載っていて、部屋が期限内（now() <= expires_at）なら true';

-- create or replace では権限は変わらないが、念のため T04 と同じ状態にそろえる
revoke all on function public.is_room_member(uuid) from public, anon;
grant execute on function public.is_room_member(uuid) to authenticated, service_role;

-- 2. 部屋の状態（Edge Function 用）
--   部屋がなければ0行。あれば id・expires_at・is_expired（DB の時計で判定）を1行返す。
create or replace function public.get_room_status(target_room_id uuid)
returns table (id uuid, expires_at timestamptz, is_expired boolean)
language sql
stable
set search_path = ''
as $$
  select r.id, r.expires_at, now() > r.expires_at
  from public.rooms r
  where r.id = target_room_id;
$$;

comment on function public.get_room_status(uuid) is
  'T05: 部屋の期限の状態を DB の時計で返す（Edge Function の getActiveRoom 用。service_role だけ実行できる）';

revoke all on function public.get_room_status(uuid) from public, anon, authenticated;
grant execute on function public.get_room_status(uuid) to service_role;
