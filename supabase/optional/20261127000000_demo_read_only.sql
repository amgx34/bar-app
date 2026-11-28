-- OPTIONAL. NOT PART OF THE RELEASE. DO NOT RUN ON LIVE.
--
-- This SQL has never run on any Postgres. It puts a trigger on EVERY public
-- table, so a mistake in it would stop real bars saving anything, including the
-- POS sync. It is only needed if the sample bar is turned on (DEMO_ENABLED).
-- Test it on a throwaway or dev project first. It lives outside
-- supabase/migrations so no "apply all migrations" step picks it up, and it
-- stops unless you change 'no' to 'yes' below.
--
-- To remove it again: select format('drop trigger rail_demo_guard on %s;',
--   tgrelid::regclass) from pg_trigger where tgname = 'rail_demo_guard';
-- then run the statements it returns.

begin;
set local rail.apply_demo_read_only = 'no';
do $$ begin
  if current_setting('rail.apply_demo_read_only', true) is distinct from 'yes' then
    raise exception 'Not applied. Read the top of this file first.';
  end if;
end $$;

-- Read-only sample bars, enforced by the database.
--
-- The app already refuses writes for the shared sample visitor
-- (lib/demo/write-guard.ts). This is the layer under it: a signed-in visitor
-- holds a real access token and can call PostgREST, RPC and Storage directly.
--
-- A write is refused when either
--   1. the signed-in user belongs to a read-only bar (so the sample visitor
--      cannot write anywhere, including another bar or a new one), or
--   2. the row belongs to a read-only bar (whoever is asking, service role too).
--
-- It goes through only when
--   a. the request's verified JWT role is service_role AND it carries the
--      x-rail-seed marker (sent only by the seed command and the daily cron).
--      The marker alone does nothing: it only tells the seed's service-role
--      writes apart from the app's service-role writes; or
--   b. there is no API request at all (SQL editor, migrations, Auth's own
--      database role cascading a user delete). API traffic always arrives as
--      the "authenticator" login or with JWT claims set.
--
-- NOT covered: the Auth API (password, email, profile, MFA, global sign out).
-- Auth writes its own tables, with one database role for admin and user calls.
--
-- Safe to run more than once. A later migration that creates a table must end
-- with: select public.rail_demo_attach();

alter table public.organizations add column if not exists is_read_only boolean not null default false;

update public.organizations set is_read_only = true
 where slug in ('rail-demo-tavern', 'rail-demo-lounge', 'rail-demo-corner') and not is_read_only;

create or replace function public.rail_demo_bypass() returns boolean
language plpgsql stable set search_path = '' as $$
declare
  claims jsonb := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
begin
  if claims is null then
    return session_user <> 'authenticator';
  end if;
  return coalesce(claims ->> 'role', '') = 'service_role'
     and coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-rail-seed', '') = '1';
end $$;

-- Is the person making this request a member of a read-only bar? Answers only
-- about the caller, so it is safe for the Storage policies to call it.
create or replace function public.rail_demo_actor() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m
      join public.organizations o on o.id = m.organization_id
     where o.is_read_only
       and m.user_id::text = nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
  )
$$;

-- Does this row belong to a read-only bar? Two tables have no organization_id
-- and inherit it from a parent.
create or replace function public.rail_demo_row_locked(p_table text, p_row jsonb) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  org text;
begin
  if p_table = 'organizations' then
    if coalesce((p_row ->> 'is_read_only')::boolean, false) then return true; end if;
    org := p_row ->> 'id';
  elsif p_table = 'weigh_report_items' then
    select w.organization_id::text into org from public.weigh_reports w
     where w.id = (p_row ->> 'weigh_report_id')::uuid;
  elsif p_table = 'pos_bundle_components' then
    select b.organization_id::text into org from public.pos_bundles b
     where b.id = (p_row ->> 'bundle_id')::uuid;
  else
    org := p_row ->> 'organization_id';
  end if;
  if org is null then return false; end if;
  return exists (select 1 from public.organizations o where o.id = org::uuid and o.is_read_only);
end $$;

-- Triggers also fire for writes made inside security definer functions and by
-- the service role, which RLS does not stop.
create or replace function public.rail_demo_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  refused boolean;
begin
  if not public.rail_demo_bypass() then
    refused := public.rail_demo_actor();
    if not refused and tg_op <> 'INSERT' then
      refused := public.rail_demo_row_locked(tg_table_name, to_jsonb(old));
    end if;
    if not refused and tg_op <> 'DELETE' then
      refused := public.rail_demo_row_locked(tg_table_name, to_jsonb(new));
    end if;
    if refused then
      raise exception 'This is the sample bar. Nothing here can be changed.' using errcode = '42501';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

-- Every public table, found at apply time: some (organizations, memberships,
-- inventory_items, usage_logs and others) were created outside this repo, and
-- the sample visitor must not write to any of them.
create or replace function public.rail_demo_attach() returns void
language plpgsql set search_path = '' as $$
declare
  t text;
begin
  for t in
    select table_name from information_schema.tables
     where table_schema = 'public' and table_type = 'BASE TABLE'
  loop
    execute format('drop trigger if exists rail_demo_guard on public.%I', t);
    execute format(
      'create trigger rail_demo_guard before insert or update or delete on public.%I for each row execute function public.rail_demo_guard()', t);
  end loop;
end $$;

select public.rail_demo_attach();

revoke execute on function public.rail_demo_bypass() from public, anon, authenticated;
revoke execute on function public.rail_demo_row_locked(text, jsonb) from public, anon, authenticated;
revoke execute on function public.rail_demo_attach() from public, anon, authenticated;
grant execute on function public.rail_demo_actor() to anon, authenticated, service_role;

-- Privileged functions that only the server calls, with the service role. The
-- earlier "revoke ... from public" does not remove a grant made to anon or
-- authenticated by name, which Supabase's default privileges do.
do $$
declare
  fn regprocedure;
begin
  for fn in
    select p.oid::regprocedure from pg_catalog.pg_proc p
      join pg_catalog.pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname in (
       'pos_apply_item_sales', 'inventory_apply_count', 'dd_commit_account', 'dd_delete_account',
       'rate_limit_hit', 'rate_limit_sweep', 'prune_jsonb_payloads')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', fn);
    execute format('grant execute on function %s to service_role', fn);
  end loop;
end $$;

-- Storage: the app uses no buckets, but a signed-in visitor can call Storage.
-- Restrictive policies are ANDed with whatever else allows the write.
do $$
begin
  if to_regclass('storage.objects') is null then return; end if;
  drop policy if exists rail_demo_no_insert on storage.objects;
  create policy rail_demo_no_insert on storage.objects as restrictive for insert to authenticated
    with check (not public.rail_demo_actor());
  drop policy if exists rail_demo_no_update on storage.objects;
  create policy rail_demo_no_update on storage.objects as restrictive for update to authenticated
    using (not public.rail_demo_actor());
  drop policy if exists rail_demo_no_delete on storage.objects;
  create policy rail_demo_no_delete on storage.objects as restrictive for delete to authenticated
    using (not public.rail_demo_actor());
exception when insufficient_privilege then
  raise warning 'Storage policies not added: add them in the dashboard (restrictive, not public.rail_demo_actor()).';
end $$;

commit;
