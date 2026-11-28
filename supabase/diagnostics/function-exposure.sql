-- READ ONLY (one SELECT). Safe to paste into the live SQL editor.
-- Lists every SECURITY DEFINER function in public that the public API key
-- (anon) or any signed-in user (authenticated) can call.
--
-- After 20261128000000_revoke_definer_functions.sql, none of these seven may
-- appear: pos_apply_item_sales, inventory_apply_count, dd_commit_account,
-- dd_delete_account, rate_limit_hit, rate_limit_sweep, prune_jsonb_payloads.
--
-- Expected to remain: user_org_ids, user_role_in, is_platform_admin (access
-- rules use them; revoking them locks everyone out) and rail_demo_actor (only
-- if the optional sample bar SQL was applied). create_organization may appear:
-- nothing in the app calls it, see docs/release/2026-11-release-to-master.md.
select p.oid::regprocedure as function,
       has_function_privilege('anon', p.oid, 'execute') as anon_can_run,
       has_function_privilege('authenticated', p.oid, 'execute') as signed_in_can_run
  from pg_catalog.pg_proc p
  join pg_catalog.pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.prosecdef
   and p.prorettype <> 'pg_catalog.trigger'::regtype
   and (has_function_privilege('anon', p.oid, 'execute')
        or has_function_privilege('authenticated', p.oid, 'execute'))
 order by 1;
