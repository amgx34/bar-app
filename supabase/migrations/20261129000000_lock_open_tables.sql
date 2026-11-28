-- Six tables had row level security off, and the public (anon) key could read
-- and write them. The server (service_role) is unaffected by this file.
-- The one signed-in read is the bank account list on the payroll screen, which
-- gets a read rule and only the columns it selects (never the encrypted numbers).
-- Safe to run more than once. Works with both the old and the new app.

begin;

alter table public.direct_deposit_accounts enable row level security;
alter table public.dd_verification_codes   enable row level security;
alter table public.dd_audit_log            enable row level security;
alter table public.audit_log               enable row level security;
alter table public.platform_admins         enable row level security;
alter table public.sales                   enable row level security;

revoke all on public.direct_deposit_accounts, public.dd_verification_codes,
  public.dd_audit_log, public.audit_log, public.platform_admins, public.sales
  from public, anon, authenticated;

grant select (id, organization_id, employee_id, account_last4, bank_name, account_type,
  deposit_type, deposit_value, priority, is_active, prenote_sent_at, created_at)
  on public.direct_deposit_accounts to authenticated;

drop policy if exists dd_accounts_member_read on public.direct_deposit_accounts;
create policy dd_accounts_member_read on public.direct_deposit_accounts
  for select to authenticated
  using (organization_id in (select public.user_org_ids()));

commit;

-- Every row should show rls = true, anon_any = false, signed_in_write = false.
select t as table_name,
  (select relrowsecurity from pg_class where oid = ('public.' || t)::regclass) as rls,
  has_table_privilege('anon', 'public.' || t, 'select,insert,update,delete') as anon_any,
  has_table_privilege('authenticated', 'public.' || t, 'insert,update,delete') as signed_in_write
from unnest(array['direct_deposit_accounts','dd_verification_codes','dd_audit_log',
  'audit_log','platform_admins','sales']) as t;
