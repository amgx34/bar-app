/**
 * The permanent, read-only sample bars. Pure builders only: given a bar and a
 * clock they return every row the seed will write, so "dates are relative to
 * today" and "the books add up" are tested properties. No database in here.
 *
 * Two clocks stay separate on purpose (see AGENTS.md): a shipment's
 * invoice_date is the date on the paper, usage_logs.logged_at is when someone
 * typed it in. The lines link to the shipment by id, never by date.
 */
import { DEMO_PROFILES, shapeNights, type DemoProfile } from './profiles.ts';
import {
  CATEGORIES, REPS, EMPLOYEES_SEED, ITEMS, NIGHTS, USAGE_LOGS, type ItemSeed, type NightConfig,
} from './seed.ts';

import { unitsPerSale } from '../pos/pour.ts';
import { posItemMatchKey } from '../pos/excluded-items.ts';

import { UNIVERSAL_SLUG_PREFIX } from './constants.ts';
export { UNIVERSAL_SLUG_PREFIX };
export const UNIVERSAL_EMAIL = 'shared-visitor@demo.example';
export const universalSlug = (key: string) => `${UNIVERSAL_SLUG_PREFIX}${key}`;

// All three sample bars are in the Central time zone (IL, TX, WI).
const TZ = 'America/Chicago';

// ── Dates ──────────────────────────────────────────────────────────────────

