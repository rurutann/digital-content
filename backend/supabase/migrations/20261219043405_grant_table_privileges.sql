-- T02: テーブルの権限（GRANT）を明示し、ローカルとクラウドをそろえる
--
-- 背景：
--   ローカルのSupabaseは、新しいテーブル・関数に anon・authenticated・service_role の
--   権限を自動で付ける。クラウドのプロジェクトは自動では付けない。
--   そのため、ローカルでは動くのにクラウドでは「permission denied」になる。
--   この migration で、必要な権限だけを明示し、自動で付く権限は両方でなくす。
--
-- 方針（docs/database.md 5章）：
--   service_role  … Edge Function が使う。読み書きできる
--   authenticated … 匿名ユーザーを含むログイン中の端末。読むだけ（どの行が見えるかは RLS：T04・T05）
--   anon          … サインインしていない端末。何もできない
--
-- 今後テーブルを追加する migration では、必要な GRANT を必ず書くこと。
-- 関数は PostgreSQL の決まりで、作った時点で全員（PUBLIC）が実行できる（ローカル・クラウド共通）。
-- 実行させたくない関数は、その migration で revoke execute ... from public, anon; を書くこと。

-- 1. 今あるテーブル
revoke all on table public.rooms, public.room_members, public.photos
  from anon, authenticated, service_role;

grant select on table public.rooms, public.room_members, public.photos
  to authenticated;

grant select, insert, update, delete on table public.rooms, public.room_members, public.photos
  to service_role;

-- 2. これから作るテーブル・シーケンス・関数には、自動で権限を付けない
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated, service_role;

alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated, service_role;

alter default privileges for role postgres in schema public
  revoke all on functions from anon, authenticated, service_role;
