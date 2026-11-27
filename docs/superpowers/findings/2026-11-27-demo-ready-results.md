# Demo-ready cycle results, 2026-11-27

Branch rebuild/foundation. Nothing pushed or deployed, no migrations applied. Written from the workflow step reports (DATA, BUGS, SEC, POLISH, FIXUP, GATES) and two audits. The commands and checks under "Owner steps" were also read against the scripts and the migration file; none has been run on live. This follows `2026-11-27-universal-demo-results.md`.

## Final auditor's verdict (exact)

> READY to show an owner in a guided walkthrough (skip Tax, stay with them). I found no P0. This does not clear a public launch. Four P1s remain: (A) Tax makes a W-2 for the 1099 worker; (B) one penny mismatch in Pay remaining; (C) the three bars look like copies; (D) Velvet's figures are not believable.

The audit ran on a local production build (`next build`, `next start` on port 3001) against dev. No Vercel deployment or cold start was tested. The first audit of this cycle said NOT READY (about 28 ordinary taps showed the raw Server Components error, and two actions claimed success while changing nothing). FIXUP addressed those before the final audit.

## Open blockers

### P1 (final audit)

- **A. Tax.** Mike Santos is marked 1099 under Employees, but Generate W-2s makes 7 W-2s including his. The 1099-NEC tab lists all 7 workers, bartenders included, none preselected. The tax report's employer FICA counts 6. Seen on Tavern. Looks like product code, so real bars are likely affected (inferred).
- **B. One penny.** Tavern Nov 16 to 22: the payroll table and "still owed" say $7,441.68, the Pay remaining dialog totals $7,441.69 and its rows add to .69. Likely rounding rows versus rounding the sum (inferred, code not traced). The other 5 bar and week totals matched.
- **C. Copies.** All three bars share staff names, and in the weeks viewed most hours (Kayla 28h now and 40+12h last week; current week 66h in Tavern and Velvet). All three show a 19.2% tip rate last night and the same "Last sync: 2 Z days, 14 shifts, 38 items, 21 stock moves", although item counts are 43, 39 and 37.
- **D. Velvet Room Lounge is not believable.** YTD labor 6.8% of revenue, profit 41.5%. Wages about the same as Tavern's on about twice the sales. Last week Danny shows $121/hr and Kayla $4,027 total pay. The data step also noted high margins on Tavern (28 to 38%) and Lounge (36 to 46%), against 13 to 24% on Corner, because staff hours do not grow with sales.

### Before any public launch or live exposure

- Migration `20261127000000_demo_read_only.sql` is not applied, and its SQL has never run on any Postgres (static tests only). The final audit did not check whether it is on dev and did not try direct REST or Auth writes. See the next section.
- The Supabase Auth API stays open even after the migration.
- Possible exposure on real bars today, from migration text only, not checked on any database: the earlier `dd_commit_account`, `dd_delete_account`, `rate_limit_hit`, `rate_limit_sweep` and `prune_jsonb_payloads` migrations revoke only FROM PUBLIC. With Supabase default grants, anon may be able to call these security definer functions, including direct deposit writes. **Check live (owner step 1).**
- On dev, access rules hide `inventory_items` from signed-in reads (43 rows by service key, 0 signed in). The export now reads with the service key (owner only, filtered by org). Inference: this is why Books on dev counts supplies as beverage cost and shows $0 operating supplies; if fixed, pour cost on screen should drop about 1 point. Whether other signed-in reads are affected, and whether live is, was not checked. No policy was inspected or changed.
- After the migration is applied, the daily notification cron will still try to write alerts for the sample bars. The database will refuse them, likely showing as errors or lost alerts in the cron result. `run-daily.ts` was not changed.

### P2 and smaller (open)

