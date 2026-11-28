-- RELEASE PREFLIGHT. READ ONLY: one SELECT, no writes. Paste the whole file
-- into the LIVE Supabase SQL editor, run it, and download the result as CSV.
-- See docs/release/2026-11-release-to-master.md for what to do with it.
--
-- status:
--   ok       nothing to do
--   missing  not there yet; "detail" names the migration and says if it is needed
--   STOP     do not release until this is understood
--   look     read the detail; it is information, not a failure
with
-- Every existing table and column this release reads or writes (taken from the
-- code on 2026-11-28). New ones are listed separately below.
base(tbl, cols) as (values
    ('bar_messages', 'ai_breakdown body created_at gmail_message_id id is_read message_status message_type organization_id read_at related_order_id request_type requested_amount sender_email sender_name subject'),
    ('dd_audit_log', 'action after_state employee_id organization_id'),
    ('dd_verification_codes', 'action attempts code_hash code_salt created_at employee_id expires_at id intent_encrypted is_used organization_id phone_last4'),
    ('demo_requests', 'attribution business_name email inquiry_type message name num_locations phone preferred_date status'),
    ('direct_deposit_accounts', 'account_encrypted account_last4 account_type bank_name created_at deposit_type deposit_value employee_id id is_active organization_id prenote_sent_at priority routing_encrypted'),
    ('employee_accounts', 'claimed_name decided_at decided_by employee_id id organization_id requested_at status user_id'),
    ('employee_shifts', 'employee_id hours_source id is_opener organization_id overtime_hours regular_hours shift_date updated_at'),
    ('employees', 'hourly_rate id name organization_id pay_type role tax_classification tip_mode'),
    ('inventory_categories', 'cost_type default_pour_oz id name organization_id'),
    ('inventory_items', 'bottle_size_ml category_id cost_price current_stock id is_active name organization_id par_level pour_size_oz rep_id sale_price sku unit units_per_pack'),
    ('inventory_shipments', 'created_by deposits freight id invoice_date invoice_number invoice_total notes organization_id other_charges received_date rep_id source tax vendor_name voided_at voided_by'),
    ('losses_reports', 'comps_amount discounts_amount organization_id report_date spills_amount voids_amount'),
    ('memberships', 'created_at organization_id role user_id'),
    ('notification_preferences', 'event_type muted organization_id updated_at user_id'),
    ('notifications', 'body created_at dedupe_key event_type id is_read link organization_id payload pushed_at read_at title user_id'),
    ('operating_expenses', 'amount category created_by description expense_date id is_recurring notes organization_id recurring_until'),
    ('organizations', 'bar_address bar_phone bar_settings bar_type created_at id name pos_config pos_provider slug staff_join_code'),
    ('payroll_adjustments', 'amount counterparty_employee_id created_at created_by employee_id hours_after hours_before id kind organization_id reason shift_date'),
    ('payroll_payouts', 'amount_paid covers_days employee_id id idempotency_key marked_by method organization_id paid_at period_end period_start'),
    ('payroll_runs', 'id organization_id override_reason period_end period_start review_note reviewed_at reviewed_by snapshot status submitted_at submitted_by'),
    ('pos_bundle_components', 'bundle_id inventory_item_id quantity unit'),
    ('pos_bundles', 'id is_active item_name match_key organization_id updated_at'),
    ('pos_excluded_items', 'created_at id item_name match_key organization_id reason'),
    ('pos_hourly_sales', 'business_date hour net_sales organization_id ticket_count tips updated_at'),
    ('pos_item_sales', 'base_match_key category_name is_bundle item_name match_key net_sales organization_id qty_sold sale_date size_token updated_at'),
    ('pos_server_sales', 'business_date net_sales organization_id server_name ticket_count tips updated_at'),
    ('pos_size_tokens', 'label mixer multiplier organization_id token'),
    ('push_subscriptions', 'auth created_at endpoint id last_seen_at organization_id p256dh user_agent user_id'),
    ('rep_orders', 'created_at delivery_date id items notes organization_id po_number rep_id send_email send_sms status'),
    ('reps', 'company created_at email id is_active name notes organization_id phone'),
    ('terms_acceptances', 'id ip_address organization_id terms_version user_agent user_id'),
    ('usage_logs', 'id item_id logged_at note organization_id quantity reason shipment_id unit_cost'),
    ('weigh_report_items', 'bottle_size_ml closing_level cost_price full_bottles_opened id inventory_item_id item_name notes opening_level pour_size_oz weigh_report_id'),
    ('weigh_reports', 'created_at id notes organization_id report_date shift'),
    ('z_report_days', 'card_sales cash_sales cash_tips cash_tips_source cc_tips id organization_id report_date total_sales updated_at'),
    ('z_report_server_tips', 'employee_name organization_id report_date tips_paid_out total_sales')
),
base_cols as (
  select tbl, unnest(string_to_array(cols, ' ')) as col from base
),
have as (
  select table_name::text as tbl, column_name::text as col
    from information_schema.columns where table_schema = 'public'
),
gone as (
  select b.tbl || '.' || b.col as name from base_cols b
   where not exists (select 1 from have h where h.tbl = b.tbl and h.col = b.col)
),
fn as (
  select p.proname::text as name, p.prosecdef,
         has_function_privilege('anon', p.oid, 'execute') as anon,
         has_function_privilege('authenticated', p.oid, 'execute') as authed
    from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
),
report(section, item, status, detail) as (

  select '1 existing schema', 'tables and columns the app already relies on', 'ok',
         (select count(*) from base_cols)::text || ' columns all present'
   where not exists (select 1 from gone)
  union all
  select '1 existing schema', name, 'STOP', 'the release expects this and it is not on this database' from gone

  union all
  select '1 existing schema', 'function ' || f.name,
         case when exists (select 1 from fn where fn.name = f.name) then 'ok' else f.if_missing end,
         f.why
    from (values
      ('pos_apply_item_sales', 'STOP', 'POS sync stock depletion (also used by master)'),
      ('dd_commit_account',    'look', 'direct deposit save (also used by master)'),
      ('dd_delete_account',    'look', 'direct deposit removal (also used by master)'),
      ('rate_limit_hit',       'look', 'sign-in rate limit; the app allows the request if missing'),
      ('rate_limit_sweep',     'look', 'daily cleanup'),
      ('prune_jsonb_payloads', 'look', 'daily cleanup'),
      ('user_org_ids',         'STOP', 'access rules use it'),
      ('user_role_in',         'STOP', 'access rules use it')
    ) f(name, if_missing, why)

  union all
  select '1 existing schema', 'usage_reason value ' || v,
         case when exists (select 1 from pg_catalog.pg_enum e join pg_catalog.pg_type t on t.oid = e.enumtypid
                            where t.typname = 'usage_reason' and e.enumlabel = v) then 'ok' else 'STOP' end,
         'stock history'
    from unnest(array['delivery', 'recount', 'pos_sale', 'pos_reversal']) v

  union all
  select '1 existing schema', 'read rule on ' || t,
         case when exists (select 1 from pg_catalog.pg_policies p
                            where p.schemaname = 'public' and p.tablename = t and p.cmd in ('SELECT', 'ALL'))
              then 'ok' else 'STOP' end,
         'signed-in screens read this table directly'
    from unnest(array['memberships', 'organizations', 'employees', 'employee_shifts', 'z_report_days',
      'usage_logs', 'inventory_categories', 'payroll_runs', 'payroll_payouts', 'terms_acceptances']) t

  union all
  select '2 new in this release', x.item, case when x.present then 'ok' else 'missing' end, x.detail
    from (values
      ('employees.archived_at',
        exists (select 1 from have where tbl = 'employees' and col = 'archived_at'),
        'RECOMMENDED 20261125000000. Without it Archive employee fails; everything else works.'),
      ('z_report_days.counted_cash',
        exists (select 1 from have where tbl = 'z_report_days' and col = 'counted_cash'),
        'RECOMMENDED 20261125000200. Without it the drawer count says it is not switched on.'),
      ('function inventory_apply_count',
        exists (select 1 from fn where name = 'inventory_apply_count'),
        'RECOMMENDED 20261125000300. Without it a stock count saves row by row.'),
      ('table pos_credentials',
        to_regclass('public.pos_credentials') is not null,
        'OPTIONAL 20261125000050. Clover and Toast only. 2Touch does not use it.'),
      ('table org_billing',
        to_regclass('public.org_billing') is not null,
        'OPTIONAL 20261125000100. Billing only.'),
      ('table stripe_events',
        to_regclass('public.stripe_events') is not null,
        'OPTIONAL 20261125000100. Billing only.'),
      ('policy org_billing_member_read',
        exists (select 1 from pg_catalog.pg_policies where schemaname = 'public' and policyname = 'org_billing_member_read'),
        'OPTIONAL 20261125000100. Billing only.')
    ) x(item, present, detail)

  union all
  select '3 security', 'public API can run ' || name,
         'missing', 'REQUIRED: run 20261128000000_revoke_definer_functions.sql'
    from fn
   where (anon or authed) and name in ('pos_apply_item_sales', 'inventory_apply_count', 'dd_commit_account',
     'dd_delete_account', 'rate_limit_hit', 'rate_limit_sweep', 'prune_jsonb_payloads')
  union all
  select '3 security', 'server-only functions closed to the public API', 'ok', ''
   where not exists (select 1 from fn where (anon or authed) and name in ('pos_apply_item_sales',
     'inventory_apply_count', 'dd_commit_account', 'dd_delete_account', 'rate_limit_hit', 'rate_limit_sweep', 'prune_jsonb_payloads'))
  union all
  select '3 security', 'other security definer function callable: ' || name, 'look',
         case when name in ('user_org_ids', 'user_role_in', 'is_platform_admin')
              then 'expected: access rules need it. Do not revoke.'
              else 'not changed by this release' end
    from fn
   where prosecdef and (anon or authed) and name not in ('pos_apply_item_sales', 'inventory_apply_count',
     'dd_commit_account', 'dd_delete_account', 'rate_limit_hit', 'rate_limit_sweep', 'prune_jsonb_payloads')
  union all
  select '3 security', 'table with row level security OFF: ' || c.relname, 'look',
         'public key can read: ' || has_table_privilege('anon', c.oid, 'select')::text
         || ', write: ' || (has_table_privilege('anon', c.oid, 'insert') or has_table_privilege('anon', c.oid, 'update')
                            or has_table_privilege('anon', c.oid, 'delete'))::text
         || '. Same under the old app. If either is true, treat as urgent.'
    from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity

  union all
  select '4 sample bar', 'rail_demo_guard triggers (optional demo SQL)',
         case when count(*) = 0 then 'ok' else 'STOP' end,
         count(*)::text || ' installed. This release expects none.'
    from pg_catalog.pg_trigger where tgname = 'rail_demo_guard'
  union all
  select '4 sample bar', 'organizations.is_read_only', 'look',
         case when exists (select 1 from have where tbl = 'organizations' and col = 'is_read_only')
              then 'present' else 'absent (expected)' end

  union all
  -- The daily job deletes these once they are a day old, on the old app and the new one.
  select '5 data', 'WILL BE DELETED by the daily job: bar "' || o.name || '" (' || o.slug || ')',
         case when exists (select 1 from public.memberships m join auth.users u on u.id = m.user_id
                            where m.organization_id = o.id and coalesce(u.email, '') not like '%@rail.demo')
              then 'STOP' else 'look' end,
         'STOP means someone with a real email belongs to it'
    from public.organizations o where o.slug like 'demo-tipsy-tavern-%'
  union all
  select '5 data', 'slug reserved for the sample bar: ' || slug, 'look',
         'only rewritten if the sample bar is turned on. It must not be a real bar.'
    from public.organizations where slug like 'rail-demo-%'
  union all
  select '5 data', 'bar "' || name || '"', 'look',
         'pos=' || coalesce(pos_provider, 'none')
         || ' last_sync_at=' || coalesce(pos_config ->> 'last_sync_at', 'never')
         || ' agent=' || coalesce(pos_config ->> 'agent_version', 'unknown')
         || ' own token=' || case when pos_config ->> 'agent_token' is null then 'no' else 'yes' end
    from public.organizations
   where slug not like 'demo-tipsy-tavern-%' and slug not like 'rail-demo-%'
  union all
  select '5 data', 'staff who keep their own tips (individual or sales share)', 'look',
         count(*)::text || ' active in the staff list. If above 0, tip amounts differ from the old app (see the release guide).'
    from public.employees where tip_mode in ('individual', 'sales_pct')
  union all
  select '5 data', 'pay runs waiting for approval', 'look', count(*)::text
    from public.payroll_runs where status = 'pending_approval'
)
select section, item, status, detail
  from report
 order by case status when 'STOP' then 0 when 'missing' then 1 else 2 end, section, item;
