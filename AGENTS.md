<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Rail — bar management SaaS

Multi-tenant Next.js 16 + Supabase app for bars: inventory, payroll, tips, Z reports.
One org = one bar; users join orgs via a `memberships` table.

## Commands

```bash
npm run dev          # next dev
npm run build        # next build
npm run lint         # eslint
npm run typecheck    # next typegen, then tsc --noEmit. A bare tsc reads .next/types,
                     # which only a build or typegen refreshes, so it fails on pages
                     # deleted since the last build.
npm test             # vitest, unit tests for the pure money functions in lib/
                     # Always via npm: a bare `npx vitest` from a lowercase `c:\` shell
                     # (VS Code's default) fails every file. See scripts/dev/run-vitest.mjs.
```

Sibling codebases have their own toolchains:
- `2touch-agent-dotnet/` — .NET 9 Windows Service. `dotnet publish -c Release -r win-x64 --self-contained`. See its README.
- `direct-deposit-service/` — FastAPI. `pip install -r requirements.txt`, `pytest`.
- `2touch-agent/` — legacy Node agent, superseded by the .NET one.

## Data access — read this before writing a query

**`createAdminClient()` uses the service-role key and bypasses RLS.** It is used in
~25 files under `app/` and `lib/`. Every query through it MUST filter
`.eq('organization_id', org.id)` by hand — a missing filter silently returns other
bars' data.

`npm run audit:scope` enforces this and exits non-zero on a violation. Where the
filter genuinely does not belong — a mutation guarded by an earlier scoped
lookup, or a cron job that routes across orgs — justify it in place:

```ts
// admin-scope-ok: `item` was fetched above with .eq('organization_id', org.id)
// and the function throws when it is missing, so this id is always in-org.
```

Tables that inherit tenancy through a parent (`weigh_report_items` →
`weigh_reports`) have no `organization_id` of their own. Verify the parent before
mutating; see `assertItemInOrg` in `app/(app)/app/inventory/weigh/actions.ts`.

**A delivery's cost is recorded, not inferred.** `usage_logs.unit_cost` is what the
invoice charged, in stock units; `shipment_id` links the movement to its
`inventory_shipments` document. Both are NULL for every delivery recorded before
shipments existed, and the books fall back to `inventory_items.cost_price` for
those — which is why editing an item's cost used to restate past months. Anything
valuing a purchase must read `unit_cost ?? cost_price`, never `cost_price` alone.
Invoice-level freight and tax are allocated across a shipment's own lines by
share of value (`lib/inventory/shipments.ts`); deposits are recorded but are not
a cost of sale.

`usage_logs.logged_at` and `inventory_shipments.invoice_date` are **different
clocks**, and nothing copies one into the other: `logged_at` is when the row was
inserted, `invoice_date` is the date printed on the paper, typed in by a person
or read by the AI. Confusing them has produced a real bug three times on this
branch — the books once counted a shipment's freight in a month its lines never
appeared in, landing the charge in no month at all; the inventory dashboard once
matched a shipment to a delivery day and so almost never matched, because entry
is rarely same-day. The fix both times, and the general rule: two tables related
by a foreign key are joined on the key, never on a date that happens to look
similar.

- `lib/supabase/server.ts` → `createClient()`: cookie-scoped, RLS applies. Prefer this.
- `lib/supabase/admin.ts` → `createAdminClient()`: service role, RLS off. Scope manually.
- `lib/supabase/browser.ts`: client components.

Server pages start with `const { org, role } = await getCurrentOrg()` (`lib/org.ts`).
It redirects to `/login` or `/setup`, and resolves the active org from the
`current_org_id` cookie. Role gates live in `lib/permissions.tsx`.

## Conventions

- Auth gate is `proxy.ts` at the root, not `middleware.ts` — it redirects unauthenticated
  `/app/*` requests to `/login`.
- `components/ui` is **Base UI** (`@base-ui/react`), not Radix. No `asChild`; use `render`
  and controlled dialogs. Only `components/ui/form.tsx` still imports Radix.