- Books: Last 30d and This Month show identical cost of goods, so Tavern pour cost reads 19.8% ("strong") against 23.7%. Probably delivery timing (inferred). A one-off 70-day sweep (before the final type fixes) found pour cost 17.7 to 25.3%; on the 1st, This Month has no nights.
- Books losses show a note, not a figure: nothing found in the app writes `losses_reports`, so real bars will see "no report" too while Inventory Analytics shows spillage. Counting logged spillage in Books is a money decision for the owner.
- Payroll: Run Payroll and the Review tab open the current, unsubmitted week while the banner asks for last week's approval; last week's review is labelled "This week"; the banner shows raw dates. The spec says Velvet has an approved run (the data step saw it on Nov 9 to 15, $11,559.17); Nov 16 to 22 shows not submitted.
- Dashboard: sync line reads like technical output; Corner Pour shows 16 of 37 items below par.
- Sales: hourly charts start at 4am, so much is flat and some labels are skipped; the drawer card asks for a count, then says counting is not switched on (probably the `counted_cash` migration is not on dev); ISO dates.
- Tips: Flags mean 19.8% against Analytics 18.9% with no explanation; Flags names a sample bartender (Danny, 32%) as an anomaly; sales lack thousands separators; Well Performance shows 7 wells for a night with 2 bartenders.
- Inventory: menu price shows "-" on the Tavern rows read.
- One light contrast miss (Sales change line, 4.42) and one 13px input on Employees at 390. 44px was enforced at phone width only.
- The export README lists internal table names marked "not set up". Five `z_report_*` tables (category, department, register, server and hourly sales) do not exist on dev.
- "Make this my bar" leads to invite-only sign-up (stated plainly). A rep message tap lands on the Reps list.
- First audit only, not re-checked: Enable on this device showed nothing in headless Chrome (probably no notification permission; the server action now refuses).
- Seen, not investigated: after switching to Corner Pour the notification list appeared to still show Tavern figures; on the dev server the rep order dialog listed each item twice.
- Other errors thrown by server actions (validation, database) are still likely masked in production for real bars.
- Em dashes remain in legal pages, site metadata, the contact email subject, parsing prompts and comments.

## What a visitor can still do to the database until the migration is applied

**Through the app.** The app's guard refuses the sample visitor's writes, and every tapped write that reached the server showed "This is the sample bar. Nothing here can be changed." All six Groq request sites refuse the visitor before any provider call. One deliberate exception, please review: the guard now allows INSERT into `demo_requests` only, so "Request access" works from the sample bar (unit tested, never submitted on screen because it sends email).

**Around the app** (from code and Auth behaviour as understood; none of it was attempted):

- The `sb-<ref>-auth-token` cookie is readable by page scripts (confirmed in the browser). The anon key was not found in the JavaScript captured and nothing imports the browser client, but that is not a control: the anon key is public by design.
- With token and key a visitor can call PostgREST, RPC and Storage directly. Until the migration is applied, those writes depend only on existing row level security, which was not inspected. The functions listed above may be callable even without signing in.
- With or without the migration: change the shared account's password or email (`PUT /auth/v1/user`), change its display name, add MFA factors, or sign out globally (ends other visitors' sessions).
- Partial repair: the next demo entry resets address and password and retries once (unit tested only, never tried against dev). Seed and cron also restore the display name. MFA factors are not cleaned up. If someone else registers the sample address after it is changed away, the reset would probably fail.
- What would fully close it: never give the browser a real token for the shared account (server-held session behind an opaque Rail cookie, or a throwaway read-only identity per visitor). httpOnly alone does not help. A trigger on `auth.users` cannot tell an admin reset from a user change. Supabase's "Require current password" and "Secure email change" may narrow it (unverified).

**What the migration does:** adds `organizations.is_read_only`, marks the 3 sample bars, and puts a BEFORE INSERT/UPDATE/DELETE trigger on every public base table present at apply time. It refuses any write by a signed-in sample-bar member to any bar, and any write to a read-only bar's rows. Seed and cron pass only with a verified `service_role` JWT plus the `x-rail-seed` header; SQL with no API claims also passes. It revokes anon and authenticated EXECUTE on seven server-only functions and adds restrictive Storage policies (if permission is denied it only warns). A later migration that creates a table must call `rail_demo_attach()`.

## Owner steps, in order (never an agent on live)

### 1. Check live exposure now (read only, live SQL editor)

```sql
select p.oid::regprocedure as fn,
       has_function_privilege('anon', p.oid, 'execute') as anon,
       has_function_privilege('authenticated', p.oid, 'execute') as authed
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.proname in ('pos_apply_item_sales','inventory_apply_count',
   'dd_commit_account','dd_delete_account','rate_limit_hit','rate_limit_sweep','prune_jsonb_payloads');
```

Any `true` means that function is callable with the public key.

### 2. Migration on dev, then test it

Run the whole of `supabase/migrations/20261127000000_demo_read_only.sql` in the **dev** SQL editor (safe to re-run by design, untested). Read any warning about Storage policies. Then run `npm run demo:seed` twice: it must succeed with no error lines, which also tests that the seed bypass reads `request.headers` on Supabase.

### 3. How to verify the trigger (dev first, repeat on live)

a. Every public table has it. Expect **no rows**:

```sql
select table_name from information_schema.tables t
 where table_schema = 'public' and table_type = 'BASE TABLE'
   and not exists (select 1 from pg_trigger g
     where g.tgrelid = format('public.%I', t.table_name)::regclass and g.tgname = 'rail_demo_guard');
```

b. Re-run the query from step 1: every value `false`.

c. Storage, expect 3 rows:

```sql
select policyname from pg_policies where schemaname = 'storage' and policyname like 'rail_demo_no_%';
```

