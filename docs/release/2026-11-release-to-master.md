# Release to the live site, November 2026

> **Preflight result on live (user-supplied CSV). Do these two before anything else:**
> 1. Run `supabase/migrations/20261129000000_lock_open_tables.sql`. Six tables, including direct deposit, were readable and writable with the public key.
> 2. Run `supabase/optional/remove_demo_read_only.sql`. The sample bar write block (51 triggers) is installed and should not be.
> The other pending migrations already show as present. Neither script has run on any Postgres; each runs in one transaction.


Merging into `master` deploys to your live site and live database. Do these in order, outside bar hours. Stop if a step does not match. Nothing here has been run on live.

## Steps (one page)

1. **Before photos.** On the live site, screenshot last week's Payroll page (every name and total) and the dashboard sync line.
2. **Backup.** Supabase dashboard, your live project, Database, Backups. Confirm a backup from the last 24 hours exists. If there is no backup there, stop and get one made first.
3. **Preflight.** Supabase SQL editor: paste all of `supabase/diagnostics/release-preflight.sql`, Run, download as CSV and keep it. It only reads. **Any row marked STOP: do not continue.** If a "row level security OFF" row says read or write `true`, read "Urgent, separate from this release" below.
4. **Database changes.** In the same editor, paste and run one whole file at a time, from `supabase/migrations/`, in this order. All are safe while the old app is still running, and safe to run twice.
   1. `20261125000000_employees_archived_at.sql` (recommended)
   2. `20261125000200_add_counted_cash.sql` (recommended)
   3. `20261125000300_inventory_apply_count.sql` (recommended)
   4. `20261128000000_revoke_definer_functions.sql` (**required**, security; run it last)
   - Skip unless you use the feature: `20261125000050_pos_credentials.sql` (Clover or Toast), `20261125000100_org_billing.sql` (billing).
   - **Never run** `supabase/optional/20261127000000_demo_read_only.sql`. Do not use `supabase db push` on live.
5. **Check.** Run the preflight again: no STOP, no "REQUIRED". Then run `supabase/diagnostics/function-exposure.sql`: none of the seven functions named at its top may appear.
6. **Wait 10 minutes on the old app.** The dashboard sync line must still update. If it does not, stop.
7. **Vercel settings** (Project, Settings, Environment Variables, Production). Do this before merging.
   - **`CRON_SECRET` must exist** (any long random text). New: without it the daily job is refused (email reports, alerts, cleanup).
   - Leave **unset**: `DEMO_ENABLED`, `DEMO_USER_PASSWORD`, `BILLING_ENFORCE`, `STRIPE_SECRET_KEY`, `ACCOUNT_DELETION_OPEN`, `NEXT_PUBLIC_SIGNUP_OPEN`, `WEEKLY_SUMMARY_ENABLED`.
   - Change nothing else.
8. **Supabase sign-in settings.** Authentication, URL Configuration: Site URL is your live address, and Redirect URLs allows `https://YOUR-DOMAIN/auth/callback`. **Do not change email templates.** Leave "Confirm email" as it is.
9. **Merge.** In Terminal:
   ```bash
   cd ~/bar-app
   git push origin rebuild/foundation
   gh pr create --base master --head rebuild/foundation --title "November release" --body "See docs/release/2026-11-release-to-master.md"
   ```
   Open the link it prints, press **Merge pull request** (a merge commit, not squash). Do not merge in Terminal: your folder holds about 1,700 staged files that must not go in. Before merging, note which deployment is live in Vercel, Deployments (that is your rollback target). Wait until the new one says **Ready**.
10. **Smoke test, then watch** (below).

## 10 minute smoke test on live

Use your normal owner login. Look, do not submit pay, approve, pay anyone or send a rep order.

| # | Do | Pass |
|---|---|---|
| 1 | Home page, signed out (private window) | No "Try the demo" button; "Request a demo" is there |
| 2 | Sign out, sign in with your password; open a few pages; reload | You stay signed in |
| 3 | Dashboard | Sales show; sync line is recent |
| 4 | Sales, last night | Total matches the POS Z report |
| 5 | Payroll, last week | Compare with your screenshot. Differences: see "What changes on purpose" |
| 6 | Payroll, Review; Tips; Books; Tax | Pages open, no error screen |
| 7 | Inventory, Count (do not save), Shipments, Weigh, Reps | Pages open and your items are listed |
| 8 | Settings: General, POS, Team | Open; POS shows connected |
| 9 | Manager or staff login, if you have one | Gets in and sees the usual screens |
| 10 | Wait 10 minutes, reload the dashboard | "Last checked in" is newer than the deploy |

## What to watch

