-- T02: テーブルの権限（GRANT）が方針どおりかのテスト
-- 方針：service_role は読み書き、authenticated は読むだけ、anon は何もできない
-- ローカルとクラウドで同じ状態になっていることを確認する（docs/database.md 5章）

begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(11);

-- 1. 今あるテーブル
select table_privs_are('public', 'rooms', 'service_role',
  array['SELECT', 'INSERT', 'UPDATE', 'DELETE'], 'service_role は rooms を読み書きできる');
select table_privs_are('public', 'room_members', 'service_role',
  array['SELECT', 'INSERT', 'UPDATE', 'DELETE'], 'service_role は room_members を読み書きできる');
select table_privs_are('public', 'photos', 'service_role',
  array['SELECT', 'INSERT', 'UPDATE', 'DELETE'], 'service_role は photos を読み書きできる');

select table_privs_are('public', 'rooms', 'authenticated',
  array['SELECT'], 'authenticated は rooms を読むだけ');
select table_privs_are('public', 'room_members', 'authenticated',
  array['SELECT'], 'authenticated は room_members を読むだけ');
select table_privs_are('public', 'photos', 'authenticated',
  array['SELECT'], 'authenticated は photos を読むだけ');

select table_privs_are('public', 'rooms', 'anon',
  array[]::text[], 'anon は rooms に何もできない');
select table_privs_are('public', 'room_members', 'anon',
  array[]::text[], 'anon は room_members に何もできない');
select table_privs_are('public', 'photos', 'anon',
  array[]::text[], 'anon は photos に何もできない');

-- 2. これから作るテーブルには、自動で権限が付かない
create table public._privilege_test (id int);

select table_privs_are('public', '_privilege_test', 'authenticated',
  array[]::text[], '新しいテーブルには、自動で権限が付かない');

-- 関数は PostgreSQL の決まりで、作った時点で全員（PUBLIC）が実行できる（ローカル・クラウド共通）。
-- 実行させたくない関数は、その migration で
--   revoke execute on function ... from public, anon;
--   grant execute on function ... to authenticated;
-- のように関数ごとに設定する（T04 の判定用の関数など）。
create function public._privilege_test_fn() returns int language sql as 'select 1';

select function_privs_are('public', '_privilege_test_fn', array[]::text[], 'authenticated',
  array['EXECUTE'], '新しい関数は、作った時点では全員が実行できる（必要なら関数ごとに閉める）');

select * from finish();
rollback;