- Route groups: `app/(app)/` is authed (its layout sets `robots: noindex`),
  `app/(auth)/` is login, `app/_components/landing/` is the public marketing site.
- Page-local components live in `_components/` next to the page.
- Migrations in `supabase/migrations/`. Note: the base org/membership tables were created
  outside this repo, so the migration set is not a full schema.

## Integrations

- `POST /api/2touch/ingest` — POS agents push Z/EW/Item-Audit data. Auth is
  **HMAC-SHA256 over the raw request body** in `X-Rail-Signature`, keyed by that org's
  own `pos_config.agent_token`. Per-org secret, never a shared one.
- `GET /api/cron/2touch` — Vercel Cron (`vercel.json`, daily 13:00 UTC) email fallback
  for bars not running the agent. Gated on `CRON_SECRET`.
- `GET /api/agent/manifest` — what version of the POS agent is current. Read by
  `rail-update.exe` **when that updater runs**, which is not the same as polling:
  see below. Unauthenticated by design.

**A sync that moved nothing is not a healthy sync.** The agent catches a failing
feed per-feed so one broken mapping cannot cost the bar its other three — but it
used to then push an empty array, and the route recorded that as a clean
`last_sync_at` with no errors. One bar ran a month that way: green strip, current
agent version, and no sales since August. Three things keep it visible now, and
all three are load-bearing:

- `SyncService` collects feed failures, logs them at **Error**, returns
  `SyncResult.Ok = false`, and sends them as `payload.agentErrors`, which the
  ingest folds into `last_sync_errors` prefixed `agent:`. The agent's own log is
  the Windows Event Log on a box behind a bar — not a channel anyone reads.
- `assessSyncHealth` has a `no-data` status for "checked in on time, reported no
  errors, brought nothing back". It warns in amber rather than alarming, because
  a bar closed for two days is genuinely indistinguishable from a dead feed here.
  An **absent** `last_sync_summary` means "cannot say", never "moved nothing" —
  old agents must not light up every dashboard.
- `appsettings.json` sets `Logging:EventLog:LogLevel`. Microsoft's EventLog
  provider caps itself at Warning regardless of `LogLevel:Default`, because that
  rule is per-provider. Left alone, every `✓ Sync complete — Z:2 EW:16` the agent
  writes is discarded, and the Application log shows only the Start/Stop entries
  `ServiceBase.AutoLog` writes directly — which are not ours and pass through no
  filter, so their presence proves nothing about the agent.

**`pos_config` is one JSON blob with two writers per request, and the second one
wins.** The ingest records the agent's version right after authentication and the
sync outcome at the end. Both build the whole column with a spread, so a writer
handed the copy read at the top of the request puts every earlier field back the
way it was — `recordSyncOutcome` silently reverted the `agent_version`
`recordAgentVersion` had just stored. The bar showed 1.2.0 for a month with a
1.4.0 agent checking in every five minutes, and it was self-perpetuating: each
sync saw a difference, wrote the new version, and undid it again. Nothing looked
wrong, because everything else about the sync worked.

Each writer now returns the state it stored and the route threads that forward,
so the next write builds on the last. The builders live in `lib/pos/pos-config.ts`,
pure and tested, and `pos-config.test.ts` pins the ordering in both directions.
Any future writer of this column must take the latest config and return what it
wrote — never spread whatever was read first.

**`rail-update.exe` replaces the binary and nothing else.** The schema mapping
lives in each box's `appsettings.local.json`, so a feed added in a new release
reaches an existing bar only through `ProfileMigration`, which recognises a
wizard-written 2Touch config by the exact text of its Z source. It matches **two**
eras — the pre-1.0.0 four-column source, and the current six-column one, which has
been byte-identical since 1.0.2 and so is also what every 1.1.x–1.2.x box carries.
Boxes in that second range matched nothing for a release and reported no hourly or
per-server trade, permanently. A migration may fill a blank feed; it may never
replace a non-empty one, which is somebody's answer.