- **The POS sync, tonight and tomorrow.** It posts every 5 minutes. The dashboard sync line must stay recent with no new errors. In Vercel, Logs, search `/api/2touch/ingest`: answers should be 200. Search `FAILED` for errors. No POS box update is needed for this release.
- **The daily job** at 13:00 UTC. In Vercel, Logs, `/api/cron/2touch` must answer 200. A 401 means `CRON_SECRET` is wrong or missing.
- **Stock** after the first night: counts should move as usual, not double.
- Anyone being signed out unexpectedly.

## Rollback

1. Vercel, Deployments: the previous deployment, **Instant Rollback** (or Promote). This takes about a minute.
2. Then in GitHub, open the merged pull request and press **Revert**, and merge the revert, so a later push does not bring the release back. After a rollback Vercel may stop moving the live address to new deployments until you promote one.
3. **Rolling back the app does not undo database changes. Leave them.** Every step 4 change only adds things, or closes access the old app never used. Do not drop columns or tables.
4. After rollback: employees you archived show up again, and the old per-visitor demo button returns with the old app.
5. Restoring the database backup loses everything entered since it was taken, POS sales included. Use it only for damaged data, with help.

---

## Details

### What changes on purpose

- **Tips for staff who keep their own** (tip mode "individual" or "sales share"): what they keep now comes out of the night before the pool is split, so others can get less than the old app showed. The old figures handed out more than the night held. The preflight counts these staff. A pay run submitted or approved before the release may show "changed" on Review; read the differences before approving. Run totals can differ by a cent.
- **Tax:** W-2 and 1099 lists now follow each person's classification.
- **Delete employee** is now **Archive**.
- **Sample bar** is off. **Magic link** only signs in existing accounts. Public sign-up is closed.
- **/setup** needs a signed-in, email-confirmed user, and an owner who already has a bar is sent to the dashboard (no second bar from that screen).
- Weekly owner email, billing, closing a bar, Clover and Toast stay off or unused.

### Optional database files

| File | Needed for | Without it |
|---|---|---|
| `...000000` archived_at | Archive employee | Archive shows an error; nothing else changes |
| `...000200` counted_cash | Counting the drawer | Screen says it is not switched on |
| `...000300` apply_count | Saving a count in one step | Saved row by row, undone if one fails |
| `...000050` pos_credentials | Clover, Toast | 2Touch unaffected |
| `...000100` org_billing | Billing | Nothing; the paywall is off without a Stripe key |

The older files without a date in the name, and dated files before `20261125`, are not part of this release. The preflight says if anything they create is missing.

### The sample bar (leave off)

It needs both `DEMO_ENABLED=true` and `DEMO_USER_PASSWORD` (32 or more random characters), then a redeploy. When on, the daily job creates and rewrites three `rail-demo-` bars on your live database.

Its database protection, `supabase/optional/20261127000000_demo_read_only.sql`, **is not safe to put on live yet**. It has never run on any database (no Postgres was available). It adds a check to every write in every table, including the POS sync. By reading it: any real person who is ever a member of a sample bar would be unable to save anything anywhere; and each saved row costs extra lookups, which was never timed. It refuses to run unless edited. Without it, a sample visitor can bypass the app and use Supabase directly, so do not turn the sample bar on for live.

### The daily cleanup

The daily job deletes old-style demo bars (web address starting `demo-tipsy-tavern-`) and users ending `@rail.demo` once a day old. The old app already does this; the new one additionally never touches the new sample bars. A real bar whose **name** starts "Demo Tipsy Tavern" would match, on both versions. The preflight lists every bar that would be deleted, with STOP if a real email belongs to one.

### Email templates: only after deploy, only when opening sign-up

Nothing in this release needs a template change. Before you set `NEXT_PUBLIC_SIGNUP_OPEN=true`, and only once the new app is live (the link does not exist on the old one):

- Confirm signup: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/setup`
- Magic Link: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=magiclink&next=/app/dashboard`

Staff sign-up (`/join`) uses the same "Confirm signup" email, so test it too. If you ever roll back, restore the default templates first. If you already changed them, restore the defaults before this release.

### Urgent, separate from this release

These come from the 25 November export of your database. They exist today with the old app, and this release does not change them.

- Row level security was **off** on `direct_deposit_accounts`, `dd_verification_codes`, `dd_audit_log`, `audit_log`, `platform_admins` and `sales`. If the preflight shows the public key can read or write them, outsiders may be able to reach bank-deposit records (account numbers are encrypted). Get this fixed soon. Do not just switch security on: one app screen reads `direct_deposit_accounts` as the signed-in user and needs a read rule added with it.
- A database function, `create_organization`, may let any signed-in user create a bar directly. Neither version of the app calls it.