d. It refuses (needs the seeded bar). Expect the error "This is the sample bar. Nothing here can be changed." If it reports a successful update instead, the guard is not working. This simulation was derived from the function code and has not been run.

```sql
begin;
select set_config('request.jwt.claims', json_build_object('role','authenticated','sub',
  (select m.user_id from public.memberships m join public.organizations o on o.id = m.organization_id
    where o.slug = 'rail-demo-tavern' limit 1))::text, true);
update public.organizations set slug = slug where slug = 'rail-demo-tavern';
rollback;
```

A plain write in the SQL editor passes on purpose, so it proves nothing.

e. The real test: with the sample visitor's access token and the anon key, try a write through PostgREST, one of the RPCs and a Storage upload. All must be refused. Then check that Try the demo still works and that a normal bar can still save.

### 4. Migration on live

Only after 2 and 3 pass on dev. Run the same single file in the live SQL editor (the migration folder is not a full schema, so do not push the whole set). Repeat 3a to 3c. Repeat 3d and 3e after step 6. Live also needs every table and column the seed writes, including `pos_item_sales` and its columns; whether live has them is unchecked. The older steps in the earlier results files were not re-checked, including confirming the `getCurrentOrg` `user_id` filter on live before deploying.

### 5. Env vars (Vercel production)

| Variable | What to do |
|---|---|
| `DEMO_USER_PASSWORD` | Set, random, 32+ characters, same value as in the seed terminal. If unset when the cron first creates the user, the password is random. |
| `DEMO_USER_EMAIL` | Leave unset (the seed uses `shared-visitor@demo.example`). |
| `CRON_SECRET` | Must be set for the daily refresh. |
| `SUPPORT_EMAIL` | Optional; set and redeploy, otherwise users see the gmail address. |
| `NEXT_PUBLIC_SIGNUP_OPEN` | Leave unset: sign-up stays invite only. |

The daily cron calls the same refresh, so once deployed it creates or rewrites the `rail-demo-` bars even if you never run the seed. The cron has a 20 s limit, now writes more rows and runs the bars in parallel; that path was not run or timed.

### 6. Seed live, dry run first (zsh)

The scripts also load `.env.development.local`; values already in the shell win, so set all three.

```bash
cd /Users/xavierdichiara/bar-app
read "NEXT_PUBLIC_SUPABASE_URL?Live Supabase URL: "
read -s "SUPABASE_SERVICE_ROLE_KEY?Live service role key: "; echo
read -s "DEMO_USER_PASSWORD?Demo password (same as on Vercel): "; echo
export NEXT_PUBLIC_SUPABASE_URL SUPABASE_SERVICE_ROLE_KEY DEMO_USER_PASSWORD
npm run demo:seed -- --dry-run --allow-remote   # lists planned rows only; touches no database
npm run demo:seed -- --allow-remote
```

`--allow-remote` switches off the dev-only check completely: check the URL. The seed is not one transaction; if it fails part way, rerun it. Then deploy (your decision) and try the button once.

### 7. Retire old demo orgs, dry run first, only after the new demo works

```bash
npm run demo:retire -- --allow-remote            # dry run: reads, deletes nothing
```

Check `mode` says DRY RUN and compare `orgsToDelete`, `usersToDelete`, `protectedOrgsSkipped` and the totals with what you expect (an earlier read counted 3 demo orgs of 9 and 1 demo user on live; that may have changed). It prints counts, not names. Deleting cannot be undone.

```bash
npm run demo:retire -- --apply --allow-remote
unset NEXT_PUBLIC_SUPABASE_URL SUPABASE_SERVICE_ROLE_KEY DEMO_USER_PASSWORD
```

## Safe to show

Updated script: `docs/demo/bar-owner-walkthrough.md`. "Safe" means no known blocker on what is listed, not fully tested. Stay with the owner.

- Landing page, Try the demo (2.6 s first time, 1.7 s re-entry, local production server; the 1.5 s target was not worked on).
- Dashboard; Sales Day, Week, Month (Tonight shows a calm empty state).
- Payroll week; Review opened from the banner or dashboard link; Tavern pending run.
- Books on Tavern or Corner Pour, This Month.
- Inventory list, Count (Save is refused calmly), the saved weigh report, Reps and order form.
- Tips Analytics and Totals; the bar switcher (full name shows at 390); phone layout, notification panel, More drawer.

## Avoid