**Nothing on a POS box checks for a new release on its own.** The service carries
no update logic at all, and `rail-update.exe` reads the manifest only in the
moment someone runs it. Publishing a release — bumping `AGENT_LATEST_VERSION`,
`AGENT_DOWNLOAD_URL` and `AGENT_SHA256` on Vercel — makes it *available*; it does
not move a single box. A bar sat on 1.2.0 for the whole of 1.3.x and 1.4.0 that
way, green strip and all, syncing in every five minutes and missing the very
release that would have fixed its own feed mapping, because the only thing that
could have pulled it was a trip to the bar nobody made. The dashboard cannot show
this: a box that is behind looks identical to a box that is current, since being
behind is not an error and the agent never knew there was anything to report.

What closes the gap is a Scheduled Task, registered by `ScheduledTask` in
`Setup/ScheduledTask.cs` — daily at 03:30 as SYSTEM, running `rail-update.exe
--yes`. The setup wizard registers it on every install and the uninstaller
removes it; `rail-update.exe --install-task` does it on a box installed before
this existed, which is the only way those boxes ever get it. Registration is a
deliberate act rather than something the agent arranges for itself: an unattended
binary swap is safe here only because `Updater.ApplyAsync` verifies the checksum
before touching anything, keeps the old exe as `.bak`, and rolls back a build
that will not start — but it is still a swap. The argument vector handed to
`schtasks.exe` is pure and tested (`ScheduledTaskTests`) for the same reason
`ServiceControl.Install` encodes `sc.exe`'s `key= value` quirk: a task built with
an unquoted path or a locale-formatted `/ST` registers cleanly and then never
runs, which is indistinguishable from having no task at all.

**The path that task names is a permanent grant of SYSTEM.** It must therefore
be the installed copy under `C:\rail-agent` and never `Environment.ProcessPath`,
which is the folder the operator happened to extract the download into — usually
Downloads, which every user on the box can write. `--install-task` resolves the
installed path regardless of where it was run from, and `ScheduledTask.Install`
refuses when the target file or **any directory above it** grants write, delete,
create, chown or chmod rights to a principal that is not already an
administrator (`GrantsWriteToNonAdmins`, tested against constructed ACLs). The
check lives inside `Install` rather than its callers so a future caller cannot
quietly skip it, and it fails closed: an ACL that cannot be read is refused, not
assumed safe. Deny rules are ignored on purpose — a Deny only removes access, so
counting one as a grant would reject a correctly hardened directory.

**`C:\rail-agent` is not safe by default, and creating it does not make it so.**
The volume root carries `NT AUTHORITY\Authenticated Users:(OI)(CI)(IO)(M)` — an
inherit-only Modify that lands as plain Modify on every file created underneath.
The agent binary runs as a LocalSystem service, so on a stock install any user
who can log into the POS box can replace it and be SYSTEM at the next service
start. That was true of every box installed before `Hardening` existed, with no
scheduled task involved. `Hardening.BuildSecureAcl` severs inheritance
(`SetAccessRuleProtection(true, false)` — protect, and do **not** copy the
inherited rules in, since they are the problem) and grants Administrators and
SYSTEM full control with Users read-and-execute. Setup applies it; `--harden`
fixes a box in the field, and `--install-task` does it automatically when it
finds the directory writable, so one visit fixes both.

Two things the ACL walk must get right, each of which silently broke it once:

- **Files and directories are different risks.** `AppendData` on a *file* appends
  to the binary; on a *directory* it only means "create subdirectories" and
  cannot touch a file inside. It is also precisely what `C:\` grants everyone
  (`(AD)`), so treating it as dangerous on directories refused every install on
  every machine.
- **An `InheritOnly` ACE grants nothing on the object carrying it.** Skipping it
  is why `FindUnsafePath` stops flagging `C:\` itself for every path on the box.
  Children are evaluated on their own effective rules, so nothing is lost.

**A DACL is only half an ACL — the owner keeps implicit `WRITE_DAC`.** A
directory locked to administrators but still *owned* by a standard user is not
locked at all: the owner re-grants themselves Full Control and the rules say
nothing about it. This is reachable rather than theoretical, because `C:\` lets
any authenticated user create folders — a standard user can pre-create
`C:\rail-agent` before setup ever runs, and `File.Copy(overwrite: true)` writes
into an existing file while preserving *that file's* owner and DACL, so setup
would install the agent into a binary the attacker still owns. So
`BuildSecureAcl` sets the owner to Administrators, `TryHarden` resets every
existing child to inherit from the secured parent, and `FindUnsafePath` treats an
untrusted or unreadable owner as unsafe on the file and on every directory above
it. Setting the owner needs elevation, which is why `TryHarden` fails outright
rather than half-applying when run unelevated — a hardening step that reported
success without changing the owner is the exact bug this paragraph exists for.

**The walk must not follow junctions.** `SearchOption.AllDirectories` does, and
an elevated ACL rewrite that follows one retargets onto whatever it points at —
a standard user has Modify here until hardening runs, so they can plant
`C:\rail-agent\x → C:\Windows\System32` and wait for an administrator to run
setup. `WalkForReset` recurses by hand, skips any entry carrying
`FileAttributes.ReparsePoint` without descending *or* setting an ACL on the link
itself (which would follow it just as surely), and enumerates with
`AttributesToSkip = 0` so a planted file cannot hide behind the hidden or system
attribute. `TryHarden` refuses the whole operation when it finds one, rather than
pressing on: setup never creates a reparse point there, so one is the signature
of a pre-staged directory and is worth a human looking at it.

**Securing a directory before reading it is what closes the race.** Scanning a
tree and then writing to the paths found is check-then-use: a directory deeper
in still carries the attacker's ACL, so they can swap an entry between the look
and the write even after the root is locked. `SecureTree` therefore applies the
ACL to a directory *first* and only then enumerates it — once that write lands,
no non-administrator can add, rename or delete inside, so what the walk sees next
cannot be swapped under it. `PlanSecureOrder` exists so that ordering is a tested
property rather than an accident of how the recursion was written. Never flatten
this into "scan, then apply".

`SecureTree` secures **the directory it is given**, not merely the entries inside
it, and does not descend into one it failed to lock. A refactor once dropped the
root's own `SetAccessControl`, and because every child is set to *inherit*, the
whole tree then carried the volume root's `Authenticated Users: Modify` — so
`TryHarden` returned true having made the directory no safer, and arguably worse
for any file that previously had a protective explicit ACL. Every hardening test
was either pure or a refusal path that returns before applying, so none of them
noticed. `SecureTree` returns what it *attempted* for that reason: asserting the
root is `attempted[0]` catches this without needing an elevated test host, which
is the only reason the gap existed.

**A hard link has no reparse point to spot.** It is a second name for the same
file, so an ACL written at one path lands on every other — including a system
file linked into the install directory before hardening ran, which a standard
user can do with `mklink /H` and no privilege at all. `CountHardLinks` asks the
kernel through `GetFileInformationByHandle`; anything other than exactly one
name is refused, and `-1` means "could not tell", which is also a refusal. The
authoritative check runs inside `SecureTree` at write time, once the parent is
locked and the file can no longer be swapped; the pass in `TryHarden` is only
there to give a better error earlier.

**Never launch a Windows tool by bare name.** `CreateProcess` resolves it against
the calling process's own directory first, and every one of these launches is
elevated, from the install directory, which a standard user can write to until
hardening has succeeded. `new ProcessStartInfo("sc.exe")` therefore meant that
dropping `C:\rail-agent\sc.exe` got you administrator the next time an operator
touched anything. The first version of the hard-link check shelled out to
`fsutil` and so was a cleaner exploit than the attack it was looking for.
`SystemPaths.Executable` anchors every one to System32, and
`SystemPathsTests.No_production_code_launches_a_bare_executable_name` scans the
sources so the rule survives the next person who adds a call.

`BY_HANDLE_FILE_INFORMATION` writes its FILETIMEs as pairs of `uint`. A `long`
there takes 8-byte alignment on x64 and shifts every field after it, so
`NumberOfLinks` reads as garbage and the check passes or fails at random — which
is how it first behaved.

What hardening must NOT do is delete files it does not recognise. The install
directory legitimately holds things this code has no manifest for — uncollected
diagnostic reports, and `rail-2touch-agent.exe.bak`, which is the only thing
`--rollback` has to restore. Tidying away "unexpected" files would delete the
recovery path for a bad release.

**History is not backfilled by mapping a feed.** `ProfileMigration` adds a feed
to an existing box's config; it cannot add the nights that passed while the feed
was unmapped, because the ordinary sync carries a rolling two-day window.
`--backfill --from --to --feeds` pulls a fixed range and posts it one window at
a time (`lib`-free, `Services/Backfill.cs`, pure and tested). It is deliberately
not `--once --days 365`: that is one request carrying a year of trade, past both
the ingest route's body limit and its 30-second budget, and all-or-nothing.

Three rules it inherits rather than reinvents. Windows **tile** — each upper
bound is exclusive and is exactly the next lower bound — so no night is counted
twice. They run **oldest first**, so an interrupted backfill leaves a contiguous
history with the hole at the recent end, which the rolling sync then closes on
its own. And `--feeds` has **no default**: backfilling `items` writes
`usage_logs` with `reason: 'pos_sale'` and moves `current_stock` for every night
in range, so a year of item audit restates a year of inventory. An unrecognised
feed name is an error, never a silent omission.

The upper bound is applied to the **business date**, not the raw timestamp. With
a 4am cutoff a 1am ticket belongs to the night before, and a bound on the raw
column files it in the neighbouring window — chunk boundaries being exactly
where that shows up. A backfill payload also carries `backfill: true`, and the
ingest then leaves `last_sync_at` and `last_sync_summary` alone: those describe
the live five-minute cycle, and a long run would otherwise make a healthy bar
look dead throughout and finish with the status describing last March. Feeds
with no table mapped are refused before anything is queried, since zero rows
from an unmapped feed reads as "the POS kept no history".

**POS sales deplete stock.** The item audit no longer just creates inventory rows:
quantities move `current_stock` and write `usage_logs` with `reason: 'pos_sale'`.
The agent re-sends a 2-day window every 5 minutes, so depletion is delta-based
against `pos_stock_applications` — never subtract what the POS reports, subtract
the difference from what was already applied. `pos_apply_item_sales()` does this
atomically; see `supabase/migrations/20260817000003_*.sql`.

**Drinks and stock are different units, and the conversion is in TypeScript.**
`lib/pos/pour.ts` turns a POS sale into stock consumed (`unitsPerSale`), resolving
the pour size item → category → org. `lib/pos/bundles.ts` applies it *before* the
RPC, so `pos_apply_item_sales()` receives quantities already in stock units and
its 1:1 subtraction is correct — do not add a second conversion in SQL. It needs
BOTH a container size and a pour size; either alone deducts one whole unit.

Which side of that line a figure sits on is not guessable from its name:

| stock units | drinks (POS units) |
|---|---|
| `inventory_items.current_stock`, `cost_price`, `par_level` | `inventory_items.sale_price` |
| `usage_logs.quantity` | `pos_item_sales.qty_sold` |
| `pos_bundle_components.quantity` when `unit='each'` | `pos_bundle_components.quantity` when `unit='oz'` |

`Books COGS = usage_logs.quantity × cost_price`, so anything writing `usage_logs`
must write stock units. `lib/pos/velocity.ts` sums both sources and converts the
sales side first. `lib/pos/*.test.ts` pins these invariants down.

**Cash tips entered by a person outrank the POS.** `z_report_days.cash_tips` has
two writers: the agent's Z feed and the payroll close screen
(`app/(app)/app/payroll/cash-actions.ts`). The agent re-sends a two-day window
every 5 minutes and 2Touch reports 0 cash tips for nearly every bar, so an
unguarded upsert erases a manager's jar count minutes after it is entered.
`cash_tips_source = 'manual'` freezes the figure; every POS writer — ingest,
`lib/2touch/poll-emails.ts`, the Clover sync — must honour it.

`z_report_days.cash_sales` / `card_sales` are **nullable with no default**, and
NULL means "the POS did not report the split" — not "the night took no cash".
Older agents, emailed Z reports and pre-1.1.0 configs all send nothing. The UI
shows the drawer panel only when the figure is non-null.

Deals ("Bucket of 5 Domestic") are recipes in `pos_bundles` + `pos_bundle_components`,
resolved by `lib/pos/bundles.ts`. Exclusions (`pos_excluded_items`) are filtered
BEFORE bundles are resolved, so an item that is both is never expanded —
`saveBundle()` removes the exclusion for that reason.
- AI parsing uses Groq (`lib/ai-parsers/`).

**The sample bar is off by default.** `demoEnabled()` (`lib/demo/enabled.ts`) needs
`DEMO_ENABLED=true` AND `DEMO_USER_PASSWORD`. Off, the cron creates nothing,
`/api/demo` builds no database client and no page offers the button. Redeploy after
changing either. `supabase/optional/20261127000000_demo_read_only.sql` has never run
on any Postgres, puts a trigger on every table and is deliberately outside
`migrations/`.

**Demo orgs are swept by slug, never by membership.** Deleting a demo auth user
cascades its `memberships` row away, so a purge that finds orgs by joining
through memberships destroys its own only handle on them — 34 orgs were orphaned
that way, each counting permanently against `MAX_LIVE_DEMO_ORGS`. `lib/demo/`
sweeps `organizations` by `DEMO_SLUG_PREFIX` + age instead, which is idempotent
and self-healing. The prefix is shared from `lib/demo/constants.ts` by all three
places that need it; do not re-inline it.

**Notifications are two streams in one bell.** `bar_messages` is rep
correspondence; `notifications` is system-generated alerts (low stock, nightly
sales, sales anomaly, payroll approval). They are deliberately separate tables —
every rep column (`sender_email`, `requested_amount`, `ai_breakdown`) is NULL for
a system alert.

Detection is **pure and tested** in `lib/notifications/detect.ts`; everything
touching the network is in `deliver.ts`. The three periodic alerts run from
`lib/notifications/run-daily.ts`, driven by the one Vercel cron
(`/api/cron/2touch`, daily) — the Hobby plan allows exactly one cron per day, and
all three alerts want to fire once after the night reconciles anyway. Payroll
approval delivers inline instead, because a manager waiting a day for sign-off is
useless.

Two invariants that are easy to break:
- **Low stock is edge-triggered.** The digest's `payload.itemIds` is the full set
  of low items and is read back on the next run as "already announced". Write
  only the new ones there and the alert re-fires nightly forever.
- **`notifications.dedupe_key` is what makes the cron re-runnable.** A unique
  index on `(user_id, dedupe_key)` turns a repeat pass into a no-op. Periodic
  alerts key on the business date; payroll keys on the run plus a timestamp,
  because a resubmission after a send-back *is* a new ask.

Preferences store only explicit choices — **a missing row means "use the role
default"** (`ROLE_DEFAULTS` in `lib/notifications/types.ts`). That is what lets a
new event type behave sensibly for existing users with no backfill.

Push is optional infrastructure: with no VAPID keys the bell still works, nothing
buzzes, and nothing throws. A `404`/`410` from the push service is the only thing
that may delete a `push_subscriptions` row — a transient 500 must not cost a
manager their notifications.

**A pay run is a snapshot, not a status flag.** `computePayroll()` recalculates
live, so approving a period would otherwise mean approving whatever the numbers
happen to be at read time. `payroll_runs.snapshot` freezes them at submit, and
`lib/payroll/run-diff.ts` diffs that against a fresh recompute before an owner can
sign off. Approving accepted changes REPLACES the snapshot — storing the
superseded one would record an approval of numbers nobody agreed to. The NACHA
export is gated on an approved run, escapable only via `overrideApprovalGate()`,
which writes down the reason.

**Settling a period pays BALANCES, and the cap is the same one.** "Pay remaining
N" on the payout bar (`PayoutProgress` → `PayEveryoneDialog` → `markManyPaid`)
is one action, not a client loop over `markPaid` — a loop would mean a
`computePayroll` per employee and a half-finished payroll the browser cannot
describe. It computes the run once, reads `loadPayoutsOverlapping` once, and
plans through `planBulkPayout` in `lib/payroll/payouts.ts`, which is pure and
tested. Three rules it inherits rather than reinvents: pay the balance (never
`totalCompensation`, or an advance is paid twice), skip anyone already square
(a zero-amount row is a payment that did not happen), and refuse anything over
`remainingAdvanceCapacity`. The dialog plans with the SAME function so what is
listed is what is written, and it reports what the server actually wrote —
never what it planned, because a replayed confirmation writes nothing and
"done" would read as a second payday. Idempotency keys are minted one per
employee when the dialog opens, so a double-tap collides on
`ux_payroll_payout_idempotency` instead of paying the whole room again.

**An unfinished pay run is announced outside the review screen.** Submitting
wrote `payroll_runs` and then went quiet — the status existed only on
`/app/payroll/review`, the one screen somebody has already left once they are
waiting for an answer. `OpenRunBanner` renders from the Payroll *layout* (like
`SectionTabs`, so no page can double it) and reads `getOpenPayrollRun()`, which
keys on STATUS rather than a period — that is what `ix_payroll_run_pending` was
created for, and this is its first reader. The wording lives in
`lib/payroll/open-run.ts`, pure and tested: only an owner gets a verb on a
pending run because only an owner can approve one, and a role that cannot act
gets the sentence without a button rather than a control that would refuse it.
Figures come off `run.snapshot`, never a recompute, or the banner would
disagree with the screen it links to.

**Toast is a pull source with a hard prerequisite, and its credentials never sit
in `pos_config`.** A bar cannot connect until Toast has issued it API access:
Toast sells and approves that separately from the POS, so the owner has to ask
Toast for read-only credentials (client ID, client secret) that can read orders,
labor, menus and restaurant details, plus the restaurant GUID. The connect screen
says so up front. The login is verified against the restaurant before anything
is saved, and the secret goes into `pos_credentials` encrypted. Reconnecting
scrubs the plaintext `client_id`/`client_secret` an earlier build kept in
`pos_config`. There is no refresh token: the cached login token is renewed by a
fresh login under the same version compare-and-swap as Clover, and a 429 is
reported, never retried in a loop.

Toast's own `businessDate` is used as given; the time zone and closeout hour are
read from the restaurant at connect and are only used for the hour of day. An
order is a sale on its business date, a refund belongs to its
`refundBusinessDate`, so the adapter also pulls orders *modified* since the
window opened, because a refund on an old order lands on a later night. Only
PAID or CLOSED checks count; voided, deleted and test-mode orders, voided checks
and voided selections never reach Z or items. A check's net is split across its
payments by share so the cash/card split always reconciles, and it is left NULL
when any payment is not CASH or CREDIT. `declaredCashTips` from time entries is
the only source of `cash_tips`, absent when the labor feed failed. Overtime is
booked as plain hours so the pay run applies its weekly rule once.
Unverified until a sandbox answers: dollars versus cents (`TOAST_AMOUNTS_IN_CENTS`
flips it), whether `refundAmount` excludes tax, and the paging and scope list.

**Clover and Toast are pulled, and "live" means daily plus on view.** Neither has
an agent, so a run is `runProviderSync(orgId)` (`lib/pos/sync-run.ts`): take the
lease on `pos_credentials.sync_lease_until`, let the adapter fetch and map, apply
through the shared `applyNormalized`, then write `last_sync_at`,
`last_sync_summary` and `last_sync_errors` through the `pos-config.ts` builders on
a config read *after* the work. Four callers share it and it is idempotent, so
overlap is safe: the daily cron (`runDailyProviderSync`, one try and one time
limit per org, 40s budget, oldest `last_sync_at` first, 3-date lookback so a
skipped bar catches up), "Sync now" (owner or manager, refused inside two
minutes), a refresh after the response when a connected bar opens the app and the
last sync is over 30 minutes old (`isStaleOnView`, in the app layout), and the
optional Clover webhook. The webhook carries ids only and is a hint; it is
inert without `CLOVER_WEBHOOK_KEY` and its org lookup is the one cross-org read.

`assessSyncHealth` is provider aware: API bars go stale at 36 hours and down at
72, because a daily cron is silent for hours by design, and 2Touch thresholds are
unchanged. A rejected login sets `pos_config.needs_reauth` and the status
`needs-reauth` outranks everything; the cron skips such a bar until someone
reconnects. A sync that brought nothing back is still `no-data`, and an absent
summary still means "cannot say". Panels hide through `sales-capabilities` on
row counts, with no provider branch; only the help copy differs.

Clover and Toast are built and tested against fixtures only. Neither has run
against a real or sandbox account, and neither belongs on the public front page
until one has (`docs/go-to-market/claims-register.md`, A20 to A22). Owner steps:
`docs/integrations/clover.md` and `docs/integrations/toast.md`.

## Env vars (`.env.local`)

`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`,
`GROQ_API_KEY`, `DD_ENCRYPTION_KEY`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`,
`TWILIO_FROM_NUMBER`, `GMAIL_USER`, `GMAIL_APP_PASSWORD`, `TWOTOUCH_INGEST_SECRET`,
`CLOVER_CLIENT_ID`, `CLOVER_CLIENT_SECRET`, `CLOVER_REDIRECT_URI`, `OAUTH_STATE_SECRET`,
`CLOVER_SANDBOX`. Plus `CRON_SECRET` on Vercel. Optional for Clover: `CLOVER_API_REGION`,
`CLOVER_WEBHOOK_KEY`.
Optional, sample bar only (leave both unset on live): `DEMO_ENABLED`, `DEMO_USER_PASSWORD`.
Optional: `SUPPORT_EMAIL`, the one support address shown to users (`lib/support.ts`; falls back to the
existing address). `next.config.ts` inlines it at build time, so redeploy after changing it. Demo request
notifications (`app/actions/contact.ts`) are delivered separately and do not read it.
Optional for Toast: `TOAST_API_HOST` (the host Toast issues; defaults to production),
`TOAST_AMOUNTS_IN_CENTS=true` (only if a sandbox shows cents, not dollars).

Web Push (all three, or push silently no-ops and only the in-app bell works):
`NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (a
`mailto:` or https URL). Generate a pair with `npx web-push generate-vapid-keys`.
Rotating them invalidates every stored `push_subscriptions` row — devices must
re-enable.

Billing (all optional; with no `STRIPE_SECRET_KEY` billing is a no-op, see `docs/billing/README.md`):
`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_CLOSE`, `STRIPE_PRICE_WHOLE_BAR`,
`NEXT_PUBLIC_PRICE_LABEL_CLOSE`, `NEXT_PUBLIC_PRICE_LABEL_WHOLE_BAR`, `BILLING_ENFORCE` (`true` blocks unpaid bars; default off).

Agent release manifest (`GET /api/agent/manifest`, Vercel only — the route returns
`204` until all three are set, which every agent reads as "you are current"):
`AGENT_LATEST_VERSION`, `AGENT_DOWNLOAD_URL`, `AGENT_SHA256`, plus optional
`AGENT_MINIMUM_VERSION` and `AGENT_RELEASE_NOTES`. See `2touch-agent-dotnet/README.md`
→ *Releasing an update*.
