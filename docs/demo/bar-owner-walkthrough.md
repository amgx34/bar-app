# Bar owner walkthrough (about 8 minutes)

Updated 2026-11-27. Final audit: **ready to show an owner in a guided walkthrough. Skip Tax and stay with them.** No P0. This does not clear a public launch: do not hand out the link. Four open issues (Tax W-2, a one-cent Pay remaining mismatch, bars that look like copies, unbelievable Velvet Room figures) and details: `docs/superpowers/findings/2026-11-27-demo-ready-results.md`.

Goal: the owner sees their own Friday night on one screen and says "I want that."
Say one sentence per screen, then stop talking. Do the tapping yourself.

## Before you start (checklist)

- [ ] Local only. The audit used a local production build; a deployed URL has not been tested. `npm run dev` (localhost:3000) is the simple way to run it (uses dev); the final audit did not walk the dev server. Live needs the owner steps in the results file.
- [ ] The sample bar is off by default. In `.env.development.local` set `DEMO_ENABLED=true` and `DEMO_USER_PASSWORD` (32+ random characters), then restart `npm run dev`. Without both there is no Try the demo button. A Vercel preview needs both too, set before its build.
- [ ] Run `npm run demo:seed` (dev only) so the dates are current. The dev server has no daily job.
- [ ] Use the Try the demo button on the landing page. It opens the shared sample bar at once and does not expire.
- [ ] Check that "Last night" is yesterday.
- [ ] Laptop preferred. At 390 the bar name, notification panel and More drawer worked; no real phone was tested.
- [ ] Notifications silenced. Browser zoom 100%.
- [ ] Avoid the 1st of a month if you plan to show Books: This Month has no nights yet.

## Script (stay on The Tipsy Tavern)

1. **Landing page.** "This is Rail. It pulls your sales, stock and payroll into one place." Click Try the demo.
2. **Dashboard.** "Last night, what is low, and what needs you." Do not dwell on the sync line.
3. **Sales.** Day, then Week and Month. "The night, the week and the month, from the same numbers." Tonight is empty by design in the sample.
4. **Payroll week.** Step back one week. "Hours and tips turn into what each person is owed." Do not open Pay remaining on Nov 16 to 22 (its total is one cent off the table).
5. **Payroll Review.** Open it **from the banner or dashboard link** (the Review tab opens the current week instead). "The owner signs off on frozen numbers." Tapping Approve shows that the sample cannot be changed.
6. **Books.** This Month only. "Sales, cost, labor and profit." Do not switch to Last 30d (pour cost jumps because cost of goods stays the same). Losses says no report has come in.
7. **Inventory list, then Count.** "What is on the shelf and what is under par." Matches works; Save answers that the sample bar cannot be changed.
8. **Weigh.** Open the saved report. "Weigh the open bottles and see what they are worth."
9. **Reps.** "Each supplier rep with what to reorder." You may open the order form. Send is refused.
10. **Tips.** Analytics and Totals only. "Pool, individual and barback tips."
11. **Switcher** (optional, brief). "If you own three bars, you switch here." Staff names, hours and some figures repeat across the sample bars, so switch, show the name and sales change, and switch back.

Any save you tap that reaches the server answers: "This is the sample bar. Nothing here can be changed."

## Do NOT click or promise

- **Tax.** It makes a W-2 for the 1099 worker.
- Pay remaining on Tavern Nov 16 to 22.
- Velvet Room Lounge payroll or Books (hourly pay and profit are not believable).
- Tips Flags (names a sample bartender as an anomaly, and its average differs from Analytics) and Well Performance.
- Request access or the contact form: submitting sends real email.
- Not tried in the final audit: Z report Parse, file uploads for AI or data import, Toast or Clover connect, POS sender Update, item exclude, push enable, notification delete, Set all tips, Add employee, staff join, W-2 or 1099 print, payroll CSV, bank file.
- Clover and Toast: built, never tried on a real account. Say "coming, not proven yet." 2Touch is the working POS link.
- Direct deposit: not offered.
- Sign-up: invite only. "Make this my bar" says so. Say "I will set your bar up with you."
- Billing: switched off. Do not quote a price.
- The cash drawer count: the Sales card says it is not switched on.

## Likely questions

- **Does it work with my POS?** If it is 2Touch, yes. Clover and Toast are not proven yet.
- **How do the sales get in?** A small program on the POS computer sends them every few minutes. Bars without it get a daily email report.
- **Is my data safe from other bars?** It is built so each bar sees only its own data. Do not promise more than that.
- **What does it cost?** Not decided yet. Say so.
- **Can my bartenders see payroll?** Roles control it. The staff view was not walked in this audit, so do not demo it.
- **Can I try it with my own numbers?** Yes, after we connect your POS. Sign-up is by invitation for now.
- **What if the internet drops?** It is a website, so you need a connection. Your POS keeps working regardless.

## If something looks wrong

Say "that is sample data" and move to the next step.