/** Today's calendar date in the bar's own time zone, as YYYY-MM-DD. */
export function localDate(now: Date, tz: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export function addDays(ymd: string, n: number): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const dow = (ymd: string) => new Date(`${ymd}T12:00:00Z`).getUTCDay();
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Splits a total into parts that add back to it exactly; the leftover cents go to the biggest part. */
export function splitByWeights(total: number, weights: number[]): number[] {
  const cents = Math.round(total * 100);
  const sum = weights.reduce((a, b) => a + b, 0);
  const parts = weights.map((w) => Math.floor((cents * w) / sum));
  const big = weights.indexOf(Math.max(...weights));
  parts[big] += cents - parts.reduce((a, b) => a + b, 0);
  return parts.map((c) => c / 100);
}

// ── Safety ─────────────────────────────────────────────────────────────────

const host = (u?: string) => {
  try { return u ? new URL(u).hostname.toLowerCase() : ''; } catch { return ''; }
};

/** The seed writes to a database, so it refuses anything but the dev project unless told otherwise. */
export function assertSeedTarget(target: string | undefined, dev: string | undefined, live: string | undefined, allowRemote: boolean): void {
  const t = host(target);
  if (!t) throw new Error('No Supabase URL is set, so there is nothing to seed.');
  if (allowRemote) return;
  if (!host(dev)) throw new Error('No dev project is configured (.env.development.local), so the seed will not run.');
  if (live && t === host(live)) throw new Error('This points at the live project. Refusing. Pass --allow-remote only if the owner asked for exactly this.');
  if (t !== host(dev)) throw new Error('This is not the dev project. Refusing. Pass --allow-remote only if the owner asked for exactly this.');
}

// ── Nights ─────────────────────────────────────────────────────────────────

// The weekday each base night in seed.ts stands for (its comments say Fri, Sat...).
const BASE_DOW: Record<number, number> = { 14: 4, 13: 5, 12: 6, 11: 0, 10: 1, 8: 3, 7: 4, 6: 5, 5: 6, 4: 0, 3: 1, 2: 2, 1: 3 };
const HOUR_WEIGHTS = [0.03, 0.05, 0.08, 0.12, 0.17, 0.22, 0.19, 0.09, 0.05];
const HOURS = [17, 18, 19, 20, 21, 22, 23, 0, 1];
// The sample bars open seven nights, so there is no night without a report. Tuesday is the quiet one.
const TUESDAY: NightConfig = {
  offset: 2, sales: 1300, ccTips: 234,
  servers: [{ name: 'Kayla Chen', sales: 1300, tips: 234 }],
  shifts: [{ name: 'Kayla Chen', reg: 7, ot: 0 }, { name: 'Alex Torres', reg: 5, ot: 0 }],
};

/** A repeatable number from 0 to 1 for a string, so weeks differ but a rerun does not. */
function jitter(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967295;
}

export type Night = {
  date: string; offset: number; sales: number; ccTips: number;
  cashSales: number; cardSales: number; cashTips: number; cashTipsSource: 'manual' | null;
  servers: { name: string; sales: number; tips: number }[];
  shifts: { name: string; reg: number; ot: number }[];
};

/** The first of the month two months back, to match the three months of expenses. */
function historyStart(today: string): string {
  const d = new Date(`${today.slice(0, 7)}-01T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - 2);
  return d.toISOString().slice(0, 10);
}

/** Every night from historyStart to yesterday. A date takes the base night for its weekday, so Saturdays are always busy. */
function baseNights(today: string, barKey: string) {
  const out: (NightConfig & { date: string })[] = [];
  const all = [...NIGHTS, TUESDAY];
  for (let date = historyStart(today); date < today; date = addDays(date, 1)) {
    const offset = Math.round((Date.parse(today) - Date.parse(date)) / 86_400_000);
    const same = all.filter((n) => BASE_DOW[n.offset] === dow(date));
    const base = same[Math.floor(offset / 7) % same.length];
    out.push(unevenServers(scaleNight({ ...base, offset, date }, 0.94 + jitter(`${barKey}:${date}`) * 0.12), `${barKey}:${date}`));
  }
  return out;
}

/** Sales and card tips follow the server rows, so they stay equal after scaling. */
function scaleNight<N extends NightConfig>(n: N, f: number): N {
  const servers = n.servers.map((s) => ({ ...s, sales: r2(s.sales * f), tips: r2(s.tips * f) }));
  return { ...n, servers, sales: r2(servers.reduce((a, s) => a + s.sales, 0)), ccTips: r2(servers.reduce((a, s) => a + s.tips, 0)) };
}

/** Some base nights split a shift down the middle, which reads as made up. Moves a few percent across; totals stay. */
function unevenServers<N extends NightConfig>(n: N, key: string): N {
  const [a, b, ...rest] = n.servers;
  if (!b || a.sales !== b.sales) return n;
  const share = 0.04 + jitter(`${key}:split`) * 0.08;
  const sales = r2(a.sales * share), tips = r2(a.tips * share * 0.9);
  return { ...n, servers: [
    { ...a, sales: r2(a.sales + sales), tips: r2(a.tips + tips) },
    { ...b, sales: r2(b.sales - sales), tips: r2(b.tips - tips) },
    ...rest,
  ] };
}

/** The dashboard headlines last night against the 13 before it, so a quiet weekday is lifted to about that average. */
function liftLastNight<N extends NightConfig>(nights: N[]) {
  const last = nights[nights.length - 1];
  const before = nights.slice(-14, -1);
  const avg = before.reduce((a, n) => a + n.sales, 0) / before.length;
  return last.sales >= avg ? nights : [...nights.slice(0, -1), scaleNight(last, avg / last.sales)];
}

// ── What sold, and what was delivered ──────────────────────────────────────

/** Share of a drink's price that is the drink itself. Purchases follow what is poured, so Books lands near the blend of these. */
const COST_SHARE: Record<string, number> = { Spirits: 0.186, 'Beer & Seltzers': 0.232, Wine: 0.266 };
const POPULARITY: Record<string, number> = {
  "Tito's Handmade Vodka 750ml": 5, "Jack Daniel's Tennessee Whiskey": 3.5, 'Jameson Irish Whiskey 750ml': 3.5,
  'Modelo Especial (case/24)': 5, 'House Pilsner Draft': 5, 'Lagunitas IPA Keg (1/2 bbl)': 3, 'Heineken (case/24)': 3,
  'Corona Extra (case/24)': 3, 'Casamigos Blanco Tequila 750ml': 2, 'Don Julio Blanco Tequila 750ml': 1.5,
};

/** Container and pour in the units depletion uses, so one beer is not costed as a whole case. */
function pourSizes(i: ItemSeed): { bottle_size_ml: number | null; pour_size_oz: number | null } {
  if (i.category === 'Beer & Seltzers') return i.unit === 'keg' ? { bottle_size_ml: 58674, pour_size_oz: 16 } : { bottle_size_ml: 24 * 355, pour_size_oz: 12 };
  if (i.category === 'Wine') return { bottle_size_ml: i.bottle_size_ml, pour_size_oz: 5 };
  return { bottle_size_ml: i.bottle_size_ml, pour_size_oz: i.pour_size_oz };
}
const perSale = (i: ItemSeed) => unitsPerSale({ bottleSizeMl: i.bottle_size_ml, pourSizeOz: i.pour_size_oz }, { orgPourOz: 1.5 });
const priceOf = (i: ItemSeed) => Math.max(3, Math.round(((i.cost_price ?? 0) * perSale(i) / COST_SHARE[i.category]) * 4) / 4);

/** One line per drink per night. The lines add back to the night's Z total to the cent. */
function itemSalesFor(nights: Night[], items: ItemSeed[], barKey: string) {
  const menu = items.filter((i) => COST_SHARE[i.category] && i.cost_price);
  return nights.flatMap((n) => {
    const weight = menu.map((i) => (POPULARITY[i.name] ?? (i.category === 'Wine' ? 0.7 : 1.2)) * (0.75 + jitter(`${barKey}:${n.date}:${i.name}`) * 0.5));
    const total = weight.reduce((a, b) => a + b, 0);
    // Weights are drinks poured; the price turns them into money.
    const drinks = n.sales / menu.reduce((a, i, k) => a + (weight[k] / total) * priceOf(i), 0);
    const qty = menu.map((_, k) => Math.max(1, Math.round((drinks * weight[k]) / total)));
    const net = splitByWeights(n.sales, menu.map((i, k) => qty[k] * priceOf(i)));
    return menu.map((i, k) => ({ sale_date: n.date, item_name: i.name, category_name: i.category, qty_sold: qty[k], net_sales: net[k], units: qty[k] * perSale(i) }));
  });
}

/** Weekly sales dollars that use up one unit of each stock item nobody rings up. */
const RESTOCK_EVERY: Record<string, number> = { 'Mixers & Non-Alcoholic': 9000, Supplies: 12000 };
/** Bought a little above what was rung up: spills, comps and foam. */
const WASTE = 1.03;

type DeliveryLine = { item: string; quantity: number; unit_cost: number };

/**
 * One delivery per vendor for each week, cut at month ends so a calendar month's
 * purchases match what that month poured. Whole units, remainder carried over.
 * shortcut: Books counts purchases, not use, so a range cut mid-week is off by a few days of stock.
 */
function deliveriesFor(
  today: string, nights: Night[], items: ItemSeed[], sold: ReturnType<typeof itemSalesFor>,
  recent: { logged: string; lines: DeliveryLine[] } | null, barKey: string,
) {
  const monday = (d: string) => addDays(d, -((dow(d) + 6) % 7));
  const segments = new Map<string, Night[]>();
  for (const n of nights) {
    const key = `${n.date.slice(0, 7)}:${monday(n.date)}`;
    segments.set(key, [...(segments.get(key) ?? []), n]);
  }
  const owed = new Map<string, number>(items.map((i) => [i.name, 0]));
  return [...segments.values()].flatMap((seg, week) => {
    const dates = new Set(seg.map((n) => n.date));
    const takings = seg.reduce((a, n) => a + n.sales, 0);
    if (recent && dates.has(recent.logged)) for (const l of recent.lines) owed.set(l.item, owed.get(l.item)! - l.quantity);
    const wanted = items.filter((i) => i.cost_price).map((i) => {
      const need = RESTOCK_EVERY[i.category] ? takings / RESTOCK_EVERY[i.category]
        : sold.filter((s) => s.item_name === i.name && dates.has(s.sale_date)).reduce((a, s) => a + s.units, 0) * WASTE;
      const due = owed.get(i.name)! + need;
      return { item: i.name, unit_cost: i.cost_price!, rep: i.rep_name, need, due, quantity: Math.max(0, Math.floor(due)) };
    });
    // Round up the closest ones until the money matches, so a short week is not thrown off by many roundings.
    let short = wanted.reduce((a, w) => a + (w.need - w.quantity) * w.unit_cost, 0)
      - (recent && dates.has(recent.logged) ? recent.lines.reduce((a, l) => a + l.quantity * l.unit_cost, 0) : 0);
    for (const w of [...wanted].sort((a, b) => (b.due - b.quantity) - (a.due - a.quantity))) {
      if (short < w.unit_cost / 2) continue;
      w.quantity += 1;
      short -= w.unit_cost;
    }
    for (const w of wanted) owed.set(w.item, w.due - w.quantity);
    const lines = wanted.filter((w) => w.quantity > 0);
    const date = seg[Math.min(2, seg.length - 1)].date;
    return REPS.flatMap((rep, r) => {
      const mine = lines.filter((l) => l.rep === rep.name).map(({ item, quantity, unit_cost }) => ({ item, quantity, unit_cost }));
      if (!mine.length) return [];
      const goods = mine.reduce((a, l) => a + l.quantity * l.unit_cost, 0);
      const freight = r2(Math.min(12, goods * 0.01));
      return [{
        vendor_name: rep.company, rep_name: rep.name, invoice_number: `INV-${barKey.toUpperCase()}-${week + 1}-${r + 1}`,
        invoice_date: addDays(date, -1), received_date: date, logged_at: `${date}T18:00:00Z`,
        freight, tax: 0, invoice_total: r2(goods + freight), lines: mine,
      }];
    });
  });
}

// ── The plan for one bar ───────────────────────────────────────────────────

export type BarPlan = ReturnType<typeof buildBar>;

const healthy = (i: ItemSeed) => i.par_level;
// Names get their stock set by hand so each bar tells a different story.
const STOCK_BY_BAR: Record<string, Record<string, number>> = {
  tavern: { 'Casamigos Blanco Tequila 750ml': 1, 'White Claw Hard Seltzer Variety (case)': 2, 'Grey Goose Vodka 750ml': 3, 'Fresh Lime Juice': 0, 'Heineken (case/24)': 11 },
  lounge: { 'Casamigos Blanco Tequila 750ml': 2, 'Fresh Lime Juice': 1, 'Heineken (case/24)': 13, 'Don Julio Blanco Tequila 750ml': 8 },
  corner: { 'Fresh Lime Juice': 0 },
};

function itemsFor(p: DemoProfile) {
  const drop = new Set(p.dropItems);
  const overrides = STOCK_BY_BAR[p.key] ?? {};
  return ITEMS.filter((i) => !drop.has(i.name)).map((i, idx) => ({
    ...i,
    ...pourSizes(i),
    // The small bar runs thin: every second item sits at half of par.
    current_stock: overrides[i.name] ?? (p.key === 'corner' && i.category !== 'Supplies' && idx % 2 === 0 ? Math.floor(i.par_level / 2) : healthy(i)),
  }));
}

const VENDOR_FOR = (rep: string) => REPS.find((r) => r.name === rep)?.company ?? rep;

export function buildBar(p: DemoProfile, now: Date) {
  const tz = TZ;
  const today = localDate(now, tz);
  const shaped = liftLastNight(shapeNights(baseNights(today, p.key), { ...p, closedOffsets: [] }));
  const last = shaped.length - 1;
  const nights: Night[] = shaped.map((n, i) => {
    const cashSales = r2(n.sales * 0.34);
    const manual = i === last;
    return {
      date: n.date, offset: n.offset, sales: n.sales, ccTips: n.ccTips,
      cashSales, cardSales: r2(n.sales - cashSales),
      cashTips: manual ? r2(n.sales * 0.012) : 0, cashTipsSource: manual ? 'manual' : null,
      servers: n.servers, shifts: n.shifts,
    };
  });

  const drop = new Set(p.dropEmployees);
  const employees = EMPLOYEES_SEED.filter((e) => !drop.has(e.name)).map((e) => ({
    ...e,
    tax_classification: e.name === 'Mike Santos' ? 'contractor_1099' : 'w2',
    w4_filing_status: e.name === 'Mike Santos' ? null : e.name === 'Lisa Taylor' ? 'married_jointly' : 'single',
  }));
  const rateOf = new Map(employees.map((e) => [e.name, e.hourly_rate]));

  const shifts = nights.flatMap((n) => n.shifts.filter((s) => rateOf.has(s.name))
    .map((s) => ({ employee: s.name, date: n.date, regular_hours: s.reg, overtime_hours: s.ot })));

  const hourly = nights.flatMap((n) => {
    const net = splitByWeights(n.sales, HOUR_WEIGHTS);
    const tips = splitByWeights(n.ccTips, HOUR_WEIGHTS);
    return HOURS.map((hour, i) => ({ business_date: n.date, hour, net_sales: net[i], ticket_count: Math.max(1, Math.round(net[i] / 30)), tips: tips[i] }));
  });
  const serverSales = nights.flatMap((n) => n.servers.map((s) => ({
    business_date: n.date, server_name: s.name, net_sales: s.sales, ticket_count: Math.max(1, Math.round(s.sales / 30)), tips: s.tips,
  })));

  const items = itemsFor(p);
  const have = new Set(items.map((i) => i.name));
  const at = (daysAgo: number, hour = 18) => `${addDays(today, -daysAgo)}T${String(hour).padStart(2, '0')}:00:00Z`;

  // Spread the hand-written movements over the last ten days, newest first. Deliveries come from shipments below.
  const movements = USAGE_LOGS.filter((l) => have.has(l.item) && l.reason !== 'delivery')
    .map((l, i) => ({ item: l.item, quantity: l.qty, reason: l.reason, note: l.note, logged_at: at(1 + (i % 10)) }));
  const itemSales = itemSalesFor(nights, items, p.key);
  // Sales deplete stock in stock units. One week only, so 90 days of usage stays under the 1,000 row read limit.
  const soldFrom = nights[nights.length - 7].date;
  const posSales = itemSales.filter((s) => s.sale_date >= soldFrom)
    .map((s) => ({ item: s.item_name, quantity: Math.round(s.units * 1e4) / 1e4, reason: 'pos_sale', note: 'Sold through the POS', logged_at: `${s.sale_date}T23:59:00Z` }));

  // A delivery invoice dated five days back, entered two days later. Not joined on date.
  const lines = {
    tavern: [["Tito's Handmade Vodka 750ml", 6], ["Jack Daniel's Tennessee Whiskey", 4], ['Modelo Especial (case/24)', 3], ['Fever-Tree Tonic Water (case/24)', 2]],
    lounge: [["Tito's Handmade Vodka 750ml", 12], ['Jameson Irish Whiskey 750ml', 8], ['Bulleit Bourbon 750ml', 6], ['Heineken (case/24)', 5]],
  }[p.key as 'tavern' | 'lounge'] as [string, number][] | undefined;
  const shipment = lines && lines.every(([n]) => have.has(n)) ? (() => {
    const priced = lines.map(([name, quantity]) => {
      const it = items.find((i) => i.name === name)!;
      return { item: name, quantity, unit_cost: r2((it.cost_price ?? 10) - 0.5) };
    });
    const freight = p.key === 'lounge' ? 42 : 18;
    const tax = p.key === 'lounge' ? 36.4 : 0;
    const goods = priced.reduce((a, l) => a + l.quantity * l.unit_cost, 0);
    const rep = items.find((i) => i.name === lines[0][0])!.rep_name;
    return {
      vendor_name: VENDOR_FOR(rep), rep_name: rep, invoice_number: `INV-${p.key === 'lounge' ? '55120' : '48307'}`,
      invoice_date: addDays(today, -5), received_date: addDays(today, -4), logged_at: at(3),
      freight, tax, invoice_total: r2(goods + freight + tax), lines: priced,
    };
  })() : null;
  const shipments = [
    ...deliveriesFor(today, nights, items, itemSales, shipment ? { logged: shipment.logged_at.slice(0, 10), lines: shipment.lines } : null, p.key),
    ...(shipment ? [shipment] : []),
  ];

  // Pay runs cover whole Monday-to-Sunday weeks: tavern's last one waits on the owner, lounge's week before is approved.
  // The figures are not here: the seed asks the real pay run for them (universal-seed.ts).
  const monday = addDays(today, -((dow(today) + 6) % 7));
  const weeksBack = p.key === 'tavern' ? 1 : p.key === 'lounge' ? 2 : 0;
  const payrollRun = weeksBack ? {
    status: p.key === 'tavern' ? 'pending_approval' as const : 'approved' as const,
    period_start: addDays(monday, -7 * weeksBack), period_end: addDays(monday, -7 * weeksBack + 6),
  } : null;

  // The correction is already in the shift it describes.
  const fixed = p.key === 'tavern'
    ? shifts.find((s) => s.employee === 'Wes Berns' && s.date >= payrollRun!.period_start && s.date <= payrollRun!.period_end)
    : undefined;
  if (fixed) fixed.regular_hours = 7.5;
  const adjustment = fixed ? { shift_date: fixed.date, employee: fixed.employee, hours_before: 7, hours_after: 7.5, reason: 'Stayed to close out the register' } : null;
  // Part of what is owed to the first person on the approved run has been paid in cash.
  const payout = payrollRun?.status === 'approved' ? { share: 0.5, method: 'cash', paid_at: at(4) } : null;

  const reps = REPS.map((r) => ({ ...r }));
  const stocked = items.filter((i) => i.rep_name === 'Marcus Johnson' && i.current_stock < i.par_level).slice(0, 3);
  const orderItems = (list: typeof stocked) => list.map((i) => ({ name: i.name, quantity: Math.max(1, i.par_level - i.current_stock), unit: i.unit }));
  const repOrders = [
    { rep: 'Marcus Johnson', po_number: 'RO-DEMO-SENT', status: 'sent', delivery_date: addDays(today, 3), notes: 'Please deliver before Friday.', items: orderItems(stocked.length ? stocked : items.slice(0, 2)), created_at: at(2) },
    { rep: 'Dave Kim', po_number: 'RO-DEMO-DRAFT', status: 'draft', delivery_date: addDays(today, 6), notes: null, items: orderItems(items.filter((i) => i.rep_name === 'Dave Kim').slice(0, 2)), created_at: at(0, 15) },
  ];
  const messages = [
    { sender_name: 'Marcus Johnson', sender_email: 'marcus@sws-demo.com', sender_company: 'Southern Wine & Spirits', message_type: 'order_reply', subject: 'Re: Order RO-DEMO-SENT', body: 'Got it. We can deliver Thursday morning. Two bottles of the Casamigos are on allocation, so we will send one now and one next week.', request_type: null, is_read: false, message_status: 'pending', created_at: at(1, 16) },
    { sender_name: 'Rachel Torres', sender_email: 'rachel@rnd-demo.com', sender_company: 'Republic National Distributing', message_type: 'general', subject: 'Holiday ordering cutoff', body: 'Reminder that holiday orders close a week early this year. Send yours in by Monday to be safe.', request_type: null, is_read: true, message_status: 'approved', created_at: at(3, 14) },
  ];

  const e = (description: string, category: string, amount: number, monthsBack: number, day: number) => {
    const d = new Date(`${today.slice(0, 7)}-01T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() - monthsBack, day);
    return { description, category, amount: r2(amount * p.salesScale), expense_date: d.toISOString().slice(0, 10), is_recurring: false };
  };
  // Dated early in the month so the current month carries its costs, and never ahead of today.
  const expenses = [0, 1, 2].flatMap((m) => [
    e('Rent', 'other', 14500, m, 1), e('Insurance', 'other', 2100, m, 1),
    e('Utilities', 'utilities', 2480 + m * 35, m, 2), e('DJ and live music', 'entertainment', 3200, m, 8),
    e('Card processing and POS fees', 'other', 2600, m, 10), e('Music licence', 'licensing', 320, m, 12),
    e('Cleaning service', 'cleaning', 940, m, 18), e('Bookkeeping', 'professional', 450, m, 25),
  ]).filter((x) => x.expense_date <= today);

  const n = (event_type: string, title: string, body: string, link: string, is_read: boolean, daysAgo: number, key: string, payload: object = {}) =>
    ({ event_type, title, body, link, payload, dedupe_key: `universal-demo:${p.key}:${key}`, is_read, created_at: at(daysAgo, 14) });
  const low = items.filter((i) => i.current_stock < i.par_level).sort((a, b) => a.current_stock / a.par_level - b.current_stock / b.par_level);
  const newest = nights[nights.length - 1];
  const notifications = [
    n('inventory.low_stock', `${low.length} items dropped below par`, `${low.slice(0, 3).map((i) => i.name).join(', ')} and ${Math.max(0, low.length - 3)} more.`, '/app/inventory', false, 1, 'low', { itemIds: [] }),
    n('sales.z_report_closed', 'Last night is in', `Sales were $${newest.sales.toLocaleString('en-US')} with $${newest.ccTips.toLocaleString('en-US')} in card tips.`, '/app/sales', true, 1, 'night', { reportDate: newest.date, totalSales: newest.sales }),
    n('sales.anomaly', 'A quiet night', 'One night ran well under the same weekday over the last four weeks.', '/app/sales', false, 2, 'anomaly'),
    payrollRun
      ? n('payroll.approval_needed', payrollRun.status === 'approved' ? 'Payroll approved' : 'Payroll awaiting approval', payrollRun.status === 'approved' ? 'The last pay period was approved.' : 'A pay period was submitted and is waiting for you.', `/app/payroll/review?startDate=${payrollRun.period_start}&endDate=${payrollRun.period_end}`, payrollRun.status === 'approved', 2, 'payroll')
      : n('weekly.summary', 'Tips are ready to read', 'Tips for the last week are added up.', '/app/tips', false, 2, 'tips'),
    n('weekly.summary', 'Your week at a glance', 'Sales, tips and labor for the last seven days are ready to read.', '/app/dashboard', true, 4, 'weekly'),
  ];

  const org = {
    slug: universalSlug(p.key), name: p.name.replace('Demo Bar - ', ''), bar_type: p.barType, bar_address: p.address,
    pos_provider: '2touch',
    pos_config: {
      sample: true,
      agent_version: '1.4.0', agent_seen_at: now.toISOString(), last_sync_at: now.toISOString(), last_sync_errors: [],
      last_sync_summary: { zReports: 2, ewReports: 14, shiftsProtected: 0, itemAudit: 38, stockMoved: 21, unresolvedItems: 0, hoursRecorded: 9, serversRecorded: 3 },
    },
    bar_settings: {
      tip_split_percent: 18, barback_tip_pct: 15, default_hourly_rate: 15, default_pour_oz: 1.5,
      opener_bonus_type: 'fixed', opener_bonus_value: 25, bar_type: p.barType, bar_city: p.city, bar_state: p.state,
      hourly_rates: { bartender: 15, barback: 13, manager: 18, server: 13, security: 14, other: 13 },
      auto_reorder_enabled: true, bottle_sizes_ml: [375, 750, 1000, 1750],
      sales_tax_rate: p.state === 'IL' ? 10.25 : p.state === 'TX' ? 8.25 : 5.5, pos_prices_include_tax: false,
      _is_demo: true, _universal_demo: true,
    },
  };

  return { key: p.key, role: p.role, tz, today, org, categories: CATEGORIES, reps, employees, items, nights, shifts, hourly, serverSales,
    movements: [...movements, ...posSales], itemSales: itemSales.map(({ sale_date, item_name, category_name, qty_sold, net_sales }) =>
      ({ sale_date, item_name, category_name, qty_sold, net_sales, match_key: posItemMatchKey(item_name), base_match_key: posItemMatchKey(item_name) })),
    shipment, shipments, payrollRun, adjustment, payout, repOrders, messages, expenses, notifications };
}

export const buildUniversalBars = (now: Date) => DEMO_PROFILES.map((p) => buildBar(p, now));
