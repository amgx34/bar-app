-- Server-only functions: take them away from the public API.
--
-- These are SECURITY DEFINER, so they skip row level security. The earlier
-- "revoke ... from public" does not remove the grants Supabase's default
-- privileges make to anon and authenticated by name, so anyone holding the
-- public key could call them (including the direct deposit writes).
--
-- The app calls every one of them with the service role, on master and on this
-- release (checked 2026-11-28), so this is safe to run before or after deploy,
-- and does not need undoing on an app rollback.
--
-- Safe to run more than once. A function that does not exist is skipped.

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
