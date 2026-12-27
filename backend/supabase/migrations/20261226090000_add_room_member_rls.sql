-- T04: 参加者だけが、自分の部屋のデータを読めるようにする（RLS のポリシー）
--
-- 背景：
--   T01 で rooms・room_members・photos の RLS を有効にしたが、ポリシーがなかった。
--   そのため、端末（authenticated）からはどの行も読めなかった。
--
-- 方針：
--   読む（SELECT） … 名簿（room_members）に自分が載っている部屋の行だけ読める
--   書く（INSERT・UPDATE・DELETE） … 端末からは書かせない。ポリシーを作らない。
--     部屋の作成・参加・写真の登録・削除は Edge Function（service_role）が、
--     参加者か・上限内かを確かめてから行う（_shared/auth.ts）。
--   期限切れの部屋を読めなくする処理は T05 で追加する。
--
-- Storage のポリシーは今 K02 の public.k02_is_room_member を使っている。
-- 判定の中身は同じ。is_room_member へ切り替えるかは、このあと斎藤さんと相談する。

-- 1. 参加判定の関数
--   security definer：関数の中では RLS を通さずに名簿を見る。
--   こうしないと、room_members のポリシーの中で room_members を読むことになり、
--   ポリシーが自分自身を呼び続けてしまう（無限ループのエラー）。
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
    where rm.room_id = target_room_id
      and rm.user_id = (select auth.uid())
  );
$$;

comment on function public.is_room_member(uuid) is
  'T04: ログイン中のユーザーが、指定した部屋の名簿に載っていれば true';

-- 関数は作った時点で全員（PUBLIC）が実行できるので、ログイン中の端末だけに絞る
revoke all on function public.is_room_member(uuid) from public, anon;
grant execute on function public.is_room_member(uuid) to authenticated, service_role;

-- 2. 読むためのポリシー（authenticated だけ。anon はテーブルの権限がないので読めない）
drop policy if exists "Room members can read their rooms" on public.rooms;
create policy "Room members can read their rooms"
  on public.rooms
  for select
  to authenticated
  using (public.is_room_member(id));

drop policy if exists "Room members can read the member list" on public.room_members;
create policy "Room members can read the member list"
  on public.room_members
  for select
  to authenticated
  using (public.is_room_member(room_id));

drop policy if exists "Room members can read room photos" on public.photos;
create policy "Room members can read room photos"
  on public.photos
  for select
  to authenticated
  using (public.is_room_member(room_id));
