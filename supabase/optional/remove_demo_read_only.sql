-- Removes the sample bar write block (20261127000000_demo_read_only.sql).
-- Leaves organizations.is_read_only in place (harmless) and leaves the
-- server-only function revokes in place (wanted).
-- Safe to run more than once.

begin;

do $$
declare r record;
begin
  for r in select tgrelid::regclass as tbl from pg_trigger
            where tgname = 'rail_demo_guard' and not tgisinternal
  loop
    execute format('drop trigger rail_demo_guard on %s', r.tbl);
  end loop;
end $$;

do $$ begin
  if to_regclass('storage.objects') is null then return; end if;
  drop policy if exists rail_demo_no_insert on storage.objects;
  drop policy if exists rail_demo_no_update on storage.objects;
  drop policy if exists rail_demo_no_delete on storage.objects;
end $$;

drop function if exists public.rail_demo_guard();
drop function if exists public.rail_demo_attach();
drop function if exists public.rail_demo_row_locked(text, jsonb);
drop function if exists public.rail_demo_bypass();
drop function if exists public.rail_demo_actor();

commit;

-- Should return 0.
select count(*) as guard_triggers_left from pg_trigger
 where tgname = 'rail_demo_guard' and not tgisinternal;