- Tax, entirely.
- Pay remaining on Tavern Nov 16 to 22.
- Velvet Room Lounge payroll and Books; comparing staff or sync lines across bars.
- Switching Books to Last 30d.
- Tips Flags and Well Performance.
- Submitting Request access or the contact form (sends real email).
- Not tapped by the final audit: Z report Parse, AI or data file uploads, Toast and Clover connect, POS sender Update, item exclude, push enable, notification delete, accepting Set all tips, Add employee past the role check, staff join, W-2 and 1099 print, payroll CSV, NACHA.
- Promising Clover or Toast (never tried on a real account), direct deposit, a price, or open sign-up.
- Giving the link to the public, or opening it on live, before the migration is verified and the Auth risk is accepted or closed.

## What this cycle changed

| Step | Change | Commits |
|---|---|---|
| DATA | Pay-run snapshots come from the app's own pay-run code (builder moved to `lib/payroll/freeze-run.ts`, compute logic unchanged); every night from the first of the month two months back has a report; item sales add to each Z total to the cent; POS stock usage for the last 7 nights only; deliveries and expenses fill Books; POS shows connected (`pos_config.sample`; the Settings status line now also reads connected for real 2Touch bars with a token); visitor shows as Sam Parker; sample bars open seven nights | e772ff1, a38d282 |
| BUGS | Count Matches, name-only Add item, no-report tie-out, empty export, billing log, delivery date labels, More drawer focus | b412050, 0897c2d |
| SEC | Read-only migration (written only), self-healing entry, AI refusal, refusals returned as values | 7ad3312, a27360f |
| POLISH | Light contrast, em dashes on sample screens, phone header and notification panel, 44px at phone width, honest closed sign-up | 1b3f18e, 90c836e, 2a04ef5 |
| FIXUP | Calm refusal on every non-read server action (named exceptions) including Connect Toast, two false successes fixed for all bars, Sales opens on last night, dated payroll notification link, Books loss note, full reload on bar switch, `demo_requests` insert allowed | 64fc91d, 49e5c6f, bd6e6a3, 0304aa5, ee9bc5b, 569040c |

Tests: DATA replaced three old demo-data assertions that contradicted its task (14-night window, Tuesdays closed, hand-built snapshot). POLISH changed punctuation in one label expectation in `lib/payroll/tip-pool.test.ts`. SEC and FIXUP corrected only their own new tests. No money test failed.

## Gates (GATES step, HEAD 569040c)

- typecheck pass; `npm test` 138 files, 2005 tests pass; audit:scope 276 chains, 29 justified, 0 unscoped.
- lint 42 problems (12 errors, 30 warnings), the known baseline.
- build exit 0 with dev Supabase variables exported and confirmed different from live. Some non-Supabase keys exist only in `.env.local`, so Next would still have loaded them in that build (DD_ENCRYPTION_KEY, TWOTOUCH_INGEST_SECRET, CLOVER_REDIRECT_URI, CLOVER_SANDBOX, the two VAPID names, the four AGENT_ names).
- audit:tokens fails on the 2 known light pairs only (border-strong and input on background).
- 47 migration files, none empty. Staged `graphify-out/` and `native/` files untouched.

## Final audit scores (40-point steps, one auditor, not comparable with J1 to J14)

Overall 33. Landing 37, Dashboard 34, Sales 35, Payroll week 32, Inventory 35, Weigh 34, Reps 35, Tips 31, Switcher 29, Review 34, Books 32, Count and writes 36, Tax 22, Settings, export and phone 34. It ran 252 page loads (21 routes, 3 bars, 390 and 1440, light and dark) with no error screen; the only HTTP errors were the intended 404 page (local Vercel insights 404s filtered). Passed: Sales Week against daily Z totals and Sales Month against Books on all three bars; payroll week against Review for the current week on all three; Tavern tips, wages and tax revenue ties.

## Disclosures

- The first audit's Connect Toast tap with dummy IDs appears (judged from the reply) to have made a real login request to Toast. FIXUP then added the sample-bar refusal; its unit test shows it returns before any org or database access.
- `.env.local` was read locally in FIXUP and the audits for key names and comparisons. No step reported querying or writing the live project. The earlier cycle's live read is disclosed in the previous results file.
- Database writes were to dev: the sample seed and sample-bar entry and use. BUGS also ran read-only diagnosis queries on dev.

## Not done or not verified

- Migration never run; direct REST, Auth, RPC and Storage writes never tried; self-heal never tried against dev.
- Vercel, cold start, BotID, cron refresh, phone Safari or a real device: untested.
- No full axe, screen reader or keyboard pass; the final audit's layout and contrast results are automated, skip inline links and chart graphics, and few screenshots were viewed.
- Writes driven mainly on Tavern at 1440; Velvet manager writes not tapped. Notification links unverified by the final audit.
- Staff `/me`, join, accountant view, paywall and setup not walked.
- Seed idempotence after the DATA change: SEC ran it twice with no errors; row counts were not compared.
- The dev server on localhost:3000 was not running at the end.
